// Offline harness for cold microphone-sensitivity initialization.
// Extracts and executes the exact inline module from pitchplease-voice.html, with bundled
// PitchPlease model/WASM and a deterministic mock of its native WebSocket/bridge.
// SF2 source is pinned in-repository; this is not a live iPhone recording.
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const htmlPath=resolve(root,'ios/Jazzify/Resources/pitchplease/pitchplease-voice.html');
const html=readFileSync(htmlPath,'utf8');
const match=html.match(/<script type="module">([\s\S]*?)<\/script>/);
if(!match)throw Error('app inline module missing');
const inlinePath=resolve(dirname(htmlPath),'.cold-sensitivity-inline-harness.mjs');
const instrumentedModule=match[1]
 .replace('let detector = null;',`let detector = null;
const shadowTracker = createPolyOnsetTracker();
const shadowLevels = new Float32Array(128);
const shadowOnset = scalePolyOnsetForSensitivity(3);`)
 .replace('for (const frame of frames) {',`for (const frame of frames) {
        window.__shadowHop = (window.__shadowHop || 0) + 1;
        window.__frameT = frame.t;
        window.__frameEvidence = {t:frame.t,attackMidi:frame.attackMidi,repeatMidi:frame.repeatMidi,clearAttackMidi:frame.clearAttackMidi,dominantMidi:frame.dominantMidi,peakDb:frame.peakDb,repeatBlocked:frame.repeatBlocked};`)
 .replace(`stepPolyOnsetTracker(tracker, levels, onset.thresholds, onset.config,
          onNoteOn, onNoteOff, 0, frame);`,`stepPolyOnsetTracker(tracker, levels, onset.thresholds, onset.config,
          onNoteOn, onNoteOff, 0, frame);
        fillLevelsFromPitchPleaseProbs(shadowLevels, frame.probs);
        stepPolyOnsetTracker(shadowTracker, shadowLevels, shadowOnset.thresholds, shadowOnset.config,
          (midi,verifiedAttackDb,clearAttack=false)=>window.__shadowEvents.push({kind:'on',midi,verifiedAttackDb,clearAttack,hop:window.__shadowHop,timeMs:window.__state.now,frameT:window.__frameT,
           attackMidi:frame.attackMidi,clearAttackMidi:frame.clearAttackMidi,dominantMidi:frame.dominantMidi,peakDb:frame.peakDb,repeatBlocked:frame.repeatBlocked,
           strongKeys:shadowLevels.reduce((n,v)=>n+(v>=0.75?1:0),0)}),
          midi=>window.__shadowEvents.push({kind:'off',midi,hop:window.__shadowHop,timeMs:window.__state.now,frameT:window.__frameT}),0,frame);`);
writeFileSync(inlinePath,instrumentedModule);
const bank=readFileSync(resolve(root,'ios/Jazzify/Resources/FuchsMoehrFeltPianoLite.sf2'));
const SR=48000,BLOCK=480,HALF=240,STEP=4500,ACTIVE=7500,NOTES=[60,62,64,65,67,69,71,72];
const bgmPath=resolve(root,'public/Dm7-G7 Loop.mp3');
const bgmBytes=execFileSync('ffmpeg',['-v','error','-i',bgmPath,'-f','f32le','-ac','1','-ar',String(SR),'pipe:1'],{maxBuffer:128*1024*1024});
const bgmSamples=new Float32Array(bgmBytes.buffer,bgmBytes.byteOffset,bgmBytes.byteLength/4);
const bgmRms=Math.sqrt(bgmSamples.reduce((s,x)=>s+x*x,0)/bgmSamples.length);
function pianoSample(midi,targetDb){
 const key=Math.round(midi/3)*3,data=bank.indexOf('smpl')+8,headers=bank.lastIndexOf('shdr')+8;
 const header=headers+46*((key-21)/3);
 if(bank.toString('ascii',header,header+4)!=='f'+key+'L'||bank.readUInt32LE(header+36)!==SR)throw Error('unexpected SF2 sample header');
 const start=data+bank.readUInt32LE(header+20)*2,ratio=2**((midi-key)/12),sample=new Float32Array(ACTIVE);
 let low=0,energy=0;
 for(let i=0;i<sample.length;i++){
  const pos=i*ratio,j=Math.floor(pos),frac=pos-j,a=bank.readInt16LE(start+j*2),b=bank.readInt16LE(start+j*2+2);
  low+=.08*(a+frac*(b-a)-low);sample[i]=low*Math.exp(-Math.max(0,i-3600)/850);
  if(i<STEP)energy+=sample[i]*sample[i];
 }
 const gain=10**(targetDb/20)/Math.sqrt(energy/STEP);
 return Float32Array.from(sample,x=>x*gain);
}
function buildClip(targetDb,noiseDb,{withNotes=true,bgmDb=null,bgmOffset=0}={}){
 const signal=new Float32Array(Math.ceil((STEP*NOTES.length+ACTIVE)/BLOCK)*BLOCK);
 if(withNotes)NOTES.forEach((note,k)=>{const sample=pianoSample(note,targetDb),start=k*STEP;for(let i=0;i<sample.length;i++)signal[start+i]+=sample[i];});
 if(bgmDb!==null){const gain=10**(bgmDb/20)/Math.max(1e-12,bgmRms),offset=Math.round(bgmOffset*SR);
  for(let i=0;i<signal.length;i++)signal[i]+=bgmSamples[(i+offset)%bgmSamples.length]*gain;}
 let seed=81421;const ng=10**(noiseDb/20);
 for(let i=0;i<signal.length;i++){seed=seed*16807%2147483647;signal[i]+=ng*(seed/2147483647*2-1+.12*Math.sin(2*Math.PI*120*i/SR));}
 return signal;
}

function fetchNsynth(url,expectedSha){
 const bytes=execFileSync('curl',['-L','--fail','--silent','--show-error',url],{maxBuffer:32*1024*1024});
 const sha=createHash('sha256').update(bytes).digest('hex');
 if(sha!==expectedSha)throw Error('NSynth source checksum mismatch: '+sha);
 const pcm=execFileSync('ffmpeg',['-v','error','-i','pipe:0','-f','f32le','-ac','1','-ar',String(SR),'pipe:1'],{input:bytes,maxBuffer:32*1024*1024});
 return new Float32Array(pcm.buffer,pcm.byteOffset,pcm.byteLength/4);
}
function nsynthPhrase(source,sourceMidi,notes,targetDb,step=STEP,activeSamples=3600){
 const signal=new Float32Array(Math.ceil((step*(notes.length-1)+activeSamples+Math.round(SR*.35))/BLOCK)*BLOCK);
 for(let k=0;k<notes.length;k++){
  const midi=notes[k],ratio=2**((midi-sourceMidi)/12),len=Math.min(activeSamples,Math.floor((source.length-2)/ratio));
  let energy=0;for(let i=0;i<len;i++){const pos=i*ratio,j=Math.floor(pos),frac=pos-j;const v=source[j]+frac*(source[j+1]-source[j]);energy+=v*v;}
  const rms=Math.sqrt(energy/Math.max(1,len)),gain=10**(targetDb/20)/Math.max(1e-12,rms),start=k*step;
  for(let i=0;i<len;i++){const pos=i*ratio,j=Math.floor(pos),frac=pos-j;let v=(source[j]+frac*(source[j+1]-source[j]))*gain;
   if(i>len-480)v*=Math.max(0,(len-i)/480);signal[start+i]+=v;}
 }
 return signal;
}
function mixBgmAndNoise(signal,bgmDb,bgmOffset=0,noiseDb=-70){
 const out=new Float32Array(signal.length),gain=10**(bgmDb/20)/Math.max(1e-12,bgmRms),offset=Math.round(bgmOffset*SR);let seed=81421,ng=10**(noiseDb/20);
 for(let i=0;i<out.length;i++){seed=seed*16807%2147483647;out[i]=signal[i]+bgmSamples[(i+offset)%bgmSamples.length]*gain+ng*(seed/2147483647*2-1);}
 return out;
}
function noiseClip(db,durationMs=1000){const n=Math.round(SR*durationMs/1000),out=new Float32Array(n),amp=10**(db/20);let seed=19471;for(let i=0;i<n;i++){seed=seed*16807%2147483647;out[i]=amp*(2*seed/2147483647-1);}return out;}
function speakerThreshold(sensitivity,output=.7){
 const level=Math.max(1,Math.min(5,sensitivity)),base=-44+12*Math.max(0,Math.min(1,output));
 return base+(level<=3?(level-3)*-3:-10.8*(level-3)/2);
}
function gateAllows(e,peak,sensitivity){
 const threshold=speakerThreshold(sensitivity);
 if(peak>=threshold)return true;
 const db=e.verifiedAttackDb;
 if(!Number.isFinite(db)||db>0)return false;
 return e.clearAttack?db>=Math.max(-66,threshold-27):db>=Math.max(-58,threshold-16);
}
const labelNotes=NOTES.map((note,k)=>({id:'sixteenth-'+k,note,arrival:k*93.75,next:k<NOTES.length-1?(k+1)*93.75:null}));
class FakeWS{
 static OPEN=1;
 constructor(url){this.url=url;this.readyState=0;globalThis.__ws=this;}
 open(){this.readyState=1;this.onopen?.();}
 send(data){
  if(data===globalThis.__token){queueMicrotask(()=>this.onmessage?.({data:'ok'}));return;}
  if(data==='a'){globalThis.__acks++;return;}
  throw Error('unexpected WebSocket message');
 }
 deliver(samples){this.onmessage?.({data:samples.buffer.slice(samples.byteOffset,samples.byteOffset+samples.byteLength)});}
 close(){this.readyState=3;}
}
async function executeOne(saved,pcmOffset,setterDelay,targetDb,clip,earlySetter=false,labels=labelNotes,caseId='piano-arpeggio',callbackMs=10){
 const state={saved,events:[],now:0,ready:false};
 globalThis.__state=state;globalThis.__token='cold-init-test-token';globalThis.__acks=0;
 globalThis.location={href:pathToFileURL(htmlPath).href+'?channel=1&wsPort=8765&token='+globalThis.__token,
  search:'?channel=1&wsPort=8765&token='+globalThis.__token};
 globalThis.window={__state:state,__shadowEvents:[],__shadowHop:0,webkit:{messageHandlers:{pitch:{postMessage(message){
  if(message.kind==='ready')state.ready=true;
  if(message.kind==='on'||message.kind==='off')state.events.push({kind:message.kind,midi:message.midi,
   verifiedAttackDb:message.verifiedAttackDb,clearAttack:message.clearAttack??false,timeMs:state.now,hop:window.__shadowHop,frameT:window.__frameT,evidence:window.__frameEvidence});
  if(message.kind==='error')state.error=message.message;
 }}}}};
 globalThis.WebSocket=FakeWS;
 await import(pathToFileURL(inlinePath).href+'?scenario='+Math.random());
 const ws=globalThis.__ws;if(!ws)throw Error('production HTML did not construct WebSocket');
 ws.open();
 for(let i=0;i<300&&!state.ready;i++)await new Promise(r=>setTimeout(r,1));
 if(!state.ready)throw Error('production JS did not report ready: '+state.error);
 const events=[];
 if(earlySetter)events.push({time:-1,type:'setter'});
 else events.push({time:setterDelay,type:'setter'});
 const chunks=[];
 for(let i=0;i<clip.length;i+=BLOCK)chunks.push(clip.subarray(i,Math.min(i+BLOCK,clip.length)));
 const packetMs=BLOCK/SR*1000,callbackSamples=SR*callbackMs/1000;
 chunks.forEach((_,i)=>events.push({time:Math.ceil((pcmOffset+(i+1)*BLOCK/SR*1000)/callbackMs)*callbackMs,type:'pcm',index:i}));
 events.sort((a,b)=>a.time-b.time||(a.index??-1)-(b.index??-1)); // PCM wins tie, conservatively models async Swift setter.
 let peak=-120,holdUntil=0;const peaks=[];
 for(const item of events){
  state.now=item.time;
  if(item.type==='setter'){window.__jazzifySetPitchSensitivity(saved);continue;}
  const samples=chunks[item.index];
  for(let off=0;off<samples.length;off+=HALF){
   const h=samples.subarray(off,Math.min(off+HALF,samples.length));let sum=0;for(const x of h)sum+=x*x;
   const t=pcmOffset+item.index*packetMs+(off+h.length)/48,rms=Math.sqrt(sum/Math.max(1,h.length));
   const level=rms>1e-12?20*Math.log10(rms):-120;
   if(level>peak||t>=holdUntil){peak=level;holdUntil=t+180;}peaks.push({t,peak});
  }
  ws.deliver(samples);
 }
 ws.close();
 const peakAt=t=>{let v=-120;for(const p of peaks){if(p.t>t)break;v=p.peak;}return v;};
 function score(useGate){
  const pool=state.events.filter(e=>e.kind==='on'&&(!useGate||gateAllows(e,peakAt(e.timeMs),saved))).slice();
  const matches=[],misses=[];
  for(const label of labels){
   const i=pool.findIndex(e=>e.midi===label.note&&e.timeMs>=pcmOffset+label.arrival&&
    e.timeMs<pcmOffset+Math.min(label.arrival+93.75,label.next??Infinity));
   if(i<0)misses.push(label.id);else{const e=pool.splice(i,1)[0];matches.push({id:label.id,note:e.midi,
    delayMs:e.timeMs-(pcmOffset+label.arrival),verifiedAttackDb:e.verifiedAttackDb,clearAttack:e.clearAttack});}
  }
  return {matches,misses,extras:pool.map(e=>({midi:e.midi,timeMs:e.timeMs,verifiedAttackDb:e.verifiedAttackDb,
   clearAttack:e.clearAttack,gate:gateAllows(e,peakAt(e.timeMs),saved)}))};
 }
 const raw=score(false),gated=score(true);
 const pending=state.events.filter(e=>e.kind==='on'&&!gateAllows(e,peakAt(e.timeMs),saved)&&
  (e.verifiedAttackDb===null||e.verifiedAttackDb===undefined)&&!e.clearAttack&&e.evidence?.repeatBlocked===false);
 const shadowProofs=[];const usedShadow=new Set(),usedLabels=new Set();
 for(const p of pending){
  const proof=window.__shadowEvents.find(e=>e.kind==='on'&&e.midi===p.midi&&e.clearAttack===true&&
   Number.isFinite(e.verifiedAttackDb)&&e.verifiedAttackDb>=-62.6&&e.verifiedAttackDb<=0&&
   e.attackMidi===p.midi&&e.clearAttackMidi===p.midi&&e.dominantMidi===p.midi&&e.repeatBlocked===false&&e.strongKeys===1&&
   Number.isFinite(e.frameT)&&Number.isFinite(p.frameT)&&Math.abs((e.frameT-p.frameT)-256/22050)<1e-6&&
   e.hop-p.hop===1&&!usedShadow.has(e)&&gateAllows(e,peakAt(e.timeMs),saved));
  const off=state.events.some(e=>e.kind==='off'&&e.midi===p.midi&&e.hop>p.hop&&(!proof||e.hop<=proof.hop));
  const sameHopHighRetrigger=state.events.some(e=>e.kind==='off'&&e.midi===p.midi&&(e.hop===p.hop||proof&&e.hop===proof.hop));
  const sameHopShadowRetrigger=window.__shadowEvents.some(e=>e.kind==='off'&&e.midi===p.midi&&(e.hop===p.hop||proof&&e.hop===proof.hop));
  const priorRawOn=state.events.some(e=>e.kind==='on'&&e.midi===p.midi&&e.hop<p.hop&&
   !state.events.some(o=>o.kind==='off'&&o.midi===p.midi&&o.hop>e.hop&&o.hop<p.hop));
  const priorShadowOn=window.__shadowEvents.some(e=>e.kind==='on'&&e.midi===p.midi&&e.hop<p.hop&&
   !window.__shadowEvents.some(o=>o.kind==='off'&&o.midi===p.midi&&o.hop>e.hop&&o.hop<p.hop));
  const priorOn=state.events.some(e=>e.kind==='on'&&e.midi===p.midi&&e.hop<p.hop&&
   !state.events.some(o=>o.kind==='off'&&o.midi===p.midi&&o.hop>e.hop&&o.hop<p.hop)&&gateAllows(e,peakAt(e.timeMs),saved));
  const competingHighOn=state.events.some(e=>e.kind==='on'&&e.midi!==p.midi&&e.hop>=p.hop&&(!proof||e.hop<=proof.hop));
  const competingShadow=window.__shadowEvents.some(e=>e.kind==='on'&&e.midi!==p.midi&&e.hop>=p.hop&&(!proof||e.hop<=proof.hop));
  if(proof&&!off&&!sameHopHighRetrigger&&!sameHopShadowRetrigger&&!priorRawOn&&!priorShadowOn&&!priorOn&&!competingHighOn&&!competingShadow){
   usedShadow.add(proof);
   const label=labels.find(l=>l.note===p.midi&&proof.timeMs>=pcmOffset+l.arrival&&proof.timeMs<pcmOffset+Math.min(l.arrival+93.75,l.next??Infinity)&&!gated.matches.some(m=>m.id===l.id)&&!usedLabels.has(l.id));
   if(label)usedLabels.add(label.id);
   shadowProofs.push({midi:p.midi,pendingHop:p.hop,proofHop:proof.hop,lagHops:proof.hop-p.hop,pendingTimeMs:p.timeMs,deliveryMs:proof.timeMs,pendingFrameT:p.frameT,proofFrameT:proof.frameT,
    pendingVerifiedAttackDb:p.verifiedAttackDb??null,pendingClearAttack:p.clearAttack,pendingEvidence:p.evidence,proofVerifiedAttackDb:proof.verifiedAttackDb,proofClearAttack:proof.clearAttack,attackMidi:proof.attackMidi,clearAttackMidi:proof.clearAttackMidi,dominantMidi:proof.dominantMidi,peakDb:proof.peakDb,repeatBlocked:proof.repeatBlocked,repeatMidi:proof.repeatMidi,strongKeys:proof.strongKeys,
    actualSavedGatePass:gateAllows(proof,peakAt(proof.timeMs),saved),strictLabelHit:label?.id??null,strictLabelFalse:!label});
  }
 }
 return {caseId,saved,pcmOffsetMs:pcmOffset,setterDelayMs:earlySetter?-1:setterDelay,targetDb,packetMs,callbackMs,steadyReference:earlySetter,
  raw,fullSpeakerGate:gated,rawOnCount:state.events.filter(e=>e.kind==='on').length,
  falseEventIds:gated.extras.map(e=>'on-'+e.midi+'@'+e.timeMs),deniedUnverifiedActive:pending.length,timeline:state.events,shadowEvents:window.__shadowEvents,
  shadowProofs};
}
try{
 const output=[];
 for(const targetDb of [-62,-55]){
  const clip=buildClip(targetDb,targetDb-8);
  for(const saved of [3,4,5])output.push(await executeOne(saved,0,0,targetDb,clip,true,labelNotes,'piano-arpeggio'));
 }
 for(const bgmDb of [-62,-50,-42]){
  for(const bgmOffset of [0,1.5,3]){
   for(const saved of [4,5]){
    const musicOnly=buildClip(-62,-70,{withNotes:false,bgmDb,bgmOffset});
    output.push(await executeOne(saved,0,0,bgmDb,musicOnly,true,[],'jazzify-dm7-g7-only-'+bgmDb+'-'+bgmOffset));
    const paired=buildClip(-62,-70,{withNotes:true,bgmDb,bgmOffset});
    output.push(await executeOne(saved,0,0,-62,paired,true,labelNotes,'piano-plus-dm7-g7-'+bgmDb+'-'+bgmOffset));
   }
  }
 }
 for(const saved of [4,5])output.push(await executeOne(saved,0,0,-62,noiseClip(-62),true,[],'noise-only'));
 const weakPiano=buildClip(-62,-70),weakBgm=buildClip(-62,-70,{withNotes:true,bgmDb:-62,bgmOffset:1.5}),silentBgm=buildClip(-62,-70,{withNotes:false,bgmDb:-62,bgmOffset:1.5});
 for(const saved of [4,5]){
  output.push(await executeOne(saved,0,0,-62,weakPiano,true,labelNotes,'piano-40ms-callback',40));
  output.push(await executeOne(saved,0,0,-62,weakBgm,true,labelNotes,'piano-plus-dm7-g7-40ms-callback',40));
  output.push(await executeOne(saved,0,0,-62,silentBgm,true,[],'dm7-g7-only-40ms-callback',40));
 }
 // Same BGM/offset/noise subset in full S3 mode for comparison with the S3-threshold shadow.
 for(const [bgmDb,bgmOffset] of [[-62,1.5],[-42,1.5]]){
  const control=buildClip(-62,-70,{withNotes:false,bgmDb,bgmOffset});
  output.push(await executeOne(3,0,0,bgmDb,control,true,[],'jazzify-dm7-g7-only-s3-'+bgmDb+'-'+bgmOffset));
  const paired=buildClip(-62,-70,{withNotes:true,bgmDb,bgmOffset});
  output.push(await executeOne(3,0,0,-62,paired,true,labelNotes,'piano-plus-dm7-g7-s3-'+bgmDb+'-'+bgmOffset));
 }
 const keyboard=fetchNsynth('https://huggingface.co/datasets/vvolhejn/nsynth/resolve/main/nsynth-train/audio2/keyboard_acoustic_000/060-025.mp3','1771ed444f27928910564b3d38ab345f5f9944f6a9ed42a35679d50e8c1f15a3');
 const transferNotes=[72,65,71,64,69,62,67,60];
 const transferLabels=transferNotes.map((note,k)=>({id:'keyboard-transfer-'+k,note,arrival:k*93.75,next:k<7?(k+1)*93.75:null}));
 const keyboardPhrase=nsynthPhrase(keyboard,60,transferNotes,-62);
 const keyboardMixed=mixBgmAndNoise(keyboardPhrase,-62,1.5,-70);
 const keyboardNoPlayer=mixBgmAndNoise(new Float32Array(keyboardPhrase.length),-62,1.5,-70);
 const sampleCallbackMs=512/SR*1000;
 output.push(await executeOne(3,0,0,-62,keyboardPhrase,true,transferLabels,'nsynth-keyboard-S3-reference'));
 for(const saved of [4,5]){
  output.push(await executeOne(saved,0,0,-62,keyboardPhrase,true,transferLabels,'nsynth-keyboard-descending-jumps'));
  output.push(await executeOne(saved,0,0,-62,keyboardMixed,true,transferLabels,'nsynth-keyboard-plus-dm7-g7--62-1.5'));
  output.push(await executeOne(saved,0,0,-62,keyboardNoPlayer,true,[],'nsynth-keyboard-dm7-g7-only'));
  output.push(await executeOne(saved,0,0,-62,keyboardMixed,true,transferLabels,'nsynth-keyboard-plus-dm7-g7-40ms-callback',40));
  output.push(await executeOne(saved,0,0,-62,keyboardNoPlayer,true,[],'nsynth-keyboard-dm7-g7-only-40ms-callback',40));
  for(const phase of [0,3.2,6.4]){
   output.push(await executeOne(saved,phase,0,-62,keyboardPhrase,true,transferLabels,'nsynth-keyboard-10.67ms-phase-'+phase,sampleCallbackMs));
  }
  output.push(await executeOne(saved,0,0,-62,keyboardMixed,true,transferLabels,'nsynth-keyboard-plus-dm7-g7-10.67ms',sampleCallbackMs));
  output.push(await executeOne(saved,0,0,-62,keyboardNoPlayer,true,[],'nsynth-keyboard-dm7-g7-only-10.67ms',sampleCallbackMs));
 }
 const guitar=fetchNsynth('https://huggingface.co/datasets/vvolhejn/nsynth/resolve/main/nsynth-train/audio2/guitar_acoustic_000/060-025.mp3','0568a11e4975f60e702379cd4f54533308c27241db22d31231bf0157ee1b47e2');
 const flute=fetchNsynth('https://huggingface.co/datasets/vvolhejn/nsynth/resolve/main/nsynth-train/audio2/flute_acoustic_000/060-025.mp3','f1e7d4c796416e24fcadc2d5d0f52b07964255777cfec1749f01158df546d614');
 const repeatLabels=Array.from({length:8},(_,k)=>({id:'repeat-'+k,note:60,arrival:k*93.75,next:k<7?(k+1)*93.75:null}));
 const singleLabel=[{id:'sustain-0',note:60,arrival:0,next:null}];
 for(const [instrument,source] of [['guitar',guitar],['flute',flute]]){
  const phrase=nsynthPhrase(source,60,NOTES,-62);
  const repeats=nsynthPhrase(source,60,Array(8).fill(60),-62,4500,3600);
  const sourceRms=Math.sqrt(source.slice(0,Math.min(SR,source.length)).reduce((a,x)=>a+x*x,0)/Math.min(SR,source.length));
  const n=Math.min(source.length,Math.round(SR*1.2)),sustain=new Float32Array(n+Math.round(SR*.35)),scale=10**(-62/20)/Math.max(1e-12,sourceRms);
  for(let i=0;i<n;i++)sustain[i]=source[i]*scale;
  for(const saved of [4,5]){
   output.push(await executeOne(saved,0,0,-62,phrase,true,labelNotes,instrument+'-nsynth-phrase'));
   output.push(await executeOne(saved,0,0,-62,repeats,true,repeatLabels,instrument+'-nsynth-same-pitch-repeat'));
   output.push(await executeOne(saved,0,0,-62,sustain,true,singleLabel,instrument+'-nsynth-sustain-tail'));
  }
 }
 for(const paired of output.filter(x=>x.caseId.includes('-plus-dm7-g7-'))){
  let control;
  if(paired.caseId.startsWith('nsynth-keyboard-')&&paired.caseId.includes('40ms-callback'))control=output.find(x=>x.saved===paired.saved&&x.caseId==='nsynth-keyboard-dm7-g7-only-40ms-callback');
  else if(paired.caseId.startsWith('nsynth-keyboard-')&&paired.caseId.includes('10.67ms'))control=output.find(x=>x.saved===paired.saved&&x.caseId==='nsynth-keyboard-dm7-g7-only-10.67ms');
  else if(paired.caseId.startsWith('nsynth-keyboard-'))control=output.find(x=>x.saved===paired.saved&&x.caseId==='nsynth-keyboard-dm7-g7-only');
  else if(paired.caseId.includes('40ms-callback'))control=output.find(x=>x.saved===paired.saved&&x.caseId==='dm7-g7-only-40ms-callback');
  else {
   const parts=paired.caseId.match(/^(.+)-plus-dm7-g7-(-?\d+)-([0-9.]+)$/);if(!parts)continue;
   const bgmDb=parts[2],bgmOffset=parts[3];
   control=output.find(x=>x.saved===paired.saved&&x.caseId==='jazzify-dm7-g7-only-'+bgmDb+'-'+bgmOffset);
  }
  for(const proof of paired.shadowProofs){
   proof.sameMidiBgmOnlyGateEvent=control?.fullSpeakerGate.extras.some(e=>e.midi===proof.midi&&Math.abs(e.timeMs-proof.deliveryMs)<=93.75)??false;
   proof.incrementalStrictHit=Boolean(proof.strictLabelHit)&&!proof.sameMidiBgmOnlyGateEvent;
  }
 }
 const rows=output.map(x=>({caseId:x.caseId,saved:x.saved,targetDb:x.targetDb,packetMs:x.packetMs,callbackMs:x.callbackMs,rawOnCount:x.rawOnCount,
  rawMatches:x.raw.matches.map(m=>[m.id,Number(m.delayMs.toFixed(1))]),rawMisses:x.raw.misses,
  gatedMatches:x.fullSpeakerGate.matches.map(m=>[m.id,Number(m.delayMs.toFixed(1))]),gatedMisses:x.fullSpeakerGate.misses,
  falseEventIds:x.falseEventIds,shadowOn:x.shadowEvents.filter(e=>e.kind==='on').map(e=>({midi:e.midi,hop:e.hop,
   verifiedAttackDb:e.verifiedAttackDb,clearAttack:e.clearAttack})),shadowProofs:x.shadowProofs,
  deniedUnverifiedActive:x.deniedUnverifiedActive}));
 console.log(JSON.stringify({study:'exact inline pitchplease-voice.html module; repo PitchPlease JS/WASM/piano.bin; Fuchs SF2 16th notes; no production edits',
  shadow:'separate standard-3 onset tracker over the exact same high-sensitivity detector frame.probs; shadow-only, no production behavior change',
  timing:'one immediate-setter path per selected sensitivity to isolate high-sensitivity candidate and same-frame standard-3 shadow behavior',
  sample:'pinned FuchsMoehrFeltPianoLite.sf2 plus SHA-verified NSynth keyboard/guitar/flute samples (synthetic splice/transposition where noted), MIDI 60,62,64,65,67,69,71,72, 93.75ms spacing; actual Jazzify public/Dm7-G7 Loop.mp3 (master blob 80762fbec49109b61af66ec708baab8ca69e30a5) decoded mono/48kHz and mixed at -62/-50/-42 dBFS RMS across 0/1.5/3s excerpts; deterministic no-player noise control',
  gate:'VoiceInputAudioPolicy + VoiceSpeakerInputGate semantics replicated from master; saved sensitivity used for native gate in both arms; no-headphones route; phrase-volume default .7; simulated only',
  rows},null,2));
}finally{try{unlinkSync(inlinePath);}catch{}}
