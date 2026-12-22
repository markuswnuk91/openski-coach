import {dist,center,tracked,quantile} from '../biomechanics/metrics.mjs';

const focusClamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function focusRect(x,y,size,aspect){
 const w=Math.min(1,size/aspect),h=Math.min(1,size);
 return {x:focusClamp(x-w/2,0,1-w),y:focusClamp(y-h/2,0,1-h),w,h};
}
function focusTiles(ar){
 const cols=ar>=1.28?3:2,rows=ar<.76?3:2;
 const w=cols===3?.46:.64,h=rows===3?.46:.64;
 const tiles=[];
 for(let iy=0;iy<rows;iy++)for(let ix=0;ix<cols;ix++)
  tiles.push({x:ix*(1-w)/(cols-1),y:iy*(1-h)/(rows-1),w,h});
 return tiles;
}
function focusBounds(p,ar){
 const torso=[11,12,23,24].filter(i=>tracked(p[i],.42));
 const pts=[0,11,12,23,24,25,26,27,28].filter(i=>tracked(p[i],.43)).map(i=>p[i]);
 if(torso.length<2||pts.length<4||!torso.some(i=>i<23)||!torso.some(i=>i>=23))return null;
 const x=Math.min(...pts.map(q=>q.x)), y=Math.min(...pts.map(q=>q.y));
 const w=Math.max(...pts.map(q=>q.x))-x,h=Math.max(...pts.map(q=>q.y))-y;
 if(h<.019||h>.97||w*ar>Math.max(.06,h*1.6))return null;
 const c=center(p);if(!c)return null;
 const size=Math.max(h,.78*w*ar);
 const score=pts.reduce((a,b)=>a+b.visibility,0)/9;
 return {p,c,x,y,w,h,size,score};
}
function focusUnique(poses,ar){
 const ranked=poses.map(p=>focusBounds(p,ar)).filter(Boolean).sort((a,b)=>b.score-a.score);
 return ranked.filter((q,i)=>!ranked.slice(0,i).some(b=>dist(q.c,b.c,ar)<Math.max(.018,Math.min(q.size,b.size)*.29)&&Math.max(q.size,b.size)<Math.min(q.size,b.size)*2.1));
}
function focusNext(q,ar){
 const b=q.box,s=Math.max(b.size,q.boxSize??0);
 return focusRect(b.x+b.w/2,b.y+b.h/2,focusClamp(s*1.6,.15,1),ar);
}
function focusPredict(q,t,ar){
 if(!q||t-q.t>.8)return null;
 const b=q.box,dt=t-q.t,s=Math.max(b.size,q.boxSize??0);
 return focusRect(b.x+b.w/2+q.vx*dt,b.y+b.h/2+q.vy*dt,
  focusClamp(s*(dt>.32?3:2.05)+Math.min(.13,Math.hypot(q.vx*ar,q.vy)*dt*.42),.19,1),ar);
}
function focusPick(poses,prev,t,ar){
 const items=focusUnique(poses,ar);
 if(!items.length)return {lock:null,ambiguous:false};
 if(!prev||t-prev.t>.8){
  return items.length===1 ? {lock:{...items[0],box:items[0],t,vx:0,vy:0},ambiguous:false}:{lock:null,ambiguous:true};
 }
 const dt=t-prev.t,pred={x:prev.c.x+prev.vx*dt,y:prev.c.y+prev.vy*dt};
 const radius=Math.min(.30,Math.max(.080,prev.box.size*.85)+dt*.14);
 const near=items.map(b=>({b,error:dist(b.c,pred,ar)+.019*Math.abs(Math.log(b.size/prev.box.size))}))
  .filter(q=>dist(q.b.c,pred,ar)<=radius&&q.b.size/prev.box.size<2.5&&prev.box.size/q.b.size<2.5)
  .sort((a,b)=>a.error-b.error);
 if(!near.length)return {lock:null,ambiguous:false};
 if(near[1]&&near[1].error-near[0].error<Math.max(.024,prev.box.size*.22))return {lock:null,ambiguous:true};
 const b=near[0].b, d=Math.max(.04,dt);
 return {lock:{...b,box:b,boxSize:.65*(prev.boxSize??prev.box.size)+.35*b.size,t,
  vx:.46*prev.vx+.54*focusClamp((b.c.x-prev.c.x)/d,-1.7,1.7),
  vy:.46*prev.vy+.54*focusClamp((b.c.y-prev.c.y)/d,-1.7,1.7)},ambiguous:false};
}
// Motion proposes a crop, never a detection. Suppress widespread changes from pans/cuts.
function focusMotion(A,B,w,h,ar){
 if(!A||A.length!==B.length)return [];
 const step=5,cols=Math.ceil(w/step),rows=Math.ceil(h/step),d=new Float32Array(cols*rows);
 let active=0, usable=0;
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
  let n=0,strong=0,total=0;
  for(let y=row*step;y<Math.min(h,(row+1)*step);y++)for(let x=col*step;x<Math.min(w,(col+1)*step);x++){
   const k=y*w+x,diff=Math.abs(A[k]-B[k]);total+=diff;n++;if(diff>=15)strong++;
  }
  if(n)usable++;
  if(strong>=3&&total/n>=4){d[row*cols+col]=total/n;active++;}
 }
 if(!active||active>usable*.105)return [];
 const p=[];
 for(let i=0;i<d.length;i++){
  if(!d[i])continue;
  const col=i%cols,row=Math.floor(i/cols);let score=0,x=0,y=0;
  for(let yy=Math.max(0,row-1);yy<=Math.min(rows-1,row+1);yy++)
   for(let xx=Math.max(0,col-1);xx<=Math.min(cols-1,col+1);xx++){
    const a=d[yy*cols+xx];score+=a;x+=(xx+.5)*step*a;y+=(yy+.5)*step*a;
   }
  if(score>=12)p.push({x:x/(score*w),y:y/(score*h),score});
 }
 const best=[];
 for(const a of p.sort((a,b)=>b.score-a.score)){
  if(best.some(b=>dist(a,b,ar)<.135))continue;
  best.push(a);if(best.length===2)break;
 }
 return best.map(q=>focusRect(q.x,q.y,.22,ar));
}
// A local lock usually costs one pose pass. A wide tile sweep has a fixed budget and cooldown.
async function focusFrame(scan,prev,t,ar,searchAt,index,motion=[],{fast=false}={}){
 const local=focusPredict(prev,t,ar);
 let found={lock:null,ambiguous:false};
 if(local){
  const localPoses=await scan(local);
  found=focusPick(localPoses,prev,t,ar);
  // Periodically check a wide view as well, so leaving the crop does not lose the driver.
  if(found.lock&&index%10!==0)return {...found,searchAt,crop:local};
  if(found.ambiguous)return {...found,searchAt,crop:null};
  const global=await scan(null);
  const merged=focusPick([...localPoses,...global],prev,t,ar);
  if(merged.lock||merged.ambiguous)return {...merged,searchAt,crop:local};
 }else{
  const global=await scan(null);
  found=focusPick(global,prev,t,ar);
  if(found.ambiguous)return {...found,searchAt,crop:null};
  if(found.lock&&found.lock.box.h>=.24)return {...found,searchAt,crop:null};
  if(found.lock){
   const crop=focusNext(found.lock,ar);
   const nearby=focusPick(await scan(crop),{...found.lock,t:t-.04},t,ar);
   if(nearby.ambiguous)return {...nearby,searchAt,crop:null};
   return {lock:nearby.lock?{...nearby.lock,vx:0,vy:0}:found.lock,ambiguous:false,searchAt,crop:nearby.lock?crop:null};
  }
 }
 // Global view is still checked every sampled frame. Expensive full tile
 // sweeps are throttled only when the previous track is no longer recent.
 const cooldown=fast&&(!prev||t-prev.t>.8)?1.8:.85;
 if(t-searchAt<cooldown)return {...found,searchAt,crop:null};
 const moving=[];
 for(const rect of motion)moving.push(...await scan(rect));
 let hit=focusPick(moving,prev,t,ar);
 if(!hit.lock&&!hit.ambiguous){
  const patches=[];
  for(const rect of focusTiles(ar))patches.push(...await scan(rect));
  hit=focusPick(patches,prev,t,ar);
 }
 if(!hit.lock)return {...hit,searchAt:t,crop:null};
 const crop=focusNext(hit.lock,ar);
 const detail=focusPick(await scan(crop),{...hit.lock,t:t-.04},t,ar);
 if(detail.ambiguous)return {...detail,searchAt:t,crop:null};
 return {...hit,lock:detail.lock?{...hit.lock,p:detail.lock.p}:hit.lock,searchAt:t,crop:detail.lock?crop:null};
}
function focusReport(rows){
 const n=rows.length;
 const live=rows.filter(r=>r.focus&&r.pose.filter(q=>tracked(q)&&!q.filled).length>=4);
 const lean=rows.filter(r=>Number.isFinite(r.metrics?.tr));
 // Angle bands only when enough usable data spans the clip. No force/skill/slope inference.
 const angle=lean.length>=8&&lean.length>=n*.40
  ?[quantile(lean.map(r=>r.metrics.tr),.10),quantile(lean.map(r=>r.metrics.tr),.90)].map(Math.round):null;
 const shift=rows.flatMap(r=>{
  if(!r.focus||![11,12,23,24,27,28].every(i=>tracked(r.pose[i],.63)&&!r.pose[i].filled))return [];
  const ar=r.focus.ar;if(!(ar>0))return [];
  const mid=(a,b)=>({x:(r.pose[a].x+r.pose[b].x)/2,y:(r.pose[a].y+r.pose[b].y)/2});
  const shoulder=mid(11,12),hip=mid(23,24),boot=mid(27,28),torso=dist(shoulder,hip,ar);
  return torso>=.025&&boot.y-hip.y>=.024?[(hip.x-boot.x)*ar/torso]:[];
 });
 const hipRange=shift.length>=8&&shift.length>=n*.45?
  [quantile(shift,.10),quantile(shift,.90)].map(x=>Math.round(x*10)/10):null;
 const moments=angle&&angle[1]-angle[0]>=7?
  [angle[0],angle[1]].map(k=>lean.reduce((a,b)=>Math.abs(a.metrics.tr-k)<=Math.abs(b.metrics.tr-k)?a:b).t):[];
 return {n,live:live.length,zoom:live.filter(r=>r.focus.crop).length,angle,moments,hipRange,lean:lean.length};
}
export {focusClamp,focusRect,focusTiles,focusBounds,focusUnique,focusNext,focusPredict,focusPick,focusFrame,focusReport,focusMotion};
