// OFFLINE RESEARCH ONLY. No app routing, microphone/speaker access, AEC or
// product gate changes. All waveforms are synthesized; no real iPhone/room data.
// Run: node scripts/voice-render-stereo-research.mjs [--guard]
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
// Two independent post-output render channels, one mono microphone. These are
// generated signals, not an iPhone rendering or learned real acoustic path.
function renderRight() {
  const o = new Float32Array(N),
    notes = [
      63, 50, 57, 65, 54, 61, 67, 56, 62, 69, 58, 64, 70, 60, 65, 72, 62, 67,
    ];
  let phase = 0,
    seed = 8191;
  for (let i = 0; i < N; i++) {
    const t = i / SR,
      k = Math.min(notes.length - 1, Math.floor(t / 0.125)),
      q = t - k * 0.125;
    phase += (2 * Math.PI * noteFrequency(notes[k])) / SR;
    seed = (seed * 16807) % 2147483647;
    const env = Math.min(1, q / 0.009) * Math.exp(-q / 0.105);
    o[i] =
      0.011 *
        env *
        (Math.sin(phase) +
          0.26 * Math.sin(2 * phase) +
          0.12 * Math.sin(3 * phase)) +
      0.00007 * (seed / 1073741823.5 - 1);
  }
  return o;
}
const left = renderBacking(),
  independentRight = renderRight(),
  zero = new Float32Array(N),
  target = renderTarget("separate"),
  fast = renderTarget("fast", 0.09375),
  same = renderTarget("same-pitch"),
  slide = renderTarget("slide");
function makeReference(kind) {
  const L = new Float32Array(left),
    R = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const v = independentRight[i];
    if (kind === "mono") R[i] = L[i];
    else if (kind === "antiphase") R[i] = -L[i];
    else if (kind === "near-mono") R[i] = 0.99 * L[i] + 0.01 * v;
    else if (kind === "weak-right") R[i] = 0.01 * v;
    else if (kind === "mono-prefix-then-stereo") R[i] = i < SCORE ? L[i] : v;
    else if (kind === "stereo-then-mono") R[i] = i < SCORE ? v : L[i];
    else R[i] = v;
  }
  return { L, R };
}
function mix(
  ref,
  played,
  {
    offGrid = false,
    pathDrift = false,
    gainJump = false,
    clip = false,
    contaminate = false,
  } = {},
) {
  const y = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let dl = offGrid ? 387 : 384,
      dr = offGrid ? 581 : 576,
      gl = 0.45,
      gr = 0.22;
    if (pathDrift && i >= SCORE) {
      dl += 144;
      dr += 96;
    }
    if (gainJump && i >= SCORE) {
      gl = 0.15;
      gr = -0.2;
    }
    let e =
      (i >= dl ? gl * ref.L[i - dl] : 0) +
      (i >= dr ? gr * ref.R[i - dr] : 0) +
      (i >= dl + 96 ? 0.08 * ref.L[i - dl - 96] : 0) -
      (i >= dr + 64 ? 0.035 * ref.R[i - dr - 64] : 0);
    let v = e + played[i];
    if (contaminate && i < FIT) v += 0.2 * ref.L[i];
    y[i] = clip ? Math.max(-0.002, Math.min(0.002, v)) : v;
  }
  return y;
}
// Identifiability is screened on an uncentered, normalized Gram matrix before fitting;
// separate same-time and candidate-aligned ranks are both checked. This heuristic cannot prove physical identifiability. A low
// residual alone is insufficient. Scalar dual-mono fallback is not attempted.
function rank(x, y) {
  let xx = 0,
    yy = 0,
    xy = 0;
  for (let i = 960; i < FIT; i += 4) {
    xx += x[i] * x[i];
    yy += y[i] * y[i];
    xy += x[i] * y[i];
  }
  const rho = xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 1;
  return {
    xx,
    yy,
    rho,
    oneMinusRho2: Math.max(0, 1 - rho * rho),
    minMaxEigenRatio: (1 - Math.abs(rho)) / (1 + Math.abs(rho)),
  };
}
function topLags(x, mic) {
  const out = [];
  for (let lag = 0; lag <= 960; lag += 8) {
    let xy = 0,
      xx = 0;
    for (let i = 960; i < FIT; i += 4) {
      const v = x[i - lag];
      xy += v * mic[i];
      xx += v * v;
    }
    if (xx > 1e-9) out.push({ lag, merit: Math.abs(xy) / Math.sqrt(xx) });
  }
  out.sort((a, b) => b.merit - a.merit);
  const picked = [];
  for (const v of out) {
    if (picked.every((w) => Math.abs(w.lag - v.lag) >= 16)) picked.push(v);
    if (picked.length === 12) break;
  }
  return picked;
}
function calibrateStereo(ref, mic) {
  if (!ref) return { ok: false, reason: "reference-unavailable" };
  const initial = rank(ref.L, ref.R),
    energyRatio =
      Math.min(initial.xx, initial.yy) / Math.max(initial.xx, initial.yy);
  if (
    Math.min(initial.xx, initial.yy) < 1e-8 ||
    energyRatio < 0.02 ||
    initial.oneMinusRho2 < 0.04
  )
    return { ok: false, reason: "rank-or-energy", initial, energyRatio };
  let best = null;
  for (const la of topLags(ref.L, mic))
    for (const rb of topLags(ref.R, mic)) {
      let xx = 0,
        yy = 0,
        xy = 0,
        xz = 0,
        yz = 0,
        zz = 0;
      for (let i = 960; i < FIT; i += 4) {
        const x = ref.L[i - la.lag],
          y = ref.R[i - rb.lag],
          z = mic[i];
        xx += x * x;
        yy += y * y;
        xy += x * y;
        xz += x * z;
        yz += y * z;
        zz += z * z;
      }
      const rho = xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : 1,
        rankRatio = Math.max(0, 1 - rho * rho);
      if (rankRatio < 0.04) continue;
      const ridge = 1e-5 * (xx + yy),
        det = (xx + ridge) * (yy + ridge) - xy * xy;
      if (det <= 0) continue;
      const gl = (xz * (yy + ridge) - yz * xy) / det,
        gr = (yz * (xx + ridge) - xz * xy) / det;
      if (Math.abs(gl) > 2 || Math.abs(gr) > 2) continue;
      const err =
        zz -
        2 * gl * xz -
        2 * gr * yz +
        gl * gl * xx +
        2 * gl * gr * xy +
        gr * gr * yy;
      if (!best || err < best.err)
        best = {
          lagL: la.lag,
          lagR: rb.lag,
          gainL: gl,
          gainR: gr,
          err,
          alignedRho: rho,
          alignedOneMinusRho2: rankRatio,
        };
    }
  if (!best)
    return { ok: false, reason: "no-identifiable-fit", initial, energyRatio };
  let err = 0,
    energy = 0;
  for (let i = FIT; i < SCORE; i++) {
    const p =
        best.gainL * ref.L[i - best.lagL] + best.gainR * ref.R[i - best.lagR],
      z = mic[i];
    err += (z - p) ** 2;
    energy += z * z;
  }
  const ratio = energy > 1e-10 ? err / energy : Infinity;
  return {
    ...best,
    initial,
    energyRatio,
    validationResidualRatio: ratio,
    ok: Number.isFinite(ratio) && ratio < 0.55,
    reason: ratio < 0.55 ? "validated-prefix" : "failed-prefix-validation",
  };
}
function subtractStereo(ref, mic, cal, { guard = false, dropAt = null } = {}) {
  const y = new Float32Array(mic);
  if (!cal.ok)
    return { y, fallback: "calibration-or-reference", guardTriggerMs: null };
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
      const pred =
          cal.gainL * ref.L[j - cal.lagL] + cal.gainR * ref.R[j - cal.lagR],
        v = mic[j] - pred;
      y[j] = v;
      err += v * v;
      energy += mic[j] * mic[j];
    }
    if (guard) {
      blocks.push({ err, energy });
      if (blocks.length > 10) blocks.shift();
      if (blocks.length === 10) {
        let a = 0,
          b = 0;
        for (const z of blocks) {
          a += z.err;
          b += z.energy;
        }
        const suspect =
          b > 1e-10 && a / b > Math.max(0.55, 3 * cal.validationResidualRatio);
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
    guardTriggerMs: trigger,
    fallback:
      trigger !== null
        ? "runtime-confidence"
        : dropAt !== null
          ? "reference-interrupted"
          : "none",
  };
}
const stereo = makeReference("independent"),
  mono = makeReference("mono"),
  anti = makeReference("antiphase"),
  near = makeReference("near-mono"),
  weak = makeReference("weak-right"),
  monoToStereo = makeReference("mono-prefix-then-stereo"),
  stereoToMono = makeReference("stereo-then-mono");
const sameWave = new Float32Array(left);
for (let i = 0; i < SCORE; i++) sameWave[i] = 0;
const defs = [
  {
    id: "no-reference-target",
    ref: null,
    mic: target.out,
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "target-only-known-silence",
    ref: stereo,
    mic: target.out,
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "independent-backing-only",
    ref: stereo,
    mic: mix(stereo, zero),
    labels: [],
    clean: zero,
  },
  {
    id: "independent-mixed",
    ref: stereo,
    mic: mix(stereo, target.out),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "fast-160-mixed",
    ref: stereo,
    mic: mix(stereo, fast.out),
    labels: fast.labels,
    clean: fast.out,
  },
  {
    id: "slide-mixed",
    ref: stereo,
    mic: mix(stereo, slide.out),
    labels: slide.labels,
    clean: slide.out,
  },
  {
    id: "same-pitch-paired-backing-only",
    ref: stereo,
    mic: mix(stereo, zero),
    labels: [],
    clean: zero,
    collision: same.labels,
  },
  {
    id: "same-pitch-mixed",
    ref: stereo,
    mic: mix(stereo, same.out),
    labels: same.labels,
    clean: same.out,
  },
  {
    id: "same-wave-ambiguous",
    ref: stereo,
    mic: mix(stereo, sameWave),
    labels: [],
    clean: sameWave,
    ambiguous: true,
  },
  {
    id: "dual-mono-mixed",
    ref: mono,
    mic: mix(mono, target.out),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "antiphase-mixed",
    ref: anti,
    mic: mix(anti, target.out),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "near-mono-mixed",
    ref: near,
    mic: mix(near, target.out),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "weak-right-mixed",
    ref: weak,
    mic: mix(weak, target.out),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "mono-calibration-then-stereo",
    ref: monoToStereo,
    mic: mix(monoToStereo, target.out),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "stereo-calibration-then-mono-backing-only",
    ref: stereoToMono,
    mic: mix(stereoToMono, zero),
    labels: [],
    clean: zero,
  },
  {
    id: "stereo-calibration-then-mono",
    ref: stereoToMono,
    mic: mix(stereoToMono, target.out),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "off-grid-delay-backing-only",
    ref: stereo,
    mic: mix(stereo, zero, { offGrid: true }),
    labels: [],
    clean: zero,
  },
  {
    id: "off-grid-delay-mixed",
    ref: stereo,
    mic: mix(stereo, target.out, { offGrid: true }),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "path-drift-backing-only",
    ref: stereo,
    mic: mix(stereo, zero, { pathDrift: true }),
    labels: [],
    clean: zero,
  },
  {
    id: "path-drift-mixed",
    ref: stereo,
    mic: mix(stereo, target.out, { pathDrift: true }),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "gain-jump-backing-only",
    ref: stereo,
    mic: mix(stereo, zero, { gainJump: true }),
    labels: [],
    clean: zero,
  },
  {
    id: "gain-jump-mixed",
    ref: stereo,
    mic: mix(stereo, target.out, { gainJump: true }),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "clipped-mixed",
    ref: stereo,
    mic: mix(stereo, target.out, { clip: true }),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "contaminated-prefix-mixed",
    ref: stereo,
    mic: mix(stereo, target.out, { contaminate: true }),
    labels: target.labels,
    clean: target.out,
  },
  {
    id: "reference-interrupted",
    ref: stereo,
    mic: mix(stereo, target.out),
    labels: target.labels,
    clean: target.out,
    dropAt: Math.round(SR * 1.36),
  },
];
const guard = process.argv.includes("--guard");
const oracle = new Map();
for (const x of [target, fast, same, slide]) oracle.set(x.out, detect(x.out));
for (const c of defs) {
  const cal = calibrateStereo(c.ref, c.mic),
    res = c.ref
      ? subtractStereo(c.ref, c.mic, cal, { guard, dropAt: c.dropAt ?? null })
      : {
          y: new Float32Array(c.mic),
          fallback: "no-reference",
          guardTriggerMs: null,
        };
  const raw = detect(c.mic),
    post = detect(res.y);
  let before = 0,
    after = 0,
    te = 0,
    eb = 0,
    ea = 0;
  for (let i = SCORE; i < N; i++) {
    before += c.mic[i] ** 2;
    after += res.y[i] ** 2;
    te += c.clean[i] ** 2;
    eb += (c.mic[i] - c.clean[i]) ** 2;
    ea += (res.y[i] - c.clean[i]) ** 2;
  }
  const clean = oracle.get(c.clean),
    report = {
      id: c.id,
      guard,
      ambiguous: !!c.ambiguous,
      calibration: cal,
      fallback: res.fallback,
      guardTriggerMs: res.guardTriggerMs,
      unchangedPcm: c.mic.every((v, i) => Object.is(v, res.y[i])),
      backingOnlyAttenuationDb:
        c.labels.length === 0 && !c.ambiguous && before > 0 && after > 0
          ? 10 * Math.log10(before / after)
          : null,
      oracleEvaluationOnly: clean
        ? {
            targetOnlyRaw: score(clean, c.labels, false),
            targetOnlyGate: score(clean, c.labels, true),
            beforeErrorOverTarget: te ? eb / te : null,
            afterErrorOverTarget: te ? ea / te : null,
          }
        : null,
      baselineRaw: score(raw, c.labels, false),
      baselineGate: score(raw, c.labels, true),
      residualRaw: score(post, c.labels, false),
      residualGate: score(post, c.labels, true),
      rawEvents: raw,
      residualEvents: post,
    };
  if (c.collision)
    report.collisionAgainstPlayedTimes = {
      raw: score(raw, c.collision, false),
      gate: score(raw, c.collision, true),
      residualRaw: score(post, c.collision, false),
      residualGate: score(post, c.collision, true),
    };
  console.log(JSON.stringify(report));
}
console.log(
  JSON.stringify({
    warning:
      "Offline generated two-render mono-microphone simulation, not an iPhone or actual acoustic measurement. Frozen prefix fit with held-out prefix validation and optional causal fail-open; no labels used in estimation. Same-pitch coincidences cannot establish player identity; unmatched may include valid slide passage. Real device render timing, reference interruptions, double-talk, nonlinearities, latency and CPU are unvalidated. No live routing or gate change.",
  }),
);
