import {ids,blend,tracked,quantile,med,dist,center,bodyScale,choosePose} from "../tracking/geometry.mjs";
import {measureJoints} from "./joints.mjs";
const KPIS = [
 ['kl','Kniebeugung links','0° steht für ein im Bild gestrecktes Bein.'],
 ['kr','Kniebeugung rechts','0° steht für ein im Bild gestrecktes Bein.'],
 ['hl','Hüftbeugung links','Aus Schulter, Hüfte und Knie im Bild geschätzt.'],
 ['hr','Hüftbeugung rechts','Aus Schulter, Hüfte und Knie im Bild geschätzt.'],
 ['tr','Rumpfneigung','Schultermitte zur Hüftmitte, relativ zur Bildvertikalen.'],
];
function stabilize(rows,ar){
 const step=med(rows.slice(1).map((r,i)=>r.t-rows[i].t))??.15;
 const clean=rows.map((r,i)=>{
  const p=[],scale=bodyScale(r.pose,ar), before=rows[i-1],after=rows[i+1];
  for(const id of ids){
   const q=r.pose[id],a=before?.pose[id],b=after?.pose[id];
   if(!tracked(q)||!center(r.pose))continue;
   if(tracked(a)&&tracked(b)&&after.t-before.t<step*2.35){
     const mid=blend(a,b,(r.t-before.t)/(after.t-before.t)), neighborShift=dist(a,b,ar);
     if(dist(q,mid,ar)>Math.max(.045,scale*.65,neighborShift*.85)) continue;
     p[id]=blend(q,mid,.28); p[id].visibility=q.visibility;
   } else p[id]=q;
  }
  return {...r,pose:p};
 });
 return clean.map((r,i)=>{
  const before=clean[i-1],after=clean[i+1],pose=[...r.pose];
  // Bridge at most one short missing point for the overlay only, never for a KPI.
  if(before&&after&&after.t-before.t<=Math.min(.37,step*2.3)&&!r.multiple&&center(r.pose)){
   const sc=bodyScale(r.pose,ar);
   for(const id of ids){
    const a=before.pose[id],b=after.pose[id];
    if(!pose[id]&&tracked(a)&&tracked(b)&&dist(a,b,ar)<Math.max(.065,sc*.85)){
     pose[id]=blend(a,b,(r.t-before.t)/(after.t-before.t),true);
    }
   }
  }
  const metrics=measureJoints(pose,ar,r.pose);
  return {...r,pose,metrics,l:metrics.kl==null?null:180-metrics.kl,r:metrics.kr==null?null:180-metrics.kr};
 });
}
const sampleValues=(rows,key)=>rows.filter(r=>Number.isFinite(r.metrics[key]));
function referenceAt(rows,key,time,half=.25){
 const near=sampleValues(rows,key).filter(r=>Math.abs(r.t-time)<=half);
 return near.length>=3 ? med(near.map(r=>r.metrics[key])) : null;
}
export {blend,KPIS,tracked,quantile,med,dist,center,bodyScale,choosePose,stabilize,sampleValues,referenceAt};
