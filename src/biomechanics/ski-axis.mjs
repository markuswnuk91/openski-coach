function skiDiff(v,w){const a=Math.atan2(v.y,v.x),b=Math.atan2(w.y,w.x);return Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))*180/Math.PI;}
const skiVec=(a,b)=>({x:b.x-a.x,y:b.y-a.y});
const skiNorm=q=>Math.hypot(q.x,q.y);
const skiMid=([a,b])=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
function skiMetrics(a,b){
 if(a.length!==2||b.length!==2)return null;
 const u=skiVec(...a),v=skiVec(...b),l1=skiNorm(u),l2=skiNorm(v),move=skiVec(skiMid(a),skiMid(b));
 if(Math.min(l1,l2)<12)return {reason:'Ski im Bild zu klein oder Endpunkte zu nah.'};
 const axisChange=skiDiff(u,v);
 if(Math.max(l1,l2)/Math.min(l1,l2)>1.65||axisChange>55)return {reason:'Die Skiachse ändert sich stark. Wähle nähere Bilder und prüfe Vorne/Hinten.'};
 if(skiNorm(move)<Math.max(4,.10*Math.min(l1,l2)))return {axisChange,reason:'Zu wenig Bildbewegung zwischen den beiden Stellen.'};
 const axis={x:u.x/l1+v.x/l2,y:u.y/l1+v.y/l2};
 return {axisChange,mismatch:skiDiff(axis,move),dx:move.x,dy:move.y};
}
function matchSkiPoint(src,dst,p,radius=26,k=4){
 if(src.w!==dst.w||src.h!==dst.h)return null;
 const w=src.w,h=src.h,x=Math.round(p.x),y=Math.round(p.y);
 if(x<k||y<k||x>=w-k||y>=h-k)return null;
 const patch=[];let s=0,s2=0,n=(2*k+1)**2;
 for(let j=-k;j<=k;j++)for(let i=-k;i<=k;i++){const f=src.gray[(y+j)*w+x+i];patch.push(f);s+=f;s2+=f*f;}
 const v0=s2-s*s/n;
 if(v0/n<62)return null;
 function find(xx,yy){
  let q=0,r=0,a=0,u=0;
  for(let j=-k;j<=k;j++)for(let i=-k;i<=k;i++){const t=dst.gray[(yy+j)*w+xx+i];q+=t;r+=t*t;a+=t*patch[u++];}
  const var1=r-q*q/n;return var1/n<42?-2:(a-s*q/n)/Math.sqrt(v0*var1);
 }
 const candidates=[];let best=null;
 for(let yy=Math.max(k,y-radius);yy<=Math.min(h-k-1,y+radius);yy++){
  for(let xx=Math.max(k,x-radius);xx<=Math.min(w-k-1,x+radius);xx++){
   const score=find(xx,yy); const q={x:xx,y:yy,score};candidates.push(q);
   if(!best||score>best.score)best=q;
  }
 }
 if(!best)return null;
 const peak=best;
 for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
  const xx=peak.x+i,yy=peak.y+j;
  if(xx<k||yy<k||xx>=w-k||yy>=h-k)continue;
  const score=find(xx,yy);if(score>best.score)best={x:xx,y:yy,score};
 }
 const other=candidates.filter(q=>Math.hypot(q.x-best.x,q.y-best.y)>5).sort((a,b)=>b.score-a.score)[0];
 return best.score>=.78&&(!other||best.score-other.score>=.045)?best:null;
}
function proposeSkiPair(src,dst,a){
 const b=a.map(p=>matchSkiPoint(src,dst,p));
 if(b.some(x=>!x))return null;
 const back=b.map(p=>matchSkiPoint(dst,src,p));
 if(back.some((q,i)=>!q||Math.hypot(q.x-a[i].x,q.y-a[i].y)>3.5))return null;
 const out=skiMetrics(a,b);return out&&!out.reason&&out.axisChange<35?b:null;
}
export {skiVec,skiNorm,skiMid,skiMetrics,matchSkiPoint,proposeSkiPair};
