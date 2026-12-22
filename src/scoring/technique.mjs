import {dist,tracked,quantile} from '../biomechanics/metrics.mjs';
import {coachScore} from './turn-score.mjs';

const sk8clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const sk8median=a=>quantile(a,.5);
const sk8round=x=>Math.round(x*10)/10;
const sk8good=(p,i,c=.60)=>tracked(p[i],c)&&!p[i].filled;
const sk8mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
function sk8sample(row){
 if(row.segment==null||!row.focus||row.multiple||row.decodeMissing)return null;
 const p=row.pose,ar=row.focus.ar;
 if(!(ar>0)||![11,12,23,24,27,28].every(i=>sk8good(p,i)))return null;
 const shoulder=sk8mid(p[11],p[12]),hip=sk8mid(p[23],p[24]),ankle=sk8mid(p[27],p[28]);
 const torso=dist(shoulder,hip,ar),height=hip.y-shoulder.y;
 if(torso<.028||height<.018||ankle.y-hip.y<.025)return null;
 const leg=dist(hip,ankle,ar)/torso;
 if(leg<.36||leg>3.7)return null;
 // Profile hint: close projected shoulders and hips, and nose displaced from an actual ear.
 // Face orientation is a proxy for body direction, not a measured ski axis.
 const face=row.face??[],ear=[3,4].map(i=>face[i]).filter(q=>tracked(q,.66)&&!q.filled),nose=face[0];
 let fore=null,dir=0;
 const narrow=dist(p[11],p[12],ar)/torso<.60&&dist(p[23],p[24],ar)/torso<.45;
 if(narrow){
  let headDir=0,legsDir=0;
  if(tracked(nose,.66)&&ear.length){
   const offsets=ear.map(q=>(nose.x-q.x)*ar/torso);
   if(offsets.every(x=>x>=.10)||offsets.every(x=>x<=-.10))headDir=Math.sign(offsets[0]);
  }
  const bends=[[23,25,27],[24,26,28]].flatMap(([a,b,c])=>{
   if(!sk8good(p,b,.64))return [];
   const A=p[a],B=p[b],C=p[c],dy=C.y-A.y;
   if(dy<.025||B.y<=A.y||B.y>=C.y)return [];
   const f=(B.y-A.y)/dy,dx=(B.x-(A.x+(C.x-A.x)*f))*ar/torso;
   return Math.abs(dx)>=.12?[Math.sign(dx)]:[];
  });
  if(bends.length===2&&bends[0]===bends[1])legsDir=bends[0];
  if(!(legsDir&&headDir&&legsDir!==headDir))dir=legsDir||headDir;
  if(dir){
   fore=dir*(hip.x-ankle.x)*ar/torso;
   if(Math.abs(fore)>1.1){fore=null;dir=0;}
  }
 }
 return {t:row.t,id:row.segment,leg,fore,dir};
}
function sk8runs(rows){
 const dt=sk8median(rows.slice(1).map((r,i)=>r.t-rows[i].t).filter(t=>t>0));
 if(!(dt>0))return [];
 const spans=[];let s=[];
 for(const r of rows){
  const q=sk8sample(r),last=s.at(-1);
  if(!q||last&&(q.id!==last.id||q.t-last.t>Math.min(.45,dt*1.6))){
   if(s.length)spans.push(s);
   s=[];
  }
  if(q)s.push(q);
 }
 if(s.length)spans.push(s);
 return spans;
}
function sk8dynamics(rows){
 const samples=rows.map(sk8sample).filter(Boolean);
 if(samples.length<12||samples.length<.35*rows.length)return {motion:null,flow:null,fore:null};
 const spans=sk8runs(rows), smooth=spans.flatMap(g=>g.map((q,i)=>({...q,leg:sk8median(g.slice(Math.max(0,i-1),i+2).map(p=>p.leg))})));
 const range=quantile(smooth.map(q=>q.leg),.9)-quantile(smooth.map(q=>q.leg),.1);
 const velocities=[],jerks=[];
 for(const g of spans){
  for(let i=1;i<g.length;i++){
   const a=g[i-1],b=g[i],dt=b.t-a.t;
   velocities.push(Math.abs(b.leg-a.leg)/dt);
   if(i<2)continue;
   const c=g[i-2],before=(a.leg-c.leg)/(a.t-c.t),after=(b.leg-a.leg)/dt;
   // Count strong, immediate reversals in projected leg extension, not normal slow extrema.
   jerks.push({t:a.t,bad:before*after<0&&Math.abs(before)>.85&&Math.abs(after)>.85,mag:Math.min(Math.abs(before),Math.abs(after))});
  }
 }
 const rate=velocities.length>=8?quantile(velocities,.60):null;
 const motion=range>=.035&&rate!=null?{kind:'leg',value:sk8clamp(Math.round(1+9*(.7*sk8clamp(range/.65,0,1)+.3*sk8clamp(rate/.8,0,1))),1,10),range:sk8round(range),rate:sk8round(rate),n:samples.length}:null;
 const flow=range>=.12&&jerks.length>=12&&jerks.length>=.35*rows.length?{value:sk8clamp(Math.round(10-9*sk8clamp(jerks.filter(q=>q.bad).length/jerks.length/.25,0,1)),1,10),n:jerks.length,ratio:jerks.filter(q=>q.bad).length/jerks.length,worst:jerks.reduce((a,b)=>a.mag>b.mag?a:b).t}:null;
 // Require sustained face/side hint: no isolated frames or conflicting direction.
 const profiles=[];
 for(const g of spans)for(let i=1;i<g.length-1;i++){
  const a=g[i-1],b=g[i],c=g[i+1];
  if(a.dir&&a.dir===b.dir&&b.dir===c.dir&&[a,b,c].every(x=>x.fore!=null))profiles.push(b);
 }
 let fore=null;
 if(profiles.length>=8&&profiles.length>=.18*rows.length){
  let x=sk8median(profiles.map(q=>q.fore)),low=quantile(profiles.map(q=>q.fore),.1),high=quantile(profiles.map(q=>q.fore),.9);
  fore={value:sk8round(sk8clamp(5.5+x*4.5/.65,1,10)),median:sk8round(x),low:sk8round(low),high:sk8round(high),n:profiles.length,
   at:profiles.reduce((a,b)=>Math.abs(a.fore)>=Math.abs(b.fore)?a:b).t};
 }
 return {motion,flow,fore};
}
function sk8trunkMotion(rows){
 const pts=rows.flatMap(r=>{
  if(!r.focus||r.segment==null||r.multiple||r.decodeMissing||!Number.isFinite(r.metrics?.tr)
   ||![11,12,23,24].every(i=>sk8good(r.pose,i,.53)))return [];
  const d=r.pose[11].x+r.pose[12].x-r.pose[23].x-r.pose[24].x;
  return [{t:r.t,id:r.segment,a:Math.sign(d)*r.metrics.tr}];
 });
 if(pts.length<12||pts.length<rows.length*.40)return null;
 // Adjacent observations are 250ms apart in the long-clip fast mode.
 // Use the nominal row cadence, not gaps in the filtered measurements.
 const step=sk8median(rows.slice(1).map((r,i)=>r.t-rows[i].t).filter(x=>x>0));
 const adjacent=Math.min(.36,Math.max(.24,(step??.2)*1.15));
 const smoothed=pts.map((q,i)=>{
  const a=pts[i-1],b=pts[i+1];
  return a&&b&&a.id===q.id&&b.id===q.id&&b.t-a.t<Math.min(.70,adjacent*2)?sk8median([a.a,q.a,b.a]):q.a;
 });
 const range=quantile(smoothed,.9)-quantile(smoothed,.1);
 const velocities=pts.slice(1).flatMap((q,i)=>{
  const a=pts[i],dt=q.t-a.t;return q.id===a.id&&dt>0&&dt<adjacent?[Math.abs(smoothed[i+1]-smoothed[i])/dt]:[];
 });
 if(velocities.length<10||range<7)return null;
 const rate=quantile(velocities,.60);
 return {kind:'trunk',value:sk8clamp(Math.round(1+9*(.7*sk8clamp(range/65,0,1)+.3*sk8clamp(rate/65,0,1))),1,10),range:Math.round(range),rate:Math.round(rate),n:pts.length};
}
function sk8evaluate(rows,{ready=true}={}){
 if(!ready||rows.length<22)return {status:'pending'};
 const coach=coachScore(rows), metrics=sk8dynamics(rows);
 const matched=coach.status==='ok'?rows.filter(r=>r.t>=coach.start&&r.t<=coach.end):[];
 const inSeries=matched.length?sk8dynamics(matched):null;
 // On a common time span, require both alternating rhythm components.
 // Leg movement flow is independent additional evidence; missing is not penalized.
 const parts=coach.status==='ok'?[{id:'rhythm',value:coach.rhythm},{id:'mirror',value:coach.mirror}]:[];
 if(parts.length&&inSeries?.flow)parts.push({id:'flow',value:inSeries.flow.value});
 const overall=parts.length>=2?sk8round(parts.reduce((a,b)=>a+b.value,0)/parts.length):null;
 const weakest=parts.length?parts.reduce((a,b)=>a.value<=b.value?a:b):null;
 return {status:'ok',coach,overall,parts,weakest,spanFlow:inSeries?.flow??null,...metrics,motion:metrics.motion??sk8trunkMotion(rows)};
}
export {sk8sample,sk8runs,sk8dynamics,sk8evaluate,sk8trunkMotion};
