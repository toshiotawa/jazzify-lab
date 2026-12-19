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
 rescueSelfTest(); console.log(JSON.stringify({phaseSelfTest:"pass",tests:8,rescueControls:"pass"}));process.exit(0);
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
  const active = new Map();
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
          if (includePrefix || (i+block.length)/48 >= PREFIX * 1000) {
            const item={
              note, modelMs:frame.t*1000, deliveryMs:(i+block.length)/48, modelEmitMs:frame.emit*1000,
              normal, detail, clear, rescue:probe.eligible, rescue250:probe.eligible250, rescuePhase:probe.eligiblePhase, probe, offMs:Infinity
            }; events.push(item); active.set(note,item); }
        },
        (note) => { activeNoteCount=Math.max(0,activeNoteCount-1); const a=active.get(note); if(a) a.offMs=(i+block.length)/48; active.delete(note); },
        0,
        frame,
      );
    }
  }
  return events;
}
function score(events, labels, gate) {
  const remaining = events.filter((e) => !gate || e.normal).slice().sort((a,b)=>a.deliveryMs-b.deliveryMs),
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
function readRaw(name,scale=.02){
 const b=readFileSync(SAMPLE_DIR+"/"+name); if(b.length < (N+24000)*8)throw Error("backing too short "+name);
 const L=new Float32Array(N),R=new Float32Array(N),off=Math.round(Number(process.env.BACKING_OFFSET_MS??500)*48);
 if(b.length < (N+off)*8)throw Error("backing too short for offset "+name);
 for(let i=0;i<N;i++){L[i]=b.readFloatLE((i+off)*8)*scale;R[i]=b.readFloatLE((i+off)*8+4)*scale}
 return [L,R];
}
const backs=[["drums",readRaw("drums.f32")],["dm7-g7",readRaw("dm7g7.f32")],["defense-phrase-cue",readRaw("defense.f32")],["survival-phrases",readRaw("survival.f32")],["defense-160-current-v2",readRaw("current-defense.f32",.06125)]];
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

function solve(A,b){
 const n=b.length, M=A.map((r,i)=>[...r,b[i]]);
 for(let i=0;i<n;i++){let k=i;for(let j=i+1;j<n;j++)if(Math.abs(M[j][i])>Math.abs(M[k][i]))k=j;
 if(!Number.isFinite(M[k][i])||Math.abs(M[k][i])<1e-12)return null;[M[k],M[i]]=[M[i],M[k]];
 const d=M[i][i];for(let c=i;c<=n;c++)M[i][c]/=d;
 for(let j=0;j<n;j++)if(j!==i){let x=M[j][i];for(let c=i;c<=n;c++)M[j][c]-=x*M[i][c];}}
 return M.map(r=>r[n]);
}
function fitCalibration(pcm,L,R){
 const st=2400,en=24000,valEnd=38400, maxlag=2400,stride=4,taps=[], residual=new Float64Array(pcm);
 let ll=0,rr=0,lr=0;for(let i=st;i<en;i+=4){ll+=L[i]*L[i];rr+=R[i]*R[i];lr+=L[i]*R[i]}
 if(!Number.isFinite(ll+rr+lr)||ll<1e-12||rr<1e-12)return {ok:false,why:"weak-reference"};
 let exactMono=true;for(let i=0;i<valEnd;i++)if(L[i]!==R[i]||!Number.isFinite(L[i])){exactMono=false;break}
 if(!exactMono&&1-lr*lr/(ll*rr)<1e-4)return {ok:false,why:"near-mono"};
 for(let i=0;i<valEnd;i++)if(!Number.isFinite(pcm[i])||Math.abs(pcm[i])>=.98)return {ok:false,why:"clipped-or-invalid"};
 let coeff=[];
 for(let iteration=0;iteration<6;iteration++){
   let best=null;
   for(let ch=0;ch<(exactMono?1:2);ch++){const x=ch?R:L;
    for(let lag=0;lag<=maxlag;lag++){
      if(taps.some(t=>t.ch===ch&&t.lag===lag))continue;
      let dot=0,power=0;for(let i=st;i<en;i+=stride){let v=x[i-lag]??0;dot+=residual[i]*v;power+=v*v}
      if(power>1e-15){let v=Math.abs(dot)/Math.sqrt(power);if(!best||v>best.v)best={ch,lag,v}}
   }}
   if(!best)return {ok:false,why:"singular-selection"};
   taps.push({ch:best.ch,lag:best.lag});const n=taps.length,A=Array.from({length:n},()=>Array(n).fill(0)),b=Array(n).fill(0);
   for(let i=st;i<en;i++){const x=taps.map(t=>(t.ch?R:L)[i-t.lag]??0);
    for(let j=0;j<n;j++){b[j]+=x[j]*pcm[i];for(let k=0;k<n;k++)A[j][k]+=x[j]*x[k]}}
   if(!solve(A,b))return {ok:false,why:'singular-unregularized'}; const ridge=1e-6*A.reduce((v,r,i)=>v+r[i],0)/n;for(let i=0;i<n;i++)A[i][i]+=ridge;
   coeff=solve(A,b);if(!coeff||coeff.some(v=>!Number.isFinite(v)))return {ok:false,why:"singular-gram"};
   for(let i=st;i<en;i+=stride){let p=0;for(let j=0;j<n;j++)p+=coeff[j]*((taps[j].ch?R:L)[i-taps[j].lag]??0);residual[i]=pcm[i]-p}
 }
 if(coeff.reduce((a,b)=>a+Math.abs(b),0)>2)return {ok:false,why:"large-gains"};
 const pred=new Float32Array(pcm.length),diff=new Float32Array(pcm.length);
 for(let i=0;i<pcm.length;i++){let p=0;for(let j=0;j<taps.length;j++)p+=coeff[j]*((taps[j].ch?R:L)[i-taps[j].lag]??0);pred[i]=p;diff[i]=pcm[i]-p}
 let e=0,d=0;for(let i=en;i<valEnd;i++){e+=pcm[i]*pcm[i];d+=diff[i]*diff[i]}
 const erle=10*Math.log10(e/Math.max(d,1e-30));
 if(!Number.isFinite(erle)||erle<12)return {ok:false,why:"heldout-erle",erle,taps,coeff};
 return {ok:true,erle,taps,coeff,pred,diff,mode:exactMono?'exact-mono':'stereo',left:L,right:R};
}
function rescueCalibrated(original,shadow,fit,actual){
 const used=new Set();
 if(!fit.ok||fit.mode==='exact-mono')return original.map(e=>({...e,calibrated:false,calibratedWhy:'fit-'+(fit.why??'mono-shadow-disabled'),originalOnMs:e.deliveryMs}));
 return original.map(e=>{
  let why="originally-accepted",calibrated=false,proofMs=null;
  if(!e.normal){
   if(e.deliveryMs<800)return {...e,calibrated:false,calibratedWhy:"calibration-prefix",originalOnMs:e.deliveryMs};
   why="no-corresponding-clear-proof";
   const proof=shadow.find(p=>!used.has(p)&&p.note===e.note&&p.deliveryMs>=800&&p.deliveryMs>=e.deliveryMs-20&&p.deliveryMs<=e.deliveryMs+20&&Math.max(e.deliveryMs,p.deliveryMs)<e.offMs&&Math.max(e.deliveryMs,p.deliveryMs)<p.offMs&&p.clear&&Number.isFinite(p.detail)&&p.detail>=-62.6&&p.detail<=0&&p.normal);
   if(proof){
    const end=Math.floor(Math.max(e.deliveryMs,proof.deliveryMs)*48), mic=projection(fit.diff,end,e.note);
    for(let i=38400;i<Math.min(actual.length,end);i++)if(!Number.isFinite(actual[i])||Math.abs(actual[i])>=.98)return {...e,calibrated:false,calibratedWhy:'clipped-or-invalid',originalOnMs:e.deliveryMs};
    let maxPred=-Infinity,maxVal=-Infinity,available=!!mic;
    for(let lag=0;lag<=1920;lag+=240){let q=projection(fit.pred,end-lag,e.note);if(!q){available=false;break}maxPred=Math.max(maxPred,q.p)}
    for(let endv=25920;endv<=38400;endv+=480){let q=projection(fit.diff,endv,e.note);if(q)maxVal=Math.max(maxVal,q.p)}
    if(!Number.isFinite(maxVal))available=false;
    if(available&&mic.p>=-66&&mic.p>=maxPred+12&&mic.p>=maxVal+12){
      calibrated=true;used.add(proof);proofMs=proof.deliveryMs;why="rescued";
    } else why="residual-evidence";
   }
  }
  return {...e,normal:e.normal||calibrated,calibrated,proofMs,originalOnMs:e.deliveryMs,calibratedWhy:why,deliveryMs:calibrated?Math.max(e.deliveryMs,proofMs):e.deliveryMs};
 });
}

const dryOracle=new Map();for(const clip of clips)for(const gain of [.02,.01])dryOracle.set(clip.id+':'+gain,score(detect(combine(null,clip.out,gain),null,true),clip.labels,true));

function vetoEcho(events,fit,pcm){
 if(!fit.ok)return events.map(e=>({...e,vetoed:false,vetoWhy:'no-calibration'}));
 return events.map(e=>{
  if(!e.normal||e.deliveryMs<880)return {...e,vetoed:false,vetoWhy:'not-eligible'};
  const end=Math.floor(e.deliveryMs*48);let okay=true;
  if(fit.mode==='exact-mono')for(let i=0;i<Math.min(end,fit.left.length);i++)if(fit.left[i]!==fit.right[i]||!Number.isFinite(fit.left[i])){okay=false;break}
  for(let i=38400;i<Math.min(end,pcm.length);i++)if(!Number.isFinite(pcm[i])||Math.abs(pcm[i])>=.98){okay=false;break}
  for(const off of [0,480]){
   const tail=end-off,lo=tail-1920,mic=projection(pcm,tail,e.note),pred=projection(fit.pred,tail,e.note),res=projection(fit.diff,tail,e.note);
   if(!mic||!pred||!res||lo<0||mic.p< -66||pred.p< -66||mic.c< -14||pred.c< -14){okay=false;break}
   let mp=0,rp=0;for(let i=lo;i<tail;i++){const w=HANN[i-lo];mp+=w*pcm[i]*pcm[i];rp+=w*fit.diff[i]*fit.diff[i]}
   const erle=10*Math.log10(mp/Math.max(rp,1e-30)), rms=10*Math.log10(Math.max(1e-30,rp/HSUM));
   if(erle<18||res.p>Math.min(-78,mic.p-20)||rms> -68){okay=false;break}
  }
  return {...e,normal:e.normal&&!okay,vetoed:okay,vetoWhy:okay?'predictable-reference':'insufficient-evidence'}
 });
}
const fitCache=new Map();
for(const [name,[L,R]] of backs)for(const path of ["nominal","asymmetric","colored"]){
 const leak=trackPath(L,R,path),bg=combine(leak,null,0),fit=fitCalibration(bg,L,R);fitCache.set(name+":"+path,{L,R,leak,bg,fit});
 const baseBg=detect(bg,null,true),vetoBg=vetoEcho(baseBg,fit,bg),shadowBg=fit.ok?detect(fit.diff,null,true):[],calBg=rescueCalibrated(baseBg,shadowBg,fit,bg);
 const failureModes=[];
 const contaminated=Float32Array.from(bg,(v,i)=>i>=7200&&i<19200?v+(clips[0].out[i+31200]??0)*.02:v);
 const badfit=fitCalibration(contaminated,L,R);
 const continuousEarlyPlayer=Float32Array.from(bg,(v,i)=>i>=7200&&i<62400?v+(sources[0][Math.round(.485*SR)+(i-7200)%12000]??0)*.02:v),continuousFit=fitCalibration(continuousEarlyPlayer,L,R),continuousBase=detect(continuousEarlyPlayer,null,true),continuousVeto=vetoEcho(continuousBase,continuousFit,continuousEarlyPlayer);
 const continuousResult={fit:{ok:continuousFit.ok,why:continuousFit.why??null,erle:continuousFit.erle??null},vetoed:continuousVeto.filter(e=>e.vetoed).map(e=>[e.note,e.deliveryMs])};
 let contaminatedResult={fit:{ok:badfit.ok,why:badfit.why??null,erle:badfit.erle??null},rescued:[],vetoed:[]};
 if(badfit.ok){const diff=badfit.diff, contaminatedBase=detect(contaminated,null,true);const sh=detect(diff,null,true), r=rescueCalibrated(contaminatedBase,sh,badfit,contaminated);contaminatedResult.rescued=r.filter(e=>e.calibrated).map(e=>[e.note,e.deliveryMs]);contaminatedResult.vetoed=vetoEcho(contaminatedBase,badfit,contaminated).filter(e=>e.vetoed).map(e=>[e.note,e.deliveryMs]);}
 if(fit.ok){
   const swapped=trackPath(R,L,path);
   const scenarios=[
    ["gain-jump",Float32Array.from(bg,(v,i)=>i>=38400?v+leak[i]*.5:v)],
    ["delay-jump-3ms",Float32Array.from(bg,(v,i)=>i>=38400?noise[i]+(leak[i-144]??0):v)],
    ["channel-swap",Float32Array.from(bg,(v,i)=>i>=38400?noise[i]+swapped[i]:v)],
    ["clipping",Float32Array.from(bg,(v,i)=>i>=38400&&i<40000?1:v)]
   ];
   for(const [label,y] of scenarios){const later=Float32Array.from(y,(v,i)=>v-fit.pred[i]),events=detect(y,null,true),sh=detect(later,null,true),result=rescueCalibrated(events,sh,{...fit,diff:later},y);
    failureModes.push({label,base:events.filter(e=>e.normal).map(e=>[e.note,e.deliveryMs]),candidate:result.filter(e=>e.calibrated).map(e=>[e.note,e.deliveryMs]),vetoed:vetoEcho(events,{...fit,diff:later},y).filter(e=>e.vetoed).map(e=>[e.note,e.deliveryMs])});
   }
 }
 for(const clip of clips)for(const gain of [.02,.01]){
  const pcm=combine(leak,clip.out,gain),residual=fit.ok?Float32Array.from(pcm,(v,i)=>v-fit.pred[i]):null;
  const base=detect(pcm,null,true),shadow=fit.ok?detect(residual,null,true):[], trial=rescueCalibrated(base,shadow,{...fit,diff:residual},pcm), veto=vetoEcho(base,{...fit,diff:residual},pcm);
  const bgTrial=score(calBg,[],true).unmatched,bgBase=score(baseBg,[],true).unmatched;
  const coll=score(baseBg,clip.labels,true),rawColl=score(baseBg,clip.labels,false);
  console.log(JSON.stringify({asset:name,path,clip:clip.id,gain,dryOracle:dryOracle.get(clip.id+':'+gain),fit:{ok:fit.ok,why:fit.why??null,mode:fit.mode??null,erle:fit.erle??null,taps:fit.taps??null,coeff:fit.coeff??null},baseline:score(base,clip.labels,true),trial:score(trial,clip.labels,true),veto:score(veto,clip.labels,true),vetoed:veto.filter(e=>e.vetoed).map(e=>[e.note,e.deliveryMs]),vetoBg:vetoBg.filter(e=>e.vetoed).map(e=>[e.note,e.deliveryMs]),
    raw:score(base,clip.labels,false),rescued:trial.filter(e=>e.calibrated).map(e=>({note:e.note,deliveryMs:e.deliveryMs,proofMs:e.proofMs,originalOnMs:e.originalOnMs})),
    bgBase:bgBase.map(e=>[e.note,e.deliveryMs]),bgTrial:bgTrial.map(e=>[e.note,e.deliveryMs]),bgRescued:calBg.filter(e=>e.calibrated).map(e=>[e.note,e.deliveryMs]),
    contaminatedResult,continuousResult,bgCollisionIDs:coll.matches.map(m=>m.id),bgRawCollisionIDs:rawColl.matches.map(m=>m.id), stages:trial.reduce((m,e)=>(m[e.calibratedWhy]=(m[e.calibratedWhy]??0)+1,m),{}), failureModes
  }));
 }
}



const sameClip=clips[0],[baseL,baseR]=backs[1][1],monoFit=fitCalibration(combine(trackPath(baseL,baseL,"nominal"),null,0),baseL,baseL);
console.log(JSON.stringify({control:"non-silent-exact-mono",fit:{ok:monoFit.ok,why:monoFit.why??null}}));
const sL=Float32Array.from(baseL,(v,i)=>v+(i>=38400?sameClip.out[i]*.02:0)), sR=Float32Array.from(baseR,(v,i)=>v+(i>=38400?sameClip.out[i]*.02:0));
const sLeak=trackPath(sL,sR,"nominal"),sBg=combine(sLeak,null,0),sMix=combine(sLeak,sameClip.out,.02),sFit=fitCalibration(sBg,sL,sR);
for(const [mode,pcm] of [["backing-only",sBg],["mixed-identical-player",sMix]]){const orig=detect(pcm,null,true), diff=sFit.ok?Float32Array.from(pcm,(v,i)=>v-sFit.pred[i]):null, sh=sFit.ok?detect(diff,null,true):[];
 const result=rescueCalibrated(orig,sh,{...sFit,diff},pcm);console.log(JSON.stringify({control:"same-recorded-wave-plus-existing-backing",mode,fit:{ok:sFit.ok,why:sFit.why??null,erle:sFit.erle??null},baseline:score(orig,sameClip.labels,true),trial:score(result,sameClip.labels,true),veto:score(vetoEcho(orig,{...sFit,diff},pcm),sameClip.labels,true),rescued:result.filter(e=>e.calibrated).map(e=>[e.note,e.originalOnMs,e.deliveryMs])}));}


function rescueSelfTest(){
 const n=50000,pred=new Float32Array(n),diff=new Float32Array(n),actual=new Float32Array(n);
 for(let i=0;i<n;i++){const v=Math.cos(2*Math.PI*440*i/48000);pred[i]=.0001*v;diff[i]=(i<38400?.000001:.01)*v;actual[i]=pred[i]+diff[i]}
 const fit={ok:true,pred,diff},e={note:69,deliveryMs:850,offMs:1000,normal:false},p={note:69,deliveryMs:860,offMs:1000,normal:true,clear:true,detail:-50};
 assert.equal(rescueCalibrated([e],[p],fit,actual)[0].calibrated,true,"positive");
 assert.equal(rescueCalibrated([{...e,offMs:855}],[p],fit,actual)[0].calibrated,false,"expired original");
 assert.equal(rescueCalibrated([e],[{...p,offMs:855}],fit,actual)[0].calibrated,false,"expired proof");
 assert.equal(rescueCalibrated([e,e],[p],fit,actual).filter(z=>z.calibrated).length,1,"one-use");
 const clipped=Float32Array.from(actual);clipped[40000]=1;
 assert.equal(rescueCalibrated([e],[p],fit,clipped)[0].calibrated,false,"clip");
 assert.equal(rescueCalibrated([{...e,deliveryMs:790}],[{...p,deliveryMs:795}],fit,actual)[0].calibrated,false,"prefix");
 const pred2=Float32Array.from({length:n},(_,i)=>.01*Math.cos(2*Math.PI*440*i/48000)),diff2=Float32Array.from({length:n},(_,i)=>.000001*Math.cos(2*Math.PI*440*i/48000)), pcm2=Float32Array.from(pred2,(v,i)=>v+diff2[i]), fit2={ok:true,pred:pred2,diff:diff2}, test={note:69,deliveryMs:890,normal:true};
 assert.equal(vetoEcho([test],fit2,pcm2)[0].vetoed,true,"veto matched");
 assert.equal(vetoEcho([{...test,deliveryMs:870}],fit2,pcm2)[0].vetoed,false,"veto prefix");
 const clip2=Float32Array.from(pcm2);clip2[40000]=1;
 assert.equal(vetoEcho([test],fit2,clip2)[0].vetoed,false,"veto clipped");
 const active=Float32Array.from(diff2,(v,i)=>v+pred2[i]*.5),mix=Float32Array.from(pred2,(v,i)=>v+active[i]);
 assert.equal(vetoEcho([test],{...fit2,diff:active},mix)[0].vetoed,false,"veto player energy");
 const right2=Float32Array.from(pred2), mono2={...fit2,mode:'exact-mono',left:pred2,right:right2};
 assert.equal(vetoEcho([test],mono2,pcm2)[0].vetoed,true,"veto mono");
 right2[40001]+=1e-7;
 assert.equal(vetoEcho([test],mono2,pcm2)[0].vetoed,false,"veto mono divergence");


}

const arrivalControls={
 500:[["defense-160-current-v2","nominal",48,1000],["defense-160-current-v2","nominal",48,1375],["defense-phrase-cue","nominal",62,880],["survival-phrases","nominal",76,1050],["survival-phrases","nominal",59,1430],["survival-phrases","nominal",65,1700],["survival-phrases","asymmetric",76,1040],["survival-phrases","asymmetric",64,1850]],
 3500:[["defense-160-current-v2","nominal",48,1000],["defense-160-current-v2","nominal",48,1375],["drums","nominal",59,2250],["dm7-g7","asymmetric",59,1480],["dm7-g7","asymmetric",35,1830],["defense-phrase-cue","nominal",74,890],["defense-phrase-cue","nominal",65,1360],["defense-phrase-cue","nominal",62,1890],["defense-phrase-cue","asymmetric",74,880],["defense-phrase-cue","asymmetric",65,1390],["defense-phrase-cue","asymmetric",62,1880],["survival-phrases","nominal",59,1450]]
};
for(const [asset,path,note,time] of arrivalControls[Number(process.env.BACKING_OFFSET_MS??500)]??[])for(const playerGain of [.02,.01]){
 const k=fitCache.get(asset+':'+path),player=new Float32Array(N),rate=2**((note-72)/12),offset=Math.round((time-50)*48);
 for(let j=0;j<Math.round(.20*SR)&&offset+j<N;j++){const sourcepos=.495*SR+(j-.010*SR)*rate,lo=Math.floor(sourcepos),f=sourcepos-lo;player[offset+j]=((sources[0][lo]??0)*(1-f)+(sources[0][lo+1]??0)*f)*playerGain}
 const label=[{id:asset+":"+path+":"+note+":"+time,note,arrivalMs:time-40,nextMs:null}],pcm=Float32Array.from(k.bg,(v,i)=>v+player[i]);
 const dry=Float32Array.from(noise,(v,i)=>v+player[i]),base=detect(pcm,null,true),diff=k.fit.ok?Float32Array.from(pcm,(v,i)=>v-k.fit.pred[i]):null;
 const veto=vetoEcho(base,{...k.fit,diff},pcm), bgEv=detect(k.bg,null,true);
 console.log(JSON.stringify({control:"independent-guitar-same-note",asset,path,note,time,player:"pitch-shifted original CC-BY 4.0 guitar clip",gain:playerGain,fit:{ok:k.fit.ok,why:k.fit.why??null},
  dry:score(detect(dry,null,true),label,true),background:score(bgEv,label,true),baseline:score(base,label,true),veto:score(veto,label,true),vetoed:veto.filter(e=>e.vetoed).map(e=>[e.note,e.deliveryMs])}));
}

function loadNSynth(name){
 const b=readFileSync(SAMPLE_DIR+"/"+name),x=new Float32Array(b.length/4);for(let i=0;i<x.length;i++)x[i]=b.readFloatLE(i*4);
 const rms=[];for(let j=0;j<Math.min(24000,x.length);j+=240){let e=0;for(let k=j;k<j+240&&k<x.length;k++)e+=x[k]*x[k];rms.push(Math.sqrt(e/240))}
 const peak=Math.max(...rms),idx=rms.findIndex(q=>q>=peak*10**(-30/20));
 if(idx<0||peak<=0)throw Error("source has no onset: "+name);
 const onset=idx*240;let power=0,n=0;for(let i=onset;i<Math.min(onset+7200,x.length);i++){power+=x[i]*x[i];n++}
 if(!n||power<=0)throw Error("source has no useful energy: "+name);
 const start=onset+960,win=4096,maxTau=Math.min(960,x.length-start-win-1),norms=[1];let csum=0,chosen=0,best=Infinity;
 for(let tau=1;tau<=maxTau;tau++){let d=0;for(let j=0;j<win;j++){const q=x[start+j]-x[start+j+tau];d+=q*q}csum+=d;const norm=csum>0?d*tau/csum:1;norms[tau]=norm;if(tau>=50&&norms[tau-1]<.2&&norms[tau-1]<=norms[tau-2]&&norms[tau-1]<norm){chosen=tau-1;best=norms[tau-1];break}}
 const f0=chosen?48000/chosen:null, f0Verified=f0!==null&&Math.abs(1200*Math.log2(f0/130.81278265))<=50&&best<.2;
 return {x,onset,rms:Math.sqrt(power/n),f0,cmnd:best,f0Verified};
}
const nsources=[["guitar",loadNSynth("nsynth-guitar48.f32")],["flute",loadNSynth("nsynth-flute48.f32")],["brass002",loadNSynth("nsynth-brass002.f32")],["brass003",loadNSynth("nsynth-brass003.f32")]];
for(const [asset,path,T] of [["defense-160-current-v2","nominal",1090],["defense-160-current-v2","nominal",1450],["defense-160-current-v2","nominal",1820],["defense-160-current-v2","nominal",2200],["defense-160-current-v2","asymmetric",2220]]){
 const k=fitCache.get(asset+':'+path);
 for(const [instrument,src] of nsources)for(const db of (instrument.startsWith('brass')?[-48]:[-48,-62])){
  const player=new Float32Array(N),target=Math.round((T-40)*48),offset=target-src.onset,scale=10**(db/20)/src.rms;
  for(let i=0;i<src.x.length;i++)if(offset+i>=0&&offset+i<N)player[offset+i]=src.x[i]*scale;
  const label=[{id:instrument+':'+T+':'+db,note:48,arrivalMs:T-40,nextMs:null}],pcm=Float32Array.from(k.bg,(v,i)=>v+player[i]),dry=Float32Array.from(noise,(v,i)=>v+player[i]),base=detect(pcm,null,true),diff=k.fit.ok?Float32Array.from(pcm,(v,i)=>v-k.fit.pred[i]):null,veto=vetoEcho(base,{...k.fit,diff},pcm);
  console.log(JSON.stringify({control:"nsynth-independent-unshifted-c3",instrument,asset,path,T,db,model:'untransposed recorded source',estimatedF0Hz:src.f0,cmnd:src.cmnd,f0Verified:src.f0Verified,sourceOnsetSample:src.onset,fit:{ok:k.fit.ok,mode:k.fit.mode??null,why:k.fit.why??null},dry:score(detect(dry,null,true),label,true),background:score(detect(k.bg,null,true),label,true),baseline:score(base,label,true),veto:score(veto,label,true),vetoed:veto.filter(e=>e.vetoed).map(e=>[e.note,e.deliveryMs])}));
 }
}
