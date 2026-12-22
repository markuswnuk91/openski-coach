import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
const sharp=require('sharp');
const project=path.resolve(process.argv[2]||'../openski-coach-dev');
const dataDir=path.resolve(process.argv[3]||'.');
const limit=Number(process.argv[4]||0);
const {focusFrame,focusBounds,focusRect}=await import(pathToFileURL(path.join(project,'src/tracking/subject.mjs')));
const {measureJoints}=await import(pathToFileURL(path.join(project,'src/biomechanics/joints.mjs')));
const bodyMap=[[2,12],[3,14],[4,16],[6,11],[7,13],[8,15],[10,24],[11,26],[12,28],[13,23],[14,25],[15,27]];
const mapped=bodyMap.map(x=>x[1]);
const names={11:'shoulder_l',12:'shoulder_r',13:'elbow_l',14:'elbow_r',15:'wrist_l',16:'wrist_r',23:'hip_l',24:'hip_r',25:'knee_l',26:'knee_r',27:'ankle_l',28:'ankle_r'};
const val={'5UHRvqx1iuQ':[0,1],'oKQFABiOTw8':[0,1,2],'qxfgw1Kd98A':[0,1],'uLW74013Wp0':[0,1],'zW1bF2PsB0M':[0,1]};
const labels=JSON.parse(execFileSync('unzip',['-p',path.join(dataDir,'labels.zip')],{maxBuffer:10e6}));
const info=JSON.parse(fs.readFileSync(path.join(dataDir,'info.json')));
const html=fs.readFileSync(path.join(project,'assets/runtime-v08.html'),'utf8');
const readScript=id=>{const m=html.match(new RegExp('<script[^>]+id="'+id+'"[^>]*>([\\s\\S]*?)</script>'));if(!m)throw Error('Missing '+id);return m[1]};
const scripts=['tf-source','wasm-source','posenet-source'].map(readScript);
// Exact checked-in worker and model assets in a Node worker emulation. No browser/video timing.
globalThis.self=globalThis;
let imported=false;
globalThis.importScripts=()=>{
 if(imported)throw Error('Unexpected nested importScripts');
 imported=true;
 for(const [i,s] of scripts.entries())vm.runInThisContext(s,{filename:'bundled-runtime-'+i+'.js'});
 tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT',false);
 globalThis.process=undefined;
};
let out;
globalThis.postMessage=v=>out(v);
vm.runInThisContext(fs.readFileSync(path.join(project,'src/tracking/pose-worker.js'),'utf8'),{filename:'pose-worker.js'});
const invoke=(kind,args)=>new Promise((resolve,reject)=>{
 out=({result,error})=>error?reject(Error(error)):resolve(result);
 globalThis.onmessage({data:{kind,args,id:1}});
});
const nodeProcess=process;globalThis.require=require;globalThis.location={href:'http://localhost/pose-worker.js'};
const backend=await invoke('init',[scripts,JSON.parse(readScript('local-model')),false]);
globalThis.process=nodeProcess;
console.error('Backend:',backend);
function dist(a,b,ar){return Math.hypot((a.x-b.x)*ar,a.y-b.y)}
function visible(p,th=.53){return !!p&&p.visibility>=th&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1}
function reference(annotation){
 const p=[];
 for(const [i,j] of bodyMap){
  const [x,y,v]=annotation[i];
  p[j]={x,y,visibility:v===1?1:0};
 }
 return p;
}
function bbox(p,ar){
 const pts=p.filter(q=>visible(q));
 if(!pts.length)return null;
 const x=Math.min(...pts.map(q=>q.x)),y=Math.min(...pts.map(q=>q.y));
 const w=Math.max(...pts.map(q=>q.x))-x,h=Math.max(...pts.map(q=>q.y))-y;
 return {x,y,w,h,scale:Math.max(w*ar,h)};
}
const oracle=(p,ar)=>{const b=bbox(p.map(q=>q&&({...q,visibility:1})),ar);return focusRect(b.x+b.w/2,b.y+b.h/2,Math.max(.15,Math.min(1,b.scale*1.6)),ar)};
function stats(){return {n:0,locks:0,identityMatches:0,gt:0,pred:0,pck05:0,pck10:0,pck20:0,errors:[],joints:{},kpis:{},ambiguous:0,latencyMs:[]};}
const buckets={};
function arrstat(xs){if(!xs.length)return {n:0};const z=[...xs].sort((a,b)=>a-b);return {n:xs.length,mean:xs.reduce((a,b)=>a+b)/xs.length,median:z[Math.floor(z.length/2)],p90:z[Math.floor((z.length-1)*.9)]}}
function record(s,g,p,ar,elapsed,ambiguous){
 s.n++;s.latencyMs.push(elapsed);if(ambiguous)s.ambiguous++;
 const box=bbox(g,ar);
 if(!box||!(box.scale>0))return;
 let identity=false; if(p){s.locks++;
  const gd=[11,12,23,24].filter(i=>visible(g[i])&&visible(p[i]));
  if(gd.length>=2){const mean=gd.reduce((n,i)=>n+dist(g[i],p[i],ar),0)/gd.length;if(mean/box.scale<=.3){identity=true;s.identityMatches++;}}
 }
 for(const i of mapped){
  if(!visible(g[i]))continue;
  const j=s.joints[names[i]]??={gt:0,pred:0,pck10:0};s.gt++;j.gt++;
  if(!visible(p?.[i]))continue;
  const e=dist(g[i],p[i],ar)/box.scale;
  s.pred++;j.pred++;s.errors.push(e);if(e<=.05)s.pck05++;if(e<=.1){s.pck10++;j.pck10++;}if(e<=.2)s.pck20++;
 }
 const gm=measureJoints(g,ar),pm=p?measureJoints(p,ar):{};
 for(const k of Object.keys(gm)){
  if(!Number.isFinite(gm[k]))continue;
  const m=s.kpis[k]??={gt:0,pred:0,errors:[],matchedErrors:[]};m.gt++;
  if(Number.isFinite(pm[k])){m.pred++;m.errors.push(Math.abs(gm[k]-pm[k]));if(identity)m.matchedErrors.push(Math.abs(gm[k]-pm[k]));}
 }
}
function summarize(s){
 return {frames:s.n,locks:s.locks,identityMatches:s.identityMatches,ambiguous:s.ambiguous,
  visibleGT:s.gt,confidentPred:s.pred,pck05:s.pck05/s.gt,pck10:s.pck10/s.gt,pck20:s.pck20/s.gt,
  conditionalNormalizedError:arrstat(s.errors),joints:s.joints,
  kpis:Object.fromEntries(Object.entries(s.kpis).map(([k,v])=>[k,{gt:v.gt,pred:v.pred,errorDegrees:arrstat(v.errors),matchedErrorDegrees:arrstat(v.matchedErrors)}])),frameMs:arrstat(s.latencyMs)};
}
let count=0;
outer:for(const [vid,splits] of Object.entries(val))for(const split of splits) {
 const vf=info[vid].splits_info[split];const perspective=['front','side','back'].filter(k=>vf[k+'_view']).join('+')||'unknown';
 for(const [id,item] of Object.entries(labels[vid][split])) {
  if(process.env.DEBUG_FRAMES&&!process.env.DEBUG_FRAMES.split(',').includes(id))continue;
  const img=execFileSync('unzip',['-p',path.join(dataDir,'images.zip'),'Images_webp/'+vid+'/'+split+'/'+id+'.webp']);
  const {width:W,height:H}=await sharp(img).metadata(),ar=W/H;
  const gt=reference(item.annotation);let calls=0;
  const b=bbox(gt,ar);const sizeBucket=!b?'size-unknown':b.scale<.1?'size-small (<10% height)':b.scale<.25?'size-medium (10-25% height)':'size-large (>=25% height)';
  async function scan(roi){
   calls++;
   const r=roi??{x:0,y:0,w:1,h:1};
   let x=Math.max(0,Math.round(r.x*W)),y=Math.max(0,Math.round(r.y*H)),cw=Math.round(r.w*W),ch=Math.round(r.h*H);
   cw=Math.max(2,Math.min(W-x,cw));ch=Math.max(2,Math.min(H-y,ch));
   const ratio=Math.min(1,(roi?480:560)/Math.max(cw,ch)),w=Math.max(2,Math.round(cw*ratio)),h=Math.max(2,Math.round(ch*ratio));
   const pixels=await sharp(img).extract({left:x,top:y,width:cw,height:ch}).resize(w,h,{fit:'fill',kernel:'linear'}).ensureAlpha().raw().toBuffer();
   const a=pixels.buffer.slice(pixels.byteOffset,pixels.byteOffset+pixels.byteLength);
   let ps=await invoke('scan',[a,w,h,roi?{x:0,y:0,w,h}:null]);
   return ps.map(p=>p.map(q=>q&&({...q,x:(x+q.x*cw)/W,y:(y+q.y*ch)/H})));
  }
  let t=performance.now();
  // Independent image acquisition only: no previous tracking or future annotation.
  const result=await focusFrame(scan,null,0,ar,-Infinity,0,[],{fast:false});
  let elapsed=performance.now()-t;
  for(const name of ['overall',perspective,sizeBucket])record(buckets['unassisted/'+name]??=stats(),gt,result.lock?.p,ar,elapsed,result.ambiguous);
  t=performance.now();
  // Diagnostic upper bound: known annotation-based crop with no annotation-based keypoint substitution.
  const rr=oracle(gt,ar),poses=await scan(rr);
  // Best independent confidence candidate inside the known crop, not picked by reference error.
  const best=poses.map(p=>focusBounds(p,ar)).filter(Boolean).sort((a,b)=>b.score-a.score)[0];
  elapsed=performance.now()-t;
  if(process.env.DEBUG_OVERLAYS&&count<5){
   const points=(p,color)=>mapped.filter(i=>visible(p?.[i])).map(i=>`<circle cx="${p[i].x*W}" cy="${p[i].y*H}" r="6" fill="${color}" stroke="#111" stroke-width="2"/><text x="${p[i].x*W+7}" y="${p[i].y*H-7}" fill="${color}" stroke="black" stroke-width="1" paint-order="stroke" font-size="16">${names[i]}</text>`).join('');
   const svg=`<svg width="${W}" height="${H}"><rect x="${rr.x*W}" y="${rr.y*H}" width="${rr.w*W}" height="${rr.h*H}" fill="none" stroke="#06f" stroke-width="3"/>${points(gt,'#ffee32')}${points(best?.p,'#ff32cc')}${points(result.lock?.p,'#32ff65')}<rect x="0" y="0" width="650" height="42" fill="#222"/><text x="15" y="29" font-size="24" fill="white">yellow=truth, green=unassisted, magenta=oracle</text></svg>`;
   await sharp(img).composite([{input:Buffer.from(svg)}]).png().toFile(path.join(dataDir,'debug-'+id+'.png'));
  }
  for(const name of ['overall',perspective,sizeBucket])record(buckets['oracle/'+name]??=stats(),gt,best?.p,ar,elapsed,false);
  count++;
  if(count%10===0||count===1)console.error('Frames',count,'/152, last',id,'calls',calls);
  if(limit&&count>=limit)break outer;
 }
}
console.log(JSON.stringify({backend,frames:count,method:'Static frames, exact repository worker under Node; integer-cropped Sharp linear resampling approximates browser canvas; official held-out split; 12 corresponding body landmarks only; annotation-based crop labeled diagnostic; PCK denominator includes all visible GT points, missing predictions fail; normalized by maximum visible annotated body-point bbox side; angle errors conditional on both available, 2D only; no tracking/turn/skill ground truth',results:Object.fromEntries(Object.entries(buckets).map(([k,v])=>[k,summarize(v)]))},null,2));
