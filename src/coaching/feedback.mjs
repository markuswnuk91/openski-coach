import {sampleValues} from "../biomechanics/metrics.mjs";
export function feedback(rows){
  const good=rows.filter(r=>r.l!=null||r.r!=null), n=rows.length;
  const pct=n?Math.round(good.length/n*100):0;
  if(n&&rows.filter(r=>r.multiple).length/n>.20)return {status:'Mehrere Personen im Bild. Keine eindeutige Zuordnung.',cards:[{title:'Eine Person filmen',text:'Wähle einen Ausschnitt mit nur einer fahrenden Person. So werden keine Bewegungen verschiedener Personen vermischt.'}]};
  if(good.length<7||pct<40)return {status:'Keine ausreichend durchgehende Sicht auf Hüfte, Knie und Knöchel.',cards:[{title:'Näher und leicht seitlich filmen',text:'Die Person sollte über mehrere Schwünge ganz im Bild bleiben. Gut sichtbare Beine und wenig Kameraschwenk helfen. Aus diesem Clip gebe ich keinen Technikhinweis.'}]};
  const side=good.filter(r=>r.r!=null).length>good.filter(r=>r.l!=null).length?'r':'l';
  // Take only adjacent samples on the same side so gaps and brief outliers are not read as movement.
  const smooth=rows.flatMap((r,i)=>{
    const trio=[rows[i-1],r,rows[i+1]];
    if(trio.some(x=>x?.[side]==null)||trio[2].t-trio[0].t>.45)return [];
    return [{t:r.t,k:trio.map(x=>x[side]).sort((a,b)=>a-b)[1]}];
  });
  const status='Mindestens ein Knie in '+pct+' % der Stichproben erkennbar.';
  if(smooth.length<5)return {status,cards:[{title:'Keine durchgehend sichtbare Beinseite',text:'Die Perspektive wechselt oder die Beine verdecken einander. Für einen Vergleich länger leicht seitlich filmen.'}]};
  const sorted=[...smooth].sort((a,b)=>a.k-b.k), lo=sorted[Math.floor((sorted.length-1)*.15)],hi=sorted[Math.ceil((sorted.length-1)*.85)];
  const sideText=side==='l'?'Linkes':'Rechtes';
  if(hi.k-lo.k<22)return {status,cards:[{title:'Kein klarer Beuge–Streck-Kontrast',t:smooth[0].t,text:'Auf dieser Beinseite ist aus der Kameraperspektive kein deutlicher Wechsel sichtbar. Das ist keine Aussage darüber, ob du zu steif fährst. Wenn du das prüfen möchtest, filme dieselbe Passage etwas seitlicher.'}]};
  return {status,cards:[
    {title:sideText+' Knie: stärker gebeugt',t:lo.t,text:'Vergleiche diese Stelle mit der gestreckteren Position unten. Schau in Zeitlupe, ob die Beugung allmählich entsteht oder erst in einem kurzen Moment.'},
    {title:sideText+' Knie: gestreckter',t:hi.t,text:'Wenn der Wechsel im Video abrupt wirkt: Probiere auf einer leichten Piste bei ruhigem Tempo, Beugen und Strecken gleichmäßiger zu verteilen. Filme denselben Abschnitt noch einmal zum Vergleich.'}
  ]};
}
export function freeDrill(key,rows){
 const good=sampleValues(rows,key);
 if(good.length<5||good.length/Math.max(1,rows.length)<.34)return {title:'Erst eine brauchbare Aufnahme',text:'Fahre die gleiche Passage noch einmal. Filme von einem festen, sicheren Standpunkt leicht von der Seite, mit dem ganzen Körper und den Skischuhen im Bild.'};
 if(key.startsWith('k'))return {title:'Drei ruhige Rundschwünge',text:'Auf einer leichten, freien Piste bei niedrigem Tempo: Beuge und strecke Knie und Hüfte bewusst allmählich, ohne tief zu hocken. Filme dieselbe Linie noch einmal. Vergleiche je zwei Stellen in derselben Schwungphase: Ist der Übergang im Video fließender?'};
 if(key.startsWith('h'))return {title:'Bewegung aus Hüfte und Knien zusammenspielen lassen',text:'Auf einer leichten, freien Piste mit ruhigem Tempo drei weite Schwünge fahren. Probiere einen kleinen Wechsel zwischen etwas tiefer und etwas aufrechter, statt nur den Oberkörper nach vorn zu knicken. Prüfe Hüft- und Knieverlauf anschließend nebeneinander.'};
 return {title:'Ruhiger Oberkörper, gleiche Kameraperspektive',text:'Fahre bei niedrigem Tempo drei weite Schwünge mit lockerem Oberkörper auf einer leichten Piste. Vergleiche nur dieselbe Schwungphase und Fahrtrichtung. Wandert der Rumpf scheinbar mit der Kamera, zuerst die Kameraführung ändern, nicht die Technik.'};
}
