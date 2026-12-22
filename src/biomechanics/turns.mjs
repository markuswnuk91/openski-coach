import {med,tracked} from "../biomechanics/metrics.mjs";
const TASKS={
 basic:{label:'Einsteiger · ruhige Richtungswechsel',hint:'Auf einer sehr leichten, freien Piste Richtungswechsel verbinden. Kontrolliert bleiben, ohne einen Winkel zu erzwingen.',form:'Richtungswechsel ruhig und kontrolliert',drill:'Auf einem sehr flachen, freien Abschnitt eine einzelne runde Kurve zu Ende fahren und kontrolliert anhalten. Erst danach zwei Kurven verbinden.'},
 parallel:{label:'Fortgeschritten · runde Parallelschwünge',hint:'Sechs mittlere Parallelschwünge in einem vorher gewählten Korridor auf leichter Piste.',form:'Runder, paralleler Schwung',drill:'Drei ruhige Rundschwünge im selben Korridor. Achte auf eine gleichmäßige Richtungsänderung statt auf ein abruptes Querstellen am Ende.'},
 variable:{label:'Könner · Radius bewusst ändern',hint:'Auf leichter, freier Piste mittlere und etwas kürzere Schwünge bewusst abwechseln. Tempo kontrollieren.',form:'Beabsichtigter Radius getroffen',drill:'Auf einer leichten, freien Piste zwei mittlere und zwei kürzere Schwünge fahren. Erst wenn beide Formen kontrolliert gelingen, häufiger wechseln.'},
};
function turnsOf(marks){
 const sorted=[...new Set(marks)].filter(Number.isFinite).sort((a,b)=>a-b);
 return sorted.slice(1).map((b,i)=>({a:sorted[i],b,dt:b-sorted[i],id:sorted[i].toFixed(3)+'/'+b.toFixed(3)})).filter(s=>s.dt>=.35);
}
function phaseGrid(rows,turn,k,steps=25){
 const vals=rows.filter(r=>r.t>=turn.a&&r.t<=turn.b);
 const limit=Math.min(.25,turn.dt*.15);
 return Array.from({length:steps},(_,i)=>{
 const t=turn.a+turn.dt*i/(steps-1);
 const r=vals.reduce((a,b)=>a==null||Math.abs(b.t-t)<Math.abs(a.t-t)?b:a,null);
 return r&&Math.abs(r.t-t)<=limit&&Number.isFinite(r.metrics[k])?r.metrics[k]:null;
 });
}
function scoreTask(turns,evaluations,target,tolerance){
 let pass=0, fail=0, open=0;
 const verdicts=[];
 for(const t of turns){
  const r=evaluations[t.id]??{};
  const rhythm=target>0?(Math.abs(t.dt-target)/target<=tolerance?'yes':'no'):'yes';
  const review=[r.line??'pending',r.form??'pending'];
  const verdict=review.includes('unknown')?'unknown':review.includes('pending')?'pending':[...review,rhythm].includes('no')?'fail':'pass';
  if(verdict==='pass')pass++;else if(verdict==='fail')fail++;else open++;
  verdicts.push({id:t.id,rhythm,verdict});
 }
 return {pass,fail,open,verdicts};
}
function turnRhythm(turns){
 if(turns.length<3)return null;
 const n=turns.map(t=>t.dt), d=med(n), p=med(n.map(x=>Math.abs(x-d)))/d;
 return {duration:d,mad:p,style:d<=1.35?'Kurz getaktet':d>=2.4?'Lang getaktet':'Mittlerer Rhythmus'};
}
function axisPath(rows,ux,uy,ar){
 const values=[];
 for(let i=2;i<rows.length-2;i++){
  const group=rows.slice(i-2,i+3);
  const c=group.map(r=>{
   const a=r.pose[23],b=r.pose[24];
   return tracked(a)&&tracked(b)&&!a.filled&&!b.filled?{x:(a.x+b.x)*ar/2,y:(a.y+b.y)/2}:null;
  });
  const a=c[0],b=c[4];
  const dt=group[4].t-group[0].t;
  if(c.some(x=>x==null)||dt>.66||dt<.20)continue;
  const dx=b.x-a.x,dy=b.y-a.y, down=dx*ux+dy*uy, side=dx*(-uy)+dy*ux;
  if(Math.hypot(dx,dy)<.009)continue;
  values.push({t:group[2].t,signed:Math.atan2(side,down)*180/Math.PI,x:c[2].x/ar,y:c[2].y});
 }
 return values;
}
export {TASKS,turnsOf,phaseGrid,scoreTask,turnRhythm,axisPath};
