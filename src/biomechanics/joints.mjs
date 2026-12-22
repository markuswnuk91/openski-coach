import {tracked,dist,bodyScale} from "../tracking/geometry.mjs";
export function measureJoints(pose,ar,rawPose=pose){
  const metrics={};
  const angleOf=(a,b,c)=>{
   const u=pose[a],v=pose[b],w=pose[c];
   if(![u,v,w].every(q=>tracked(q)&&!q.filled))return null;
   const la=dist(u,v,ar),lb=dist(w,v,ar);
   if(Math.min(la,lb)<Math.max(.013,bodyScale(rawPose,ar)*.19))return null;
   const dot=((u.x-v.x)*(w.x-v.x)*ar*ar+(u.y-v.y)*(w.y-v.y))/(la*lb);
   return 180-Math.acos(Math.max(-1,Math.min(1,dot)))*180/Math.PI;
  };
  metrics.kl=angleOf(23,25,27); metrics.kr=angleOf(24,26,28);
  metrics.hl=angleOf(11,23,25); metrics.hr=angleOf(12,24,26);
  metrics.tr=null;
  if([11,12,23,24].every(i=>tracked(pose[i])&&!pose[i].filled)){
   const dx=((pose[11].x+pose[12].x)-(pose[23].x+pose[24].x))*ar/2,dy=((pose[23].y+pose[24].y)-(pose[11].y+pose[12].y))/2;
   if(dy>.02)metrics.tr=Math.atan2(Math.abs(dx),dy)*180/Math.PI;
  }
 return metrics;
}
