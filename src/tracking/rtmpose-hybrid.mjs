// Experimental single-person RTMPose-S on the original-resolution moving crop.
// PoseNet remains responsible for acquisition, ambiguous scenes and periodic checks.
// Identical 8/5 Hz standard sample schedule; no extra temporal interpolation.
import {focusPick,focusNext,focusFrame} from './subject.mjs';
import {dist,tracked} from './geometry.mjs';

export const BODY_SCORE_MIN=.30;
export const GLOBAL_INTERVAL=10;
const BODY=[11,12,13,14,15,16,23,24,25,26,27,28];
const TORSO=[11,12,23,24];
export function qualityCrop(lock,t,W,H,predict=false){
 const b=lock?.box,dt=predict?t-lock.t:0;
 if(!b||!(W>0&&H>0)||![b.x,b.y,b.w,b.h,b.size,lock.vx,lock.vy,dt].every(Number.isFinite)||dt<0)return null;
 const cx=(b.x+b.w/2+lock.vx*dt)*W,cy=(b.y+b.h/2+lock.vy*dt)*H;
 let cw=Math.max(.15*H,Math.max(b.w*W,b.h*H,(lock.boxSize??0)*H)*(predict?1.9:1.6)+Math.min(.1*H,Math.hypot(lock.vx*W,lock.vy*H)*dt*.42));
 let ch=cw/.75,x=Math.floor(cx-cw/2),y=Math.floor(cy-ch/2);cw=Math.ceil(cw);ch=Math.ceil(ch);
 if(!(cw>0&&ch>0)||x>=W||y>=H||x+cw<=0||y+ch<=0)return null;
 return {x:x/W,y:y/H,w:cw/W,h:ch/H};
}
// A compatibility mapping for the old geometry gates, NOT probability or
// calibrated confidence. Keep the actual SimCC score for diagnostics.
// Missing/low-score points remain missing. Never mark them interpolated.
export function compatiblePose(native){
 return Array.from({length:33},(_,i)=>{
  const p=native?.[i],v=p?.nativeScore??p?.visibility;
  if(!p||!Number.isFinite(v)||v<BODY_SCORE_MIN||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)return null;
  return {x:p.x,y:p.y,visibility:Math.min(1,.53+(v-BODY_SCORE_MIN)*.65),nativeScore:v,engine:'rtmpose-s'};
 });
}
export function qualityLock(native,lock,t,ar,predict=false){
 if(!lock)return null;
 const p=compatiblePose(native),dt=predict?t-lock.t:0,b=lock.box;
 const torso=TORSO.filter(i=>p[i]&&tracked(lock.p[i],.42));
 if(torso.length<3||p.filter(Boolean).length<8)return null;
 const e=torso.reduce((sum,i)=>sum+dist(p[i],{x:lock.p[i].x+lock.vx*dt,y:lock.p[i].y+lock.vy*dt},ar),0)/torso.length;
 if(e>Math.max(.018,b.size*(predict?.4:.28)))return null;
 const chosen=focusPick([p],predict?lock:{...lock,t:t-.04},t,ar).lock;
 return !chosen?null:predict?chosen:{...chosen,vx:lock.vx,vy:lock.vy};
}
export async function qualityFrame({scan,refine,previous,t,ar,searchAt,index,motion=[],W,H}){
 let f,accepted=false,attempts=0;
 const attempt=async(lock,predict)=>{
  const roi=qualityCrop(lock,t,W,H,predict);if(!roi)return null;
  attempts++;
  const raw=await refine(roi);
  return qualityLock(raw,lock,t,ar,predict);
 };
 // Every tenth observation and after a gap, retain the original wide-search
 // checks. If the single-person estimate is rejected, use the baseline.
 if(previous&&t-previous.t<=.32&&t>=previous.t&&index%GLOBAL_INTERVAL!==0){
  const lock=await attempt(previous,true);
  if(lock){accepted=true;f={lock,searchAt,crop:focusNext(lock,ar),ambiguous:false};}
 }
 if(!f){
  f=await focusFrame(scan,previous,t,ar,searchAt,index,motion,{fast:false});
  if(f.lock&&!f.ambiguous){
   const lock=await attempt(f.lock,false);
   if(lock){accepted=true;f={...f,lock};}
  }
 }
 return {...f,qualityAccepted:accepted,qualityAttempts:attempts};
}
