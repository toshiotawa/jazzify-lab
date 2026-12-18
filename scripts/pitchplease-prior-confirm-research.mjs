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
import * as telemetryApi from "./prior-confirm-instrumented.mjs";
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

/* Shadow only. No candidate MIDI, tracker state, timing or threshold changes. */
const hopSec=256/22050, validNoteOrAbsent=(v,m)=>Number.isInteger(v)&&(v===-1||v===m);
function allowsAdjacent(p,q) {
 if(!p||!q||!p.valid||!q.valid||p.midi!==q.midi)return false;
 if(!Number.isFinite(p.t)||!Number.isFinite(q.t)||Math.abs(q.t-p.t-hopSec)>1e-8)return false;
 if(!Number.isFinite(p.currentHopDb)||p.currentHopDb>0||!Number.isFinite(q.currentHopDb)||q.currentHopDb>0)return false;
 const db=Math.min(p.currentHopDb,q.currentHopDb);
 return db>=-62.6;
}
assert.equal(allowsAdjacent({valid:true,midi:60,t:1,currentHopDb:-60},{valid:true,midi:60,t:1+hopSec,currentHopDb:-61}),true);
assert.equal(allowsAdjacent({valid:true,midi:60,t:1,currentHopDb:-64},{valid:true,midi:60,t:1+hopSec,currentHopDb:-61}),false);
assert.equal(allowsAdjacent({valid:true,midi:60,t:1,currentHopDb:-60},{valid:true,midi:61,t:1+hopSec,currentHopDb:-61}),false);
assert.equal(allowsAdjacent({valid:true,midi:60,t:1,currentHopDb:-60},{valid:true,midi:60,t:1+2*hopSec,currentHopDb:-61}),false);
assert.equal(allowsAdjacent({valid:true,midi:60,t:1,currentHopDb:NaN},{valid:true,midi:60,t:1+hopSec,currentHopDb:-61}),false);
assert.equal(allowsAdjacent({valid:true,midi:60,t:1,currentHopDb:-60},{valid:false,midi:60,t:1+hopSec,currentHopDb:-61}),false);
assert.equal(allowsAdjacent(null,{valid:true,midi:60,t:1+hopSec,currentHopDb:-61}),false);
assert.equal(allowsAdjacent({valid:true,midi:60,t:1,currentHopDb:1},{valid:true,midi:60,t:1+hopSec,currentHopDb:-61}),false);
assert.equal(allowsAdjacent({valid:true,midi:60,t:NaN,currentHopDb:-60},{valid:true,midi:60,t:1+hopSec,currentHopDb:-61}),false);
assert.equal(allowsAdjacent({valid:true,midi:60,currentHopDb:-60},{valid:true,midi:60,t:1+hopSec,currentHopDb:-61}),false);
function replay(pcm,engine,enableShadow,drop) {
 const d=engine.createEnhancedPitchPleaseDetector(parsed,{wasmModule,createResampler,initialSensitivity:3});
 const tr=engine.createPolyOnsetTracker(),{thresholds,config}=engine.scalePolyOnsetForSensitivity(3);
 const levels=new Float32Array(128),events=[],hash=createHash("sha256");let prev=null,held=-120,until=0,active=0,silent=0,frameCount=0;
 for(let i=0;i<pcm.length;i+=480){
   const block=pcm.subarray(i,i+480),end=i+block.length;
   for(let j=0;j<block.length;j+=240){const x=block.subarray(j,j+240),now=(i+j+x.length)/48;let p=0;for(const v of x)p+=v*v;const rms=Math.sqrt(p/x.length),db=rms>1e-12?20*Math.log10(rms):-120;if(db>held||now>=until){held=db;until=now+180}}
   if(drop && i===46080){prev=null;continue} // explicit 10ms loss, known only to harness
   if(active>0)silent=0;else{let sum=0;for(const v of block)sum+=v*v;silent=sum/Math.max(1,block.length)<6.31e-9?silent+block.length:0}
   if(silent>19200){prev=null;continue}
   for(const f of d.push(block)){
    frameCount++;
    hash.update(JSON.stringify([f.t,f.emit,f.peakDb,f.attackMidi,f.repeatMidi,f.dominantMidi,f.clearAttackMidi,f.repeatBlocked]));
    hash.update(Buffer.from(f.probs.buffer,f.probs.byteOffset,f.probs.byteLength));
    engine.fillLevelsFromPitchPleaseProbs(levels,f.probs);
    const candidates=[];for(let n=21;n<=108;n++)if(levels[n]>=thresholds.on)candidates.push(n);
    const beforeConfirm=Int32Array.from(tr.confirmFrames),beforeEmitted=Int32Array.from(tr.emitted),beforeTail=Int32Array.from(tr.releaseTail);
    const emitted=[],off=[],sequence=[];
    engine.stepPolyOnsetTracker(tr,levels,thresholds,config,(midi,detail,clear)=>{
      active++;const normal=held>=-35.6||(Number.isFinite(detail)&&detail<=0&&detail>=(clear?-62.6:-51.6));
      const event={kind:"on",note:midi,deliveryMs:end/48,modelMs:f.t*1000,normal,shadow:false,detail:detail??null,clear:!!clear}; emitted.push(event);sequence.push(event);
    },midi=>{active=Math.max(0,active-1);off.push(midi);sequence.push({kind:"off",note:midi,deliveryMs:end/48,modelMs:f.t*1000})},0,f);
    if(enableShadow&&prev&&emitted.length===1){
      const e=emitted[0],m=e.note,curValid=beforeConfirm[m]===1&&beforeEmitted[m]!==1&&
        candidates.length===1&&candidates[0]===m&&f.dominantMidi===m&&levels[m]>=.9&&levels[m]>=prev.level&&
        validNoteOrAbsent(f.attackMidi,m)&&validNoteOrAbsent(f.clearAttackMidi,m)&&validNoteOrAbsent(f.repeatMidi,m)&&
        f.repeatBlocked===false&&!off.includes(m)&&Number.isFinite(f.currentHopDb)&&f.currentHopDb<=0;
      const cur={valid:curValid,midi:m,t:f.t,currentHopDb:f.currentHopDb};
      if(!e.normal && allowsAdjacent(prev,cur)) {e.shadow=true;e.previousHopDb=prev.currentHopDb;e.currentHopDb=f.currentHopDb}
    }
    events.push(...sequence);
    prev=null;
    if(enableShadow&&candidates.length===1){
      const m=candidates[0],level=levels[m];
      const valid=beforeConfirm[m]===0&&beforeEmitted[m]!==1&&tr.confirmFrames[m]===1&&tr.emitted[m]!==1&&
        tr.harmonicCandidate[m]===0&&beforeTail[m]===0&&tr.releaseTail[m]===0&&
        emitted.length===0&&!off.includes(m)&&level>=.80&&level<config.strongLevel&&
        f.attackMidi===m&&f.clearAttackMidi===m&&f.dominantMidi===m&&validNoteOrAbsent(f.repeatMidi,m)&&f.repeatBlocked===false&&
        Number.isFinite(f.currentHopDb)&&f.currentHopDb<=0;
      if(valid)prev={valid:true,midi:m,t:f.t,currentHopDb:f.currentHopDb,level};
    }
   }
 }
 return {events,hash:hash.digest("hex"),frameCount};
}
const upgraded=e=>e.map(x=>({...x,normal:x.normal||x.shadow}));
function audit(pcm,labels,drop){
 const original=replay(pcm,api,false,drop),candidate=replay(pcm,telemetryApi,true,drop);
 const strip=events=>events.map(e=>[e.kind,e.note,e.deliveryMs,e.modelMs,e.normal,e.detail??null,e.clear??null]);
 if(original.hash!==candidate.hash||JSON.stringify(strip(original.events))!==JSON.stringify(strip(candidate.events)))
  throw Error("production/instrumented raw or baseline gate parity failed");
 const ons=candidate.events.filter(e=>e.kind==="on");
 return {rawHash:original.hash,frames:original.frameCount,rawEvents:candidate.events,
  baseline:score(ons,labels,true),trial:score(upgraded(ons),labels,true),
  raw:score(ons,labels,false),shadow:ons.filter(e=>e.shadow)};
}
for(const [asset,[L,R]] of backs.filter(([n])=>n==="dm7-g7"||n==="defense-phrase-cue"))for(const path of ["nominal","asymmetric"]){
 const leak=trackPath(L,R,path);
 for(const drop of [false,true]){
  const background=audit(combine(leak,null,0),[],drop);
  for(const clip of clips)for(const gain of [.02,.01]){
    const result=audit(combine(leak,clip.out,gain),clip.labels,drop);
    console.log(JSON.stringify({asset,path,drop,clip:clip.id,gain,...result,background}));
  }
 }
}
for(const clip of clips)for(const gain of [.02,.01]){
 const result=audit(combine(null,clip.out,gain),clip.labels,false);
 console.log(JSON.stringify({asset:"player-only",path:"none",drop:false,clip:clip.id,gain,...result}));
}
