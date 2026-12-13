// OFFLINE RESEARCH: current tracker replay, not app or device measurement.
// Run from repository root: node scripts/voice-pitchplease-audio-research.mjs --wav file.wav --start-ms N --end-ms N
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { unpackModel } from "../ios/Jazzify/Resources/pitchplease/engine/models.js";
import {
  parseWeights,
  createResampler,
} from "../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js";
import * as api from "../ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js";
const get = (key) => {
  const i = process.argv.indexOf(key);
  if (i < 0 || !process.argv[i + 1]) throw Error(`missing ${key}`);
  return process.argv[i + 1];
};
const path = get("--wav"),
  startMs = Number(get("--start-ms")),
  endMs = Number(get("--end-ms")),
  buf = readFileSync(path);
if (
  buf.toString("ascii", 0, 4) !== "RIFF" ||
  buf.toString("ascii", 8, 12) !== "WAVE"
)
  throw Error("not wav");
let fmt, data;
for (let o = 12; o + 8 <= buf.length; ) {
  let kind = buf.toString("ascii", o, o + 4),
    size = buf.readUInt32LE(o + 4),
    begin = o + 8;
  if (begin + size > buf.length) throw Error("truncated");
  if (kind === "fmt ") fmt = buf.subarray(begin, begin + size);
  if (kind === "data") data = buf.subarray(begin, begin + size);
  o = begin + size + (size & 1);
}
if (
  !fmt ||
  fmt.length < 16 ||
  !data ||
  fmt.readUInt16LE(0) !== 1 ||
  fmt.readUInt16LE(2) !== 2 ||
  fmt.readUInt32LE(4) !== 48000 ||
  fmt.readUInt16LE(14) !== 16 ||
  fmt.readUInt16LE(12) !== 4 ||
  fmt.readUInt32LE(8) !== 192000 ||
  data.length % 4
)
  throw Error("expected PCM16 stereo 48 kHz");
if (
  !Number.isInteger(startMs) ||
  !Number.isInteger(endMs) ||
  startMs < 0 ||
  endMs <= startMs ||
  endMs * 48 * 4 > data.length
)
  throw Error("bad clip range");
const pcm = new Float32Array((endMs - startMs) * 48);
for (let i = 0; i < pcm.length; i++) {
  let j = (startMs * 48 + i) * 4;
  pcm[i] = (data.readInt16LE(j) + data.readInt16LE(j + 2)) / 65536;
}
const dir = fileURLToPath(
    new URL("../ios/Jazzify/Resources/pitchplease/", import.meta.url),
  ),
  b = readFileSync(`${dir}/models/piano.bin`),
  model = unpackModel(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    "piano",
  ),
  parsed = parseWeights(model.manifest, model.weights),
  wasmModule = new WebAssembly.Module(
    readFileSync(`${dir}/engine/incport.wasm`),
  );
const d = api.createEnhancedPitchPleaseDetector(parsed, {
    wasmModule,
    createResampler,
    initialSensitivity: 3,
  }),
  tracker = api.createPolyOnsetTracker(),
  { thresholds, config } = api.scalePolyOnsetForSensitivity(3),
  levels = new Float32Array(128),
  events = [];
for (let i = 0; i < pcm.length; i += 480)
  for (const frame of d.push(pcm.subarray(i, i + 480))) {
    api.fillLevelsFromPitchPleaseProbs(levels, frame.probs);
    api.stepPolyOnsetTracker(
      tracker,
      levels,
      thresholds,
      config,
      (note, detail, clear) =>
        events.push({
          note,
          modelMs: startMs + frame.t * 1000,
          deliveryMs: startMs + frame.emit * 1000,
          detail: detail ?? null,
          clear: !!clear,
        }),
      () => {},
      0,
      frame,
    );
  }
console.log(
  JSON.stringify({
    startMs,
    endMs,
    events,
    warning:
      "frozen current model and tracker, mask=0; cold-start, no gate, no platform/hardware/runtime latency; no padding beyond crop",
  }),
);
