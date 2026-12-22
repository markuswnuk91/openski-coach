import {coachScore,coachSpans,coachCandidates} from '../scoring/turn-score.mjs';
import {sk8evaluate} from '../scoring/technique.mjs';
import {broadComparisonRows,projectionSummary} from '../biomechanics/auto-metrics.mjs';
import {quantile} from '../tracking/geometry.mjs';
const fmt=(x,n=1)=>x.toLocaleString('de-DE',{minimumFractionDigits:n,maximumFractionDigits:n});
const med=a=>quantile(a,.5);

// Restore the original image-score evidence without bridging explicit identity,
// ambiguous-person or decoder gaps. No classified camera view is required for
// this provisional score. Raw 2D metrics are the same inputs as stable v08.
export function provisionalRows(rows){
 let segment=0,previous=null;
 return rows.map(r=>{
  if(r.segment==null||r.multiple||r.decodeMissing){previous=null;return {...r,segment:null};}
  if(!previous||previous.segment!==r.segment)segment++;
  previous=r;
  return {...r,segment,metrics:r.rawMetrics??r.metrics};
 });
}
export function autoCoach(rows,{ready=true}={}){
 const quality=projectionSummary(rows), comparison=broadComparisonRows(rows);
 const guarded=sk8evaluate(comparison,{ready}), descriptive=sk8evaluate(rows,{ready});
 const profile=sk8evaluate(rows.map(r=>r.projection?.view==='profile'?r:{...r,segment:null}),{ready});
 // Perspective-confirmed evaluation is preferred, never replaced with a higher score.
 // If unavailable, reuse the existing v08 recurring image-signal score; no
 // fabricated values for short, missing, ambiguous or nonalternating sequences.
 const provisional=guarded.overall==null&&ready?provisionalRows(rows):null;
 const fallback=provisional?sk8evaluate(provisional,{ready}):null;
 const mode=guarded.overall!=null?'comparative':fallback?.overall!=null?'provisional':'unavailable';
 const source=mode==='provisional'?provisional:comparison, selected=mode==='provisional'?fallback:guarded;
 const scores={...selected,motion:descriptive.motion,fore:profile.fore};
 const coach=scores.coach??coachScore(source,{ready});
 const result={mode,quality,scores,coach,turns:[],comparison:null,profile:null,strength:[],focus:null};
 if(!ready)return result;
 // Only one coherent, alternating series is compared; not all guessed turns in the clip.
 if(coach.status==='ok'){
  const group=coachSpans(source).flatMap(coachCandidates)
   .find(g=>g.length===coach.count&&Math.abs(g[0].start-coach.start)<.001&&Math.abs(g.at(-1).end-coach.end)<.001)??[];
  const median=coach.mid;
  result.turns=group.map((q,i)=>{
   const samples=source.filter(r=>r.segment!=null&&r.t>=q.start&&r.t<q.end);
   const widths=samples.map(r=>r.projection?.stance).filter(Number.isFinite);
   return {...q,index:i+1,deviation:Math.abs(q.duration-median)/median,
    stance:widths.length>=3&&widths.length>=samples.length*.5?med(widths):null,
    // These are intervals of a Rumpfsignal; not actual ski edge changes.
    points:[q.start,q.at,q.end]};
  });
  const rhythm=coach.rhythm,mirror=coach.mirror;
  result.profile={text:median<1.10?'Kurzer, wiederkehrender Takt':median>2?'Längerer, wiederkehrender Takt':'Mittlerer, wiederkehrender Takt',
   detail:fmt(median)+' s pro sichtbarer Wechselphase · '+group.length+' '+(mode==='provisional'?'Bildsignal-Kandidaten':'vergleichbare Kandidaten')};
  if(rhythm>=8)result.strength.push('Der sichtbare Wechselrhythmus im Bild ist regelmäßig ('+rhythm+'/10).');
  if(mirror>=8)result.strength.push('Die stärkeren Rumpfneigungen links/rechts im Bild sind ähnlich ('+mirror+'/10).');
  if(mode==='provisional'){
   const rhythmFocus=rhythm<=mirror;
   result.focus={title:'Bildsignal überprüfen',finding:'Der vorläufige Score wird aus der sichtbaren wechselnden Körperbewegung berechnet. Die Perspektive war nicht durchgehend sicher bestimmbar; Kamera und Blickrichtung können die Werte verändern.',
    drill:'Vergleiche die markierte Phase im Original. Fahre auf einer leichten, freien Piste erneut sechs bewusst ähnlich große Bögen und filme die Serie möglichst aus einer ähnlichen Blickrichtung.',
    at:rhythmFocus?coach.worst:coach.pair[0]};
  }else if(scores.weakest?.id==='flow'&&scores.weakest.value<8){
   result.focus={title:'Bewegungsfluss prüfen',finding:'Das vergleichbare Bein-Signal enthält abrupte Wechsel. Prüfe, ob sie auch im Original sichtbar sind; Trackingfehler sind möglich.',
    drill:'Auf flacher, freier Piste sechs langsame, gleich große Bögen fahren. Beugen und Strecken bewusst weich über den Wechsel verteilen; danach eine ähnliche Aufnahme vergleichen.',at:scores.spanFlow?.worst};
  }else if(Math.min(rhythm,mirror)<8){
   if(rhythm<=mirror){
    result.focus={title:'Gleichmäßiger Takt',finding:'Einige sichtbare Wechselphasen weichen deutlich vom typischen Takt ab ('+Math.round(coach.variability*100)+' %).',
     drill:'Auf einer leichten, freien Piste sechs bewusst gleich große Bögen in ruhigem Tempo fahren. Im gleichen Takt mitzählen und eine vergleichbare Aufnahme wiederholen.',at:coach.worst};
   }else{
    result.focus={title:'Beide Seiten vergleichen',finding:'Die stärkeren Rumpfneigungen im Bild unterscheiden sich je Bildseite. Gelände und Blickrichtung können die Differenz erklären.',
     drill:'Auf leichter, freier Piste links und rechts ähnlich große Bögen fahren. Beim Vergleich bewusst dieselbe Phase und Perspektive wählen.',at:coach.pair[0]};
   }
  }
  // Duration-only comparison of same image-side candidates. Never label an individual turn as good/bad technique.
  let pair=null;
  for(const sign of [-1,1]){
   const g=result.turns.filter(t=>t.sign===sign).sort((a,b)=>a.deviation-b.deviation);
   if(g.length<2)continue;
   const candidate={typical:g[0],deviant:g.at(-1),delta:g.at(-1).deviation-g[0].deviation};
   if(candidate.delta>=.12&&(!pair||candidate.delta>pair.delta))pair=candidate;
  }
  result.comparison=pair;
 }
 if(!result.focus&&quality.stats.hands.median!=null&&quality.stats.hands.hi<-.15){
  const h=quality.stats.hands;
  result.focus={title:'Handposition überprüfen',finding:'In den auswertbaren Profilmomenten liegt die mittlere Handgelenkposition hinter der Rumpfmitte im Bild. Aus der Projektion lässt sich keine Gewichtsverteilung ableiten.',
   drill:'Auf einer leichten, freien Piste die Hände locker in einem angenehmen Sichtfeld halten, ohne Vorlehnen zu erzwingen. Erneut seitlich filmen und prüfen.',at:h.at};
 }
 if(!result.focus&&coach.status==='ok'){
  result.focus={title:'Technik konsistent wiederholen',finding:'In der vergleichbaren Wechselserie fällt kein großer Rhythmus- oder Seitenunterschied auf. Das schließt andere Technikthemen nicht aus.',
   drill:'Dieselben gleich großen Bögen auf einer leichten, freien Piste wiederholen und die Videoabschnitte vergleichen.',at:result.turns[0]?.at};
 }
 if(!result.focus){
  result.focus={title:'Besser vergleichbare Aufnahme',finding:quality.percentages.visible<55?'Der Fahrer ist zu oft klein, verdeckt oder nicht eindeutig verfolgbar.':'Es gibt noch keine ausreichend lange Folge in einer vergleichbaren Blickrichtung. Einzelmetriken können trotzdem verfügbar sein.',
   drill:'Von einem sicheren Standpunkt außerhalb der Spur sechs bis zehn ähnlich große Schwünge filmen. Fahrer vollständig und möglichst groß im Bild halten. Für Beugewinkel seitlich, für Seitenvergleich eher von vorn oder hinten filmen.'};
 }
 return result;
}
