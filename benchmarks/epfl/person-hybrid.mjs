import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync,spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
const sharp=require('sharp');
const project=path.resolve(process.argv[2]||'../openski-coach-dev');
const dataDir=path.resolve(process.argv[3]||'.');

const {focusFrame,focusBounds,focusRect,focusMotion,focusNext,focusUnique,focusPick,focusPredict}=await import(pathToFileURL(path.join(project,'src/tracking/subject.mjs')));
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
function visible(p,th=.53){return !!p&&!p.filled&&p.visibility>=th&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1}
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

const {longPlan,bridgePoses}=await import(pathToFileURL(path.join(project,'src/tracking/temporal.mjs')));
const [vid,split,mode,tapX,tapY]=process.argv.slice(4);
const selected={x:+tapX,y:+tapY};
const isGuided=mode!=='auto';
const tracker=null;
const video=path.join(dataDir,vid+'-'+split+'.mp4');
const {acquireBox,trackBox,poseCrop,choosePose,full,iou,updateBox,pickBox,square}=await import('./person-box.mjs');
const {createDetector}=await import('./nanodet-node.mjs');
const detector=isGuided?await createDetector(path.join(dataDir,'detector/nanodet.onnx')):null;
const meta=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height,r_frame_rate,nb_frames,duration','-of','json',video])).streams[0];
const [fpsN,fpsD]=meta.r_frame_rate.split('/').map(Number),fps=fpsN/fpsD,W=meta.width,H=meta.height,ar=W/H,frameSize=W*H*4;
const annotations=new Map(Object.values(labels[vid][split]).map(item=>[item.frame_idx,reference(item.annotation)]));
const standard=longPlan(+meta.duration).targets.map(t=>Math.min(+meta.nb_frames-1,Math.round(t*fps)));
const frameIndices=[...new Set([...standard,...annotations.keys()])].sort((a,b)=>a-b);
const select=frameIndices.map(i=>'eq(n,'+i+')').join('+');
const proc=spawn('ffmpeg',['-v','error','-threads','1','-i',video,'-vsync','0','-f','rawvideo','-pix_fmt','rgba','-'],{stdio:['ignore','pipe','inherit']});
let raw=Buffer.alloc(frameSize),offset=0,index=0,decoded=0,previous=null,searchAt=-Infinity,motionLast=null,segment=0,scans=0,locks=0;
const rows=[],elapsed=[]; let guided=null,stopped=false,previousGray=null; let lastDetectorAt=-Infinity, lastDirect=null,poseFallbacks=0,detectorCalls=0,detectorMs=0,detectedFrames=0,boxEvaluated=0,boxMatched=0,boxAll=0,boxGT=0,boxInside=0,allInside=0; let midpointImage=null,midpointIdx=null; let cropGT=0,cropInside=0,cropFrames=0,cropFull=0,stoppedAt=null;
async function runFrame(img){
 let idx=frameIndices[index],t=idx/fps,start=performance.now();const source=()=>sharp(img,{raw:{width:W,height:H,channels:4}});
 async function scan(roi){
  scans++;
  const r=roi??{x:0,y:0,w:1,h:1};
  let x=Math.max(0,Math.round(r.x*W)),y=Math.max(0,Math.round(r.y*H)),cw=Math.round(r.w*W),ch=Math.round(r.h*H);
  cw=Math.max(2,Math.min(W-x,cw));ch=Math.max(2,Math.min(H-y,ch));
  const ratio=Math.min(1,(roi?480:560)/Math.max(cw,ch)),w=Math.max(2,Math.round(cw*ratio)),h=Math.max(2,Math.round(ch*ratio));
  const pixels=await source().extract({left:x,top:y,width:cw,height:ch}).resize(w,h,{fit:'fill',kernel:'linear'}).ensureAlpha().raw().toBuffer();
  const a=pixels.buffer.slice(pixels.byteOffset,pixels.byteOffset+pixels.byteLength);
  const ps=await invoke('scan',[a,w,h,roi?{x:0,y:0,w,h}:null]);
  return ps.map(p=>p.map(q=>q&&({...q,x:(x+q.x*cw)/W,y:(y+q.y*ch)/H})));
 }
 const sw=144,sh=Math.max(40,Math.min(144,Math.round(sw*H/W)));
 const small=await source().resize(sw,sh,{fit:'fill',kernel:'linear'}).raw().toBuffer();
 const gray=new Uint8Array(sw*sh);
 for(let i=0;i<gray.length;i++)gray[i]=(small[4*i]*77+small[4*i+1]*150+small[4*i+2]*29)>>8;
 const motion=t-searchAt>=.85&&motionLast&&t-motionLast.t<.45?focusMotion(motionLast.gray,gray,sw,sh,ar):[];
 motionLast={gray,t};
 const prior=previous;
 let f;
 if(isGuided){
   const detect=async(r,min)=>{detectorCalls++;const tick=performance.now();try{return await detector(img,W,H,r,min);}finally{detectorMs+=performance.now()-tick;}};
   if(!stopped){
    let b=null,ambiguous=false,direct=false;
    if(!guided){
     if(t<=.25){guided=await acquireBox(detect,selected,t,ar);b=guided?.box??null;direct=!!b;}
     else {stopped=true;stoppedAt=t;}
    } else if(t-lastDetectorAt>=.26||!previous||t-previous.t>.30){
     const r=await trackBox(detect,guided,t,ar);
     if(r.box){guided=r.state;b=r.box;direct=true;}
     ambiguous=!!r.ambiguous;
    }
    if(direct){detectedFrames++;lastDetectorAt=t;lastDirect=b;}
    // If a valid pose already tracks the selected person, allow its established
    // temporal search to bridge detector misses. Do not cold-acquire a new skier.
    const recent=previous&&t-previous.t<=.70;
    let crop=null,p=null;
    if(b){
      crop=poseCrop(guided,ar);p=choosePose(await scan(crop),b,ar,focusUnique);
      if(!p||[25,26,27,28].filter(i=>visible(p.p[i])).length<2){
       const wider=poseCrop(guided,ar,2.25);if(wider.h>crop.h*1.1){const q=choosePose(await scan(wider),b,ar,focusUnique);if(q&&(!p||q.p.filter(z=>visible(z)).length>p.p.filter(z=>visible(z)).length)){p=q;crop=wider;}}
      }
    }
    if(recent&&!ambiguous&&(!p||p.p.filter(z=>visible(z)).length<8)){
      const q=await focusFrame(scan,previous,t,ar,searchAt,index,motion,{fast:false});
      searchAt=q.searchAt;const hit=q.lock;
      // Detector agreement, or continuity from a previously confirmed pose.
      if(hit&&(!b||choosePose([hit.p],b,ar,focusUnique))&&(!p||hit.p.filter(z=>visible(z)).length>p.p.filter(z=>visible(z)).length)){
       p=hit;crop=q.crop??focusNext(hit,ar);if(!direct)poseFallbacks++;
      }
    }
    if(p&&guided&&!direct){
     // Use actual pose support to bridge location, but never shrink from it.
     // No person-box prediction is scored as a skeleton.
     const e=p.box??p,c={x:e.x+e.w/2,y:e.y+e.h/2},last=guided.box;
     const w=Math.min(1,Math.max(e.w,last.w*.91)),h=Math.min(1,Math.max(e.h,last.h*.91));
     const box={x:Math.max(0,Math.min(1-w,c.x-w/2)),y:Math.max(0,Math.min(1-h,c.y-h/2)),w,h,score:.3};
     guided=updateBox(guided,box,t,ar);guided.envelope=Math.max(guided.envelope,Math.max(w*ar,h));
    }
    if(!p&&!b&&guided&&t-guided.t>1.0){stopped=true;stoppedAt=t;}
    // identity is evaluated only from observed detector outputs; missing detector
    // observations are misses and not interpolated into the box metric.
    const gt=annotations.get(idx);
    if(gt){
     const pts=gt.filter(p=>visible(p));boxGT+=pts.length;
     if(b&&pts.length){boxEvaluated++;const g=bbox(gt,ar),c={x:b.x+b.w/2,y:b.y+b.h/2},q={x:g.x+g.w/2,y:g.y+g.h/2};
       if(dist(c,q,ar)/g.scale<=.55&&iou(b,g)>.1)boxMatched++;
       const inside=pts.filter(p=>p.x>=b.x&&p.x<=b.x+b.w&&p.y>=b.y&&p.y<=b.y+b.h).length;boxInside+=inside;if(inside===pts.length)boxAll++;
     }
    }
    f={lock:p?{...p,box:p.box??p,t,vx:p.vx??guided?.vx??0,vy:p.vy??guided?.vy??0}:null,ambiguous,crop,visual:crop?{roi:crop}:null,detection:b};
   }else {const gt=annotations.get(idx);if(gt)boxGT+=gt.filter(p=>visible(p)).length;f={lock:null,ambiguous:false,lost:true};}
 }else f=await focusFrame(scan,prior,t,ar,searchAt,index,motion,{fast:false});
 const gt=annotations.get(idx);if(gt){
   const crop=f.visual?.roi??f.crop??(f.lock?focusNext(f.lock,ar):null),points=gt.filter(p=>visible(p));
   cropGT+=points.length;
   if(crop&&points.length){const covered=points.filter(p=>p.x>=crop.x&&p.x<=crop.x+crop.w&&p.y>=crop.y&&p.y<=crop.y+crop.h).length;cropInside+=covered;cropFrames++;if(covered===points.length)cropFull++;}
 }
 if(!isGuided)searchAt=f.searchAt;const lock=f.lock;
 if(lock){locks++;if(!prior||t-prior.t>.75)segment++;previous=lock;}
 const linked=lock||prior&&t-prior.t<=.46&&!f.ambiguous;
 const box=lock&&{x:lock.box.x,y:lock.box.y,w:lock.box.w,h:lock.box.h};
 rows.push({idx,t,pose:lock?.p??[],multiple:f.ambiguous,segment:linked?segment:null,face:lock?[lock.p[0],lock.p[2],lock.p[5],lock.p[7],lock.p[8]]:null,focus:lock?{ar,box,crop:f.crop,preview:focusNext(lock,ar)}:null});
 elapsed.push(performance.now()-start);index++;
 if(index%20===0)console.error('Video frames',index,'/',frameIndices.length);
}
for await (const chunk of proc.stdout){
 let i=0;
 while(i<chunk.length){
  const n=Math.min(frameSize-offset,chunk.length-i);chunk.copy(raw,offset,i,i+n);offset+=n;i+=n;
  if(offset===frameSize){if(index>0&&decoded===Math.round((frameIndices[index-1]+frameIndices[index])/2)&&decoded!==frameIndices[index-1]){midpointImage=Buffer.from(raw);midpointIdx=decoded;} if(decoded===frameIndices[index])await runFrame(raw);decoded++;offset=0;}
 }
}
if(index!==frameIndices.length)throw Error('Missing decoded frames: got '+index+', expected '+frameIndices.length);
const s=stats(),smooth=stats(), stabilized=bridgePoses(rows,ar);
for(let i=0;i<rows.length;i++){
 const r=rows[i],g=annotations.get(r.idx);if(!g)continue;
 record(s,g,r.focus?r.pose:null,ar,elapsed[i],r.multiple);
 record(smooth,g,r.focus?stabilized[i].pose:null,ar,elapsed[i],r.multiple);
}
console.log(JSON.stringify({backend,mode,poseFallbacks,detectorCalls,detectorMs,detectedFrames,boxEvaluated,boxMatched,boxAll,boxGT,boxInside,sequence:vid+'/'+split,seed:isGuided?selected:null,stoppedAt,cropGT,cropInside,cropFrames,cropFull,duration:+meta.duration,fps,standardObservations:standard.length,totalObservations:rows.length,annotations:annotations.size,locks,segments:segment,scans,processingMs:elapsed.reduce((a,b)=>a+b),method:'Actual videos, identical 8Hz and annotated observation times; manual seed, independent NanoDet boxes; missing pose/box counts as a miss; body-box matches and identityMatches are coarse proximity proxies; no GT supplied to tracker. Node one-thread WASM not phone timing.',raw:summarize(s),stabilized:summarize(smooth)},null,2));
