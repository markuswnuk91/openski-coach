import {center,bodyScale,dist,stabilize,tracked,blend} from "../biomechanics/metrics.mjs";
const LONG_MAX=120;
function longPlan(duration,start=0,{fallback=false,detail=true}={}){
 const safe=Math.max(0,Math.min(Number(start)||0,Math.max(0,duration-1)));
 const end=Math.min(duration,safe+LONG_MAX);
 // Default to fewer independent pose observations for long clips. Keep the
 // original cadence for short clips and the optional detail mode.
 const rate=fallback&&!detail?3:detail?(end-safe>45?5:8):(end-safe>20?4:8);
 return {start:safe,end,rate,targets:Array.from({length:Math.floor((end-safe)*rate)},(_,i)=>safe+(i+.5)/rate)};
}
function trackedSubject(candidates,previous,t,ar){
 const viable=candidates.flatMap(p=>{
  const c=center(p),sc=bodyScale(p,ar);
  return c?[{p,c,scale:sc}]:[];
 });
 if(!viable.length)return null;
 if(!previous||t-previous.t>.75)return viable.length===1?{...viable[0],t,vx:0,vy:0}:null;
 const dt=t-previous.t, pred={x:previous.c.x+previous.vx*dt,y:previous.c.y+previous.vy*dt};
 const radius=Math.min(.35,Math.max(.09,previous.scale*1.6)+.25*dt);
 const scored=viable
  .map(q=>({...q,gap:dist(q.c,pred,ar),error:dist(q.c,pred,ar)+.028*Math.abs(Math.log(q.scale/previous.scale))}))
  .filter(q=>q.gap<radius&&q.scale/previous.scale<2.1&&previous.scale/q.scale<2.1)
  .sort((a,b)=>a.error-b.error);
 if(!scored.length||scored[1]&&scored[1].error-scored[0].error<Math.max(.034,previous.scale*.28))return null;
 const q=scored[0], clamp=x=>Math.max(-1.6,Math.min(1.6,x));
 return {...q,t,vx:.55*previous.vx+.45*clamp((q.c.x-previous.c.x)/dt),vy:.55*previous.vy+.45*clamp((q.c.y-previous.c.y)/dt)};
}
function bridgePoses(rows,ar){
 const ids=[0,11,12,13,14,15,16,23,24,25,26,27,28];
 const base=stabilize(rows,ar);
 // Remove the baseline's limited interpolation so each bridge uses the same rules.
 for(const row of base)row.pose=row.pose.map(q=>q?.filled?undefined:q);
 const copy=base.map(row=>({...row,pose:[...row.pose]}));
 const maxGap=.46;
 for(let i=1;i<base.length-1;i++){
  const r=base[i];if(r.multiple||r.decodeMissing||r.segment==null)continue;
  for(const id of ids){
   if(tracked(r.pose[id]))continue;
   let a=i-1,b=i+1;
   while(a>0&&r.t-base[a].t<maxGap&&!tracked(base[a].pose[id])&&!base[a].multiple&&!base[a].decodeMissing&&base[a].segment===r.segment)a--;
   while(b<base.length-1&&base[b].t-r.t<maxGap&&!tracked(base[b].pose[id])&&!base[b].multiple&&!base[b].decodeMissing&&base[b].segment===r.segment)b++;
   const A=base[a],B=base[b],u=A.pose[id],v=B.pose[id];
   if(!tracked(u,.60)||!tracked(v,.60)||B.t-A.t>maxGap||
      base.slice(a,b+1).some(q=>q.multiple||q.decodeMissing||q.segment!==r.segment))continue;
   const ca=center(A.pose),cb=center(B.pose);if(!ca||!cb)continue;
   const sc=(bodyScale(A.pose,ar)+bodyScale(B.pose,ar))/2;
   const za={x:u.x-ca.x,y:u.y-ca.y},zb={x:v.x-cb.x,y:v.y-cb.y};
   if(dist(za,zb,ar)>Math.max(.045,sc*.8)||dist(ca,cb,ar)>.31)continue;
   const q=blend(u,v,(r.t-A.t)/(B.t-A.t),true);
   copy[i].pose[id]=q;
  }
 }
 return copy;
}
function upperNearest(rows,t){
 let lo=0,hi=rows.length;
 while(lo<hi){const m=(lo+hi)>>1;if(rows[m].t<t)lo=m+1;else hi=m;}
 return lo;
}
export {LONG_MAX,longPlan,trackedSubject,bridgePoses,upperNearest};
