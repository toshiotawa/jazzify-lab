// OFFLINE RESEARCH ONLY. No app routing, microphone/speaker access, AEC or
// product gate changes. All waveforms are synthesized; no real iPhone/room data.
// Run: node scripts/voice-render-reference-offline.mjs [--guard] [--subset]
// Normal target IOI is 160 ms; fast target IOI is 93.75 ms. Slide target
// labels represent the end of the 30 ms glide. The [-25,+150) ms matching
// window can include backing before a player arrives, so matching alone is
// not source attribution. The oracle target signal is used for evaluation
// only, never alignment, validation, subtraction or guard selection.
// A model can be fitted ONLY to a designated earlier backing-only prefix and
// validated on a later disjoint backing-only prefix. It is frozen during score.
// No target labels or knowledge of simulated echo parameters enter fitting.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { unpackModel } from "../ios/Jazzify/Resources/pitchplease/engine/models.js";
import {
  parseWeights,
  createResampler,
} from "../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js";
import * as api from "../ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js";
const SR = 48000,
  PREFIX = 0.8,
  END = 2.25,
  N = Math.round(SR * END),
  SCORE = Math.round(SR * PREFIX),
  FIT = Math.round(SR * 0.5);
const resource = fileURLToPath(
  new URL("../ios/Jazzify/Resources/pitchplease/", import.meta.url),
);
const mb = readFileSync(`${resource}/models/piano.bin`),
  m = unpackModel(
    mb.buffer.slice(mb.byteOffset, mb.byteOffset + mb.byteLength),
    "piano",
  );
const parsed = parseWeights(m.manifest, m.weights),
  wasmModule = new WebAssembly.Module(
    readFileSync(`${resource}/engine/incport.wasm`),
  );
function noteFrequency(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}
// Independent synthesis recipes and seeded noise; no source WAV or labels used
// by the estimator. Envelope and pitch are known only to the evaluator.
function renderBacking(seed = 731) {
  const out = new Float32Array(N);
  let phase = 0,
    state = seed;
  const notes = [
    48, 55, 60, 52, 57, 62, 50, 59, 64, 53, 58, 62, 51, 56, 61, 49, 54, 58,
  ];
  for (let i = 0; i < N; i++) {
    const t = i / SR,
      k = Math.min(notes.length - 1, Math.floor(t / 0.125)),
      f = noteFrequency(notes[k]);
    phase += (2 * Math.PI * f) / SR;
    state = (state * 16807) % 2147483647;
    const q = t - k * 0.125,
      env = Math.min(1, q / 0.008) * Math.exp(-q / 0.1);
    out[i] =
      0.012 *
        env *
        (Math.sin(phase) +
          0.42 * Math.sin(2 * phase) +
          0.21 * Math.sin(3 * phase)) +
      0.00008 * (state / 1073741823.5 - 1);
  }
  return out;
}
function renderTarget(kind, step = 0.16) {
  const out = new Float32Array(N),
    labels = [];
  let phase = 0;
  const notes =
    kind === "same-pitch" ? [59, 64, 53, 62, 51, 56] : [72, 74, 76, 77, 79, 77];
  const starts = notes.map((_, i) => 0.9 + i * step);
  for (let k = 0; k < notes.length; k++)
    labels.push({
      id: `${kind}-${k}`,
      note: notes[k],
      arrivalMs: (starts[k] + (kind === "slide" && k > 0 ? 0.03 : 0)) * 1000,
      nextMs: k + 1 < starts.length ? starts[k + 1] * 1000 : null,
    });
  for (let i = SCORE; i < N; i++) {
    let t = i / SR;
    if (t < starts[0] || t > starts.at(-1) + 0.19) continue;
    let k = Math.min(notes.length - 1, Math.floor((t - starts[0]) / step)),
      into = t - starts[k];
    let pitch = notes[k];
    if (kind === "slide" && k > 0)
      pitch =
        notes[k - 1] + (notes[k] - notes[k - 1]) * Math.min(1, into / 0.03);
    phase += (2 * Math.PI * noteFrequency(pitch)) / SR;
    const env =
      kind === "slide"
        ? Math.min(1, (t - starts[0]) / 0.01)
        : Math.min(1, into / 0.007) *
          Math.exp(-Math.max(0, into - 0.02) / 0.11);
    out[i] =
      0.002 *
      env *
      (Math.sin(phase) +
        0.18 * Math.sin(2 * phase) +
        0.08 * Math.sin(3 * phase));
  }
  return { out, labels };
}
function mixture(
  ref,
  target,
  {
    delay = 384,
    gain = 0.45,
    reflection = 0.1,
    drift = false,
    clip = false,
  } = {},
) {
  const m = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const d = drift && i >= SCORE ? delay + 144 : delay;
    let e =
      (i >= d ? gain * ref[i - d] : 0) +
      (i >= d + 96 ? reflection * ref[i - d - 96] : 0);
    let v = e + target[i];
    m[i] = clip ? Math.max(-0.002, Math.min(0.002, v)) : v;
  }
  return m;
}
function calibrate(ref, mic) {
  let best = null;
  for (let lag = 0; lag <= 960; lag += 4) {
    let xy = 0,
      xx = 0,
      yy = 0;
    for (let i = 960; i < FIT; i += 4) {
      const x = ref[i - lag],
        y = mic[i];
      xy += x * y;
      xx += x * x;
      yy += y * y;
    }
    if (xx < 1e-9) continue;
    const gain = xy / xx,
      err = yy - 2 * gain * xy + gain * gain * xx;
    if (!best || err < best.err) best = { lag, gain, err };
  }
  if (!best) return { ok: false, reason: "reference-unusable" };
  let error = 0,
    energy = 0;
  for (let i = FIT; i < SCORE; i++) {
    const predicted = best.gain * ref[i - best.lag],
      y = mic[i];
    error += (y - predicted) ** 2;
    energy += y * y;
  }
  const ratio = energy > 1e-10 ? error / energy : Infinity;
  return {
    ...best,
    validationResidualRatio: ratio,
    ok: Number.isFinite(ratio) && ratio < 0.55,
    reason: ratio < 0.55 ? "validated-prefix" : "failed-prefix-validation",
  };
}
function subtract(ref, mic, cal, { dropAt = null, guard = false } = {}) {
  const y = new Float32Array(mic);
  if (!cal.ok) return { y, fallback: "calibration", guardTriggerMs: null };
  let active = true,
    trigger = null,
    blocks = [],
    streak = 0;
  for (let i = SCORE; i < N; i += 480) {
    if (dropAt !== null && i >= dropAt) {
      active = false;
      continue;
    }
    if (!active) continue;
    let err = 0,
      energy = 0;
    for (let j = i; j < Math.min(N, i + 480); j++) {
      const predicted = cal.gain * ref[j - cal.lag],
        residual = mic[j] - predicted;
      y[j] = residual;
      err += residual * residual;
      energy += mic[j] * mic[j];
    }
    if (guard) {
      blocks.push({ err, energy });
      if (blocks.length > 10) blocks.shift();
      if (blocks.length === 10) {
        let er = 0,
          en = 0;
        for (const b of blocks) {
          er += b.err;
          en += b.energy;
        }
        const suspect =
          en > 1e-10 &&
          er / en > Math.max(0.55, 3 * cal.validationResidualRatio);
        streak = suspect ? streak + 1 : 0;
        if (streak >= 2) {
          active = false;
          trigger = (i + 480) / 48;
        }
      }
    }
  }
  return {
    y,
    fallback:
      trigger !== null
        ? "runtime-confidence-fail-open"
        : dropAt === null
          ? "none"
          : "reference-interrupted-at-score-time",
    guardTriggerMs: trigger,
  };
}
function detect(pcm) {
  const d = api.createEnhancedPitchPleaseDetector(parsed, {
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    }),
    tr = api.createPolyOnsetTracker(),
    { thresholds, config } = api.scalePolyOnsetForSensitivity(3),
    lev = new Float32Array(128),
    events = [];
  let held = -120,
    until = 0;
  for (let i = 0; i < pcm.length; i += 480) {
    const block = pcm.subarray(i, i + 480),
      now = (i + block.length) / 48;
    let p = 0;
    for (const s of block) p += s * s;
    let rms = Math.sqrt(p / block.length),
      db = rms > 1e-12 ? 20 * Math.log10(rms) : -120;
    if (db > held || now >= until) {
      held = db;
      until = now + 180;
    }
    for (const frame of d.push(block)) {
      api.fillLevelsFromPitchPleaseProbs(lev, frame.probs);
      api.stepPolyOnsetTracker(
        tr,
        lev,
        thresholds,
        config,
        (note, detail, clear) => {
          const normal =
            held >= -35.6 ||
            (Number.isFinite(detail) &&
              detail <= 0 &&
              detail >= (clear ? -62.6 : -51.6));
          if (frame.emit * 1000 >= PREFIX * 1000)
            events.push({
              note,
              modelMs: frame.t * 1000,
              deliveryMs: frame.emit * 1000,
              normal,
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
function score(events, labels, gate) {
  const remaining = events.filter((e) => !gate || e.normal).slice(),
    matches = [],
    misses = [];
  for (const label of labels) {
    let k = remaining.findIndex(
      (e) =>
        e.note === label.note &&
        e.deliveryMs >= label.arrivalMs - 25 &&
        e.deliveryMs < label.arrivalMs + 150,
    );
    if (k < 0) misses.push(label.id);
    else {
      const event = remaining.splice(k, 1)[0];
      matches.push({
        id: label.id,
        note: label.note,
        arrivalMs: label.arrivalMs,
        deliveryMs: event.deliveryMs,
        within93_75ms: event.deliveryMs - label.arrivalMs <= 93.75,
        beforeNext:
          label.nextMs === null ? null : event.deliveryMs < label.nextMs,
      });
    }
  }
  return { matches, misses, unmatched: remaining };
}
const ref = renderBacking(),
  zero = new Float32Array(N),
  target = renderTarget("separate"),
  slide = renderTarget("slide"),
  same = renderTarget("same-pitch"),
  fast = renderTarget("fast", 0.09375);
// Exploratory mono-reference downmix from generated L/R channels. This is not
// an implementation of stereo echo cancellation. Anti-phase downmix is zero
// while unequal acoustic channels still leak into the microphone.
function stereoCase(anti, played) {
  const right = new Float32Array(N),
    mono = new Float32Array(N),
    mic = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    right[i] = anti ? -ref[i] : i >= 3456 ? ref[i - 3456] : 0;
    mono[i] = (ref[i] + right[i]) * 0.5;
  }
  for (let i = 0; i < N; i++)
    mic[i] =
      (i >= 384 ? 0.45 * ref[i - 384] : 0) +
      (i >= 576 ? 0.22 * right[i - 576] : 0) +
      played[i];
  return { mono, mic };
}
const stereo = stereoCase(false, target.out),
  antiphase = stereoCase(true, target.out),
  stereoOnly = stereoCase(false, zero),
  antiphaseOnly = stereoCase(true, zero);
// Exact same waveform as render is intentionally ambiguous and is NOT scored as
// a genuine separate performer merely because pitch/time align.
const sameWave = new Float32Array(ref);
for (let i = 0; i < SCORE; i++) sameWave[i] = 0;
const cases = [
  {
    id: "target-no-reference",
    ref: null,
    mic: target.out,
    labels: target.labels,
  },
  {
    id: "fast-target-no-reference",
    ref: null,
    mic: fast.out,
    labels: fast.labels,
  },
  {
    id: "fast-target-mixed",
    ref,
    mic: mixture(ref, fast.out),
    labels: fast.labels,
  },
  {
    id: "target-silent-reference",
    ref: zero,
    mic: target.out,
    labels: target.labels,
  },
  {
    id: "reference-unavailable",
    ref: null,
    mic: mixture(ref, target.out),
    labels: target.labels,
  },
  { id: "normal-backing-only", ref, mic: mixture(ref, zero), labels: [] },
  {
    id: "normal-mixed",
    ref,
    mic: mixture(ref, target.out),
    labels: target.labels,
  },
  {
    id: "weak-gain-mixed",
    ref,
    mic: mixture(ref, target.out, { gain: 0.2, reflection: 0.03, delay: 720 }),
    labels: target.labels,
  },
  {
    id: "strong-gain-mixed",
    ref,
    mic: mixture(ref, target.out, { gain: 0.7, reflection: 0.2, delay: 120 }),
    labels: target.labels,
  },
  {
    id: "stereo-asymmetric-backing-only",
    ref: stereoOnly.mono,
    mic: stereoOnly.mic,
    labels: [],
  },
  {
    id: "stereo-asymmetric-mixed",
    ref: stereo.mono,
    mic: stereo.mic,
    labels: target.labels,
  },
  {
    id: "stereo-antiphase-backing-only",
    ref: antiphaseOnly.mono,
    mic: antiphaseOnly.mic,
    labels: [],
  },
  {
    id: "stereo-antiphase-mixed",
    ref: antiphase.mono,
    mic: antiphase.mic,
    labels: target.labels,
  },
  { id: "same-pitch-backing-only", ref, mic: mixture(ref, zero), labels: [] },
  {
    id: "same-pitch-mixed",
    ref,
    mic: mixture(ref, same.out),
    labels: same.labels,
  },
  {
    id: "same-wave-ambiguous",
    ref,
    mic: mixture(ref, sameWave),
    labels: [],
    ambiguous: true,
  },
  {
    id: "legato-slide-mixed",
    ref,
    mic: mixture(ref, slide.out),
    labels: slide.labels,
  },
  {
    id: "path-drift-backing-only",
    ref,
    mic: mixture(ref, zero, { drift: true }),
    labels: [],
  },
  {
    id: "path-drift-mixed",
    ref,
    mic: mixture(ref, target.out, { drift: true }),
    labels: target.labels,
  },
  {
    id: "clipped-backing-only",
    ref,
    mic: mixture(ref, zero, { clip: true }),
    labels: [],
  },
  {
    id: "nonlinear-clipping-mixed",
    ref,
    mic: mixture(ref, target.out, { clip: true }),
    labels: target.labels,
  },
  {
    id: "reference-interrupted",
    ref,
    mic: mixture(ref, target.out),
    labels: target.labels,
    dropAt: Math.round(SR * 1.36),
  },
  {
    id: "contaminated-calibration",
    ref,
    mic: (() => {
      const y = mixture(ref, target.out);
      for (let i = 0; i < FIT; i++)
        y[i] += 0.0015 * Math.sin((2 * Math.PI * 440 * i) / SR);
      return y;
    })(),
    labels: target.labels,
  },
];
const useGuard = process.argv.includes("--guard");
const subset = process.argv.includes("--subset");
const targetOnlyEvents = new Map();
for (const [key, value] of [
  ["separate", target],
  ["same-pitch", same],
  ["slide", slide],
  ["fast", fast],
])
  targetOnlyEvents.set(key, detect(value.out));
for (const c of cases) {
  if (
    subset &&
    ![
      "fast-target-no-reference",
      "fast-target-mixed",
      "same-pitch-backing-only",
      "target-no-reference",
      "target-silent-reference",
      "reference-unavailable",
      "normal-backing-only",
      "normal-mixed",
      "same-pitch-mixed",
      "path-drift-backing-only",
      "path-drift-mixed",
      "stereo-asymmetric-backing-only",
      "stereo-asymmetric-mixed",
      "stereo-antiphase-mixed",
      "nonlinear-clipping-mixed",
      "reference-interrupted",
      "contaminated-calibration",
    ].includes(c.id)
  )
    continue;
  const cal = c.ref
      ? calibrate(c.ref, c.mic)
      : { ok: false, reason: "no-reference" },
    res = c.ref
      ? subtract(c.ref, c.mic, cal, {
          dropAt: c.dropAt ?? null,
          guard: useGuard,
        })
      : { y: new Float32Array(c.mic), fallback: "no-reference" };
  const raw = detect(c.mic),
    next = detect(res.y);
  let before = 0,
    after = 0;
  for (let i = SCORE; i < N; i++) {
    before += c.mic[i] * c.mic[i];
    after += res.y[i] * res.y[i];
  }
  const attenDb =
    c.id.endsWith("backing-only") && before > 0 && after > 0
      ? 10 * Math.log10(before / after)
      : null;
  const cleanTarget =
    c.labels === same.labels
      ? same
      : c.labels === slide.labels
        ? slide
        : c.labels === fast.labels
          ? fast
          : c.labels === target.labels
            ? target
            : null;
  let errBefore = 0,
    errAfter = 0,
    targetEnergy = 0;
  if (cleanTarget)
    for (let i = SCORE; i < N; i++) {
      const d = cleanTarget.out[i];
      targetEnergy += d * d;
      errBefore += (c.mic[i] - d) ** 2;
      errAfter += (res.y[i] - d) ** 2;
    }
  const oracle = cleanTarget
    ? {
        targetOnlyRaw: score(
          targetOnlyEvents.get(
            cleanTarget === same
              ? "same-pitch"
              : cleanTarget === slide
                ? "slide"
                : cleanTarget === fast
                  ? "fast"
                  : "separate",
          ),
          c.labels,
          false,
        ),
        targetOnlyGate: score(
          targetOnlyEvents.get(
            cleanTarget === same
              ? "same-pitch"
              : cleanTarget === slide
                ? "slide"
                : cleanTarget === fast
                  ? "fast"
                  : "separate",
          ),
          c.labels,
          true,
        ),
        beforeErrorOverTarget: targetEnergy ? errBefore / targetEnergy : null,
        afterErrorOverTarget: targetEnergy ? errAfter / targetEnergy : null,
      }
    : null;
  const obj = {
    id: c.id,
    ambiguous: !!c.ambiguous,
    oracleEvaluationOnly: oracle,
    guard: useGuard,
    guardTriggerMs: res.guardTriggerMs ?? null,
    calibration: cal,
    fallback: res.fallback,
    unchangedPcm: c.mic.every((v, i) => Object.is(v, res.y[i])),
    backingOnlyAttenuationDb: attenDb,
    baselineRaw: score(raw, c.labels, false),
    baselineGate: score(raw, c.labels, true),
    residualRaw: score(next, c.labels, false),
    residualGate: score(next, c.labels, true),
    rawEvents: raw,
    residualEvents: next,
  };
  if (c.id === "same-pitch-backing-only")
    obj.collisionAgainstPlayedTimes = {
      raw: score(raw, same.labels, false),
      gate: score(raw, same.labels, true),
      residualRaw: score(next, same.labels, false),
      residualGate: score(next, same.labels, true),
    };
  console.log(JSON.stringify(obj));
}
console.log(
  JSON.stringify({
    warning:
      "Offline simulation only. Default 160 ms IOI; fast fixture 93.75 ms IOI. Target match window [-25,+150) can include a pre-player backing event. Prefix is assumed clean unless explicitly contaminated, delay/gain search uses no score labels. Gate is a 10ms RMS/180ms hold approximation at output .7 sensitivity 3. No actual device, room, render synchronization, clipping behavior, real-time CPU, wind or user instrument measurements. Unmatched events may include genuine slide traversal and are not automatically false. Stereo cases downmix the reference before scalar fitting, so anti-phase can hide nonzero acoustic leakage. Same-wave case cannot establish separate player identity.",
  }),
);
