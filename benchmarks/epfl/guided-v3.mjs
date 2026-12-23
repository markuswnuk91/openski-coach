// Experimental selected-driver tracker. Image features propose a moving crop;
// only a separately detected, geometrically plausible pose can produce KPIs.
import {focusRect,focusClamp,focusUnique,focusPredict,focusPick} from '../../src/tracking/subject.mjs';
import {dist} from '../../src/tracking/geometry.mjs';

const med=a=>{const s=[...a].sort((a,b)=>a-b),n=s.length;return n?n%2?s[n>>1]:(s[n/2-1]+s[n/2])/2:NaN;};
const hypot=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=focusClamp;
const patchRadius=3;
function reduce(f){
 const w=Math.floor(f.w/2),h=Math.floor(f.h/2),gray=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=2*y*f.w+2*x;gray[y*w+x]=(f.gray[i]+f.gray[i+1]+f.gray[i+f.w]+f.gray[i+f.w+1]+2)>>2;
 }
 return {gray,w,h};
}
const pyramid=f=>[f,reduce(f),reduce(reduce(f))];
function inside(f,x,y,r=patchRadius){return x>=r&&y>=r&&x<f.w-r&&y<f.h-r;}
function descriptor(f,x,y){
 x=Math.round(x);y=Math.round(y);if(!inside(f,x,y))return null;
 const a=new Float32Array(49);let k=0,sum=0,q=0;
 for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){const v=f.gray[(y+j)*f.w+x+i];a[k++]=v;sum+=v;q+=v*v;}
 const m=sum/49,sd=Math.sqrt(Math.max(0,q-sum*m));if(sd<35)return null;
 for(let i=0;i<49;i++)a[i]=(a[i]-m)/sd;
 return a;
}
function correlation(f,x,y,a){
 if(!inside(f,x,y))return -2;
 let k=0,sum=0,sq=0,dot=0;
 for(let j=-3;j<=3;j++)for(let i=-3;i<=3;i++){
  const v=f.gray[(y+j)*f.w+x+i];sum+=v;sq+=v*v;dot+=v*a[k++];
 }
 const n=Math.sqrt(Math.max(0,sq-sum*sum/49));return n>35?dot/n:-2;
}
function matchLevel(A,B,p,guess,radius){
 const x=Math.round(p.x),y=Math.round(p.y),a=descriptor(A,x,y);if(!a)return null;
 const cx=Math.round(guess.x),cy=Math.round(guess.y);let best=null;
 const candidates=[];
 for(let yy=Math.max(3,cy-radius);yy<=Math.min(B.h-4,cy+radius);yy++)for(let xx=Math.max(3,cx-radius);xx<=Math.min(B.w-4,cx+radius);xx++){
  const score=correlation(B,xx,yy,a);
  if(score<.58)continue;
  const item={x:xx,y:yy,score};candidates.push(item);
  if(!best||score>best.score)best=item;
 }
 if(!best)return null;
 let alternative=-1;
 for(const q of candidates)if(hypot(q,best)>4)alternative=Math.max(alternative,q.score);
 return {...best,margin:best.score-alternative};
}
// Coarse-to-fine normalized patch matching, then a short full-resolution
// backwards check. No optical-flow vector is ever treated as a joint.
function matchPoint(A,B,p,guess,radius){
 let level=radius>30?2:radius>13?1:0,best=null;
 // Tiny targets may disappear in a quarter-size pyramid; fall back to level 1.
 for(let l=level;l>=0;l--){
  const scale=2**l,origin={x:p.x/scale,y:p.y/scale};
  const predicted=best?{x:best.x*2,y:best.y*2}:{x:guess.x/scale,y:guess.y/scale};
  const r=best?3:Math.min(32,Math.ceil(radius/scale));
  const result=matchLevel(A[l],B[l],origin,predicted,r);
  if(!result){if(best)return null;continue;}
  best=result;
 }
 if(!best||best.score<.76||best.margin<.045)return null;
 const back=matchLevel(B[0],A[0],best,p,5);
 if(!back||back.score<.74||hypot(back,p)>2.5)return null;
 return {from:p,to:{x:best.x,y:best.y},score:best.score};
}
function featureScore(f,x,y){
 let xx=0,yy=0,xy=0;const {gray,w}=f;
 for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
  const k=(y+j)*w+x+i,dx=gray[k+1]-gray[k-1],dy=gray[k+w]-gray[k-w];xx+=dx*dx;yy+=dy*dy;xy+=dx*dy;
 }
 return (xx+yy-Math.sqrt((xx-yy)**2+4*xy*xy))/2;
}
export function selectFeatures(frame,box,{max=22}={}){
 const x0=Math.max(4,Math.ceil(box.x*frame.w)),x1=Math.min(frame.w-5,Math.floor((box.x+box.w)*frame.w));
 const y0=Math.max(4,Math.ceil(box.y*frame.h)),y1=Math.min(frame.h-5,Math.floor((box.y+box.h)*frame.h));
 if(x1<x0||y1<y0)return [];
 const step=Math.max(1,Math.floor(Math.min(x1-x0,y1-y0)/22)),candidates=[];
 for(let y=y0;y<=y1;y+=step)for(let x=x0;x<=x1;x+=step){
  const score=featureScore(frame,x,y);if(score>160&&descriptor(frame,x,y))candidates.push({x,y,score});
 }
 candidates.sort((a,b)=>b.score-a.score);const best=[];
 const spacing=Math.max(4,Math.min(12,Math.min(x1-x0,y1-y0)*.20));
 for(const q of candidates){if(best.some(p=>hypot(p,q)<spacing))continue;best.push({x:q.x,y:q.y});if(best.length>=max)break;}
 return best;
}
const px=(q,f)=>({x:q.x*f.w,y:q.y*f.h});
const norm=(q,f)=>({x:q.x/f.w,y:q.y/f.h});
function rectCenter(b){return {x:b.x+b.w/2,y:b.y+b.h/2};}
function tightBox(box,ar){
 // Features should come from the clothing/torso rather than background between
 // the skis or long, independently moving limbs. Fall back to the inner body.
 const pts=[11,12,23,24].map(i=>box.p?.[i]).filter(q=>q&&q.visibility>=.45);
 if(pts.length>=3){
  const x0=Math.min(...pts.map(q=>q.x)),x1=Math.max(...pts.map(q=>q.x));
  const y0=Math.min(...pts.map(q=>q.y)),y1=Math.max(...pts.map(q=>q.y));
  const c={x:(x0+x1)/2,y:(y0+y1)/2},w=Math.max(.012/ar,x1-x0+box.size*.08/ar),h=Math.max(.022,y1-y0+box.size*.08);
  return {x:clamp(c.x-w/2,0,1-w),y:clamp(c.y-h/2,0,1-h),w,h};
 }
 const c=rectCenter(box),w=Math.max(.012/ar,box.w*.72),h=Math.max(.022,box.h*.65);
 return {x:clamp(c.x-w/2,0,1-w),y:clamp(c.y-h/2,0,1-h),w,h};
}
export function seedAnchor(frame,center,size,ar,body=null,t=0){
 const box=body?tightBox(body,ar):focusRect(center.x,center.y,clamp(size*.44,.018,.10),ar);
 return {frame,pyr:pyramid(frame),points:selectFeatures(frame,box),center,size,t,vx:0,vy:0,valid:true};
}
// RANSAC over translation and isotropic scale. Estimate robust crop geometry,
// not body motion or camera orientation. Rotation/nonrigid disagreement is rejected.
export function robustTransform(pairs,center,sizePx){
 if(pairs.length<3)return null;
 const tol=Math.max(2.5,Math.min(9,sizePx*.075)),hypotheses=[1];
 for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){
  const a=pairs[i],b=pairs[j],d=hypot(a.from,b.from);
  if(d<Math.max(7,sizePx*.12))continue;
  const s=hypot(a.to,b.to)/d;if(s>=.72&&s<=1.40)hypotheses.push(s);
 }
 let best=null;
 for(const scale of hypotheses){
  const shifts=pairs.map(q=>({x:q.to.x-center.x-scale*(q.from.x-center.x),y:q.to.y-center.y-scale*(q.from.y-center.y)}));
  // Try individual translation hypotheses as well as coordinate-wise median.
  const dx=med(shifts.map(q=>q.x)),dy=med(shifts.map(q=>q.y));
  for(const z of [{x:dx,y:dy},...shifts]){
   const inliers=pairs.filter((q,i)=>Math.hypot(shifts[i].x-z.x,shifts[i].y-z.y)<=tol);
   const cost=inliers.reduce((a,q)=>a+Math.hypot(q.to.x-center.x-scale*(q.from.x-center.x)-z.x,q.to.y-center.y-scale*(q.from.y-center.y)-z.y),0)+Math.abs(Math.log(scale))*.1;
   if(!best||inliers.length>best.inliers.length||inliers.length===best.inliers.length&&cost<best.cost)best={scale,dx:z.x,dy:z.y,inliers,cost};
  }
 }
 if(!best||best.inliers.length<3||best.inliers.length/pairs.length<.55)return null;
 const dx=med(best.inliers.map(q=>q.to.x-center.x-best.scale*(q.from.x-center.x)));
 const dy=med(best.inliers.map(q=>q.to.y-center.y-best.scale*(q.from.y-center.y)));
 return {...best,dx,dy};
}
export function followAnchor(prev,frame,t){
 if(!prev?.valid||!prev.frame||frame.w!==prev.frame.w||frame.h!==prev.frame.h||!prev.points.length||t<=prev.t||t-prev.t>.46)return null;
 const dt=t-prev.t,ar=frame.w/frame.h,B=pyramid(frame),C=px(prev.center,frame);
 const radius=clamp(Math.round(prev.size*frame.h*.75+18),12,95);
 const pairs=prev.points.flatMap(point=>{const g={x:point.x+prev.vx*dt*frame.w,y:point.y+prev.vy*dt*frame.h};const q=matchPoint(prev.pyr,B,point,g,radius);return q?[q]:[];});
 const m=robustTransform(pairs,C,prev.size*frame.h);
 if(!m||m.inliers.length<Math.max(3,Math.ceil(prev.points.length*.32)))return null;
 const center=norm({x:C.x+m.dx,y:C.y+m.dy},frame);
 if(center.x<0||center.x>1||center.y<0||center.y>1)return null;
 // Nonrigid feature spacing is not reliable body scale; only allow image
 // motion to increase or preserve the crop estimate, never shrink it.
 const size=clamp(prev.size*Math.max(1,.75+.25*m.scale),.018,1);
 return {frame,pyr:B,points:m.inliers.map(q=>q.to),center,size,t,
  vx:.5*prev.vx+.5*clamp((center.x-prev.center.x)/dt,-1.7,1.7),
  vy:.5*prev.vy+.5*clamp((center.y-prev.center.y)/dt,-1.7,1.7),valid:true,inliers:m.inliers.length};
}
export function guidedCrop(center,size,ar){return focusRect(center.x,center.y,clamp(size*2.15+.035,.19,1),ar);}
const credible=q=>q&&q.visibility>=.50&&q.x>=0&&q.x<=1&&q.y>=0&&q.y<=1;
function extent(b,ar){
 const pts=[0,11,12,13,14,15,16,23,24,25,26,27,28].map(i=>b.p?.[i]).filter(credible);
 const x=Math.min(b.x,...pts.map(p=>p.x)),y=Math.min(b.y,...pts.map(p=>p.y));
 const r=Math.max(b.x+b.w,...pts.map(p=>p.x)),d=Math.max(b.y+b.h,...pts.map(p=>p.y));
 return {x,y,w:r-x,h:d-y,size:Math.max((r-x)*ar,d-y,b.size)};
}
function anatomy(b,roi,ar){
 const p=b.p,ids=[0,11,12,13,14,15,16,23,24,25,26,27,28],n=ids.filter(i=>credible(p?.[i])).length;
 const ankles=[27,28].filter(i=>credible(p?.[i])).length,knees=[25,26].filter(i=>credible(p?.[i])).length;
 const e=extent(b,ar),pad=Math.min(.025,roi.h*.07);
 const clipped=(roi.x>1e-5&&e.x-roi.x<pad/ar)||(roi.y>1e-5&&e.y-roi.y<pad)||
 (roi.x+roi.w<.99999&&roi.x+roi.w-e.x-e.w<pad/ar)||(roi.y+roi.h<.99999&&roi.y+roi.h-e.y-e.h<pad);
 return {n,ankles,knees,e,clipped,complete:!clipped&&ankles>=1&&knees>=1&&n>=7,quality:n+ankles*1.5+knees*.5-(clipped?5:0)};
}
function previewCrop(b,bodySize,ar){
 const e=extent(b,ar),c=rectCenter(e);
 return focusRect(c.x,c.y,clamp(Math.max(bodySize,e.size)*1.8+.025,.17,1),ar);
}
function conservativeSize(previous,observed,complete){
 // Large/sudden movement or a newly visible limb expands immediately. Only
 // complete poses may slowly shrink; cropped or occluded poses cannot.
 return clamp(Math.max(observed,previous*(complete?.94:1)),.018,1);
}
function choose(poses,center,size,ar,{initial=false,tap=null,crop=null,recovery=false}={}){
 const candidates=focusUnique(poses,ar).map(b=>{
  const c=rectCenter(b),d=dist(c,center,ar);
  return {b,c,d,error:d+(initial?0:.025*Math.abs(Math.log(b.size/size)))};
 }).filter(q=>{
  const {b,c,d}=q;
  if(initial){
   const pad=Math.max(.008,b.size*.16);
   return tap&&tap.x>=b.x-pad/ar&&tap.x<=b.x+b.w+pad/ar&&tap.y>=b.y-pad&&tap.y<=b.y+b.h+pad&&
    // Avoid a partial body on the edge of a too-small initial crop.
    (!crop||((b.y-crop.y)>crop.h*.025&&(crop.y+crop.h-b.y-b.h)>crop.h*.025)||crop.h>.8);
  }
  return d<=Math.max(.022,Math.min(recovery?.18:.12,size*(recovery?1.12:.72)))&&b.size>=size*.44&&b.size<=size*2.2;
 }).sort((a,b)=>a.error-b.error);
 if(!candidates.length)return {lock:null,ambiguous:false};
 if(candidates[1]&&candidates[1].error-candidates[0].error<Math.max(.012,size*.17))return {lock:null,ambiguous:true};
 const b=candidates[0].b;
 return {lock:{...b,box:b},ambiguous:false};
}
export async function initializeGuided(scan,frame,tap,t,ar){
 let hit=null;
 for(const size of [.24,.40,.65,1]){
  const roi=focusRect(tap.x,tap.y,size,ar);
  const candidate=choose(await scan(roi),tap,size,ar,{initial:true,tap,crop:roi});
  if(candidate.ambiguous)return null;
  if(candidate.lock){const q=anatomy(candidate.lock,roi,ar); if(!hit||q.quality>hit.quality)hit={...candidate.lock,quality:q.quality};if(q.complete)break;}
 }
 const c=hit?rectCenter(hit.box):{x:tap.x,y:tap.y},size=hit?extent(hit,ar).size:.10;
 const a=seedAnchor(frame,c,size,ar,hit?.box,t);
 // A click without sufficient texture AND no plausible pose cannot identify anyone.
 if(!hit&&a.points.length<3)return null;
 return {anchor:a,confirmed:hit?{...hit,t,vx:0,vy:0}:null,confirmedAt:hit?t:null,lastT:t,seedOnly:!hit};
}
export async function guidedFrame(scan,state,frame,t,ar){
 if(!state)return {lock:null,ambiguous:false,lost:true,visual:null,state:null};
 const prev=state.anchor,tracked=followAnchor(prev,frame,t);
 let predicted=tracked??(t===prev?.t?prev:null);
 // Brief pose-based recovery only near last confirmed selected target.
 if(!predicted&&state.confirmed&&t-state.confirmed.t<=.72){
  const q=state.confirmed,dt=t-q.t,c=rectCenter(q.box);
  predicted={center:{x:clamp(c.x+q.vx*dt,0,1),y:clamp(c.y+q.vy*dt,0,1)},size:q.boxSize??prev.size??q.size,t,vx:q.vx,vy:q.vy};
 }
 // Without either connected visual features or a recent verified location, do
 // not jump to another visible person or invent a crop. User can reselect.
 if(!predicted)return {lock:null,ambiguous:false,lost:true,visual:null,state:null};
 // Blend the image proposal with recent body motion when both agree.
 // If image points drift away from the latest pose, keep the body prediction
 // as a competing local proposal, not a global reassignment.
 const prior=state.confirmed;
 let center=predicted.center;
 if(tracked&&prior&&t-prior.t<=.40){
  const dt=t-prior.t,c=rectCenter(prior.box),p={x:clamp(c.x+prior.vx*dt,0,1),y:clamp(c.y+prior.vy*dt,0,1)};
  const d=dist(center,p,ar);
  if(d<Math.max(.035,predicted.size*.7))center={x:.65*center.x+.35*p.x,y:.65*center.y+.35*p.y};
 }
 const bodySize=Math.max(predicted.size,prior?.boxSize??0);
 let roi=guidedCrop(center,bodySize,ar);
 const identitySize=prior?.size??predicted.size;
 // The established pose tracker stays authoritative. If tracked features
 // disagree, sample its independent prediction; avoid hard-locking to snow.
 let hit=choose(await scan(roi),center,identitySize,ar);
 let quality=hit.lock?anatomy(hit.lock,roi,ar):null;
 if(prior&&t-prior.t<=.80){
  const poseLocal=focusPredict(prior,t,ar);
  const c=poseLocal?rectCenter(poseLocal):null;
  const disagrees=c&&dist(center,c,ar)>Math.max(.025,prior.size*.27);
  // Periodic independent check also catches false but confident feature locks.
  const check=!quality?.complete||disagrees||!tracked||Math.floor(t*8)%8===0;
  if(check&&poseLocal){
   const ps=await scan(poseLocal),p=focusPick(ps,prior,t,ar);
   if(p.ambiguous)return {lock:null,ambiguous:true,lost:true,visual:null,state:null};
   const q=p.lock?anatomy(p.lock,poseLocal,ar):null;
   if(q&&(!quality||q.quality>=quality.quality-1)){
    hit=p;roi=poseLocal;quality=q;
   }
  }
  // Recover against the original view only while a recent selected pose can
  // constrain identity. A cold global search is never allowed.
  if(!quality?.complete&&!hit.ambiguous&&t-prior.t<=.65){
   const ps=await scan(null),p=focusPick(ps,prior,t,ar);
   if(p.ambiguous)return {lock:null,ambiguous:true,lost:true,visual:null,state:null};
   const q=p.lock?anatomy(p.lock,{x:0,y:0,w:1,h:1},ar):null;
   if(q&&(!quality||q.quality>quality.quality)){
    hit=p;roi=null;quality=q;
   }
  }
 }
 if(!hit.ambiguous&&(!quality||!quality.complete)){
  const wider=focusRect(center.x,center.y,clamp(bodySize*3.1+.055,.27,1),ar);
  if(!roi||wider.h>roi.h*1.12){
   const h=choose(await scan(wider),center,identitySize,ar,{recovery:true});
   const q=h.lock?anatomy(h.lock,wider,ar):null;
   if(h.ambiguous&&!hit.lock){hit=h;roi=wider;quality=null;}
   else if(q&&(!quality||q.quality>quality.quality)){hit=h;roi=wider;quality=q;}
  }
 }
 // Never use a crop-boundary-truncated estimate as a confirmed full body.
 if(quality?.clipped){hit={lock:null,ambiguous:false};quality=null;}
 if(hit.ambiguous)return {lock:null,ambiguous:true,lost:true,visual:null,state:null};
 if(hit.lock){
  const b=hit.lock,observed=rectCenter(b.box),dt=Math.max(.04,t-(state.confirmed?.t??state.lastT));
  const last=state.confirmed?rectCenter(state.confirmed.box):prev.center;
  const vx=clamp((observed.x-last.x)/dt,-1.7,1.7),vy=clamp((observed.y-last.y)/dt,-1.7,1.7);
  const size=conservativeSize(bodySize,quality.e.size,quality.complete);
  // Replenish features only on the confirmed body. Do not retain accidental
  // snow/background features once a plausible pose is available.
  let a=seedAnchor(frame,observed,size,ar,b.box,t);a.vx=vx;a.vy=vy;
  const lock={...b,t,vx,vy,boxSize:size};
  return {lock,ambiguous:false,lost:false,crop:roi,visual:{roi:previewCrop(b,size,ar),points:tracked?.inliers??0,features:tracked?.points.map(q=>norm(q,frame))??[],mode:tracked?'features':'pose'},state:{anchor:a,confirmed:lock,confirmedAt:t,lastT:t,seedOnly:false}};
 }
 if(tracked){
  // Features alone may hold the selected region for up to 0.8s from a
  // verified pose (or 1.2s after the initial tap); no joints are fabricated.
  const since=state.confirmedAt??state.lastT;
  const initialSince=state.seedAt??state.lastT;
  if(t-(state.seedOnly?initialSince:since)>(state.seedOnly?1.2:1.3))return {lock:null,ambiguous:false,lost:true,visual:null,state:null};
  return {lock:null,ambiguous:false,lost:false,crop:roi,visual:{roi:roi??guidedCrop(center,bodySize,ar),points:tracked.inliers,features:tracked.points.map(q=>norm(q,frame)),mode:'features-only'},state:{...state,anchor:tracked,lastT:t,seedAt:initialSince}};
 }
 if(state.confirmed&&t-state.confirmed.t<=.72)return {lock:null,ambiguous:false,lost:false,visual:null,state:{...state,lastT:t}};
 return {lock:null,ambiguous:false,lost:true,visual:null,state:null};
}
export function createVisualSampler(maxSide=768){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
 return video=>{
  const ratio=Math.min(1,maxSide/Math.max(video.videoWidth,video.videoHeight)),w=Math.max(8,Math.round(video.videoWidth*ratio)),h=Math.max(8,Math.round(video.videoHeight*ratio));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  ctx.drawImage(video,0,0,w,h);const rgba=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
  for(let i=0;i<gray.length;i++)gray[i]=(rgba[4*i]*77+rgba[4*i+1]*150+rgba[4*i+2]*29)>>8;
  return {gray,w,h};
 };
}
