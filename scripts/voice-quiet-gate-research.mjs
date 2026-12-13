// OFFLINE RESEARCH ONLY. A rejected gate counterfactual, never routed to the app.
// Supply CC BY guitar source WAVs described in voice-guitar-blind-anchors.json:
// node scripts/voice-quiet-gate-research.mjs --wav-dir /path/to/audio
// These are arithmetic level-scaled/mixed signals, not recorded speaker bleed.
// A volume slider is NOT proof that playback is absent. First accepted anchor
// does not establish a performer. No labels or note hints enter the detector.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { unpackModel } from "../ios/Jazzify/Resources/pitchplease/engine/models.js";
import {
  parseWeights,
  createResampler,
} from "../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js";
import * as api from "../ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js";
const dir = dirname(fileURLToPath(import.meta.url)),
  option = process.argv.indexOf("--wav-dir");
if (option < 0 || !process.argv[option + 1]) throw Error("missing --wav-dir");
const manifest = JSON.parse(
  readFileSync(join(dir, "fixtures/voice-guitar-blind-anchors.json"), "utf8"),
);
function dataFor(key) {
  const meta = manifest.files[key],
    b = readFileSync(join(process.argv[option + 1], basename(meta.wav)));
  if (createHash("sha256").update(b).digest("hex") !== meta.sha256)
    throw Error(`source hash mismatch: ${key}`);
  if (
    b.toString("ascii", 0, 4) !== "RIFF" ||
    b.toString("ascii", 8, 12) !== "WAVE"
  )
    throw Error("not WAV");
  let fmt, data;
  for (let i = 12; i + 8 <= b.length; ) {
    const name = b.toString("ascii", i, i + 4),
      n = b.readUInt32LE(i + 4),
      p = i + 8;
    if (p + n > b.length) throw Error("truncated WAV");
    if (name === "fmt ") fmt = b.subarray(p, p + n);
    if (name === "data") data = b.subarray(p, p + n);
    i = p + n + (n & 1);
  }
  if (
    !fmt ||
    fmt.length < 16 ||
    !data ||
    fmt.readUInt16LE(0) !== 1 ||
    fmt.readUInt16LE(2) !== 2 ||
    fmt.readUInt32LE(4) !== 48000 ||
    fmt.readUInt16LE(12) !== 4 ||
    fmt.readUInt32LE(8) !== 192000 ||
    fmt.readUInt16LE(14) !== 16 ||
    data.length % 4
  )
    throw Error("expected PCM16 stereo 48 kHz");
  return data;
}
const legato = dataFor("1"),
  slide = dataFor("7");
// Ties-to-even PCM16 quantization keeps this probe deterministic.
function roundEven(x) {
  const low = Math.floor(x),
    fraction = x - low;
  if (Math.abs(fraction - 0.5) < 1e-10) return low % 2 === 0 ? low : low + 1;
  return Math.round(x);
}
function make(a, aMs, ga, b, bMs, gb) {
  const n = 635 * 48,
    pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let pair = [];
    for (let ch = 0; ch < 2; ch++) {
      const av = a.readInt16LE((aMs * 48 + i) * 4 + ch * 2),
        bv = b.readInt16LE((bMs * 48 + i) * 4 + ch * 2);
      pair.push(
        Math.max(-32768, Math.min(32767, roundEven(av * ga + bv * gb))),
      );
    }
    pcm[i] = (pair[0] + pair[1]) / 65536;
  }
  return pcm;
}
const base = fileURLToPath(
    new URL("../ios/Jazzify/Resources/pitchplease/", import.meta.url),
  ),
  m = readFileSync(`${base}/models/piano.bin`),
  model = unpackModel(
    m.buffer.slice(m.byteOffset, m.byteOffset + m.byteLength),
    "piano",
  ),
  parsed = parseWeights(model.manifest, model.weights),
  wasmModule = new WebAssembly.Module(
    readFileSync(`${base}/engine/incport.wasm`),
  );
function replay(pcm) {
  const detector = api.createEnhancedPitchPleaseDetector(parsed, {
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    }),
    tracker = api.createPolyOnsetTracker(),
    { thresholds, config } = api.scalePolyOnsetForSensitivity(3),
    levels = new Float32Array(128),
    events = [];
  let held = -120,
    holdUntil = 0,
    anchor = null;
  for (let i = 0; i < pcm.length; i += 480) {
    const chunk = pcm.subarray(i, i + 480),
      now = (i + chunk.length) / 48;
    let power = 0;
    for (const x of chunk) power += x * x;
    const rms = Math.sqrt(power / chunk.length),
      db = rms > 1e-12 ? 20 * Math.log10(rms) : -120;
    if (db > held || now >= holdUntil) {
      held = db;
      holdUntil = now + 180;
    }
    for (const frame of detector.push(chunk)) {
      api.fillLevelsFromPitchPleaseProbs(levels, frame.probs);
      api.stepPolyOnsetTracker(
        tracker,
        levels,
        thresholds,
        config,
        (note, detail, clear) => {
          // Hypothetical 0.7 output, sensitivity 3, threshold -35.6; hop-specific floors -51.6/-62.6.
          const regular =
            held >= -35.6 ||
            (Number.isFinite(detail) &&
              detail <= 0 &&
              detail >= (clear ? -62.6 : -51.6));
          const time = frame.emit * 1000,
            continuation =
              !regular &&
              anchor !== null &&
              time - anchor.time <= 160 &&
              Math.abs(note - anchor.note) <= 2 &&
              levels[note] >= 0.95;
          if (regular || continuation) anchor = { note, time };
          events.push({
            note,
            modelMs: frame.t * 1000,
            deliveryMs: time,
            heldDb: held,
            detail: detail ?? null,
            clear: !!clear,
            confidence: levels[note],
            regular,
            continuation,
          });
        },
        () => {},
        0,
        frame,
      );
    }
  }
  return events;
}
const cases = [
  ["target-only", legato, 430, 0.02, slide, 7100, 0],
  ["backing-only-slide", legato, 430, 0, slide, 7100, 0.02],
  ["mixed", legato, 430, 0.02, slide, 7100, 0.02],
  ["backing-only-legato-120", legato, 120, 0.02, slide, 7100, 0],
  ["backing-only-identical-to-target", legato, 430, 0.02, slide, 7100, 0],
];
for (const [id, a, as, ga, b, bs, gb] of cases) {
  const events = replay(make(a, as, ga, b, bs, gb));
  console.log(
    JSON.stringify({
      id,
      role: id.startsWith("backing") ? "no-live-target" : "contains-target",
      raw: events.length,
      regular: events.filter((e) => e.regular).length,
      additional: events.filter((e) => e.continuation).length,
      events,
    }),
  );
}
console.log(
  JSON.stringify({
    warning:
      "REJECTED counterfactual; no production change. 10 ms chunk RMS hold and output-level approximation only; no actual speaker, room, device, scheduling or proof that backing is absent. The continuation recursively chains, does not ensure off/on or source identity, and can also admit leakage. Scores are note-on counts, not target matches.",
  }),
);
