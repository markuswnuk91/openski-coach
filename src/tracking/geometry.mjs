const VALID=.53;
const tracked=(p,min=VALID)=>!!p&&p.visibility>=min&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;
const med=a=>quantile(a,.5);
function quantile(a,p){if(!a.length)return null;const s=[...a].sort((a,b)=>a-b),i=(s.length-1)*p;return s[Math.floor(i)]+(s[Math.ceil(i)]-s[Math.floor(i)])*(i%1);}
const lerp=(a,b,f)=>a+(b-a)*f;
const blend=(a,b,f,filled=false)=>({x:lerp(a.x,b.x,f),y:lerp(a.y,b.y,f),visibility:Math.min(a.visibility,b.visibility),filled});
const dist=(a,b,ar=1)=>Math.hypot((a.x-b.x)*ar,a.y-b.y);
const ids=[0,11,12,13,14,15,16,23,24,25,26,27,28];
function center(p){const good=[p[11],p[12],p[23],p[24]].filter(q=>tracked(q,.36));return good.length>=2?{x:good.reduce((s,q)=>s+q.x,0)/good.length,y:good.reduce((s,q)=>s+q.y,0)/good.length}:null;}
function bodyScale(p,ar){const ds=[[11,23],[12,24]].flatMap(([a,b])=>tracked(p[a],.36)&&tracked(p[b],.36)?[dist(p[a],p[b],ar)]:[]);return Math.max(.045,med(ds)??.09);}
function choosePose(candidates,previous,ar){
 const viable=candidates.map(p=>({p,c:center(p)})).filter(q=>q.c);
 if(!previous||viable.length===0)return viable.length===1?viable[0].p:[];
 // Follow the same subject. When two plausible detections overlap, show no estimate.
 const sorted=viable.map(q=>({...q,d:dist(q.c,previous.c,ar)})).sort((a,b)=>a.d-b.d);
 if(sorted[0].d>Math.max(.15,previous.scale*2.7))return [];
 if(sorted[1]&&sorted[1].d<sorted[0].d+Math.max(.045,previous.scale*.7))return [];
 return sorted[0].p;
}
export {ids,blend,tracked,quantile,med,dist,center,bodyScale,choosePose};
