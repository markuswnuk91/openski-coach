import {tracked,quantile} from '../biomechanics/metrics.mjs';

const coachMedian=x=>quantile(x,.5);
const coachClamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function coachLean(r){
 if(r.segment==null||r.multiple||r.decodeMissing||!r.focus||!Number.isFinite(r.metrics?.tr)
  ||![11,12,23,24].every(i=>tracked(r.pose[i],.58)&&!r.pose[i].filled))return null;
 const direction=r.pose[11].x+r.pose[12].x-r.pose[23].x-r.pose[24].x;
 return r.metrics.tr*Math.sign(direction);
}
function coachSpans(rows){
 const step=coachMedian(rows.slice(1).map((r,i)=>r.t-rows[i].t).filter(x=>x>0));
 if(!(step>0))return [];
 const spans=[];let span=[];
 for(const r of rows){
  const a=coachLean(r);
  if(a==null||Math.abs(a)>65)continue;
  const last=span.at(-1),cut=last&&(r.segment!==last.id||r.t-last.t>Math.min(.55,step*2.15)||Math.abs(a-last.a)>34);
  if(cut){spans.push(span);span=[];}
  span.push({t:r.t,a,id:r.segment});
 }
 if(span.length)spans.push(span);
 return spans;
}
function coachCandidates(span){
 const samples=span.map((q,i)=>({...q,a:coachMedian(span.slice(Math.max(0,i-1),i+2).map(p=>p.a))}));
 const changes=[];let mode=0,hits=0,candidate=null,lastZero=null;
 for(let i=0;i<samples.length;i++){
  const q=samples[i],p=samples[i-1];
  if(p&&p.a*q.a<=0&&Math.abs(q.a-p.a)>1)lastZero={t:p.t+(q.t-p.t)*(-p.a)/(q.a-p.a),sign:Math.sign(q.a-p.a)};
  const sign=q.a>=6?1:q.a<=-6?-1:0;
  if(!sign||sign===mode){hits=0;candidate=null;continue;}
  if(candidate!==sign){hits=0;candidate=sign;}
  if(++hits<2)continue;
  if(mode&&lastZero?.sign===sign&&q.t-lastZero.t<=.85)changes.push({t:lastZero.t,sign});
  mode=sign;hits=0;candidate=null;
 }
 const groups=[];let group=[];
 for(let i=1;i<changes.length;i++){
  const a=changes[i-1],b=changes[i],duration=b.t-a.t;
  const pts=samples.filter(q=>q.t>=a.t&&q.t<b.t).map(q=>({...q,z:q.a*a.sign}));
  const peak=quantile(pts.map(q=>q.z),.85)??0;
  const valid=a.sign!==b.sign&&duration>=.52&&duration<=4&&pts.length>=3&&peak>=9&&pts.filter(q=>q.z>=2).length>=Math.ceil(pts.length*.70);
  if(!valid){if(group.length)groups.push(group);group=[];continue;}
  group.push({start:a.t,end:b.t,at:pts.reduce((x,y)=>x.z>y.z?x:y).t,duration,peak,sign:a.sign});
 }
 if(group.length)groups.push(group);
 return groups;
}
const coachPoints=(error,ceiling)=>Math.round(1+9*(1-coachClamp(error/ceiling,0,1)));
function coachScore(rows,{ready=true}={}){
 if(!ready||rows.length<22)return {status:'more'};
 const visible=rows.filter(r=>coachLean(r)!=null).length;
 if(visible/rows.length<.48)return {status:'visibility',visible};
 const groups=coachSpans(rows).flatMap(coachCandidates).filter(g=>g.length>=4&&g.filter(q=>q.sign>0).length>=2&&g.filter(q=>q.sign<0).length>=2);
 groups.sort((a,b)=>b.length-a.length||a[0].start-b[0].start);
 const g=groups[0];
 if(!g)return {status:'pattern',visible};
 const first=g[0],last=g.at(-1),start=first.start,end=last.end;
 const within=rows.filter(r=>r.t>=start&&r.t<=end);
 if(within.filter(r=>coachLean(r)!=null).length/Math.max(1,within.length)<.75)return {status:'visibility',visible};
 const seconds=g.map(q=>q.duration),mid=coachMedian(seconds);
 const variability=quantile(seconds.map(s=>Math.abs(s-mid)/mid),.80);
 const side=sign=>coachMedian(g.filter(q=>q.sign===sign).map(q=>q.peak));
 const l=side(-1),r=side(1),difference=Math.abs(l-r)/Math.max(l,r);
 const rhythm=coachPoints(variability,.45),mirror=coachPoints(difference,.60);
 const rhythmWorst=g.reduce((a,b)=>Math.abs(a.duration-mid)>=Math.abs(b.duration-mid)?a:b);
 const pair=[-1,1].map(s=>g.filter(q=>q.sign===s).reduce((a,b)=>Math.abs(a.peak-side(s))<=Math.abs(b.peak-side(s))?a:b).at);
 return {status:'ok',value:Math.round((rhythm+mirror)/2),rhythm,mirror,variability,l,r,mid,visible,start,end,count:g.length,
  focus:Math.min(rhythm,mirror)>=8?'next':rhythm<=mirror?'rhythm':'mirror',worst:rhythmWorst.at,pair};
}
export {coachLean,coachSpans,coachCandidates,coachScore};
