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
function replay(pcm,mode) {
 const d=api.createEnhancedPitchPleaseDetector(parsed,{wasmModule,createResampler,initialSensitivity:3});
 const tr=api.createPolyOnsetTracker(),{thresholds,config}=api.scalePolyOnsetForSensitivity(3), lev=new Float32Array(128), events=[], sha=createHash("sha256");
 let at=0,first=true,held=-120,until=0,active=0,silent=0,skipped=0,frames=0,packets=0;
 while(at<pcm.length){
  const len=(mode==="all240" || (first&&mode==="shifted"))?240:480; first=false;
  const block=pcm.subarray(at,Math.min(pcm.length,at+len));let blockEnd=at+block.length; packets++;
  for(let j=0;j<block.length;j+=240){
   const half=block.subarray(j,j+240), now=(at+j+half.length)/48;let p=0;for(const v of half)p+=v*v;
   const rms=Math.sqrt(p/half.length),db=rms>1e-12?20*Math.log10(rms):-120;if(db>held||now>=until){held=db;until=now+180}
  }
  if(active>0)silent=0;else{let p=0;for(const v of block)p+=v*v;silent=(p/Math.max(1,block.length)<6.31e-9)?silent+block.length:0}
  if(silent>19200){skipped+=block.length;at=blockEnd;continue}
  for(const f of d.push(block)){
    frames++; api.fillLevelsFromPitchPleaseProbs(lev,f.probs);
    sha.update(JSON.stringify([f.t,f.peakDb,f.attackMidi,f.repeatMidi,f.dominantMidi,f.clearAttackMidi,f.repeatBlocked]));
    sha.update(Buffer.from(f.probs.buffer,f.probs.byteOffset,f.probs.byteLength));
    api.stepPolyOnsetTracker(tr,lev,thresholds,config,(note,detail,clear)=>{
     active++;const normal=held>=-35.6||(Number.isFinite(detail)&&detail<=0&&detail >= (clear?-62.6:-51.6));
     events.push({kind:"on",note,detail:detail??null,clear:!!clear,normal,deliveryMs:blockEnd/48,modelMs:f.t*1000});
    },note=>{active=Math.max(0,active-1);events.push({kind:"off",note,deliveryMs:blockEnd/48,modelMs:f.t*1000})},0,f);
  }
  at=blockEnd;
 }
 return {events,sha:sha.digest("hex"),frames,packets,skipped};
}
function evaluate(pcm,labels) {
 const a=replay(pcm,"baseline"),b=replay(pcm,"shifted"),c=replay(pcm,"all240");
 const signature=ev=>ev.map(e=>e.kind+":"+e.note);
 const pairable=JSON.stringify(signature(a.events))===JSON.stringify(signature(b.events));
 const paired=pairable?a.events.map((e,i)=>({kind:e.kind,note:e.note,a:e.deliveryMs,b:b.events[i].deliveryMs,delta:b.events[i].deliveryMs-e.deliveryMs,normalA:e.normal??null,normalB:b.events[i].normal??null})):[];
 const evA=a.events.filter(e=>e.kind==="on"),evB=b.events.filter(e=>e.kind==="on");
 return {modelExact:a.sha===b.sha,signatureExact:pairable,frames:[a.frames,b.frames],packets:[a.packets,b.packets,c.packets],skipped:[a.skipped,b.skipped],paired, all240ModelExact:a.sha===c.sha, all240Events:c.events, all240:score(c.events.filter(e=>e.kind==="on"),labels,true),
  baseline:score(evA,labels,true),shifted:score(evB,labels,true),
  rawBaseline:score(evA,labels,false),rawShifted:score(evB,labels,false),eventsA:a.events,eventsB:b.events};
}
for(const [asset,[L,R]] of backs.filter(([n])=>n==="dm7-g7"||n==="defense-phrase-cue"))for(const path of ["nominal","asymmetric"]){
 const leak=trackPath(L,R,path),background=evaluate(combine(leak,null,0),[]);
 for(const clip of clips)for(const gain of [.02,.01]){
  const pcm=combine(leak,clip.out,gain),v=evaluate(pcm,clip.labels);
  console.log(JSON.stringify({asset,path,clip:clip.id,gain,...v,background}));
 }
}
for(const clip of clips)for(const gain of [.02,.01]){
 const v=evaluate(combine(null,clip.out,gain),clip.labels);
 console.log(JSON.stringify({asset:"player-only",path:"none",clip:clip.id,gain,...v}));
}
