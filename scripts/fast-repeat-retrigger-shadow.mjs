// Offline master-detector shadow only. No runtime/app code is changed.
// Repeated NSynth clips are cut/spliced controls, not natural performance evidence.
// Guitar Style Dataset legato/slide/vibrato are natural controls; repeated notes were not collected.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { unpackModel } from "../ios/Jazzify/Resources/pitchplease/engine/models.js";
import { parseWeights, createResampler } from "../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js";
import * as api from "../ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js";

const SR = 48_000, BLOCK = 480, PREFIX = 0.8, DURATION = 3.0, N = SR * DURATION;
const sampleDir = process.env.RETRIGGER_SAMPLE_DIR;
const outputPath = process.env.RETRIGGER_OUTPUT ?? "retrigger-shadow.json";
if (!sampleDir) throw new Error("set RETRIGGER_SAMPLE_DIR");
const meta = JSON.parse(readFileSync(resolve(sampleDir, "sources.json"), "utf8"));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const loadPcm = item => {
  const bytes = readFileSync(resolve(sampleDir, item.pcmFile));
  if (sha(bytes) !== item.pcmSha256 || bytes.byteLength % 4) throw Error("PCM checksum/format: " + item.id);
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const values = new Float32Array(copy);
  if (!values.length || values.some(v => !Number.isFinite(v))) throw Error("nonfinite PCM: " + item.id);
  return values;
};
const audio = Object.fromEntries(meta.sources.map(item => [item.id, {item, pcm: loadPcm(item)}]));
const nsynth = meta.sources.filter(x => x.license === "NSynth CC BY 4.0").map(x => audio[x.id]);
const guitarTake = name => audio["guitar-style-" + name].pcm;

const resource = fileURLToPath(new URL("../ios/Jazzify/Resources/pitchplease/", import.meta.url));
const modelBytes = readFileSync(resolve(resource, "models/piano.bin"));
const model = unpackModel(modelBytes.buffer.slice(modelBytes.byteOffset, modelBytes.byteOffset + modelBytes.byteLength), "piano");
const parsed = parseWeights(model.manifest, model.weights);
const wasmModule = new WebAssembly.Module(readFileSync(resolve(resource, "engine/incport.wasm")));
const noteHz = midi => 440 * 2 ** ((midi - 69) / 12);
const clampDb = p => p > 0 && Number.isFinite(p) ? 10 * Math.log10(p) : -Infinity;
const dbRise = (a,b) => a > 0 && b > 0 && Number.isFinite(a) && Number.isFinite(b) ? 10*Math.log10(a/b) : -Infinity;
const HANN = Float64Array.from({length:960}, (_,i) => 0.5 - 0.5*Math.cos(2*Math.PI*i/959));
const H = HANN.reduce((a,b)=>a+b,0);

// Astra-prespecified single shadow rule: five 20ms Hann windows at -40/-30/-20/-10/0ms.
// E=Σ(w*x²)/H; Pk=2|Σ(w*x*e^-jwt)|²/H². All thresholds fixed, no sweep.
function attackEvidence(pcm, endSample, midi) {
  const f0=noteHz(midi);
  if (f0 < 100 || !Number.isFinite(f0)) return null;
  const windows=[];
  for (const backMs of [40,30,20,10,0]) {
    const end=endSample-Math.round(backMs*SR/1000), start=end-960;
    if (start<0 || end>pcm.length) return null;
    let energy=0;
    for (let i=0;i<960;i++) {
      const x=pcm[start+i];
      if (!Number.isFinite(x)) return null;
      energy += HANN[i]*x*x;
    }
    const E=energy/H;
    if (!(E>1e-14) || !Number.isFinite(E)) return null;
    const powers=[];
    for (const harmonic of [1,2,3]) {
      const omega=2*Math.PI*f0*harmonic/SR, c=Math.cos(omega), s=Math.sin(omega);
      let re=0, im=0, co=1, si=0;
      for (let i=0;i<960;i++) {
        const x=pcm[start+i]*HANN[i];
        re += x*co; im -= x*si;
        const nc=co*c-si*s; si=si*c+co*s; co=nc;
      }
      powers.push(2*(re*re+im*im)/(H*H));
    }
    const P=powers[0]+powers[1]+powers[2];
    if (!(P>0) || !Number.isFinite(P)) return null;
    windows.push({E,P,powers});
  }
  const pre=windows[0], valley=windows[1].P <= windows[2].P ? windows[1] : windows[2],
        intermediate=windows[3], post=windows[4];
  if (dbRise(pre.P,valley.P)<6 || dbRise(post.P,valley.P)<6 ||
      dbRise(intermediate.P,valley.P)<3 || clampDb(post.P/post.E)<-14) return null;
  // Shared selected partial must be >=10% of the three-partial P at both ends,
  // and f0 plus that same harmonic must each rise >=3dB from valley to post.
  if (pre.powers[0]/pre.P < .10 || post.powers[0]/post.P < .10 ||
      dbRise(post.powers[0],valley.powers[0])<3) return null;
  const sharedHarmonic=[1,2].some(h =>
    pre.powers[h]/pre.P >= .10 && post.powers[h]/post.P >= .10 &&
    dbRise(post.powers[h],valley.powers[h]) >= 3);
  if (!sharedHarmonic) return null;
  return {preDb:clampDb(pre.P), valleyDb:clampDb(valley.P), at10msDb:clampDb(intermediate.P),
          postDb:clampDb(post.P), postConcentrationDb:clampDb(post.P/post.E)};
}

function gatePass(heldDb, verifiedAttackDb, clearAttack=false) {
  const threshold=clearAttack ? -62.6 : -51.6;
  return heldDb >= -35.6 ||
    (Number.isFinite(verifiedAttackDb) && verifiedAttackDb <= 0 && verifiedAttackDb >= threshold);
}
function runMasterShadow(pcm, caseId) {
  const detector=api.createEnhancedPitchPleaseDetector(parsed,{wasmModule,createResampler,initialSensitivity:3});
  const tracker=api.createPolyOnsetTracker();
  const {thresholds,config}=api.scalePolyOnsetForSensitivity(3);
  const levels=new Float32Array(128), master=[], shadow=[];
  const lastOnMs=new Float64Array(128).fill(-Infinity);
  let held=-120, heldUntil=0, activeCount=0, silentSamples=0, serial=0, shadowDisabledUntil=0;
  for (let i=0;i<pcm.length;i+=BLOCK) {
    const block=pcm.subarray(i,Math.min(i+BLOCK,pcm.length));
    for (let off=0;off<block.length;off+=240) {
      const half=block.subarray(off,Math.min(off+240,block.length));
      const end=(i+off+half.length)/48;
      let sq=0; for(const x of half) sq+=x*x;
      const rms=Math.sqrt(sq/Math.max(1,half.length)), db=rms>1e-12?20*Math.log10(rms):-120;
      if(db>held || end>=heldUntil) {held=db;heldUntil=end+180;}
    }
    if(activeCount>0) silentSamples=0;
    else {
      let sq=0; for(const x of block) sq+=x*x;
      silentSamples=sq/Math.max(1,block.length)<6.31e-9?silentSamples+block.length:0;
      if(silentSamples>19200) { shadowDisabledUntil=Math.max(shadowDisabledUntil,i+block.length+Math.round(.060*SR)); continue; }
    }
    for(const frame of detector.push(block)) {
      api.fillLevelsFromPitchPleaseProbs(levels,frame.probs);
      const currentOn=new Set(),currentOff=new Set(), now=(i+block.length)/48;
      api.stepPolyOnsetTracker(tracker,levels,thresholds,config,
        (note,detail,clear) => {
          currentOn.add(note); lastOnMs[note]=now; activeCount++;
          master.push({id:`master:${caseId}:${++serial}`,note,deliveryMs:now,modelMs:frame.t*1000,
            normal:gatePass(held,detail,!!clear),verifiedAttackDb:detail,clearAttack:!!clear,source:"master"});
        },
        note => {currentOff.add(note);activeCount=Math.max(0,activeCount-1);},
        0,frame);
      const strong=[];
      for(let note=21;note<=108;note++)if(levels[note]>=.75)strong.push(note);
      // Shadow additions only. No detector/tracker state or scoring/gate thresholds are changed.
      for(let note=21;note<=108;note++) {
        if(i+block.length<shadowDisabledUntil) continue;
        if(tracker.emitted[note]!==1 || currentOn.has(note) || currentOff.has(note)) continue;
        if(levels[note]<Math.max(.75,thresholds.on) || strong.some(n=>n!==note) || frame.repeatBlocked) continue;
        if(now-lastOnMs[note]<70) continue;
        const evidence=attackEvidence(pcm,i+block.length,note);
        if(!evidence) continue;
        lastOnMs[note]=now;
        shadow.push({id:`shadow:${caseId}:${++serial}`,note,deliveryMs:now,modelMs:frame.t*1000,
          normal:gatePass(held,frame.peakDb),verifiedAttackDb:frame.peakDb,clearAttack:false,
          source:"shadow-retrigger",evidence});
      }
    }
  }
  return {master,shadow};
}

const PREFIX_SAMPLES=Math.round(PREFIX*SR), INTERVAL=4500, ACTIVE=4020; // 93.75ms; 83.75ms sound + 10ms edited gap.
function padded() { return new Float32Array(N); }
function addAt(dst,src,start,gain=1,count=src.length) {
  for(let i=0;i<count && start+i<dst.length && i<src.length;i++)dst[start+i]+=src[i]*gain;
}
function repeatClip(sample, count=8, gain=1) {
  const src=sample.pcm, start=Math.min(src.length, sample.item.sourceOnsetSample);
  if(src.length-start<ACTIVE)throw Error("repeat sample too short: "+sample.item.id);
  const out=padded(),labels=[];
  for(let k=0;k<count;k++) {
    const pos=PREFIX_SAMPLES+k*INTERVAL;
    addAt(out,src.subarray(start),pos,gain,ACTIVE);
    labels.push({id:`repeat-${sample.item.id}-${k}`,note:sample.item.midi,arrivalMs:pos/48,nextMs:k+1<count?(PREFIX_SAMPLES+(k+1)*INTERVAL)/48:null});
  }
  return {out,labels};
}
function sustainClip(sample,gain=1,modulate=false) {
  const out=padded(),src=sample.pcm,start=Math.min(src.length,sample.item.sourceOnsetSample);
  const length=Math.min(SR,src.length-start);
  for(let i=0;i<length && PREFIX_SAMPLES+i<N;i++) {
    const env=modulate ? (1-.9*Math.cos(2*Math.PI*i/INTERVAL))/1.9 : 1;
    out[PREFIX_SAMPLES+i]=src[start+i]*gain*env;
  }
  return {out,labels:[{id:`initial-${sample.item.id}`,note:sample.item.midi,arrivalMs:PREFIX_SAMPLES/48,nextMs:null}]};
}
function echoClip(sample,gain=1) {
  const clip=sustainClip(sample,gain,false), src=sample.pcm,start=sample.item.sourceOnsetSample;
  addAt(clip.out,src.subarray(start),PREFIX_SAMPLES+INTERVAL,.5*gain,ACTIVE);
  clip.labels=[{id:`single-real-onset-${sample.item.id}`,note:sample.item.midi,arrivalMs:PREFIX_SAMPLES/48,nextMs:null}];
  return clip;
}
function lowpass(input,gain=.5) {
  const out=new Float32Array(input.length),a=1-Math.exp(-2*Math.PI*3500/SR);let y=0;
  for(let i=0;i<input.length;i++){y+=a*(input[i]-y);out[i]=y*gain;}
  return out;
}
function guitarStyleClip(name,startMs,endMs,notes,slide=false) {
  const source=guitarTake(name), out=padded(), start=Math.round(startMs*48), end=Math.min(source.length,Math.round(endMs*48));
  const dest=PREFIX_SAMPLES, length=Math.max(0,Math.min(end-start,N-dest));
  if(length)out.set(source.subarray(start,start+length),dest);
  const labels=notes.map(([note,ms],i)=>({id:`guitar-style-${name}-${i}`,note,
    arrivalMs:PREFIX*1000+(ms-startMs),nextMs:i+1<notes.length?PREFIX*1000+(notes[i+1][1]-startMs):null}));
  return {out,labels,slide};
}
function match(events,labels,gate) {
  const remaining=events.filter(e=>!gate||e.normal).slice().sort((a,b)=>a.deliveryMs-b.deliveryMs);
  const matches=[],misses=[];
  for(const label of labels) {
    const idx=remaining.findIndex(e=>e.note===label.note && e.deliveryMs>=label.arrivalMs &&
      e.deliveryMs<Math.min(label.arrivalMs+93.75,label.nextMs??Infinity));
    if(idx<0) misses.push(label.id);
    else {const e=remaining.splice(idx,1)[0];matches.push({labelId:label.id,eventId:e.id,
      note:e.note,arrivalMs:label.arrivalMs,deliveryMs:e.deliveryMs,shadow:e.source==="shadow-retrigger",
      deadlineMs:e.deliveryMs-label.arrivalMs});}
  }
  return {matches,misses,unmatched:remaining};
}
function addCase(results, id, pcm, labels, role, tags={}) {
  const {master,shadow}=runMasterShadow(pcm,id);
  const all=[...master,...shadow].sort((a,b)=>a.deliveryMs-b.deliveryMs||(a.source==="master"?-1:1));
  const rawBase=match(master,labels,false), gatedBase=match(master,labels,true);
  const rawShadow=match(all,labels,false), gatedShadow=match(all,labels,true);
  const shadowMatched=new Set(gatedShadow.matches.filter(m=>m.shadow).map(m=>m.eventId));
  const unlabelledShadow=shadow.filter(e=>!shadowMatched.has(e.id));
  const baselineRawIds=new Set(rawBase.matches.map(m=>m.labelId));
  const baselineGatedIds=new Set(gatedBase.matches.map(m=>m.labelId));
  const labelOrder=new Map(labels.map((x,i)=>[x.id,i]));
  const incrementalRawHits=rawShadow.matches.filter(m=>!baselineRawIds.has(m.labelId) && (labelOrder.get(m.labelId)??0)>0).length;
  const incrementalGatedHits=gatedShadow.matches.filter(m=>!baselineGatedIds.has(m.labelId) && (labelOrder.get(m.labelId)??0)>0).length;
  const result={id,role,tags,labels,baseline:{raw:rawBase,gated:gatedBase},
    shadow:{raw:rawShadow,gated:gatedShadow,addedRaw:shadow.length,
      addedGate:shadow.filter(e=>e.normal).length,incrementalRawHits,incrementalGatedHits,
      unlabelledShadowIds:unlabelledShadow.map(e=>({id:e.id,note:e.note,deliveryMs:e.deliveryMs,normal:e.normal,evidence:e.evidence}))},
    allMasterEvents:master,allShadowEvents:shadow};
  results.push(result);
}
const results=[];
for(const sample of nsynth) {
  const entry=sample, repeated=repeatClip(entry,8,1);
  for(const gain of [.02,.01]) {
    const pcm=Float32Array.from(repeated.out,x=>x*gain);
    addCase(results,`synthetic-repeat:${sample.item.id}:gain-${gain}`,pcm,repeated.labels,"synthetic-spliced-player-repeat",
      {instrument:sample.item.instrument,midi:sample.item.midi,velocity:sample.item.velocity,gain,intervalMs:93.75,edited:true,license:sample.item.license});
  }
  const sustained=sustainClip(entry,.02,false);
  addCase(results,`sustain:${sample.item.id}`,Float32Array.from(sustained.out),sustained.labels,"continuous-single-note-control",
    {instrument:sample.item.instrument,synthetic:false,gain:.02});
  const trem=sustainClip(entry,.02,true);
  addCase(results,`deep-am:${sample.item.id}`,Float32Array.from(trem.out),trem.labels,"synthetic-deep-am-no-retrigger-control",
    {instrument:sample.item.instrument,modulationPeriodMs:93.75,amEnvelope:'(1-0.9*cos(2πt/93.75ms))/1.9',depth:.9,synthetic:true,gain:.02});
  const echo=echoClip(entry,.02);
  addCase(results,`single-onset-echo:${sample.item.id}`,echo.out,echo.labels,"no-player-echo-control",
    {instrument:sample.item.instrument,echoDelayMs:93.75,echoGain:.5,synthetic:true});
  const backing=repeatClip(entry,8,.02);
  addCase(results,`backing-only-repeat:${sample.item.id}`,backing.out,[],"no-player-same-pitch-accompaniment-control",
    {instrument:sample.item.instrument,synthetic:true,sourceConfoundedWithPlayerRepeat:true,intervalMs:93.75});
}
// These three repeated NSynth waveforms are reused in player cases; keep one
// source-confounded no-player control and never count it as independent replication.
const sharedBacking=repeatClip(nsynth[1],8,.02);
addCase(results,`shared-pcm-backing-only:${nsynth[1].item.id}`,sharedBacking.out,[],
  "no-player-source-confounded-pitch-matched-control",
  {instrument:nsynth[1].item.instrument,synthetic:true,sourceConfoundedWithPlayerRepeat:true,intervalMs:93.75});

const alternating=padded(), altLabels=[];
for(let k=0;k<8;k++) {
  const sample=nsynth[k%nsynth.length],start=Math.min(sample.pcm.length,sample.item.sourceOnsetSample),pos=PREFIX_SAMPLES+k*INTERVAL;
  addAt(alternating,sample.pcm.subarray(start),pos,.02,ACTIVE);
  altLabels.push({id:`instrument-switch-attack-${k}`,note:sample.item.midi,arrivalMs:pos/48,
    nextMs:k<7?(PREFIX_SAMPLES+(k+1)*INTERVAL)/48:null});
}
addCase(results,"instrument-switch-spliced-real-attacks",alternating,altLabels,"synthetic-cross-instrument-attack-control",
  {instruments:nsynth.map(x=>x.item.instrument),sameMidi:true,synthetic:true,intervalMs:93.75});
const offaxis=repeatClip(nsynth[0],8,.01);
addCase(results,"off-axis-lowpass-guitar-repeat",lowpass(offaxis.out,.5),offaxis.labels,"synthetic-off-axis-approximation",
  {instrument:nsynth[0].item.instrument,lowpassHz:3500,attenuation:.5,synthetic:true});

// Natural guitar controls, with #1153's frozen endpoint/legato labels. Unmatched slide
// pitches remain ambiguous; they are reported, never automatically called false notes.
addCase(results,"guitar-style-legato",guitarStyleClip("legato",430,1065,[[72,495],[71,610],[69,700],[67,785],[66,870],[64,965]]).out,
  guitarStyleClip("legato",430,1065,[[72,495],[71,610],[69,700],[67,785],[66,870],[64,965]]).labels,
  "natural-guitar-legato-control",{license:"CC BY 4.0",repeatLabels:"frozen #1153"});
// Exact #1153 transfer control only: the waveform starts at 800ms, 10ms before
// its 810ms attack label; six 4,500-sample cuts are adjacent, with no gap/crossfade.
function edited1153Repeat(gain) {
  const src=guitarTake("legato"), first=Math.round(485*48), out=padded(), labels=[];
  if(first+4500>src.length) throw Error("frozen #1153 legato slice unavailable");
  for(let k=0;k<6;k++) {
    const pos=Math.round(800*48)+k*4500;
    addAt(out,src.subarray(first,first+4500),pos,gain,4500);
    labels.push({id:`frozen-1153-edited-legato-g${gain}-${k}`,note:72,arrivalMs:810+93.75*k,
      nextMs:k<5?810+93.75*(k+1):null});
  }
  // Frozen independent low-level noise from #1153, generated by its fixed seed.
  let seed=81421;
  for(let i=0;i<out.length;i++) { seed=seed*16807%2147483647; out[i]+=.00008*(seed/1073741823.5-1); }
  return {out,labels};
}
for(const gain of [.02,.01]) {
  const transfer=edited1153Repeat(gain);
  addCase(results,`frozen-1153-edited-legato-transfer-g${gain}`,transfer.out,transfer.labels,
    "synthetic-spliced-transfer-control",{source:"Guitar Style Dataset v1.0.0 legato",
      sourceStartMs:485,signalStartMs:800,sliceSamples:4500,repeats:6,gapSamples:0,
      intervalMs:93.75,labelStartMs:810,gain,noisePeak:0.00008,noiseSeed:81421,
      synthetic:true,notNaturalRepeat:true});
}

const slideUp=guitarStyleClip("slide",7100,8080,[[66,7125],[75,7580]],true);
addCase(results,"guitar-style-slide-up",slideUp.out,slideUp.labels,"natural-guitar-slide-control",
  {license:"CC BY 4.0",slideCorridorMidi:[66,75],slide:true});
const slideDown=guitarStyleClip("slide",15300,16300,[[75,15370],[66,15830]],true);
addCase(results,"guitarset-slide-down",slideDown.out,slideDown.labels,"natural-guitar-slide-control",
  {license:"CC BY 4.0",slideCorridorMidi:[66,75],slide:true});
const vibrato=guitarStyleClip("vibrato",0,980,[[64,120]]);
addCase(results,"guitar-style-vibrato",vibrato.out,vibrato.labels,"natural-guitar-vibrato-control",
  {license:"CC BY 4.0",vibrato:true});

// Astra's explicit adversarial counterexample: one sustained harmonic tone with deep
// 93.75ms AM. Amplitude is normalized only to avoid clipping; projection ratios are invariant.
const amTone=padded();
for(let i=0;i<N-PREFIX_SAMPLES;i++) {
  const t=i/SR, env=(1-.9*Math.cos(2*Math.PI*i/INTERVAL))/1.9;
  amTone[PREFIX_SAMPLES+i]=.18*env*(Math.sin(2*Math.PI*440*t)+.5*Math.sin(2*Math.PI*880*t)+.2*Math.sin(2*Math.PI*1320*t));
}
addCase(results,"analytic-440-harmonics-deep-am",amTone,
  [{id:"analytic-am-initial-only",note:69,arrivalMs:PREFIX*1000,nextMs:null}],
  "synthetic-sustained-am-adversarial-control",
  {fundamentalHz:440,harmonics:[1,.5,.2],modulationPeriodMs:93.75,modulationDepth:.9,
   normalizedEnvelope:true,synthetic:true,noRepeatedAttack:true});

const summary=results.map(r=>({
  id:r.id,role:r.role,tags:r.tags,
  baselineRawHit:r.baseline.raw.matches.length,baselineGateHit:r.baseline.gated.matches.length,
  shadowRawHit:r.shadow.raw.matches.length,shadowGateHit:r.shadow.gated.matches.length,
  addedRaw:r.shadow.addedRaw,addedGate:r.shadow.addedGate,
  incrementalRawHits:r.shadow.incrementalRawHits,
  incrementalGatedHits:r.shadow.incrementalGatedHits,
  misses:r.shadow.gated.misses,
  allShadowIds:r.allShadowEvents.map(e=>({id:e.id,note:e.note,deliveryMs:e.deliveryMs,gate:e.normal,
    evidence:e.evidence,matched:r.shadow.gated.matches.some(m=>m.eventId===e.id)})),
  unmatchedMasterIds:r.shadow.gated.unmatched.filter(e=>e.source==="master").map(e=>({id:e.id,note:e.note,deliveryMs:e.deliveryMs,gate:e.normal})),
}));
const report={schemaVersion:1,offlineShadowOnly:true,model:"master PitchPlease enhanced-detector.js + master pitchplease model assets; initialSensitivity=3",
  shadow:"Astra Max fixed harmonic-projection valley/rebound rule; no runtime/gate/scoring changes",
  deadline:"one-to-one [arrival, min(arrival+93.75ms,next)); actual end of 10ms pushed block; no model-time backdating",
  candidateRules:{minActiveAgeMs:70,levelMin:".75 or current sensitivity on threshold",otherStrongKeyMax:0,
    rejectRepeatBlocked:true,windowsMs:[-40,-30,-20,-10,0],windowMs:20,
    energy:"E=Σ(w*x²)/Σw; fail closed E<=1e-14/nonfinite",
    partialPower:"Pk=2|Σ(w*x*e^-jwt)|²/H² for f0,2f0,3f0; require f0>=100Hz",
    valley:"pre and post total P >= valley+6dB; -10ms >= valley+3dB",
    concentration:"10log10((P1+P2+P3)/E)>=-14dB at post",
    partials:"f0 and same one of 2f0/3f0 each >=10% of P at pre/post, each valley-to-post >=3dB",
    gate:"existing master speaker gate unchanged; candidate verifiedAttackDb=current frame peakDb; clear=false"},
  limitations:["NSynth and frozen #1153 transfer repeat clips are artificial cuts/splices, not natural performance or device evidence.",
    "Guitar Style Dataset v1.0.0 legato/slide/vibrato are natural single-performance controls, not natural repeat examples; slide intermediate pitches remain unresolved.",
    "Synthetic AM/echo/off-axis are controls, not measured iPhone room or mic transfer.",
    "No live iPhone speaker/microphone or end-to-end route/timestamp/power test.",
    "No threshold sweep; source material and fixed prespec were chosen before model output."],
  sources:meta.sources,summary,results};
writeFileSync(outputPath,JSON.stringify(report,null,2)+"\n");
// Emit every per-case false/unmatched candidate ID in Actions logs, not only the artifact.
for(const r of results) console.log(JSON.stringify({caseId:r.id,role:r.role,
  baselineRawMatches:r.baseline.raw.matches,baselineGatedMatches:r.baseline.gated.matches,
  shadowRawMatches:r.shadow.raw.matches,shadowGatedMatches:r.shadow.gated.matches,
  incrementalRawHits:r.shadow.incrementalRawHits,incrementalGatedHits:r.shadow.incrementalGatedHits,
  allShadowIds:r.allShadowEvents.map(e=>({id:e.id,note:e.note,deliveryMs:e.deliveryMs,gate:e.normal,
    matchedRaw:r.shadow.raw.matches.some(m=>m.eventId===e.id),matchedGate:r.shadow.gated.matches.some(m=>m.eventId===e.id),
    evidence:e.evidence}))}));
console.log(JSON.stringify({outputPath,caseCount:results.length,
  totals:summary.reduce((a,x)=>({baselineGate:a.baselineGate+x.baselineGateHit,shadowGate:a.shadowGate+x.shadowGateHit,
    addedRaw:a.addedRaw+x.addedRaw,addedGate:a.addedGate+x.addedGate}),{baselineGate:0,shadowGate:0,addedRaw:0,addedGate:0}),
  noPlayerFalseIds:summary.filter(x=>x.role.startsWith("no-player")).map(x=>({id:x.id,ids:x.allShadowIds.filter(y=>y.gate)}))},null,2));
