// OFFLINE RESEARCH ONLY. Not wired to Jazzify, not reviewed for production,
// not safe with backing/polyphony and not evidence of real-instrument performance.
// Known limitation: prolonged voiced out-of-range frequencies do not clear the anchor.
// beforeNextTransition excludes the final note, which has no following transition.
// Run: node scripts/voice-trajectory-research.mjs [--strict]
// Synthetic fixtures and expected arrivals are declared below. Each expected
// arrival is the end of the known synthetic slide, not the transition start.
// --strict increases stable-history window from 4 to 9 hops; this is a
// counterfactual test, not a production parameter recommendation.
const STRICT = process.argv.includes("--strict");
const SR = 12000,
  SRC = 48000,
  WIN = 384,
  HOP = 60;
// Causal 41-tap windowed-sinc anti-alias filter; output timestamps include its 20-sample delay.
const taps = Array.from({ length: 41 }, (_, i) => {
  const n = i - 20,
    fc = 5000 / SRC;
  return (
    (n === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * n) / (Math.PI * n)) *
    (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / 40))
  );
});
const norm = taps.reduce((a, b) => a + b, 0);
function decimate(src) {
  const out = new Float32Array(Math.floor(src.length / 4));
  for (let j = 0; j < out.length; j++) {
    let y = 0;
    for (let k = 0; k < taps.length; k++) {
      const ix = j * 4 - k;
      if (ix >= 0) y += src[ix] * taps[k];
    }
    out[j] = y / norm;
  }
  return out;
}
function yin(buf) {
  let mean = 0;
  for (let i = 0; i < WIN; i++) mean += buf[i];
  mean /= WIN;
  let rms = 0;
  for (let i = 0; i < WIN; i++) rms += (buf[i] - mean) ** 2;
  rms = Math.sqrt(rms / WIN);
  if (rms < 0.0004) return null;
  const minLag = 9,
    maxLag = 145,
    half = WIN - maxLag,
    diff = new Float64Array(maxLag + 1);
  let sum = 0;
  for (let t = 1; t <= maxLag; t++) {
    let d = 0;
    for (let j = 0; j < half; j++) {
      let x = buf[WIN - 1 - j] - buf[WIN - 1 - j - t];
      d += x * x;
    }
    diff[t] = d;
    sum += d;
    diff[t] = sum > 0 ? (d * t) / sum : 1;
  }
  let lag = -1;
  for (let t = minLag; t < maxLag - 1; t++) {
    if (diff[t] < 0.13 && diff[t] <= diff[t - 1] && diff[t] < diff[t + 1]) {
      lag = t;
      break;
    }
  }
  if (lag < 0) return null;
  const a = diff[lag - 1],
    b = diff[lag],
    c = diff[lag + 1],
    den = a - 2 * b + c;
  let x =
    lag +
    (Math.abs(den) > 1e-9
      ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den))
      : 0);
  const f = SR / x;
  return { midi: 69 + 12 * Math.log2(f / 440), quality: 1 - b, rms };
}
function follow(src) {
  let pcm = decimate(src),
    held = null,
    candidate = null,
    dwell = 0,
    outs = [],
    unvoiced = 0,
    hist = [];
  for (let end = WIN; end <= pcm.length; end += HOP) {
    let t = end / SR,
      x = yin(pcm.subarray(end - WIN, end));
    if (!x) {
      unvoiced++;
      hist = [];
      candidate = null;
      dwell = 0;
      if (unvoiced >= 24) held = null;
      continue;
    }
    unvoiced = 0;
    let p = x.midi,
      nearest = Math.round(p);
    if (nearest < 41 || nearest > 90) {
      candidate = null;
      dwell = 0;
      hist = [];
      continue;
    }
    hist.push(p);
    if (hist.length > 16) hist.shift();

    if (held !== null && Math.abs(p - held) < 0.75) {
      candidate = null;
      dwell = 0;
      continue;
    }
    const historyHops = STRICT ? 9 : 4;
    const recent = hist.slice(-historyHops),
      spread =
        recent.length === historyHops
          ? Math.max(...recent) - Math.min(...recent)
          : Infinity;
    if (Math.abs(p - nearest) > 0.12 || spread > 0.12) {
      candidate = null;
      dwell = 0;
      continue;
    }
    if (candidate !== nearest) {
      candidate = nearest;
      dwell = 1;
    } else dwell++;
    if (dwell >= 8) {
      held = nearest;
      candidate = null;
      dwell = 0;
      hist = [];
      outs.push({ note: nearest, t, p: +p.toFixed(3) });
    }
  }
  return outs;
}
function make({
  notes = [60, 62, 64, 65],
  start = 0.25,
  step = 0.18,
  slide = 0.025,
  vibrato = 0,
  vibHz = 5.5,
  shape = "wind",
  duration = 1.5,
  noise = 0,
  scoop = 0,
  fade = true,
  amplitude = 0.012,
}) {
  const a = new Float32Array(Math.floor(SRC * duration));
  let phase = 0,
    seed = 397;
  for (let i = 0; i < a.length; i++) {
    const t = i / SRC,
      elapsed = t - start;
    if (elapsed < 0) continue;
    const idx = Math.min(notes.length - 1, Math.floor(elapsed / step)),
      into = elapsed - idx * step,
      prev = idx ? notes[idx - 1] : notes[0] - scoop,
      frac = slide > 0 ? Math.min(1, into / slide) : 1,
      target = notes[idx],
      pitch =
        prev +
        (target - prev) * frac +
        vibrato * Math.sin(2 * Math.PI * vibHz * elapsed);
    phase += (2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12)) / SRC;
    let y = 0;
    let h =
      shape === "reed"
        ? [1, 0.8, 0.45, 0.22]
        : shape === "string"
          ? [1, 0.55, 0.38, 0.25, 0.16]
          : shape === "hollow"
            ? [1, 0, 0.35, 0, 0.18]
            : [1, 0.3, 0.12];
    for (let k = 0; k < h.length; k++) y += h[k] * Math.sin((k + 1) * phase);
    const env = fade
      ? Math.min(1, elapsed / 0.02, Math.max(0, (duration - t) / 0.04))
      : 1;
    seed = (seed * 16807) % 2147483647;
    a[i] = amplitude * env * y + noise * (seed / 1073741823.5 - 1);
  }
  return a;
}
function makeNoise(type) {
  let a = new Float32Array(SRC * 2),
    seed = 92731;
  for (let i = 0; i < a.length; i++) {
    seed = (seed * 16807) % 2147483647;
    if (type === "noise") a[i] = 0.008 * (seed / 1073741823.5 - 1);
    if (type === "click" && i % 16000 < 80)
      a[i] = 0.06 * Math.exp(-(i % 16000) / 16) * (seed / 1073741823.5 - 1);
  }
  return a;
}
const fixtures = [
  {
    id: "wind-legato",
    args: {
      shape: "wind",
      notes: [60, 62, 64, 65, 67],
      step: 0.16,
      slide: 0.02,
    },
    expected: [60, 62, 64, 65, 67],
  },
  {
    id: "reed-alternation",
    args: {
      shape: "reed",
      notes: [67, 69, 67, 69, 67, 69],
      step: 0.14,
      slide: 0.025,
    },
    expected: [67, 69, 67, 69, 67, 69],
  },
  {
    id: "string-legato",
    args: {
      shape: "string",
      notes: [57, 59, 60, 62, 64],
      step: 0.18,
      slide: 0.04,
    },
    expected: [57, 59, 60, 62, 64],
  },
  {
    id: "vibrato60",
    args: { shape: "wind", notes: [69], vibrato: 0.6, duration: 2 },
    expected: [69],
  },
  {
    id: "vibrato90",
    args: { shape: "reed", notes: [69], vibrato: 0.9, duration: 2 },
    expected: [69],
  },
  {
    id: "scoop",
    args: { shape: "string", notes: [69], scoop: 3, slide: 0.1, duration: 1 },
    expected: [69],
  },
  {
    id: "glide-long",
    args: {
      shape: "string",
      notes: [60, 67],
      step: 0.25,
      slide: 0.7,
      duration: 1.8,
    },
    expected: [60, 67],
  },
  {
    id: "glide-very-slow",
    args: {
      shape: "string",
      notes: [60, 67],
      step: 0.25,
      slide: 2.0,
      duration: 3.4,
    },
    expected: [60, 67],
  },
  {
    id: "held-c4",
    args: { shape: "hollow", notes: [60], duration: 1.5 },
    expected: [60],
  },
  {
    id: "backing-poly-unsupported",
    signal: (() => {
      const x = make({ notes: [60], duration: 1.5 });
      const y = make({ shape: "reed", notes: [67], duration: 1.5 });
      for (let i = 0; i < x.length; i++) x[i] += y[i];
      return x;
    })(),
    expected: [],
  },
  {
    id: "fresh-160-legato",
    args: {
      shape: "hollow",
      notes: [52, 54, 56, 57, 59, 61, 63, 64, 63, 61, 59, 57, 56, 54, 52, 51],
      step: 0.09375,
      slide: 0.012,
      duration: 2.15,
      noise: 0.0005,
    },
    expected: [52, 54, 56, 57, 59, 61, 63, 64, 63, 61, 59, 57, 56, 54, 52, 51],
  },
  {
    id: "fresh-160-alt",
    args: {
      shape: "reed",
      notes: [72, 71, 72, 71, 72, 71, 72, 71, 72, 71, 72, 71, 72, 71, 72, 71],
      step: 0.09375,
      slide: 0.02,
      duration: 2.15,
      vibrato: 0.15,
    },
    expected: [72, 71, 72, 71, 72, 71, 72, 71, 72, 71, 72, 71, 72, 71, 72, 71],
  },
  {
    id: "quiet-shifted",
    args: {
      shape: "string",
      notes: [63, 65, 67, 68],
      step: 0.17,
      slide: 0.025,
      duration: 1.3,
      amplitude: 0.004,
      noise: 0.0005,
    },
    expected: [63, 65, 67, 68],
  },
  { id: "silence", signal: new Float32Array(SRC * 2), expected: [] },
  { id: "noise", signal: makeNoise("noise"), expected: [] },
  { id: "click", signal: makeNoise("click"), expected: [] },
];
let failed = 0;
for (const fixture of fixtures) {
  const events = follow(fixture.signal ?? make(fixture.args));
  const remaining = events.slice();
  const misses = [],
    matches = [];
  for (const [index, note] of fixture.expected.entries()) {
    const params = fixture.args ?? {};
    const start = params.start ?? 0.25;
    const arrival =
      start +
      index * (params.step ?? 0.18) +
      (index
        ? (params.slide ?? 0.025)
        : params.scoop
          ? (params.slide ?? 0.025)
          : 0);
    const found = remaining.findIndex(
      (event) =>
        event.note === note &&
        event.t >= arrival - 0.025 &&
        event.t < arrival + 0.15,
    );
    if (found < 0) misses.push({ note, arrival });
    else {
      const event = remaining.splice(found, 1)[0];
      const emittedSample = Math.round(event.t * SRC);
      const arrivalSample = Math.round(arrival * SRC);
      const delaySamples = emittedSample - arrivalSample;
      const nextTransitionSample =
        index + 1 < fixture.expected.length
          ? Math.round((start + (index + 1) * (params.step ?? 0.18)) * SRC)
          : null;
      matches.push({
        note,
        arrivalSample,
        emittedSample,
        delaySamples,
        beforeNextTransition:
          nextTransitionSample === null
            ? null
            : emittedSample < nextTransitionSample,
      });
    }
  }
  if (misses.length || remaining.length) failed++;
  console.log(
    JSON.stringify({
      id: fixture.id,
      matched: matches.length,
      miss: misses.length,
      extra: remaining.length,
      within93_75ms: matches.filter((x) => x.delaySamples <= 4500).length,
      beforeNextTransition: matches.filter(
        (x) => x.beforeNextTransition === true,
      ).length,
      matches,
      misses,
      events,
    }),
  );
}
console.log(
  JSON.stringify({
    mode: STRICT ? "strict" : "probeDefault",
    fixtures: fixtures.length,
    fixturesWithErrors: failed,
    matchWindowMs: [-25, 150],
    matchWindowUpperBoundExclusive: true,
    timeSampleRate: SRC,
    deadlineMs: 93.75,
    warning:
      "RESEARCH ONLY: synthetic 48k PCM, not deployed, no app routing or iOS gate; polyphony is unsupported. Arrival-relative metric includes causal resampling delay, not scheduling or hardware latency.",
  }),
);
