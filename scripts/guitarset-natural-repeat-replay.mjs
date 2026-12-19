// Frozen master detector on naturally recorded GuitarSet clips. Research only.
import {readFileSync} from 'node:fs';import {fileURLToPath} from 'node:url';
import {unpackModel} from '../ios/Jazzify/Resources/pitchplease/engine/models.js';
import {parseWeights,createResampler} from '../ios/Jazzify/Resources/pitchplease/engine/incport-wasm.js';
import * as api from '../ios/Jazzify/Resources/pitchplease/engine/enhanced-detector.js';
const root=process.env.GUITARSET_DIR, rows=JSON.parse(readFileSync(root+'/selected.json','utf8'));
const p=fileURLToPath(new URL('../ios/Jazzify/Resources/pitchplease/',import.meta.url)),b=readFileSync(p+'models/piano.bin'),m=unpackModel(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'piano'),parsed=parseWeights(m.manifest,m.weights),wasmModule=new WebAssembly.Module(readFileSync(p+'engine/incport.wasm'));
function detect(pcm){
 const d=api.createEnhancedPitchPleaseDetector(parsed,{wasmModule,createResampler,initialSensitivity:3}),tr=api.createPolyOnsetTracker(),{thresholds,config}=api.scalePolyOnsetForSensitivity(3),lev=new Float32Array(128),events=[];
 let held=-120,until=0,active=0,silent=0;
 for(let i=0;i<pcm.length;i+=480){const block=pcm.subarray(i,i+480);for(let j=0;j<block.length;j+=240){const half=block.subarray(j,j+240),now=(i+j+half.length)/48;let p=0;for(const x of half)p+=x*x;let v=Math.sqrt(p/half.length),db=v>1e-12?20*Math.log10(v):-120;if(db>held||now>=until){held=db;until=now+180}}
  if(active>0)silent=0;else{let sum=0;for(const x of block)sum+=x*x;silent=sum/Math.max(1,block.length)<6.31e-9?silent+block.length:0;if(silent>19200)continue}
  for(const f of d.push(block)){api.fillLevelsFromPitchPleaseProbs(lev,f.probs);api.stepPolyOnsetTracker(tr,lev,thresholds,config,(note,detail,clear)=>{active++;events.push({note,deliveryMs:(i+block.length)/48,detail:detail??null,clear,normal:held>=-35.6||(Number.isFinite(detail)&&detail<=0&&detail>=(clear?-62.6:-51.6))})},()=>{active=Math.max(0,active-1)},0,f)}
 }return events;
}
for(const row of rows){const b=readFileSync(root+'/'+row.raw_name),x=new Float32Array(b.length/4);for(let i=0;i<x.length;i++)x[i]=b.readFloatLE(i*4);
 const firstMs=400+(row.first_s-row.clip_start_s)*1000, secondMs=400+(row.second_s-row.clip_start_s)*1000, nextMs=row.next_s?400+(row.next_s-row.clip_start_s)*1000:Infinity;
 const labels=[{id:'first',note:Math.round(row.midi),arrivalMs:firstMs,endMs:Math.min(firstMs+93.75,secondMs)},{id:'second',note:Math.round(row.midi),arrivalMs:secondMs,endMs:Math.min(secondMs+93.75,nextMs)}];
 for(const gain of [.1,.02,.01]){const n=Math.ceil((19200+x.length+9600)/480)*480,pcm=new Float32Array(n);for(let i=0;i<x.length;i++)pcm[19200+i]=x[i]*gain;const events=detect(pcm),raw=labels.map(l=>({id:l.id,matches:events.filter(e=>e.note===l.note&&e.deliveryMs>=l.arrivalMs&&e.deliveryMs<l.endMs)}));
  console.log(JSON.stringify({track:row.track,player:row.player,group:row.group,source_sha256:row.recording_sha256,gain,labels,raw,events,rms_change_db:row.observed_rms_change_db}));
 }
}
