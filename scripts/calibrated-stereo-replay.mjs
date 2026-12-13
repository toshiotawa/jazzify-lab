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
 return {p:10*Math.log10(Math.max(1e-30,power)),c:10*Math.log10(Math.max(1e-30,power/energy)),re,im};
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
          if (includePrefix || (i+block.length)/48 >= PREFIX * 1000)
            events.push({
              note, modelMs:frame.t*1000, deliveryMs:(i+block.length)/48, modelEmitMs:frame.emit*1000,
              normal, rescue:probe.eligible, rescue250:probe.eligible250, rescuePhase:probe.eligiblePhase, probe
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
   rescued:ev.filter(e=>e.rescue),trial250:compact(upgrade250(ev),clip.labels),phaseTrial:compact(upgradePhase(ev),clip.labels),bgBase:bgBase.unmatched,bgTrial:bgTrial.unmatched,bgTrial250:bgTrial250.unmatched,bgPhase:compact(upgradePhase(bg),[]).unmatched,
   backingCollisionIDs:collisions.matches.map(m=>m.id),backingRawCollisionIDs:rawCollisions.matches.map(m=>m.id)}));
 }
}
// Identical recorded wave in backing and player: explicitly source-confounded.
const target=clips[0],same=Float32Array.from(target.out,x=>x*.02),sameRef=refs(same,same);
const sameLeak=trackPath(same,same,"nominal");
for(const mode of ["background-only","mixed"]){
 const ev=detect(combine(sameLeak,mode==="mixed"?target.out:null,.02),sameRef);
 console.log(JSON.stringify({control:"same-recorded-wave",mode,baseline:compact(ev,target.labels),trial:compact(upgrade(ev),target.labels),rescued:ev.filter(e=>e.rescue)}))
}
