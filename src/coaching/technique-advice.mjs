export function techniqueAdvice(r){
 const f=r.fore;
 if(r.weakest?.value<8&&r.weakest.id==='flow'){
  return 'Trainingsfokus: Bewegungsfluss. Auf leichter, freier Piste langsam und fließend beugen/strecken. Prüfe die markierte Stelle, ob ein abrupter Wechsel tatsächlich im Video sichtbar ist.';
 }else if(r.weakest?.value<8){
  return r.weakest.id==='rhythm'?'Trainingsfokus: Takt. Sechs ähnlich große, runde Schwünge bei ruhigem Tempo fahren und bei jedem Wechsel im gleichen Takt mitzählen.':'Trainingsfokus: Seitenvergleich. Auf leichter, freier Piste links und rechts ähnlich große Bögen fahren. Kamera und Piste als mögliche Ursache prüfen.';
 }else if(f&&f.median<-.35){
  return 'Prüfhinweis: Seitlich wirkt die Hüfte in Teilen hinter den Schuhen. Die Ursache ist im Bild nicht sicher. Lass die Position am Übergang von einem Skilehrer prüfen; kein erzwungenes Vorlehnen.';
 }
 return null;
}
