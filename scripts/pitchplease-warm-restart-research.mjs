
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { unpackModel } from "../ios/Jazzify/Resources/pitchplease/engine/models.js";
import { parseWeights,createResampler } from "../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js";
import * as api from "../ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js";
const SR=48000,N=108000;
const resource=fileURLToPath(new URL("../ios/Jazzify/Resources/pitchplease/",import.meta.url));
const mb=readFileSync(resource+"models/piano.bin"),model=unpackModel(mb.buffer.slice(mb.byteOffset,mb.byteOffset+mb.byteLength),"piano");
const wasm=new WebAssembly.Module(readFileSync(resource+"engine/incport.wasm"));
const html=readFileSync(resource+"pitchplease-voice.html","utf8");
const matched=html.match(/<script type="module">([\s\S]*?)<\/script>/);
if(!matched)throw Error("HTML script missing");
const raw=matched[1], stripped=raw.replace(/import\s*\{[\s\S]*?\}\s*from\s*'[^']+';\s*/g,"");
if(stripped.includes("import "))throw Error("unexpected import");
const bind={loadModel:async()=>model,resolveKernel:async()=>({wasm,impl:{parseWeights,createResampler}}),...api};
const names=Object.keys(bind).join(",");
async function createPage(primed=false) {
 const state={events:[],now:0,held:-120,until:0,socket:null};
 class FakeSocket {
  static OPEN=1; readyState=1;
  constructor(){state.socket=this}
  send(_){} close(){this.readyState=3}
 }
 const window={webkit:{messageHandlers:{pitch:{postMessage(p){
  if(p.kind==="on"||p.kind==="off"){
   if(!Number.isInteger(p.midi))throw Error("HTML emitted missing/noninteger MIDI");
   const normal=p.kind!=="on"||state.held>=-35.6||(Number.isFinite(p.verifiedAttackDb)&&p.verifiedAttackDb<=0&&p.verifiedAttackDb>=(p.clearAttack?-62.6:-51.6));
   state.events.push({...p,deliveryMs:state.now,normal});
  }
 }}}}};
 const localBind={...bind,createEnhancedPitchPleaseDetector:(...args)=>{
  const instance=api.createEnhancedPitchPleaseDetector(...args);
  if(primed)for(let i=0;i<9;i++)instance.push(new Float32Array(480)); // discard frames; no tracker/silence mutation
  return instance;
 }};
 const context=vm.createContext({window,location:{search:"?wsPort=1&token=test"},URLSearchParams,WebSocket:FakeSocket,Float32Array,__bindings:localBind,console});
 await vm.runInContext("(async()=>{const {"+names+"}=__bindings;\n"+stripped+"\n})()",context);
 if(!state.socket?.onmessage)throw Error("real HTML did not open fake socket");
 state.socket.onmessage({data:"ok"});
 state.feed=(audio,clock,meter=audio)=>{
  state.now=clock;
  for(let i=0;i<meter.length;i+=240){const chunk=meter.subarray(i,i+240);if(!chunk.length)continue;let p=0;for(const v of chunk)p+=v*v;const rms=Math.sqrt(p/chunk.length),db=rms>1e-12?20*Math.log10(rms):-120,now=clock-(meter.length-i-chunk.length)/48;if(db>state.held||now>=state.until){state.held=db;state.until=now+180}}
  const exact=Float32Array.from(audio);state.socket.onmessage({data:exact.buffer});
 };
 return state;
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



function hasStrictHit(events,expected,arrival,deadline){
 for(const e of events)if((e.kind==="on"||e.kind==="off")&&!Number.isInteger(e.midi))throw Error("HTML emitted missing/noninteger MIDI");
 return events.some(e=>e.kind==="on"&&e.midi===expected&&e.normal&&e.deliveryMs>=arrival&&e.deliveryMs<deadline);
}
assert.equal(hasStrictHit([{kind:"on",midi:60,normal:true,deliveryMs:100}],60,100,120),true);
assert.equal(hasStrictHit([{kind:"on",midi:61,normal:true,deliveryMs:100}],60,100,120),false);
assert.equal(hasStrictHit([{kind:"on",midi:60,normal:true,deliveryMs:120}],60,100,120),false);
assert.equal(hasStrictHit([{kind:"on",midi:60,normal:false,deliveryMs:100}],60,100,120),false);
assert.throws(()=>hasStrictHit([{kind:"on",normal:true,deliveryMs:100}],60,100,120),/MIDI/);


function qualifiesQuietBoundary(samples){
 if(!(samples instanceof Float32Array)||samples.length<1920)return false;
 for(let i=0;i<1920;i+=480){let sum=0;for(let j=i;j<i+480;j++){const v=samples[j];if(!Number.isFinite(v))return false;sum+=v*v}if(!(sum/480<6.31e-9))return false}
 return true;
}
assert.equal(qualifiesQuietBoundary(new Float32Array(1920).fill(.000079)),true);
assert.equal(qualifiesQuietBoundary(new Float32Array(1920).fill(.000080)),false);
const badBoundary=new Float32Array(1920).fill(.000079);badBoundary[1919]=NaN;
assert.equal(qualifiesQuietBoundary(badBoundary),false);
const crossed=new Float32Array(1920).fill(.000079);crossed.fill(.000080,1440);
assert.equal(qualifiesQuietBoundary(crossed),false);
function conditionalEvents(warm,fresh,quiet){
 // Bypass at first non-silence or any raw new-epoch on in first 40ms.
 const early=warm.filter(e=>e.deliveryMs<=40),qualified=quiet&&!early.some(e=>e.kind==="on");
 // Early raw off has no new-epoch accepted on to balance; suppress and audit.
 return {qualified,events:qualified?[...early.filter(e=>e.kind!=="off"),...fresh.filter(e=>e.deliveryMs>=40)]:warm,earlyOffs:qualified?early.filter(e=>e.kind==="off"):[]};
}

const SCALE=.05;
const priorIds=["nsynth-guitar_acoustic_002-060-025","nsynth-flute_acoustic_004-072-025","legato"];
const priorClips=priorIds.map(id=>{const v=clips.find(c=>c.id===id);if(!v)throw Error("fixture "+id);return v});
const otherLow=clips.find(c=>c.id==="nsynth-guitar_acoustic_002-060-025"),otherHigh=clips.find(c=>c.id==="nsynth-guitar_acoustic_003-072-100"),passage=clips.find(c=>c.id==="legato");
const actualPrefix=clip("legato-actual-prefix",0,0,1065,notes);
const slice=(c,gain)=>Float32Array.from(c.out.subarray(38400,Math.min(c.out.length,38400+62400)),x=>x*gain);
const noInput=new Float32Array(48000);
const sleepPrefix=(pcm,ms)=>{const z=new Float32Array(Math.round(ms*48)+pcm.length);z.set(pcm,Math.round(ms*48));return z};
function play(page,samples,tail=new Float32Array(0),isWarm=false){
 const combined=new Float32Array(tail.length+samples.length);combined.set(tail);combined.set(samples,tail.length);
 page.held=-120;page.until=0;page.events=[];
 for(let i=0;i+480<=combined.length;i+=480){
  const b=combined.subarray(i,i+480),meter=(i===0&&tail.length)?b.subarray(tail.length):b;
  // At most one pending 240 from old epoch; elapsed time counts new audio only.
  page.feed(b,(i+480-tail.length)/48,meter);
 }
 return page.events;
}
const freshCache=new Map(),primedCache=new Map();
async function freshRun(key,pcm,pre,primed=false){
 const cache=primed?primedCache:freshCache,id=key+":"+pre;if(cache.has(id))return cache.get(id);
 const p=await createPage(primed),events=play(p,sleepPrefix(pcm,pre));cache.set(id,events);return events;
}
for(const prior of priorClips)for(const delay of [0,100])for(const pre of [0,20,40])for(const carry of [0,1]){
 const other=prior.labels[0].note===60?otherHigh:otherLow;
 const scenarios=[["same-strong",prior,.05],["same",prior,.02],["same-quiet",prior,.01],["different",other,.02],["passage",passage,.02],["actual-prefix",actualPrefix,.02],["silence",null,0]];
 for(const [kind,next,gain] of scenarios){
  const p=await createPage(),old=slice(prior,SCALE);
  let pos=0,firstOn=null,stopAt=null;
  while(pos+480<=old.length){
    p.feed(old.subarray(pos,pos+480),(pos+480)/48);pos+=480;
    if(firstOn===null){const on=p.events.find(e=>e.kind==="on");if(on){firstOn=on.deliveryMs;stopAt=firstOn+delay}}
    if(stopAt!==null&&pos/48>=stopAt)break;
  }
  if(firstOn===null){console.log(JSON.stringify({prior:prior.id,delay,pre,carry,kind,unavailable:"prior produced no raw on"}));continue}
  const priorEvents=p.events.slice(),half=(carry&&pos+240<=old.length)?old.subarray(pos,pos+240):new Float32Array(0);
  const pcm=next?slice(next,gain):noInput;
  const fresh=await freshRun((next?.id??"silence")+":"+gain,pcm,pre);
  const prime=await freshRun((next?.id??"silence")+":"+gain,pcm,pre,true);
  const newSamples=sleepPrefix(pcm,pre);
  const warm=play(p,newSamples,half,true);
  const replayPrior=await createPage();
  for(let i=0;i<pos;i+=480)replayPrior.feed(old.subarray(i,i+480),(i+480)/48);
  const warmNoCarry=play(replayPrior,newSamples,new Float32Array(0),true);
  const quiet=qualifiesQuietBoundary(newSamples),decision=conditionalEvents(warmNoCarry,fresh,quiet),qualified=decision.qualified,guarded=decision.events;
  const expected=next?.labels[0]?.note??null;
  const arrival=next?pre+(next.labels[0].arrivalMs-800):null;
  const nextArrival=next?.labels[1]?pre+(next.labels[1].arrivalMs-800):Infinity;
  const nextLabels=next?next.labels.map(l=>({...l,arrivalMs:pre+l.arrivalMs-800,nextMs:l.nextMs===null?null:pre+l.nextMs-800})):[];
  const captureEndMs=newSamples.length/48;
  const deadline=arrival===null?null:Math.min(arrival+93.75,nextArrival);
  const hit=ev=>hasStrictHit(ev,expected,arrival,deadline);
  console.log(JSON.stringify({prior:prior.id,delay,pre,carry:half.length,kind,gain,priorFirstOnMs:firstOn,priorEvents,duplicateScenario:kind==="passage"&&prior.id==="legato",expected,arrival,nextLabels,captureEndMs,deadline: Number.isFinite(deadline)?deadline:null,freshHit:next?hit(fresh):null,primedHit:next?hit(prime):null,warmHit:next?hit(warm):null,quiet,qualified,guardedHit:next?hit(guarded):null,warmNoCarryHit:next?hit(warmNoCarry):null,earlyOffsSuppressed:decision.earlyOffs,guarded,warmNoCarry,fresh,prime,warm}));
 }
}

/* Independent no-player controls: real Jazzify background at fixed positions,
   synthetic leakage and deterministic low noise; no audio file is uploaded. */
function backingMono(name,offsetMs){
 const b=readFileSync(SAMPLE_DIR+"/"+name+".f32"),start=offsetMs*48,n=Math.min(48000,Math.floor(b.length/8)-start);
 if(n<48000)throw Error("backing too short "+name+" "+offsetMs);
 return Float32Array.from({length:n},(_,i)=>(b.readFloatLE((i+start)*8)+b.readFloatLE((i+start)*8+4))*.005);
}
let seed=81421;const ambient=new Float32Array(48000);
for(let i=0;i<ambient.length;i++){seed=seed*16807%2147483647;ambient[i]=.00008*(seed/1073741823.5-1)}
const sustain=Float32Array.from({length:48000},(_,i)=>.001*Math.cos(2*Math.PI*440*i/SR)+ambient[i]);
const np=[["silence",new Float32Array(48000)],["noise",ambient],["sustained-440",sustain]];
for(const name of ["drums","dm7g7"])for(const off of [500,3500]){
 const signal=backingMono(name,off);for(let i=0;i<signal.length;i++)signal[i]+=ambient[i];
 np.push([name+"-"+off,signal]);
}
for(const [id,pcm] of np){
 const cold=await freshRun("control-"+id,pcm,0), prime=await freshRun("control-"+id,pcm,0,true);
 console.log(JSON.stringify({control:id,warning:id==="sustained-440"?"not no-player, tone physically present":"no-player",cold,prime}));
}

for(const name of ["drums","dm7g7"]){
 const clean=backingMono(name,500), clipped=Float32Array.from(clean,x=>Math.max(-.00008,Math.min(.00008,x)));
 np.push([name+"-clipped",clipped]);
}
for(const [name,amp] of [["below-threshold",.000079],["above-threshold",.000080]]){
 np.push([name,Float32Array.from({length:48000},(_,i)=>i%2?amp:-amp)]);
}
for(const db of [-90,-84,-82.1,-81.9,-75,-65]){const amplitude=Math.sqrt(2*10**(db/10));np.push(["sine-"+db+"dBFS",Float32Array.from({length:48000},(_,i)=>amplitude*Math.sin(2*Math.PI*1000*i/SR))])}
for(let block=0;block<4;block++){const p=new Float32Array(48000);for(let i=block*480;i<p.length;i++)p[i]=.01*Math.sin(2*Math.PI*440*i/SR);np.push(["tone-begins-block-"+(block+1),p])}
const boundaryCross=new Float32Array(48000).fill(.000079);boundaryCross.fill(.000080,1440,1920);np.push(["fourth-chunk-above",boundaryCross]);
for(const prior of [priorClips[0],priorClips[2]])for(const carry of [0,1])for(const [control,pcm] of np){
 const p=await createPage(),old=slice(prior,SCALE);let pos=0,on=null;
 while(pos+480<=old.length){p.feed(old.subarray(pos,pos+480),(pos+480)/48);pos+=480;if(p.events.some(e=>e.kind==="on")){on=true;break}}
 if(!on){console.log(JSON.stringify({boundaryControl:control,prior:prior.id,unavailable:"prior no on"}));continue}
 const tail=(carry&&pos+240<=old.length)?old.subarray(pos,pos+240):new Float32Array(0);
 const before=p.events.slice(),warm=play(p,pcm,tail,true),fresh=await freshRun("boundary-control-"+control,pcm,0);
 const replayPrior=await createPage();for(let i=0;i<pos;i+=480)replayPrior.feed(old.subarray(i,i+480),(i+480)/48);
 const warmNoCarry=play(replayPrior,pcm,new Float32Array(0),true),quiet=qualifiesQuietBoundary(pcm),decision=conditionalEvents(warmNoCarry,fresh,quiet);
 console.log(JSON.stringify({boundaryControl:control,prior:prior.id,carry:tail.length,quiet,qualified:decision.qualified,earlyOffsSuppressed:decision.earlyOffs,priorEvents:before,warm,warmNoCarry,fresh,guarded:decision.events}));
}
