// Experimental person box tracker; no pose predictions from boxes.
// NanoDet-Plus decoder: model outputs per-level COCO scores and distribution distances.
// OpenCV Zoo NanoDet 2022nov, Apache-2.0, see benchmark notes.
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const point=(b)=>({x:b.x+b.w/2,y:b.y+b.h/2});
export const iou=(a,b)=>{const w=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)),h=Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)),i=w*h;return i/(a.w*a.h+b.w*b.h-i||1);};
const dist=(a,b,ar)=>Math.hypot((a.x-b.x)*ar,a.y-b.y);
const scale=(b,ar)=>Math.max(b.w*ar,b.h);
export const full={x:0,y:0,w:1,h:1};
export function square(c,size,ar){const w=Math.min(1,size/ar),h=Math.min(1,size);return {x:clamp(c.x-w/2,0,1-w),y:clamp(c.y-h/2,0,1-h),w,h};}
function contains(b,p,pad=0){return p.x>=b.x-pad*b.w&&p.x<=b.x+b.w*(1+pad)&&p.y>=b.y-pad*b.h&&p.y<=b.y+b.h*(1+pad);}
const distance=(data,o)=>{let max=-Infinity;for(let i=0;i<8;i++)max=Math.max(max,data[o+i]);let z=0,v=0;for(let i=0;i<8;i++){const e=Math.exp(data[o+i]-max);z+=e;v+=e*i;}return v/z;};
export function decodeNano(outputs,r,w,h,left,top,min=.25){
 const n=416,res=[];
 const tensors=Object.values(outputs);
 for(const stride of [8,16,32]){
  const side=n/stride,m=side*side,c=tensors.find(t=>t.dims[1]===m&&t.dims[2]===80),b=tensors.find(t=>t.dims[1]===m&&t.dims[2]===32);
  if(!c||!b)throw Error('Unexpected NanoDet output dimensions');
  for(let i=0;i<m;i++){
   const score=c.data[i*80];if(score<min)continue;
   const x=(i%side)*stride+(stride-1)/2,y=Math.floor(i/side)*stride+(stride-1)/2,o=i*32;
   const l=clamp((x-distance(b.data,o)*stride-left)/w,0,1),t=clamp((y-distance(b.data,o+8)*stride-top)/h,0,1),rr=clamp((x+distance(b.data,o+16)*stride-left)/w,0,1),bb=clamp((y+distance(b.data,o+24)*stride-top)/h,0,1);
   if(rr-l<.012||bb-t<.016)continue;
   res.push({x:r.x+l*r.w,y:r.y+t*r.h,w:(rr-l)*r.w,h:(bb-t)*r.h,score,
    clipped:(l<.015&&r.x>.001)||(t<.015&&r.y>.001)||(rr>.985&&r.x+r.w<.999)||(bb>.985&&r.y+r.h<.999)});
  }
 }
 return nms(res);
}
export function nms(boxes,threshold=.55){
 const accepted=[];for(const b of [...boxes].sort((a,b)=>b.score-a.score)){if(!accepted.some(a=>iou(a,b)>threshold))accepted.push(b);if(accepted.length>=15)break;}return accepted;
}
// Match a user click to an independently detected person. Refuse ambiguous overlap.
export function initialBox(boxes,tap,ar){
 const list=boxes.filter(b=>contains(b,tap,.03)&&!b.clipped).map(b=>({b,e:dist(point(b),tap,ar)/scale(b,ar)-.30*b.score})).sort((a,b)=>a.e-b.e);
 if(!list.length||list.length>1&&list[1].e-list[0].e<.17)return null;return list[0].b;
}
function predict(s,t,ar){const dt=t-s.t,c=point(s.box);return square({x:clamp(c.x+s.vx*Math.min(dt,.35),0,1),y:clamp(c.y+s.vy*Math.min(dt,.35),0,1)},Math.max(.24,s.envelope*(dt>.3?3.5:2.6)+Math.min(.18,dt*.22)),ar);}
export function pickBox(boxes,s,t,ar){
 const dt=t-s.t,c=point(s.box),expected={x:clamp(c.x+s.vx*Math.min(dt,.4),0,1),y:clamp(c.y+s.vy*Math.min(dt,.4),0,1)},size=scale(s.box,ar);
 const radius=Math.min(.25,Math.max(.035,size*.82)+dt*.10);
 const list=boxes.filter(b=>!b.clipped).map(b=>({b,d:dist(point(b),expected,ar),r:scale(b,ar)/size,overlap:iou(b,s.box)})).filter(q=>q.d<=radius&&q.r>.40&&q.r<2.5)
 .map(q=>({...q,e:q.d/radius+.23*Math.abs(Math.log(q.r))-.22*q.overlap-.18*q.b.score})).sort((a,b)=>a.e-b.e);
 if(!list.length)return {box:null,ambiguous:false};
 if(list[1]&&list[1].e-list[0].e<.17&&iou(list[1].b,list[0].b)<.4)return {box:null,ambiguous:true};
 return {box:list[0].b,ambiguous:false};
}
export function updateBox(s,b,t,ar){
 const c=point(b),prev=s?point(s.box):c,dt=Math.max(.04,t-(s?.t??t)),old=s?.envelope??scale(b,ar);
 const envelope=clamp(Math.max(scale(b,ar),old*.94),.018,1);
 return {box:b,t,envelope,vx:s?.t===undefined?0:.45*s.vx+.55*clamp((c.x-prev.x)/dt,-1.7,1.7),vy:s?.t===undefined?0:.45*s.vy+.55*clamp((c.y-prev.y)/dt,-1.7,1.7)};
}
export function poseCrop(s,ar,mult=1.65){return square(point(s.box),clamp(s.envelope*mult+.025,.125,1),ar);}
export async function acquireBox(detect,tap,t,ar){
 // Full view prevents selecting a cropped torso as the whole person.
 const global=initialBox(await detect(full,.25),tap,ar);
 if(global&&global.score>=.46&&scale(global,ar)>=.12)return updateBox(null,global,t,ar);
 let best=global;
 for(const size of [.50,.30]){
  const b=initialBox(await detect(square(tap,size,ar),.25),tap,ar);
  if(b&&(!best||b.score>best.score+.05||b.score>=best.score-.08&&scale(b,ar)>scale(best,ar)*1.1))best=b;
 }
 if(best)return updateBox(null,best,t,ar);
 return null;
}
export async function trackBox(detect,s,t,ar){
 if(!s||t-s.t>1.0)return {state:null,lost:true,box:null};
 const local=predict(s,t,ar);let q=pickBox(await detect(local,.22),s,t,ar);
 // Broader recovery constrained by the last confirmed box, not arbitrary person.
 if(!q.box&&!q.ambiguous&&local.h<.94)q=pickBox(await detect(full,.25),s,t,ar);
 if(q.ambiguous)return {state:s,box:null,ambiguous:true,lost:false};
 if(q.box){const state=updateBox(s,q.box,t,ar);return {state,box:q.box,lost:false};}
 return {state:s,box:null,lost:false};
}
// A pose must agree with the independent detected person. Reject competing people.
export function choosePose(poses,box,ar,focusUnique){
 const candidates=focusUnique(poses,ar).map(p=>{const c=point(p),d=dist(c,point(box),ar),body=p.p.filter(q=>q&&q.visibility>=.5),contained=body.filter(q=>contains(box,q,.24)).length/Math.max(1,body.length);
 return {p,d,contained,e:d/Math.max(.015,scale(box,ar))+.28*(1-contained)-.25*p.score};})
 .filter(q=>q.d<=Math.max(.025,scale(box,ar)*.60)&&q.contained>=.70&&q.p.size>=scale(box,ar)*.32&&q.p.size<=scale(box,ar)*1.5).sort((a,b)=>a.e-b.e);
 if(!candidates.length||candidates[1]&&candidates[1].e-candidates[0].e<.12)return null;
 return candidates[0].p;
}
