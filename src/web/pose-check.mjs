// Independent static review: only original measured rows select an ROI; no
// interpolated joints or new measurements are fed into the dynamic score.
import {tracked,dist} from '../tracking/geometry.mjs';

import {focusRect} from '../tracking/subject.mjs';
export const BODY=[11,12,13,14,15,16,23,24,25,26,27,28];
const TORSO=[11,12,23,24], finite=Number.isFinite;
const good=(p,i,c=.53)=>tracked(p?.[i],p?.[i]?.engine==='rtmpose'?.3:c)&&!p[i].filled;
const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const angle=(a,b,ar)=>Math.atan2((a.x-b.x)*ar,b.y-a.y)*180/Math.PI;
const horizontal=(a,b,ar)=>Math.atan2(b.y-a.y,(b.x-a.x)*ar)*180/Math.PI;
const fold=a=>((a+90)%180+180)%180-90;
export function measuredBox(r,ar,height=720){
 if(!r||r.segment==null||r.multiple||r.decodeMissing||!r.focus?.box||!TORSO.every(i=>good(r.pose,i,.58)))return null;
 const b=r.focus.box,ps=BODY.filter(i=>good(r.pose,i,.53)).map(i=>r.pose[i]);
 if(ps.length<7)return null;
 const left=Math.min(b.x,...ps.map(p=>p.x)),right=Math.max(b.x+b.w,...ps.map(p=>p.x));
 const top=Math.min(b.y,...ps.map(p=>p.y)),bottom=Math.max(b.y+b.h,...ps.map(p=>p.y));
 const extent=Math.max((right-left)*ar,bottom-top);
 if(![left,right,top,bottom,extent].every(finite)||extent*height<72||left<0||top<0||right>1||bottom>1)return null;
 const torso=dist(mid(r.pose[11],r.pose[12]),mid(r.pose[23],r.pose[24]),ar);
 if(torso*height<20)return null;
 return {cx:(left+right)/2,cy:(top+bottom)/2,extent,torso,quality:ps.reduce((s,p)=>s+p.visibility,0)/BODY.length,px:extent*height};
}
export function candidateFrames(rows,review,ar,height){
 const valid=rows.map(r=>({r,b:measuredBox(r,ar,height)})).filter(q=>q.b);
 const chosen=[];
 const score=q=>q.b.quality+.15*Math.min(1,q.b.px/240);
 const pick=(target,label,window=.55)=>{
  const available=valid.filter(q=>!chosen.some(c=>Math.abs(c.t-q.r.t)<.65)&&(!finite(target)||Math.abs(q.r.t-target)<=window));
  available.sort((a,b)=>(score(b)-score(a))+(finite(target)? .20*(Math.abs(a.r.t-target)-Math.abs(b.r.t-target)):0));
  const q=available[0];if(q)chosen.push({t:q.r.t,label,segment:q.r.segment});
 };
 const turns=review?.turns??[];
 for(const sign of [-1,1]){
  const t=turns.filter(q=>q.sign===sign).sort((a,b)=>a.deviation-b.deviation)[0];
  if(t)pick(t.at,sign<0?'Neigung bildlinks':'Neigung bildrechts');
 }
 if(turns.length)pick(turns[Math.floor(turns.length/2)].start,'Wechselkandidat im Bild');
 if(finite(review?.focus?.at))pick(review.focus.at,'Coaching-Stelle');
 if(valid.length)pick(null,'Gut sichtbare Haltung');
 // Show a few spread-out samples even when turn classification is uncertain.
 if(valid.length>1)for(const f of [.25,.72]){
  if(chosen.length>=4)break;
  pick(valid[Math.floor((valid.length-1)*f)].r.t,'Weitere Haltung',1.0);
 }
 return chosen.slice(0,5).sort((a,b)=>a.t-b.t);
}
export function nearestMeasured(rows,t,ar,height,maxGap=.15){
 let r=null;
 // Do not skip a closest ambiguous sample to borrow another skier's ROI.
 for(const q of rows)if(!r||Math.abs(q.t-t)<Math.abs(r.t-t))r=q;
 return r&&Math.abs(r.t-t)<=maxGap&&measuredBox(r,ar,height)?r:null;
}
export function poseCrops(box,ar){return [1.6,2.0].map(f=>focusRect(box.cx,box.cy,Math.max(.15,Math.min(1,box.extent*f)),ar));}
export function remapLandmarks(landmarks,roi){
 return Array.from({length:33},(_,i)=>{
 const q=landmarks?.[i], confidence=Math.min(q?.visibility??0,q?.presence??1);
 return q&&confidence>=.53&&[q.x,q.y].every(finite)&&q.x>=0&&q.x<=1&&q.y>=0&&q.y<=1?{x:roi.x+q.x*roi.w,y:roi.y+q.y*roi.h,visibility:confidence}:null;
 });
}
function matches(p,raw,box,ar){
 const common=TORSO.filter(i=>good(p,i)&&good(raw,i,.58));
 if(common.length<3)return false;
 return common.reduce((s,i)=>s+dist(p[i],raw[i],ar),0)/common.length<=box.extent*.28;
}
export function acceptConsensus(a,b,row,box,ar){
 if(!matches(a,row.pose,box,ar)||!matches(b,row.pose,box,ar))return null;
 const pose=Array.from({length:33},(_,i)=>good(a,i)&&good(b,i)&&dist(a[i],b[i],ar)<=box.extent*.075?{...mid(a[i],b[i]),visibility:Math.min(a[i].visibility,b[i].visibility),engine:a[i].engine}:null);
 if(!TORSO.every(i=>good(pose,i))||BODY.filter(i=>good(pose,i)).length<6)return null;
 return pose;
}
function projectedJoints(p,ar){
 const o={};const len=TORSO.every(i=>good(p,i))?dist(mid(p[11],p[12]),mid(p[23],p[24]),ar):0;
 for(const [k,[a,b,c]] of Object.entries({kl:[23,25,27],kr:[24,26,28],hl:[11,23,25],hr:[12,24,26]})){
  if(![a,b,c].every(i=>good(p,i)))continue;
  const u=p[a],v=p[b],w=p[c],la=dist(u,v,ar),lb=dist(w,v,ar);
  if(Math.min(la,lb)<Math.max(.013,len*.19))continue;
  const dot=((u.x-v.x)*(w.x-v.x)*ar*ar+(u.y-v.y)*(w.y-v.y))/(la*lb);
  o[k]=180-Math.acos(Math.max(-1,Math.min(1,dot)))*180/Math.PI;
 }
 if(TORSO.every(i=>good(p,i))){const a=mid(p[11],p[12]),b=mid(p[23],p[24]);if(b.y-a.y>.02)o.tr=Math.abs(angle(a,b,ar));}
 return o;
}
export function staticMetrics(pose,a,b,ar,view='unknown',dir=0){
 const jm=projectedJoints(pose,ar),j1=projectedJoints(a,ar),j2=projectedJoints(b,ar),out=[];
 const put=(label,value,unit,detail,ids,fn,tol)=> {
  if(!ids.every(i=>good(pose,i))||!finite(value))return;
  const x=fn(a),y=fn(b);if(!finite(x)||!finite(y)||Math.abs(x-y)>tol)return;
  out.push({label,value,unit,detail,ids});
 };
 const knees=[['kl','Knie links',[23,25,27]],['kr','Knie rechts',[24,26,28]],['hl','Hüfte links',[11,23,25]],['hr','Hüfte rechts',[12,24,26]]];
 for(const [k,label,ids] of knees)put(label+' · Beugung im Bild',jm[k],'°','0° = gestreckt in Projektion; kein anatomischer 3D-Winkel.',ids,p=>p===a?j1[k]:j2[k],15);
 put('Rumpfneigung',jm.tr,'°','Zur Bildsenkrechten, nicht zum Hang.',TORSO,p=>p===a?j1.tr:j2.tr,10);
 const torso=p=>dist(mid(p[11],p[12]),mid(p[23],p[24]),ar);
 const spread=p=>Math.abs(p[27].x-p[28].x)*ar/torso(p);
 const spine=[...TORSO,27,28];
 if(spine.every(i=>good(pose,i)))put('Knöchelabstand',spread(pose),'× Rumpf','Horizontal im Bild, nicht die tatsächliche Skistandbreite.',spine,p=>spine.every(i=>good(p,i))?spread(p):null,.20);
 const diff=p=>Math.abs(fold(horizontal(p[11],p[12],ar)-horizontal(p[23],p[24],ar)));
 if(view==='broad'&&TORSO.every(i=>good(pose,i)))put('Schulter-/Beckenlinie',diff(pose),'°','Winkel zwischen projizierten Linien, nicht 3D-Rotation.',TORSO,p=>TORSO.every(i=>good(p,i))?diff(p):null,12);
 const fore=p=>dir*(mid(p[23],p[24]).x-mid(p[27],p[28]).x)*ar/torso(p);
 if(view==='profile'&&dir&&spine.every(i=>good(pose,i)))put('Vor-/Rücklage-Indiz',fore(pose),'× Rumpf','Hüfte relativ zu Knöcheln im Bild; positiv ≈ vorn. Kein Schwerpunkt oder Druck.',spine,p=>spine.every(i=>good(p,i))?fore(p):null,.2);
 return out;
}
const HEAVY_SHA='64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b';
let pendingModel=null;
async function getHeavyModel(){
 if(!pendingModel)pendingModel=(async()=>{
  const base=new URL('./',location.href);
  const {FilesetResolver,PoseLandmarker}=await import(new URL('vision_bundle.mjs',base).href);
  const parts=await Promise.all(['pose-heavy.part-00','pose-heavy.part-01'].map(async name=>{
   const r=await fetch(new URL(name,base));if(!r.ok)throw Error('Modelldatei '+r.status);return new Uint8Array(await r.arrayBuffer());
  }));
  const bytes=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let offset=0;
  for(const p of parts){bytes.set(p,offset);offset+=p.length;}
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==HEAVY_SHA)throw Error('Pose-Modell: Prüfsumme falsch');
  const files=await FilesetResolver.forVisionTasks(base.href.replace(/\/$/,''));
  return PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetBuffer:bytes,delegate:'CPU'},runningMode:'IMAGE',numPoses:1,minPoseDetectionConfidence:.35,minPosePresenceConfidence:.35,outputSegmentationMasks:false});
 })().catch(e=>{pendingModel=null;throw e;});
 return pendingModel;
}
let rtmRunner=null,rtmBoot=null;
function createRtmRunner(onProgress){
 const worker=new Worker(new URL('pose-rtm-worker.mjs',location.href),{type:'module'});
 let seq=0,dead=false;const pending=new Map(),canvas=document.createElement('canvas');canvas.width=192;canvas.height=256;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 const close=()=>{dead=true;worker.terminate();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('RTMPose geschlossen'));}pending.clear();};
 worker.onerror=close;
 worker.onmessage=({data})=>{const p=pending.get(data.id);if(!p)return;if(data.progress!=null){onProgress?.(data.progress);return;}clearTimeout(p.timer);pending.delete(data.id);data.error?p.reject(Error(data.error)):p.resolve(data.result);};
 const request=(kind,args,transfer=[])=>new Promise((resolve,reject)=>{
  if(dead)return reject(Error('RTMPose nicht verfügbar'));const id=++seq,timer=setTimeout(()=>{pending.delete(id);close();reject(Error('RTMPose Zeitlimit'));},kind==='init'?120000:12000);
  pending.set(id,{timer,resolve,reject});worker.postMessage({id,kind,args},transfer);
 });
 const mean=[123.675,116.28,103.53],std=[58.395,57.12,57.375];
 return {name:'RTMPose-M · WASM',boot:()=>request('init',[]),close,detectOriginal:async(video,box,factor)=>{
  const W=video.videoWidth,H=video.videoHeight,side=Math.max(.15,Math.min(1,box.extent*factor))*H,cw=side,ch=side/.75;
  const x=box.cx*W-cw/2,y=box.cy*H-ch/2;
  ctx.fillStyle='#000';ctx.fillRect(0,0,192,256);ctx.drawImage(video,-x/cw*192,-y/ch*256,W/cw*192,H/ch*256);
  const rgba=ctx.getImageData(0,0,192,256).data,n=192*256,buf=new Float32Array(n*3);
  for(let c=0;c<3;c++)for(let i=0;i<n;i++)buf[c*n+i]=(rgba[4*i+c]-mean[c])/std[c];
  return request('frame',[buf.buffer,{x:x/W,y:y/H,w:cw/W,h:ch/H}],[buf.buffer]);
 }};
}
export async function getStaticModel(onProgress){
 if(!rtmBoot){
  rtmRunner=createRtmRunner(onProgress);
  rtmBoot=rtmRunner.boot().then(()=>rtmRunner).catch(e=>{rtmRunner?.close();rtmRunner=null;rtmBoot=null;throw e;});
 }
 return rtmBoot;
}
function cropCanvas(video,roi,max=480){
 const sw=video.videoWidth*roi.w,sh=video.videoHeight*roi.h,r=Math.min(1,max/Math.max(sw,sh));
 const canvas=document.createElement('canvas');canvas.width=Math.max(2,Math.round(sw*r));canvas.height=Math.max(2,Math.round(sh*r));
 canvas.getContext('2d').drawImage(video,roi.x*video.videoWidth,roi.y*video.videoHeight,sw,sh,0,0,canvas.width,canvas.height);
 return canvas;
}
const LINKS=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,29],[27,31],[28,30],[28,32]];
export function snapshot(video,roi,pose,metrics){
 const canvas=cropCanvas(video,roi,720);const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 const xy=p=>[(p.x-roi.x)/roi.w*w,(p.y-roi.y)/roi.h*h];const sc=Math.max(1,w/260);
 g.strokeStyle='#c9fa76';g.fillStyle='#f0ffd7';g.lineWidth=2*sc;
 for(const [a,b] of LINKS)if(good(pose,a)&&good(pose,b)){g.beginPath();g.moveTo(...xy(pose[a]));g.lineTo(...xy(pose[b]));g.stroke();}
 for(const i of [...new Set(LINKS.flat())])if(good(pose,i)){g.beginPath();g.arc(...xy(pose[i]),3.2*sc,0,2*Math.PI);g.fill();}
 // Draw the same supported projected joint angles in the still image.
 g.font='bold '+Math.max(11,12*sc)+'px sans-serif';g.lineJoin='round';
 for(const [i,m] of metrics.filter(m=>m.ids.length===3&&m.unit==='°').entries()){
  const [ia,ib,ic]=m.ids,[ax,ay]=xy(pose[ia]),[bx,by]=xy(pose[ib]),[cx,cy]=xy(pose[ic]);
  let x=Math.atan2(ay-by,ax-bx),y=Math.atan2(cy-by,cx-bx),d=((y-x+Math.PI*3)%(Math.PI*2))-Math.PI;
  const rad=Math.min(Math.hypot(ax-bx,ay-by),Math.hypot(cx-bx,cy-by))*.25;
  g.strokeStyle='#76e7ed';g.beginPath();g.arc(bx,by,rad,x,x+d,d<0);g.stroke();
  const text=Math.round(m.value/5)*5+'°',tx=Math.min(w-32*sc,Math.max(4,bx+(i%2?7:-28)*sc)),ty=Math.min(h-4,Math.max(14,by-7*sc));
  g.strokeStyle='#102029';g.lineWidth=3*sc;g.strokeText(text,tx,ty);g.fillStyle='#eefbff';g.fillText(text,tx,ty);
 }
 return canvas;
}
export async function refineStatic(model,video,row,context){
 const ar=video.videoWidth/video.videoHeight,box=measuredBox(row,ar,video.videoHeight);if(!box)return null;
 const rois=poseCrops(box,ar),poses=[];
 for(let i=0;i<rois.length;i++){
  const roi=rois[i];
  if(model.detectOriginal)poses.push(await model.detectOriginal(video,box,[1.6,2][i]));
  else{const cut=cropCanvas(video,roi),result=model.detect(cut);poses.push(result.landmarks?.length===1?remapLandmarks(result.landmarks[0],roi):[]);}
  // Let the browser render between the bounded two passes.
  await new Promise(r=>setTimeout(r,0));
 }
 const [a,b]=poses,pose=acceptConsensus(a,b,row,box,ar);
 if(!pose)return {canvas:snapshot(video,rois[1],[],[]),metrics:[],count:0};
 const metrics=staticMetrics(pose,a,b,ar,context?.view,context?.dir);
 return {canvas:snapshot(video,rois[1],pose,metrics),metrics,count:BODY.filter(i=>good(pose,i)).length,px:Math.round(box.px)};
}
