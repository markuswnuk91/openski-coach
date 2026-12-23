// Display-only person-box assistance. No function in this module accepts or
// returns scoring/pose overrides; original PoseNet rows are authoritative.
import {square,iou,clamp} from './box-person.mjs';
export const INTERVAL=.45;
const cx=b=>b.x+b.w/2,cy=b=>b.y+b.h/2;
const maxSize=(b,ar)=>Math.max(b.w*ar,b.h);
const valid=q=>q&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&q.visibility>=.53&&q.x>=0&&q.x<=1&&q.y>=0&&q.y<=1&&!q.filled;
const contains=(b,q,pad=0)=>q.x>=b.x-pad*b.w&&q.x<=b.x+b.w*(1+pad)&&q.y>=b.y-pad*b.h&&q.y<=b.y+b.h*(1+pad);
function union(a,b){
 const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),r=Math.max(a.x+a.w,b.x+b.w),d=Math.max(a.y+a.h,b.y+b.h);
 return {x,y,w:r-x,h:d-y};
}
export function poseEnvelope(lock){
 if(!lock?.box||!Array.isArray(lock.p))return null;
 const pts=lock.p.filter(valid),torso=[11,12,23,24].map(i=>lock.p[i]).filter(valid);
 if(torso.length<2||pts.length<4)return null;
 const x=Math.min(...pts.map(q=>q.x)),y=Math.min(...pts.map(q=>q.y)),r=Math.max(...pts.map(q=>q.x)),d=Math.max(...pts.map(q=>q.y));
 return {box:union(lock.box,{x,y,w:r-x,h:d-y}),pts,torso};
}
export function detectorRegion(lock,ar){
 const e=poseEnvelope(lock);if(!e)return null;
 return square({x:cx(e.box),y:cy(e.box)},clamp(maxSize(e.box,ar)*2.5+.035,.23,1),ar);
}
// Require agreement with independently estimated torso and other visible
// landmarks; reject competing candidates and cut/implausibly huge detections.
export function matchDetected(boxes,lock,ar){
 const e=poseEnvelope(lock);if(!e)return null;
 const size=maxSize(e.box,ar),list=boxes.filter(b=>!b.clipped&&b.score>=.25).map(b=>{
  const ratio=maxSize(b,ar)/size,d=Math.hypot((cx(b)-cx(e.box))*ar,cy(b)-cy(e.box))/size;
  const torso=e.torso.filter(q=>contains(b,q,.10)).length/e.torso.length,body=e.pts.filter(q=>contains(b,q,.18)).length/e.pts.length;
  return {b,d,ratio,torso,body,cost:d+.30*(1-body)+.12*Math.abs(Math.log(ratio))-.14*b.score};
 }).filter(q=>q.ratio>=.55&&q.ratio<=1.85&&q.d<=.46&&q.torso>=.75&&q.body>=.65).sort((a,b)=>a.cost-b.cost);
 if(!list.length||list[1]&&list[1].cost-list[0].cost<.13&&iou(list[0].b,list[1].b)<.55)return null;
 const {x,y,w,h,score}=list[0].b;return {x,y,w,h,score};
}
function validReuse(s,e,t,segment,ar){
 if(!s?.detection||segment!==s.segment||t-s.t>.65||t<s.t)return false;
 const a=s.base,b=e.box,sz=maxSize(a,ar),ratio=maxSize(b,ar)/sz;
 return ratio>=.55&&ratio<=1.8&&Math.hypot((cx(a)-cx(b))*ar,cy(a)-cy(b))<=sz*.85;
}
function transformBox(b,a,e,ar){
 const s=clamp(maxSize(e,ar)/maxSize(a,ar),.6,1.7),w=Math.min(1,b.w*s),h=Math.min(1,b.h*s);
 const x=cx(e)+(cx(b)-cx(a))*s,y=cy(e)+(cy(b)-cy(a))*s;
 return {x:clamp(x-w/2,0,1-w),y:clamp(y-h/2,0,1-h),w,h};
}
// 'boxes' null = no detector invocation; [] = a fresh miss. Reuse never
// survives a fresh miss, loss of a pose, time gap or segment switch.
export function assistPreview(lock,boxes,previous,t,segment,ar){
 const e=poseEnvelope(lock);
 if(!e)return {state:null,visual:null};
 let detection=null,mode='pose-only',state=previous;
 if(boxes!==null){
  detection=matchDetected(boxes,lock,ar);
  state=detection?{detection,base:e.box,t,segment}:null;
  if(detection)mode='box-observed';
 }else if(validReuse(previous,e,t,segment,ar)){
  detection=transformBox(previous.detection,previous.base,e.box,ar);mode='box-following';
 }else state=null;
 const envelope=detection?union(e.box,detection):e.box;
 const old=previous?.previewSize;
 const previousSize=previous?.segment===segment&&t-(previous.lastT??t)<=.24?old:0;
 const size=Math.max(clamp(maxSize(envelope,ar)*1.55+.02,.14,1),Number.isFinite(previousSize)?previousSize*.94:0);
 const roi=square({x:cx(envelope),y:cy(envelope)},size,ar);
 // Preserve a small amount of visual crop history only; never bridge a
 // missing pose into a claimed person or fabricate joints.
 return {state:{...(state??{}),segment,previewSize:size,lastT:t},visual:{roi,box:detection??e.box,mode}};
}
