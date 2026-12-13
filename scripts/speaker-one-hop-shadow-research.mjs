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
import * as realApi from "../ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js";
import * as api from "./speaker-shadow-instrumented-detector.mjs";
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
      0 * (state / 1073741823.5 - 1);
  }
  return out;
}
function renderTarget(kind, step = 0.16, overrideNotes = null) {
  const out = new Float32Array(N),
    labels = [];
  let phase = 0;
  const notes =
    overrideNotes ?? (kind === "same-pitch" ? [59, 64, 53, 62, 51, 56] : [72, 74, 76, 77, 79, 77]);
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
function detect(pcm, impl=api) {
  const d = impl.createEnhancedPitchPleaseDetector(parsed, {
      wasmModule,
      createResampler,
      initialSensitivity: 3,
    }),
    tr = impl.createPolyOnsetTracker(),
    { thresholds, config } = impl.scalePolyOnsetForSensitivity(3),
    lev = new Float32Array(128),
    events = [];
  let held = -120, until = 0, pending=null; const accepted=new Set(), shadowAccepted=new Set();
  for (let i = 0; i < pcm.length; i += 480) {
    const block = pcm.subarray(i, i + 480);
    // iOS collects 240 samples / 5ms per gate meter update, then the
    // socket batches two updates for one 480-sample / 10ms JS push.
    for (let off=0; off<block.length; off+=240) {
      const half=block.subarray(off,off+240), now=(i+off+half.length)/48;
      let p=0; for(const sample of half) p+=sample*sample;
      const rms=Math.sqrt(p/half.length), db=rms>1e-12?20*Math.log10(rms):-120;
      if(db>held || now>=until) {held=db; until=now+180;}
    }
    for (const frame of d.push(block)) {
      impl.fillLevelsFromPitchPleaseProbs(lev, frame.probs);
      const prior=pending; pending=null; let frameOn=new Set(), frameOff=new Set();
      impl.stepPolyOnsetTracker(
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
          frameOn.add(note);
          if(normal) {accepted.add(note);shadowAccepted.add(note);}
          else if(!accepted.has(note)&&!shadowAccepted.has(note))
             pending={note, previousEmit:frame.emit, rejectReason: Number.isFinite(detail)?"attack-below-floor":"no-matching-attack"};
          if (frame.emit * 1000 >= PREFIX * 1000)
            events.push({note,modelMs:frame.t*1000,deliveryMs:frame.emit*1000,normal,shadow:false});
        },
        (note) => {frameOff.add(note);accepted.delete(note);shadowAccepted.delete(note);if(pending?.note===note)pending=null;},
        0,
        frame,
      );
      // Shadow only: previous rejected on, exactly adjacent model frame.
      if(prior && tr.emitted[prior.note]===1 && !frameOff.has(prior.note) &&
         frameOn.size===0 && !tr.emitted.some((v,n)=>v===1 && n!==prior.note) && !accepted.has(prior.note) && !shadowAccepted.has(prior.note) &&
         frame.attackMidi===prior.note && frame.dominantMidi===prior.note &&
         frame.clearAttackMidi===prior.note && !frame.repeatBlocked &&
         Number.isFinite(frame.currentHopDb) && frame.currentHopDb<=0 && frame.currentHopDb>=-62.6 &&
         lev[prior.note]>=0.9 &&
         [...lev].filter(x=>x>=0.75).length===1 &&
         [...lev].filter(x=>x>=thresholds.on).length===1) {
          shadowAccepted.add(prior.note);
          if(frame.emit*1000>=PREFIX*1000) events.push({
            note:prior.note,modelMs:frame.t*1000,deliveryMs:frame.emit*1000,
            normal:true,shadow:true,priorReject:prior.rejectReason,
            previousDeliveryMs:prior.previousEmit*1000,currentHopDb:frame.currentHopDb,peakDbThreeHop:frame.peakDb
          });
      }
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


/* Shadow only, exact one-frame opportunity following a gated rejected note.
 Fixed note gain and independent noise; no bridge or runtime changes. */
const fastAlt=renderTarget("fast-alt",.09375,[65,66,69,68,71,73]);
const fastRepeat=renderTarget("fast-repeat",.09375,[74,74,74,76,76,74]);
const kinds=[["fast",fast],["fast-alt",fastAlt],["fast-repeat",fastRepeat],["slide",slide],["same-pitch",same]];
const paths=[["none",null],["nominal",{}],["weak",{gain:.2,reflection:.03,delay:720}],["strong",{gain:.7,reflection:.2,delay:120}]];
const room=new Float32Array(N);let rnd=81421;for(let i=0;i<N;i++){rnd=(rnd*16807)%2147483647;room[i]=.00008*(rnd/1073741823.5-1)}
function withRoom(pcm){return Float32Array.from(pcm,(v,i)=>v+room[i])}

// Non-player controls distinguish baseline output from shadow additions.
const impulse=Float32Array.from(room); for(let t=9600;t<N;t+=7200)impulse[t]+=.03;
const sustain=new Float32Array(N), vibrato=new Float32Array(N);
for(let i=0;i<N;i++){
 let t=i/SR, env=Math.min(1,t/.01);
 sustain[i]=room[i]+.002*env*Math.sin(2*Math.PI*440*t);
 const phase=2*Math.PI*440*t + (440*0.04/5)*(1-Math.cos(2*Math.PI*5*t));
 vibrato[i]=room[i]+.002*env*Math.sin(phase);
}
for(const [id,pcm] of [["noise",room],["click",impulse],["sustain",sustain],["vibrato",vibrato]]){
 const e=detect(pcm);console.log(JSON.stringify({control:id,base:e.filter(x=>x.normal&&!x.shadow),shadow:e.filter(x=>x.shadow)}));
}
// Instrumentation changes data collection only. Assert event-level baseline parity.
for(const pcm of [fast.out,fastAlt.out,fastRepeat.out,slide.out,mixture(ref,zero),mixture(ref,fast.out),room,impulse,vibrato]) {
 const strip=e=>e.filter(x=>!x.shadow).map(x=>[x.note,x.modelMs,x.deliveryMs,x.normal]);
 if(JSON.stringify(strip(detect(pcm)))!==JSON.stringify(strip(detect(pcm,realApi))))
   throw Error("instrumented detector changed baseline outputs");
}
console.log(JSON.stringify({parity:"baseline events match master on nine PCM controls"}));
for(const [path,params] of paths) {
 const back=detect(withRoom(params?mixture(ref,zero,params):zero));
 for(const gain of [1,.5,.35])for(const [kind,tgt] of kinds) {
   const player=Float32Array.from(tgt.out,x=>x*gain);
   const ev=detect(withRoom(params?mixture(ref,player,params):player));
   const base=score(ev.filter(e=>!e.shadow),tgt.labels,true);
   const test=score(ev,tgt.labels,true);
   const backBase=score(back.filter(e=>!e.shadow),[],true);
   const backingShadow=back.filter(e=>e.shadow);
   const collisions=score(back,tgt.labels,true);
   console.log(JSON.stringify({path,kind,gain,base,test,backingBase:backBase.unmatched,
     backingShadow,backingCollisionIDs:collisions.matches.map(m=>m.id),
     warnings:"shadow; counts do not establish source; audio delivery not CPU time"}));
 }
}