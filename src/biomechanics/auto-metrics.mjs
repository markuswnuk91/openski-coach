import {dist,tracked,quantile} from '../tracking/geometry.mjs';

const good=(p,i,c=.60)=>tracked(p[i],c)&&!p[i].filled;
const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const deg=Math.PI/180;
const tilt=(top,bottom,ar)=>Math.atan2((top.x-bottom.x)*ar,bottom.y-top.y)/deg;
const finite=x=>Number.isFinite(x);
const med=v=>quantile(v,.5);

// A descriptive image signal uses the existing baseline landmark threshold
// (.53) plus genuine segment, geometry and pixel-size guards. Perspective
// and technique comparisons use the stricter independent evidence below.
function torsoEvidence(r,ar,height=720,c=.53){
 const p=r.pose??[];
 if(r.segment==null||r.multiple||r.decodeMissing||!(ar>0)||![11,12,23,24].every(i=>good(p,i,c)))return null;
 const shoulders=mid(p[11],p[12]),hips=mid(p[23],p[24]);
 const s=dist(shoulders,hips,ar);
 if(s<.025||s*height<18||hips.y-shoulders.y<Math.max(.012,s*.26))return null;
 return {s,shoulders,hips};
}
// These are *projected* body geometry heuristics, not camera calibration or 3D pose.
function viewEvidence(r,ar,height=720){
 const p=r.pose??[],torso=torsoEvidence(r,ar,height,.60);
 if(!torso)return null;
 const {s,shoulders,hips}=torso;
 const ws=dist(p[11],p[12],ar)/s, wh=dist(p[23],p[24],ar)/s;
 const sw=Math.abs(p[11].x-p[12].x)*ar/s, hw=Math.abs(p[23].x-p[24].x)*ar/s;
 const type=ws>=.72&&wh>=.50&&sw>=.46&&hw>=.32?'broad':ws<=.56&&wh<=.43?'narrow':'unknown';
 if(type==='broad')return {view:'broad',dir:0,s,shoulders,hips};
 if(type!=='narrow')return {view:'unknown',dir:0,s,shoulders,hips};
 const legs=[[23,25,27],[24,26,28]].flatMap(([a,b,c])=>{
  if(![a,b,c].every(i=>good(p,i,.65)))return [];
  const A=p[a],B=p[b],C=p[c],dy=C.y-A.y;
  if(dy<s*.4||B.y<=A.y||B.y>=C.y)return [];
  const f=(B.y-A.y)/dy,dx=(B.x-(A.x+(C.x-A.x)*f))*ar/s;
  return Math.abs(dx)>=.12?[Math.sign(dx)]:[];
 });
 const face=r.face??[],nose=face[0],ears=[face[3],face[4]].filter(x=>tracked(x,.68)&&!x.filled);
 let head=0;
 if(tracked(nose,.68)&&!nose.filled&&ears.length){
  const ds=ears.map(e=>(nose.x-e.x)*ar/s);
  if(ds.every(x=>x>=.12)||ds.every(x=>x<=-.12))head=Math.sign(ds[0]);
 }
 const agreement=legs.length&&legs.every(x=>x===legs[0])&&(!head||head===legs[0]);
 // Width alone, face direction alone, or absent face is never evidence of profile or direction.
 const dir=agreement&&(legs.length>=2||head===legs[0])?legs[0]:0;
 return {view:dir?'profile':'unknown',dir,s,shoulders,hips};
}
const sameView=(a,b)=>a&&b&&a.view!=='unknown'&&a.view===b.view&&a.dir===b.dir;
const validRow=r=>r&&!r.multiple&&!r.decodeMissing&&r.segment!=null;
const NEUTRAL={view:'unknown',dir:0,stance:null,footSpread:null,hands:null,angulation:null,shinDiff:null,trunkRate:null};

export function annotateProjection(rows,ar,height=720){
 const evidence=rows.map(r=>viewEvidence(r,ar,height)), confirmed=Array(rows.length).fill(false);
 // Minimum three consecutive observations over at least .2 seconds. Never bridge a missing or ambiguous sample.
 for(let i=0;i<rows.length;){
  const e=evidence[i];let end=i+1;
  if(e?.view&&e.view!=='unknown'){
   while(end<rows.length&&sameView(e,evidence[end])&&rows[end].segment===rows[end-1].segment&&rows[end].t-rows[end-1].t<=.36)end++;
   if(end-i>=3&&rows[end-1].t-rows[i].t>=.20)for(let k=i;k<end;k++)confirmed[k]=true;
  }
  i=end;
 }
 let last=null;
 return rows.map((r,i)=>{
  const e=evidence[i],p=r.pose??[],g=torsoEvidence(r,ar,height),boxPx=validRow(r)&&finite(r.focus?.box?.h)&&r.focus.box.h>0?r.focus.box.h*height:null,a={...NEUTRAL,torsoGood:!!g,boxPx},metrics={...r.metrics};
  // Descriptive measurements are intentionally independent of the view
  // classifier: an image angle is observable even when view is unknown.
  // They do NOT become matched-technique comparisons or score inputs.
  if(g){
   if([27,28].every(j=>good(p,j))){
    const spread=Math.abs(p[27].x-p[28].x)*ar/g.s;
    if(spread<=4)a.footSpread=spread;
   }
   const shins=[[25,27],[26,28]].map(([k,b])=>good(p,k)&&good(p,b)&&p[b].y-p[k].y>g.s*.18&&dist(p[k],p[b],ar)>=g.s*.30?tilt(p[k],p[b],ar):null);
   if(shins.every(finite)){
    a.shinDiff=Math.abs(shins[0]-shins[1]);
    a.angulation=Math.abs(tilt(g.shoulders,g.hips,ar)-(shins[0]+shins[1])/2);
   }
   const angle=tilt(g.shoulders,g.hips,ar);
   if(last&&r.segment===last.segment&&r.t-last.t<=.36&&r.t-last.t>.04)a.trunkRate=Math.abs(angle-last.angle)/(r.t-last.t);
   last={angle,segment:r.segment,t:r.t};
  }else last=null;

  // Directional/stance metrics remain explicitly gated by sustained view evidence.
  if(e&&confirmed[i]){
   a.view=e.view;a.dir=e.dir;
   if(e.view==='broad'){
    if([27,28].every(j=>good(p,j))&&Math.abs(p[23].x-p[24].x)*ar>=e.s*.32){
     const stance=Math.abs(p[27].x-p[28].x)*ar/Math.abs((p[23].x-p[24].x)*ar);
     if(stance<=4)a.stance=stance;
    }
   }else if(e.view==='profile'){
    if([15,16].every(j=>good(p,j,.65))){
     const torso=mid(e.shoulders,e.hips), wrists=mid(p[15],p[16]);
     const hands=e.dir*(wrists.x-torso.x)*ar/e.s;
     if(Math.abs(hands)<=2)a.hands=hands;
    }
   }
  }
  // Auto mode: only sustained plausible profile frames allow the conventional projected flexion curves.
  // Original angle geometry is unchanged; null means unavailable, never interpolated.
  for(const k of ['kl','kr','hl','hr'])if(a.view!=='profile')metrics[k]=null;
  if(!g)metrics.tr=null;
  return {...r,rawMetrics:r.metrics,metrics,projection:a};
 });
}
export const PROJECTION_KPIS=[
 ['stance','Standbreiten-Indiz','× Hüftbreite','Nur breite Projektion. Nicht die physische Standbreite oder Skispur.'],
 ['footSpread','Knöchelabstand im Bild','× Rumpflänge','Auch bei unbekannter Perspektive: horizontaler Bildabstand, keine reale Standbreite oder Techniknote.'],
 ['hands','Handposition längs im Bild','× Rumpflänge','Nur plausibles Seitenprofil mit Richtungsindiz. Positiv = geschätzt vorn; keine Schwerpunktmessung.'],
 ['trunkRate','Rumpfneigung: Änderung im Bild','°/s','Nur Bildsignal, zwischen aufeinanderfolgenden Beobachtungen. Kamerabewegung und Perspektive beeinflussen den Wert; keine Stabilitätsnote.'],
 ['angulation','Rumpf-/Unterschenkel-Abwinkelung im Bild','°','Nur Bildsignal, auch bei unbekannter Perspektive. Differenz der projizierten Neigung; kein anatomischer Hüftknick oder Kantwinkel.'],
 ['shinDiff','Unterschenkel-Winkelunterschied im Bild','°','Nur Bildsignal, auch bei unbekannter Perspektive. Absoluter projizierter Unterschied, keine Techniknote oder Aussage über die Ski.']
];
export function projectionSummary(rows){
 const n=rows.length, percentages=v=>n?Math.round(v/n*100):0;
 const count=view=>rows.filter(r=>r.projection?.view===view).length;
 const stats={};
 for(const [key] of PROJECTION_KPIS){
  const found=rows.filter(r=>finite(r.projection?.[key])).map(r=>({value:r.projection[key],t:r.t}));
  const val=found.map(x=>x.value),num=found.length;
  const usable=num>=6&&num>=n*.15;
  const median=usable?med(val):null;
  const near=usable?[...found].sort((a,b)=>Math.abs(a.value-median)-Math.abs(b.value-median))[0]:null;
  stats[key]={n:num,coverage:percentages(num),median,lo:usable?quantile(val,.10):null,hi:usable?quantile(val,.90):null,at:near?.t??null};
 }
 const broad=count('broad'),profile=count('profile'),torso=rows.filter(r=>r.projection?.torsoGood).length;
 const visible=rows.filter(r=>validRow(r)&&r.focus&&((r.pose??[]).filter(q=>tracked(q)&&!q.filled).length>=4)).length;
 const heights=rows.map(r=>r.projection?.boxPx).filter(finite);
 return {n,broad,profile,unknown:n-broad-profile,torso,visible,medianBoxPx:heights.length>=6?med(heights):null,percentages: {broad:percentages(broad),profile:percentages(profile),unknown:percentages(n-broad-profile),visible:percentages(visible),torso:percentages(torso)},stats};
}
// A gap in perspective evidence ends the comparison segment, so the turn
// detector cannot connect across occlusion, a different projection or identity loss.
export function broadComparisonRows(rows){
 let segment=0,prev=null;
 return rows.map(r=>{
  if(!validRow(r)||r.projection?.view!=='broad'){prev=null;return {...r,segment:null};}
  if(!prev||prev.segment!==r.segment||r.t-prev.t>.36)segment++;
  prev=r;
  return {...r,segment};
 });
}
