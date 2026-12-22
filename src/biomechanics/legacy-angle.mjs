export function angle(p,a,b,c,aspect){
  const valid=i=>p[i]&&p[i].visibility>=.65&&p[i].x>=.005&&p[i].x<=.995&&p[i].y>=.005&&p[i].y<=.995;
  if(![a,b,c].every(valid)||!Number.isFinite(aspect)||aspect<=0)return null;
  const u=[(p[a].x-p[b].x)*aspect,p[a].y-p[b].y],v=[(p[c].x-p[b].x)*aspect,p[c].y-p[b].y];
  const m=Math.hypot(...u)*Math.hypot(...v);if(m<.0005)return null;
  return Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/m)))*180/Math.PI;
}
