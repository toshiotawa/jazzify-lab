// OFFLINE RESEARCH ONLY. Output-only counterfactual: tracker state is NOT
// modified when a callback is vetoed, so this is not a production simulation.
// Heuristic was motivated by inspecting a small public guitar set, which is no
// longer an independent holdout for this idea. Do not route or merge as a fix.
// Synthetic spectra are simplified, not recordings of real instruments.
// Run: node scripts/voice-partial-veto-research.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { unpackModel } from "../ios/Jazzify/Resources/pitchplease/engine/models.js";
import {
  parseWeights,
  createResampler,
} from "../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js";
import * as api from "../ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js";
const dir = fileURLToPath(
  new URL("../ios/Jazzify/Resources/pitchplease/", import.meta.url),
);
const bytes = readFileSync(`${dir}/models/piano.bin`);
const model = unpackModel(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  "piano",
);
const parsed = parseWeights(model.manifest, model.weights),
  wasmModule = new WebAssembly.Module(
    readFileSync(`${dir}/engine/incport.wasm`),
  );
const rate = 48000;
function signal(interval, overlap, reartic) {
  const out = new Float32Array(Math.round(rate * 1.5));
  let phase1 = 0,
    phase2 = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    if (overlap) {
      phase1 += (2 * Math.PI * 440 * 2 ** ((60 + interval - 69) / 12)) / rate;
      phase2 += (2 * Math.PI * 440 * 2 ** ((60 - 69) / 12)) / rate;
      const upper = Math.min(1, Math.max(0, (t - 0.25) / 0.02)),
        lower = Math.min(1, Math.max(0, (t - 0.65) / 0.2));
      out[i] =
        0.009 * upper * (Math.sin(phase1) + 0.3 * Math.sin(2 * phase1)) +
        0.009 * lower * (Math.sin(phase2) + 0.3 * Math.sin(2 * phase2));
    } else if (t >= 0.25) {
      const midi =
        t < 0.65
          ? 60 + interval
          : 60 + interval * (1 - Math.min(1, (t - 0.65) / 0.015));
      phase1 += (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12)) / rate;
      let envelope = Math.min(
        1,
        (t - 0.25) / 0.02,
        Math.max(0, (1.4 - t) / 0.04),
      );
      if (reartic && t > 0.645 && t < 0.67)
        envelope *= Math.min(1, Math.abs(t - 0.6575) / 0.0125);
      out[i] =
        0.013 *
        envelope *
        (Math.sin(phase1) +
          0.52 * Math.sin(2 * phase1) +
          0.22 * Math.sin(3 * phase1));
    }
  }
  return out;
}
function run(interval, overlap, reartic) {
  const d = api.createEnhancedPitchPleaseDetector(parsed, {
    wasmModule,
    createResampler,
    initialSensitivity: 3,
  });
  const tracker = api.createPolyOnsetTracker(),
    { thresholds, config } = api.scalePolyOnsetForSensitivity(3),
    levels = new Float32Array(128),
    history = [],
    events = [],
    pcm = signal(interval, overlap, reartic);
  for (let i = 0; i < pcm.length; i += 480)
    for (const frame of d.push(pcm.subarray(i, i + 480))) {
      api.fillLevelsFromPitchPleaseProbs(levels, frame.probs);
      history.push(Float32Array.from(levels));
      if (history.length > 3) history.shift();
      api.stepPolyOnsetTracker(
        tracker,
        levels,
        thresholds,
        config,
        (note) => {
          const veto =
            frame.attackMidi !== note &&
            [12, 19, 24].some((delta) => {
              const k = note + delta;
              if (k > 108 || history.length < 2) return false;
              const last = history.at(-1),
                prev = history.at(-2);
              return (
                last[k] >= 0.9 &&
                prev[k] >= 0.9 &&
                (last[k] >= last[note] + 0.1 ||
                  (history.length === 3 &&
                    history[0][k] >= 0.9 &&
                    last[k] >= last[note] - 0.05))
              );
            });
          events.push({ note, deliveryMs: frame.emit * 1000, veto });
        },
        () => {},
        0,
        frame,
      );
    }
  const lower = events.find(
    (e) => e.note === 60 && e.deliveryMs >= 625 && e.deliveryMs < 1000,
  );
  return {
    interval,
    kind: overlap
      ? "held-upper-plus-soft-lower"
      : reartic
        ? "descending-reartic"
        : "descending-legato",
    expectedLowerMidi: 60,
    baselineLower: !!lower,
    counterfactualLower: !!lower && !lower.veto,
    events,
  };
}
for (const interval of [12, 19, 24])
  for (const [overlap, reartic] of [
    [false, false],
    [false, true],
    [true, false],
  ])
    console.log(JSON.stringify(run(interval, overlap, reartic)));
console.log(
  JSON.stringify({
    warning:
      "Research only. Would-veto annotations do not change tracker state. Mask=0, no playback gate, synthetic PCM, no device testing; exploratory thresholds are not validated.",
  }),
);
