// Research-only replay: master model; NO app routing, no real iPhone/room.
// CC BY 4.0 guitar: Petrogianni et al., https://doi.org/10.5281/zenodo.10075352
// Freeze #1151 thresholds before examining results. Artificial transfers are
// sensitivity tests, not measured room impulse responses or device claims.
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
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
const WINLEN=1920, HANN=Float64Array.from({length:WINLEN},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(WINLEN-1)));
const HSUM=HANN.reduce((a,b)=>a+b,0);
function projection(samples,end,note) {
 const begin=end-WINLEN;
 if(begin<0 || end>samples.length) return null;
 const omega=2*Math.PI*noteFrequency(note)/SR, c=Math.cos(omega),s=Math.sin(omega);
 let re=0,im=0,energy=0,co=1,si=0;
 for(let i=0;i<WINLEN;i++){
   const v=samples[begin+i],w=HANN[i]; if(!Number.isFinite(v))return null;
   re+=w*v*co; im-=w*v*si; energy+=w*v*v;
   const nc=co*c-si*s; si=si*c+co*s; co=nc;
 }
 energy/=HSUM;
 const power=2*(re*re+im*im)/(HSUM*HSUM);
 if(!(energy>1e-14))return null;
 return {p:10*Math.log10(Math.max(1e-30,power)),c:10*Math.log10(Math.max(1e-30,power/energy)),power,energy,re,im};
}
function phaseCents(now,prev,note) {
 if(!now || !prev) return null;
 const f=noteFrequency(note);
 const d=Math.atan2(now.im*prev.re-now.re*prev.im, now.re*prev.re+now.im*prev.im)-2*Math.PI*f*.01;
 const observed=f+Math.atan2(Math.sin(d),Math.cos(d))/(2*Math.PI*.01);
 if(!Number.isFinite(observed)||observed<=0)return null;
 return 1200*Math.log2(observed/f);
}
if(process.argv.includes("--self-test")) {
 function tone(freq){return Float32Array.from({length:2880},(_,i)=>.1*Math.cos(2*Math.PI*freq*i/SR))}
 function check(freq,note,expected) {
  const x=tone(freq), cents=phaseCents(projection(x,2880,note),projection(x,2400,note),note);
  assert.equal(cents!==null && Math.abs(cents)<=35,expected,JSON.stringify({freq,note,cents}));
 }
 for(const cents of [-45,-30,0,30,45])check(440*2**(cents/1200),69,Math.abs(cents)<=30);
 check(120,47,false);check(120,50,false);
 assert.equal(phaseCents(projection(new Float32Array(2880),2880,69),projection(new Float32Array(2880),2400,69),69),null);
 console.log(JSON.stringify({phaseSelfTest:"pass",tests:8}));process.exit(0);
}
function spectralExclusion(mic,reference,note,emit) {
 if(!reference)return {eligible:false,why:"no-reference"};
 const end=Math.floor(emit*SR+1e-6), micNow=projection(mic,end,note), micPrev=projection(mic,end-480,note);
 if(!micNow||!micPrev)return {eligible:false,why:"unpopulated-mic"};
 if(micNow.p < -66 || micPrev.p < -66 || micNow.c < -14 || micPrev.c < -14)
   return {eligible:false,why:"mic-evidence",micNow,micPrev};
 let maxRef=-Infinity,maxRef250=-Infinity;
 for(let channelIndex=0;channelIndex<reference.length;channelIndex++)for(const offset of [0,480])for(let lag=0;lag<=12000;lag+=240){
   const channel=reference[channelIndex],windowEnd=end-offset-lag;
   const value=projection(channel,windowEnd,note);
   if(!value && channelIndex===3 && windowEnd>=WINLEN && windowEnd<=channel.length){
     let energy=0,finite=true; for(let j=windowEnd-WINLEN;j<windowEnd;j++){const v=channel[j];if(!Number.isFinite(v)){finite=false;break}energy+=v*v*HANN[j-(windowEnd-WINLEN)]}
     if(finite && energy/HSUM<=1e-14) continue;
   }
   if(!value){ if(lag<=4800)return {eligible:false,why:"unpopulated-reference",micNow,micPrev}; maxRef250=Infinity; continue; }
   if(lag<=4800) maxRef=Math.max(maxRef,value.c);
   maxRef250=Math.max(maxRef250,value.c);
 }
 const phase=phaseCents(micNow,micPrev,note), eligible250=Math.min(micNow.c,micPrev.c)>=maxRef250+12;
 return {eligible: Math.min(micNow.c,micPrev.c)>=maxRef+12,
    eligible250,eligiblePhase:eligible250&&phase!==null&&Math.abs(phase)<=35,phaseCents:phase,
    why:"evaluated",micNow,micPrev,maxRef,maxRef250};
}


/* RESEARCH ONLY, frozen Astra specification: only currently rejected
   onsets for which one fundamental window falls below -66dB. */
function harmonicEvidence(mic,reference,note,emit) {
 const fail=why=>({eligible:false,why});
 if(!Array.isArray(reference)||reference.length!==4||reference.some(ch=>!(ch instanceof Float32Array)))return fail("invalid-reference-channels");
 if(!(mic instanceof Float32Array) || !Number.isFinite(emit) || emit<=0 || mic.length<Math.floor(emit*SR+1e-6) || reference.some(ch=>ch.length<Math.floor(emit*SR+1e-6)))return fail("reference-or-mic-too-short");
 const fundamental=noteFrequency(note);
 if(!(fundamental>=50 && fundamental*4<SR/2))return fail("frequency-outside-safe-resolution");
 const end=Math.floor(emit*SR+1e-6), windows=[end,end-480];
 const pairs=[];
 for(let h=1;h<=4;h++){
   const fractionalNote=note+12*Math.log2(h);
   const curr=projection(mic,windows[0],fractionalNote),prev=projection(mic,windows[1],fractionalNote);
   const cents=phaseCents(curr,prev,fractionalNote);
   pairs.push({h,note:fractionalNote,curr,prev,cents});
 }
 const first=pairs[0];
 if(!first.curr||!first.prev||first.cents===null)return fail("fundamental-unknown");
 if(first.curr.p>=-66 && first.prev.p>=-66)return fail("not-weak-fundamental");
 if(Math.abs(first.cents)>35)return fail("fundamental-phase");
 const picked=[first,...pairs.slice(1).filter(x=>x.curr&&x.prev&&x.cents!==null&&Math.abs(x.cents)<=35&&Math.abs(x.cents-first.cents)<=20)];
 if(picked.length<2)return fail("insufficient-phase-harmonics");
 const pows=windows.map((_,w)=>picked.reduce((sum,x)=>sum+(w===0?x.curr.power:x.prev.power),0));
 if(pows.some(p=>!Number.isFinite(p)||p<=0))return fail("invalid-power");
 if(picked[0].curr.power/pows[0]<.1||picked[0].prev.power/pows[1]<.1)return fail("fundamental-share");
 if(!picked.slice(1).some(x=>x.curr.power/pows[0]>=.1&&x.prev.power/pows[1]>=.1))return fail("harmonic-share");
 const micSumDb=pows.map(p=>10*Math.log10(p));
 const micConc=pows.map((p,w)=>10*Math.log10(p/(w===0?first.curr.energy:first.prev.energy)));
 if(micSumDb.some(p=>p< -66)||micConc.some(c=>c< -14))return fail("combined-mic-floor");
 let maxRefFund=-Infinity,maxRefGroup=-Infinity;
 for(let ci=0;ci<reference.length;ci++)for(const offset of [0,480])for(let lag=0;lag<=12000;lag+=240){
   const channel=reference[ci],we=end-offset-lag;
   if(we<WINLEN||we>channel.length)return fail("reference-history-missing");
   let energy=0;for(let j=we-WINLEN;j<we;j++){const v=channel[j];if(!Number.isFinite(v))return fail("reference-nonfinite");energy+=v*v*HANN[j-(we-WINLEN)]}
   energy/=HSUM;
   if(energy<=1e-14){if(ci===3)continue;return fail("reference-silent")}
   const ps=picked.map(x=>projection(channel,we,x.note));
   if(ps.some(x=>!x))return fail("reference-projection");
   const sum=ps.reduce((a,x)=>a+x.power,0);
   maxRefFund=Math.max(maxRefFund,ps[0].c);
   maxRefGroup=Math.max(maxRefGroup,10*Math.log10(Math.max(1e-30,sum/energy)));
 }
 const micFund=Math.min(first.curr.c,first.prev.c),micGroup=Math.min(...micConc);
 return {eligible:micFund>=maxRefFund+12&&micGroup>=maxRefGroup+12,
  why:"evaluated",frequency:fundamental,fundamentalCents:first.cents,
  harmonicCents:picked.slice(1).map(x=>[x.h,x.cents]),micSumDb,micConc,micFund,maxRefFund,maxRefGroup};
}


if(process.argv.includes("--harmonic-self-test")) {
 const tone=(f,amplitude)=>Float32Array.from({length:N},(_,i)=>amplitude*Math.cos(2*Math.PI*f*i/SR));
 const add=(...waves)=>Float32Array.from({length:N},(_,i)=>waves.reduce((v,w)=>v+w[i],0));
 const zero=new Float32Array(N), unrelated=tone(263,.002);
 const refs1=[unrelated,unrelated,unrelated,zero];
 const amp=Math.sqrt(2*10**(-6.9));
 const valid=add(tone(440,amp),tone(880,amp),tone(1320,amp));
 const positive=harmonicEvidence(valid,refs1,69,1);
 assert.equal(positive.eligible,true,JSON.stringify(positive));
 assert.equal(harmonicEvidence(valid,null,69,1).eligible,false);
 assert.equal(harmonicEvidence(valid,[],69,1).eligible,false);
 assert.equal(harmonicEvidence(valid,[unrelated],69,1).eligible,false);
 assert.equal(harmonicEvidence(valid,[unrelated,unrelated,null,zero],69,1).eligible,false);
 assert.equal(harmonicEvidence(valid,[unrelated,unrelated,unrelated,new Float32Array(100)],69,1).eligible,false);
 const nanRef=Float32Array.from(unrelated); nanRef[40000]=NaN;
 assert.equal(harmonicEvidence(valid,[unrelated,unrelated,nanRef,zero],69,1).eligible,false);
 const same=[valid,valid,valid,zero];
 assert.equal(harmonicEvidence(valid,same,69,1).eligible,false);
 const inverse=Float32Array.from(valid,x=>-x);
 assert.equal(harmonicEvidence(valid,[valid,inverse,zero,valid],69,1).eligible,false);
 assert.equal(harmonicEvidence(tone(120,.001),refs1,47,1).eligible,false);
 const offTune=add(tone(440,amp),tone(910,amp));
 assert.equal(harmonicEvidence(offTune,refs1,69,1).eligible,false);
 console.log(JSON.stringify({harmonicSelfTest:"pass",tests:11}));process.exit(0);
}

function detect(pcm, reference=null, includePrefix=false) {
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
    until = 0, activeNoteCount=0, consecutiveSilentSamples=0;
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
    // Match pitchplease-voice.html: skip extended silence only if no active JS notes.
    if(activeNoteCount>0) consecutiveSilentSamples=0;
    else {
      let sum=0; for(const v of block)sum+=v*v;
      consecutiveSilentSamples = sum/Math.max(1,block.length)<6.31e-9 ? consecutiveSilentSamples+block.length : 0;
      if(consecutiveSilentSamples>19200) continue;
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
          activeNoteCount++;
          const probe=!normal ? spectralExclusion(pcm,reference,note,(i+block.length)/SR) : {eligible:false,why:"already-accepted"};
          const harmonic=!normal ? harmonicEvidence(pcm,reference,note,(i+block.length)/SR) : {eligible:false,why:"already-accepted"};
          if (includePrefix || (i+block.length)/48 >= PREFIX * 1000)
            events.push({
              note, modelMs:frame.t*1000, deliveryMs:(i+block.length)/48, modelEmitMs:frame.emit*1000,
              normal, rescue:probe.eligible, rescue250:probe.eligible250, rescuePhase:probe.eligiblePhase, probe, rescueHarmonic:harmonic.eligible, harmonic
            });
        },
        () => { activeNoteCount=Math.max(0,activeNoteCount-1) },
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
        e.deliveryMs >= label.arrivalMs &&
        e.deliveryMs < Math.min(label.arrivalMs + 93.75, label.nextMs ?? Infinity),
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

const SAMPLE_DIR=process.env.REPLAY_DIR;
if(!SAMPLE_DIR) throw Error("set REPLAY_DIR");
const guitarFiles=[
 ["legato.wav","e7907af91399e4265ea1152c5891376558ba0ef5a77782f88a91709fac04a0dd"],
 ["slide.wav","6077bff8da83267966dce1143d289b0cf632ef7c42808cee8798dc016cd26ce4"],
 ["vibrato.wav","4d2e0e36d2b4eae102e3ce100ae0754be2f3cd44ac5367356f6d0bf847fd345f"]
];
function source(name,sha){
 const b=readFileSync(SAMPLE_DIR+"/"+name);
 if(createHash("sha256").update(b).digest("hex")!==sha)throw Error("bad source "+name);
 if(b.toString("ascii",0,4)!=="RIFF"||b.toString("ascii",8,12)!=="WAVE")throw Error("bad WAV");
 let fmt,data; for(let i=12;i+8<=b.length;){const n=b.readUInt32LE(i+4),p=i+8,k=b.toString("ascii",i,i+4);if(p+n>b.length)throw Error("trunc");if(k==="fmt ")fmt=b.subarray(p,p+n);if(k==="data")data=b.subarray(p,p+n);i=p+n+(n&1)}
 if(!fmt||!data||fmt.readUInt16LE(0)!==1||fmt.readUInt16LE(2)!==2||fmt.readUInt32LE(4)!==48000||fmt.readUInt16LE(14)!==16)throw Error("bad format");
 const x=new Float32Array(data.length/4);for(let i=0;i<x.length;i++)x[i]=(data.readInt16LE(i*4)+data.readInt16LE(i*4+2))/65536;
 return x;
}
const sources=guitarFiles.map(([n,h])=>source(n,h));
function clip(id,key,startMs,endMs,notes,rate=1){
 const src=sources[key], out=new Float32Array(N), start=Math.round(startMs*48), end=Math.round(endMs*48), offset=Math.round(.8*SR);
 for(let i=0;i<Math.ceil((end-start)/rate)&&i+offset<N;i++){let p=start+i*rate,j=Math.floor(p),f=p-j;out[i+offset]=(src[j]??0)*(1-f)+(src[j+1]??0)*f}
 const labels=notes.map(([note,ms],idx)=>({id:id+"-"+idx,note,arrivalMs:800+(ms-startMs)/rate,nextMs:idx+1<notes.length?800+(notes[idx+1][1]-startMs)/rate:null}));
 return {id,out,labels};
}
const notes=[[72,495],[71,610],[69,700],[67,785],[66,870],[64,965]];
const clips=[
 clip("legato",0,430,1065,notes),
 clip("legato-transposed-up3",0,430,1065,notes.map(([n,t])=>[n+3,t]),2**(3/12)),
 clip("slide-up",1,7100,8080,[[66,7125],[75,7580]]),
 clip("slide-down",1,15300,16300,[[75,15370],[66,15830]]),
 clip("vibrato",2,0,980,[[64,120]])
];
// Edited repeated-note control: concatenate the same real first-note recording,
// not an actual separately played repeated passage. No cross-fade.
const repeat={id:"edited-repeat",out:new Float32Array(N),labels:[]};
for(let k=0;k<6;k++){const start=Math.round((.8+k*.09375)*SR);for(let j=0;j<Math.round(.09375*SR);j++)repeat.out[start+j]=sources[0][Math.round(.485*SR)+j]??0;repeat.labels.push({id:"edited-repeat-"+k,note:72,arrivalMs:810+k*93.75,nextMs:k<5?810+(k+1)*93.75:null})}
clips.push(repeat);

/* Preselected NSynth held-out source groups: isolated notes only, not
   natural phrases, legato or repeated attacks. CC BY 4.0. */
const nsynthCases=[
  {
    "id": "guitar_acoustic_002-060-025",
    "family": "guitar",
    "note": 60,
    "sha256": "0471dc71b190f9ec75d3dc397679015bbd863dcb91836757ff0f549a21dc8878"
  },
  {
    "id": "guitar_acoustic_003-072-100",
    "family": "guitar",
    "note": 72,
    "sha256": "d65f7ec91080f0b3cb54bdecc0f7e2aefbb0f34c2c8cd8b73a4857637e254aa6"
  },
  {
    "id": "flute_acoustic_003-060-025",
    "family": "flute",
    "note": 60,
    "sha256": "4692b10ff1f8c154f5c2de5b1c002d434cb819d59053bb51abb2d9145d44f3cd"
  },
  {
    "id": "flute_acoustic_004-072-025",
    "family": "flute",
    "note": 72,
    "sha256": "2a28fe6c1cf4e1755032671f326247c8218900637a627f56bbf6d56343fb0e1d"
  },
  {
    "id": "brass_acoustic_002-060-025",
    "family": "brass",
    "note": 60,
    "sha256": "f2c018ab763fc4bef7117ce1bc2db5deaa6d0c4503469c49a68de7e97242848a"
  },
  {
    "id": "brass_acoustic_003-072-025",
    "family": "brass",
    "note": 72,
    "sha256": "fc4d1da8f31a844a7948ed2b0ca35650c72457bf6e7e9ea687d6f2997c6ca415"
  }
];
function nsynthClip(c){
 const raw=readFileSync(SAMPLE_DIR+"/"+c.id+".f32");
 if(raw.length < SR*4)throw Error("NSynth decoded sample too short: "+c.id);
 const input=Float32Array.from({length:raw.length/4},(_,i)=>raw.readFloatLE(i*4));
 let energies=[];for(let i=0;i+240<=input.length;i+=240){let p=0;for(let j=i;j<i+240;j++)p+=input[j]*input[j];energies.push(p/240)}
 const threshold=Math.max(1e-6,Math.max(...energies)*1e-4);
 let ix=energies.findIndex((v,i)=>v>threshold && energies[i+1]>threshold);
 if(ix<0)throw Error("no onset proxy "+c.id);
 const onset=ix*240, first=Math.max(0,onset-960), out=new Float32Array(N), offset=Math.round(.8*SR), len=Math.min(38400,input.length-first,N-offset);
 out.set(input.subarray(first,first+len),offset);
 const arrivalMs=800+(onset-first)/48;
 return {id:"nsynth-"+c.id,out,labels:[{id:"nsynth-"+c.id+"-0",note:c.note,arrivalMs,nextMs:null}],onsetProxyMs:arrivalMs};
}
for(const c of nsynthCases)clips.push(nsynthClip(c));

function readRaw(name){
 const b=readFileSync(SAMPLE_DIR+"/"+name); if(b.length < (N+24000)*8)throw Error("backing too short "+name);
 const L=new Float32Array(N),R=new Float32Array(N),off=Math.round(Number(process.env.BACKING_OFFSET_MS??500)*48);
 if(b.length < (N+off)*8)throw Error("backing too short for offset "+name);
 for(let i=0;i<N;i++){L[i]=b.readFloatLE((i+off)*8)*.02;R[i]=b.readFloatLE((i+off)*8+4)*.02}
 return [L,R];
}
const backs=[["drums",readRaw("drums.f32")],["dm7-g7",readRaw("dm7g7.f32")],["defense-phrase-cue",readRaw("defense.f32")],["survival-phrases",readRaw("survival.f32")]];
function refs(L,R){
 const mid=Float32Array.from(L,(v,i)=>(v+R[i])*.5),side=Float32Array.from(L,(v,i)=>(v-R[i])*.5);
 return [L,R,mid,side];
}
function trackPath(L,R,path){
 const y=new Float32Array(N);
 for(let i=0;i<N;i++){
   const l=(j)=>j>=0?L[j]:0,r=(j)=>j>=0?R[j]:0;
   let v;
   if(path==="nominal")v=.4*l(i-384)+.22*r(i-576)+.08*l(i-1200);
   else if(path==="asymmetric")v=.12*l(i-144)+.47*r(i-816)-.11*r(i-1440);
   else v=.33*l(i-384)+.27*r(i-720)+.07*l(i-1776);
   y[i]=v;
 }
 if(path==="colored"){let lx=0,ly=0;for(let i=0;i<N;i++){let v=.96*(ly+y[i]-lx);lx=y[i];ly=v;y[i]=v}}
 return y;
}
let seed=81421;const noise=new Float32Array(N);for(let i=0;i<N;i++){seed=seed*16807%2147483647;noise[i]=.00008*(seed/1073741823.5-1)}
const combine=(leak,player,gain)=>Float32Array.from(noise,(n,i)=>n+(leak?.[i]??0)+(player?.[i]??0)*gain);
const upgrade=ev=>ev.map(e=>({...e,normal:e.normal||e.rescue}));
const upgrade250=ev=>ev.map(e=>({...e,normal:e.normal||e.rescue250}));
const upgradePhase=ev=>ev.map(e=>({...e,normal:e.normal||e.rescuePhase}));
const upgradeHarmonic=ev=>ev.map(e=>({...e,normal:e.normal||e.rescueHarmonic}));
function compact(events,labels){return score(events,labels,true)}
// Independent true player-only oracle; labels remain evaluation-only.
const oracles=new Map();
for(const clip of clips)for(const gain of [.02,.01]){
 const pcm=combine(null,clip.out,gain),ev=detect(pcm,null);
 oracles.set(clip.id+":"+gain,{gated:compact(ev,clip.labels),raw:score(ev,clip.labels,false),events:ev});
}
for(const [name,[L,R]] of backs)for(const path of ["nominal","asymmetric","colored"]){
 const ref=refs(L,R),leak=trackPath(L,R,path),bg=detect(combine(leak,null,0),ref,true);
 for(const clip of clips)for(const gain of [.02,.01]){
  const ev=detect(combine(leak,clip.out,gain),ref,true),baseline=compact(ev,clip.labels),trial=compact(upgrade(ev),clip.labels);
  const bgBase=compact(bg,[]),bgTrial=compact(upgrade(bg),[]),bgTrial250=compact(upgrade250(bg),[]);
  const collisions=compact(bg,clip.labels),rawCollisions=score(bg,clip.labels,false);
  console.log(JSON.stringify({asset:name,path,clip:clip.id,gain,oracle:oracles.get(clip.id+":"+gain),baseline,trial,raw:score(ev,clip.labels,false),rawEvents:ev,mixedPrefix:ev.filter(e=>e.deliveryMs<800),
   rescued:ev.filter(e=>e.rescue),trial250:compact(upgrade250(ev),clip.labels),phaseTrial:compact(upgradePhase(ev),clip.labels),harmonicTrial:compact(upgradeHarmonic(ev),clip.labels),bgBase:bgBase.unmatched,bgTrial:bgTrial.unmatched,bgTrial250:bgTrial250.unmatched,bgPhase:compact(upgradePhase(bg),[]).unmatched,bgHarmonic:compact(upgradeHarmonic(bg),[]).unmatched,
   backingCollisionIDs:collisions.matches.map(m=>m.id),backingRawCollisionIDs:rawCollisions.matches.map(m=>m.id)}));
 }
}
// Identical recorded wave in backing and player: explicitly source-confounded.
const target=clips[0],same=Float32Array.from(target.out,x=>x*.02),sameRef=refs(same,same);
const sameLeak=trackPath(same,same,"nominal");
for(const mode of ["background-only","mixed"]){
 const ev=detect(combine(sameLeak,mode==="mixed"?target.out:null,.02),sameRef);
 console.log(JSON.stringify({control:"same-recorded-wave",mode,baseline:compact(ev,target.labels),trial:compact(upgrade(ev),target.labels),harmonicTrial:compact(upgradeHarmonic(ev),target.labels),rescued:ev.filter(e=>e.rescue),harmonic:ev.filter(e=>e.rescueHarmonic)}))
}

const g=clips.find(x=>x.id==="nsynth-guitar_acoustic_002-060-025");
const f=clips.find(x=>x.id==="nsynth-flute_acoustic_003-060-025");
const refWave=Float32Array.from(f.out,x=>x*.02),stereo=refs(refWave,refWave),samePitchLeak=trackPath(refWave,refWave,"nominal");
for(const mode of ["independent-samepitch-background","independent-samepitch-mixed"]){
 const ev=detect(combine(samePitchLeak,mode.endsWith("mixed")?g.out:null,.02),stereo,true);
 console.log(JSON.stringify({control:mode,source:"flute C4 backing / guitar C4 player",baseline:compact(ev,g.labels),trial:compact(upgradeHarmonic(ev),g.labels),events:ev}));
}
