import {TASKS,turnsOf,phaseGrid,scoreTask,turnRhythm,axisPath} from "../biomechanics/turns.mjs";
import {skiVec,skiNorm,skiMid,skiMetrics,matchSkiPoint,proposeSkiPair} from "../biomechanics/ski-axis.mjs";
import {LONG_MAX,longPlan,trackedSubject,bridgePoses,upperNearest} from "../tracking/temporal.mjs";
import {focusClamp,focusRect,focusTiles,focusBounds,focusUnique,focusNext,focusPredict,focusPick,focusFrame,focusReport,focusMotion} from "../tracking/subject.mjs";
import {coachLean,coachSpans,coachCandidates,coachScore} from "../scoring/turn-score.mjs";
import {sk8sample,sk8runs,sk8dynamics,sk8evaluate,sk8trunkMotion} from "../scoring/technique.mjs";
import {KPIS,blend,tracked,quantile,med,dist,center,bodyScale,choosePose,stabilize,sampleValues,referenceAt} from "../biomechanics/metrics.mjs";
import {angle} from "../biomechanics/legacy-angle.mjs";
import {feedback,freeDrill} from "../coaching/feedback.mjs";
import {getModel,poseRunner,motionSample,focusFallback} from "../tracking/pose-engine.mjs";
import {turnAdvice} from "../coaching/turn-advice.mjs";
import {techniqueAdvice} from "../coaching/technique-advice.mjs";
import {annotateProjection,PROJECTION_KPIS} from "../biomechanics/auto-metrics.mjs";
import {autoCoach} from "../coaching/auto-coach.mjs?v=scorefix-20261222";
import {initializeGuided,guidedFrame,createVisualSampler,followAnchor} from "../tracking/visual-anchor.mjs?v=guided-20261222";
import {qualityFrame} from "../tracking/rtmpose-hybrid.mjs?v=rtm-s-20261225";
import {createQualityRunner} from "./rtmpose-runner.mjs?v=rtm-s-20261225";
import {candidateFrames,nearestMeasured,getStaticModel,refineStatic} from "./pose-check.mjs?v=rtmpose-check-20261225";
const $=s=>document.querySelector(s), v=$('video'), c=$('canvas'), ctx=c.getContext('2d'), demo=$('#demo'), p=$('progress'), stage=$('.stage');
let url, records=[], run=0, busy=false, demoMode=false, lastPose=[], ready=false;
let guideSelection=null;
let poseEpoch=0,poseJob=null,poseWork=false,poseResult=null,posePinned=null;
const guideToggle=$('#guided-toggle'),guideHit=$('#guided-hit'),guidePick=$('#guided-pick'),guideCancel=$('#guided-cancel'),guideStatus=$('#guided-status');
const guideSample=createVisualSampler();
const assistToggle=$('#box-assist-toggle'),assistStatus=$('#box-assist-status');
const assistMsg=t=>{if(assistStatus)assistStatus.textContent=t;};
if(assistToggle)assistToggle.onchange=()=>assistMsg(assistToggle.checked?'Aktiv für die nächste Analyse. Keine zusätzliche Markierung nötig.':'Aus: normale Vorschau.');
function syncGuide(){
 if(assistToggle)assistToggle.disabled=busy;
 guideToggle.disabled=busy;guidePick.disabled=!ready||busy;guideCancel.hidden=guideHit.hidden;
 if(!busy)$('#analyze').disabled=!ready||guideToggle.checked&&!guideSelection;
}
function stopGuidePick(){guideHit.hidden=true;guideCancel.hidden=true;}
function beginGuidePick(){
 if(!ready||busy)return;
 v.pause();skStop();guideToggle.checked=true;guideSelection=null;
 guideHit.hidden=false;guideCancel.hidden=false;guideStatus.textContent='Tippe den Fahrer im Bild an (am besten Brust/Hüfte). Die Analyse startet ab dieser Stelle.';
 syncGuide();stage.scrollIntoView({block:'nearest',behavior:'smooth'});
}
guidePick.onclick=beginGuidePick;
guideCancel.onclick=()=>{stopGuidePick();guideToggle.checked=false;guideSelection=null;guideStatus.textContent='Automatische Fahrersuche aktiv.';syncGuide();};
guideToggle.onchange=()=>{
 if(!guideToggle.checked){stopGuidePick();guideSelection=null;guideStatus.textContent='Automatische Fahrersuche aktiv.';}
 else if(ready)beginGuidePick();
 else guideStatus.textContent='Video wählen, dann Fahrer an einer gut sichtbaren Stelle antippen.';
 syncGuide();
};
guideHit.addEventListener('pointerdown',e=>{
 if(guideHit.hidden||busy||v.readyState<2||!v.videoWidth)return;
 e.preventDefault();const f=frameBox(),rect=guideHit.getBoundingClientRect();
 const x=(e.clientX-rect.left-f.x)/f.dw,y=(e.clientY-rect.top-f.y)/f.dh;
 if(x<0||x>1||y<0||y>1){guideStatus.textContent='Bitte innerhalb des Videobilds antippen.';return;}
 if(v.duration-v.currentTime<2){guideStatus.textContent='Wähle eine Stelle mit mindestens 2 Sekunden verbleibender Videozeit.';return;}
 guideSelection={x,y,t:v.currentTime};stopGuidePick();
 guideStatus.textContent='Fahrer gewählt · '+format(guideSelection.t)+' · starte Bildmerkmalsuche.';
 syncGuide();runLong(false);
});

const links=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
const msg=text=>$('#status').textContent=text;
const clear=()=>{resetDash();records=[];lastPose=[];$('#findings').replaceChildren();p.hidden=true;render();};
const format=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'.'+Math.floor(t%1*10+0.001);
function render(){
  const w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
  const d=Math.min(devicePixelRatio,2);if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d);}ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
  let pose=lastPose;
  if(!busy&&records.length)pose=overlayAt(records,v.currentTime,v.videoWidth/v.videoHeight);
  drawPhaseOverlay();drawSkiOverlay();drawFocus(w,h,pose);if(!pose.length||!$('#overlay').checked)return;
  const scale=Math.min(w/v.videoWidth,h/v.videoHeight), dw=v.videoWidth*scale, dh=v.videoHeight*scale;
  const pix=a=>[(w-dw)/2+a.x*dw,(h-dh)/2+a.y*dh];
  const ok=a=>tracked(a);
  ctx.lineWidth=3;ctx.strokeStyle='#b8f266';ctx.fillStyle='#dcffab';
  for(const [a,b] of links)if(ok(pose[a])&&ok(pose[b])){ctx.globalAlpha=(pose[a].filled||pose[b].filled) ? .48 : 1;ctx.beginPath();ctx.moveTo(...pix(pose[a]));ctx.lineTo(...pix(pose[b]));ctx.stroke();}
  for(const i of new Set(links.flat()))if(ok(pose[i])){ctx.globalAlpha=pose[i].filled ? .48 : 1;ctx.beginPath();ctx.arc(...pix(pose[i]),3.4,0,2*Math.PI);ctx.fill();}
}
function overlayAt(rows,t,ar){
  const i=upperNearest(rows,t), a=rows[i-1], b=rows[i]??null;
  const n=(!a||b&&Math.abs(b.t-t)<Math.abs(a.t-t))?b:a;
  const step=longJob?.plan.rate?1/longJob.plan.rate:.125;
  if(!n||Math.abs(n.t-t)>Math.max(.135,step*.55))return [];
  if(!a||!b||b.t-a.t>Math.max(.23,step*1.1)||a.multiple||b.multiple||a.decodeMissing||b.decodeMissing||(!demoMode&&a.segment==null)||a.segment!==b.segment||!a.pose.length||!b.pose.length)return n.pose;
  const f=(t-a.t)/(b.t-a.t);
  return n.pose.map((q,id)=>{
    const x=a.pose[id],y=b.pose[id];
    return tracked(x)&&tracked(y)&&dist(x,y,ar)<Math.max(.09,bodyScale(n.pose,ar)*1.4)?blend(x,y,f,x.filled||y.filled):q;
  });
}
let anim=0;
function videoFrame(){
  anim=0;
  if(!busy)render();
  if(!v.paused&&!v.ended)schedule();
}
function schedule(){
  if(!anim)anim=v.requestVideoFrameCallback?v.requestVideoFrameCallback(videoFrame):requestAnimationFrame(videoFrame);
}
v.addEventListener('play',()=>{if(busy)v.pause();else schedule();});
v.addEventListener('seeked',()=>{if(!busy)render();});
new ResizeObserver(render).observe(stage);
$('#overlay').onchange=render; $('#speed').onchange=()=>{v.defaultPlaybackRate=Number($('#speed').value);v.playbackRate=v.defaultPlaybackRate;};
v.addEventListener('timeupdate',()=>{$('#timestamp').textContent=format(v.currentTime);if(!busy&&v.paused)render();});
function reset(){$('#carving-export')?.remove();stopGuidePick();guideSelection=null;guideStatus.textContent=guideToggle.checked?'Video wählen, dann Fahrer an einer gut sichtbaren Stelle antippen.':'Automatische Fahrersuche aktiv.';resetFocus();resetLong();resetSki(true);$('#ski-open').hidden=true;run++;busy=false;syncQuality();v.pause();ready=false;v.removeAttribute('src');v.load();if(url){URL.revokeObjectURL(url);url=null;}clear();$('#analyze').disabled=true;$('#cancel').hidden=true;syncGuide();}
function load(file,{auto=false,prepared=null}={}){
  if(!file)return; currentSample=null; $('#source-extra').hidden=true; viewSelect.value='unknown'; applyView(); $('#demo-credit').hidden=true; $('#demo-notes').hidden=true;
  reset();demoMode=false;stage.dataset.mode='video';$('#timestamp').textContent='0:00.0';
  if(file.size>1024*1024*1024){msg('Bitte einen kürzeren Clip unter 1 GB auswählen.');return;}
  url=URL.createObjectURL(file); const id=run;
  v.onloadedmetadata=()=>{if(id!==run)return;ready=Number.isFinite(v.duration)&&v.duration>=2;$('#analyze').disabled=!ready;
    // Ski-axis tools are retired from the dynamic UI; leave the legacy module intact.
    if(ready&&!$('#ski-features').hasAttribute('inert')){publishSki();$('#ski-open').hidden=false;}
    msg(ready?'Clip bereit · '+v.duration.toFixed(1)+' s. Analysiert werden bis zu zwei Minuten.':'Der Clip muss mindestens 2 Sekunden lang sein.');
    syncGuide();
    if(ready&&prepared){
      try{restoreCarvingDemo(prepared);v.addEventListener('loadeddata',()=>{if(id===run)render();},{once:true});}
      catch(e){msg('Vorbereitete Demodaten passen nicht zum Clip. Mit „Analysieren“ kannst du die Analyse neu starten.');console.warn(e);}
    }else if(ready&&auto)queueMicrotask(()=>{if(id!==run)return;if(guideToggle.checked)beginGuidePick();else runLong(false);});
  };
  v.onerror=()=>{if(id===run){ready=false;syncGuide();$('#analyze').disabled=true;msg('Dieses Video lässt sich nicht öffnen. Probier MP4 (H.264) oder WebM.');}};
  v.src=url;v.load();
}
for(const input of document.querySelectorAll('input[type=file]'))input.onchange=()=>{load(input.files[0],{auto:true});input.value='';};
const yieldUI=()=>new Promise(r=>setTimeout(r,0));
function seek(t){
  if(Math.abs(v.currentTime-t)<.006&&v.readyState>=2)return Promise.resolve();
  return new Promise((resolve,reject)=>{let timer;const clean=()=>{clearTimeout(timer);v.removeEventListener('seeked',done);v.removeEventListener('error',fail);};const done=()=>{clean();resolve();},fail=()=>{clean();reject(new Error('Video frame unavailable'));};
    timer=setTimeout(fail,4500);v.addEventListener('seeked',done);v.addEventListener('error',fail);v.currentTime=t;});
}
function show(rows){
  const coverage=Math.round(100*rows.filter(r=>KPIS.some(([k])=>r.metrics[k]!=null)).length/rows.length);
  msg((demoMode?'Beispiel · vorab getrackt. ': 'Analyse fertig. ')+coverage+' % der Stichproben mit mindestens einem Messwert.');
  $('#findings').replaceChildren();
}

demo.onclick=()=>{
  const data=Uint8Array.from(atob(document.querySelector('#local-ski').textContent),c=>c.charCodeAt(0));
  load(new File([data],'Ski-Beispiel.mp4',{type:'video/mp4'}));
  currentSample={note:'Schräg frontal; die Kamera folgt digital. Die Linienmessung bleibt aus.'};
  viewSelect.value='oblique';applyView();
  const onmeta=v.onloadedmetadata, id=run;
  v.onloadedmetadata=()=>{
    onmeta();
    if(id!==run||!ready||!Number.isFinite(v.videoWidth/v.videoHeight))return;
    demoMode=true;
    const raw=JSON.parse($('#precomputed-pose').textContent).map(([t,q])=>{
      const pose=[];for(const [i,x,y,visibility] of q)pose[i]={x,y,visibility};return {t,pose};
    });
    records=stabilize(raw,v.videoWidth/v.videoHeight);
    const value=referenceAt(records,key(),5.5);
    if(value!=null)refs[key()]={t:5.5,value};
    show(records);populate();publishPhase();applyView();updateCoach();v.currentTime=5.5;
  };
  $('#demo-credit').hidden=false;
  $('#demo-notes').hidden=false;
};
// The fixed public carving demo loads genuine, previously computed pose
// observations. Scores and overlays are derived by the regular pipeline.
const carvingDemo=$('#carving-demo');
if(carvingDemo)carvingDemo.onclick=async()=>{
  carvingDemo.disabled=true;
  const before=run;
  msg('Lade Carving-Beispiel …');
  try{
    const embedded=$('#carving-demo-payload');
    const prepare=new URLSearchParams(location.search).has('prepare-demo');
    const preparedPromise=prepare?Promise.resolve(null):readCarvingData().catch(error=>{console.warn('Carving demo data unavailable',error);return null;});
    let blob;
    if(embedded){
      blob=new Blob([Uint8Array.from(atob(embedded.textContent),c=>c.charCodeAt(0))],{type:'video/webm'});
    }else{
      // GitHub's web upload limit requires storing the original validated
      // WebM as two byte ranges. Concatenation reconstructs it losslessly.
      const pieces=await Promise.all(carvingDemo.dataset.src.split(',').map(async path=>{
        const response=await fetch(path);
        if(!response.ok)throw Error('HTTP '+response.status);
        return response.arrayBuffer();
      }));
      blob=new Blob(pieces,{type:'video/webm'});
    }
    let prepared=await preparedPromise;
    if(prepared&&!(await matchesCarvingBytes(blob,prepared)))prepared=null;
    if(before!==run)return;
    load(new File([blob],'Carving-Beispiel.webm',{type:'video/webm'}),{auto:prepare,prepared});
    currentSample={id:'carving-demo',note:'Durchgehende Mitfahrperspektive von hinten; keine automatisch kalibrierte Hanggeometrie.'};
    applyView();
    const credit=$('#source-extra');credit.replaceChildren();
    credit.append('Beispiel: Carving · 30 s · mit Veröffentlichungserlaubnis · ohne Ton, Metadaten und Perspektivwechsel. Keine freie Medienlizenz.');
    credit.hidden=false;
  }catch(error){
    if(before===run)msg('Carving-Beispiel konnte nicht geladen werden. Bitte erneut versuchen.');
    console.warn('Carving demo load failed',error);
  }finally{carvingDemo.disabled=false;}
};
for(const b of document.querySelectorAll('[data-jump]'))b.onclick=()=>{
  v.pause();v.currentTime=Number(b.dataset.jump);stage.scrollIntoView({block:'nearest',behavior:'smooth'});
};

const chart=$('#kpi-chart'), kselect=$('#metric'), results=$('#dashboard'), cc=chart.getContext('2d');
const refs=Object.create(null);
const nearest=(rows,t)=>rows.reduce((a,b)=>a==null||Math.abs(b.t-t)<Math.abs(a.t-t)?b:a,null);
const pretty=a=>Number.isFinite(a)?Math.round(a)+'°':'—';
const key=()=>kselect.value||'kl';
const tol=()=>Number($('#tolerance').value)||10;
const metricRow=t=>{
 const row=nearest(curveRows(),t),gap=records.length>1?records[1].t-records[0].t:.15;
 return row&&Math.abs(row.t-t)<=gap*.65?row:null;
};
for(const [id,title] of KPIS){const o=document.createElement('option');o.value=id;o.textContent=title;kselect.append(o);}
const range=()=>Math.min(v.duration||LONG_MAX,LONG_MAX);
function current(){
 const t=v.currentTime, row=metricRow(t), ref=refs[key()], points=$('#readings');
 for(const el of points.children){
  const n=measurable(el.dataset.key)?row?.metrics[el.dataset.key]:null;
  el.querySelector('strong').textContent=pretty(n);
  el.dataset.state=el.dataset.key!==key()||!ref||!Number.isFinite(n)?'neutral':Math.abs(n-ref.value)<=tol()?'inside':'outside';
 }
 const value=measurable(key())?row?.metrics[key()]:null;
 $('#reference-live').textContent=ref&&Number.isFinite(value)?((value-ref.value>=0?'+':'−')+pretty(Math.abs(value-ref.value))+' zur Referenz · '+(Math.abs(value-ref.value)<=tol()?'im Bereich':'außerhalb')):'';
 $('#pin-ref').disabled=!measurable(key())||records.length===0||referenceAt(curveRows(),key(),t)==null;
 if(records.length)drawChart();
}
function resetDash(){
 resetPhase();
 for(const k of Object.keys(refs))delete refs[k];
 results.hidden=true;
}
function drawChart(){
 if(results.hidden||!records.length)return;
 const w=chart.clientWidth,h=chart.clientHeight;
 if(!w||!h)return;
 const d=Math.min(devicePixelRatio,2);
 if(chart.width!==Math.round(w*d)||chart.height!==Math.round(h*d)){chart.width=Math.round(w*d);chart.height=Math.round(h*d);}
 cc.setTransform(d,0,0,d,0,0);cc.clearRect(0,0,w,h);
 const k=key(), vals=measurable(k)?sampleValues(curveRows(),k):[], ref=refs[k], step=med(records.slice(1).map((r,i)=>r.t-records[i].t))??.125;
 const high=Math.min(180,Math.max(45,Math.ceil(Math.max(0,...vals.map(r=>r.metrics[k]),(ref?.value??0)+tol())/15)*15));
 const x=t=>41+t/Math.max(.5,range())*(w-55), y=n=>12+(1-Math.max(0,Math.min(high,n))/high)*(h-41);
 cc.font='12px system-ui';cc.fillStyle='#aac1d2';cc.textBaseline='middle';
 if(ref){cc.fillStyle='rgba(158,220,105,.17)';cc.fillRect(x(0),y(ref.value+tol()),x(range())-x(0),y(ref.value-tol())-y(ref.value+tol()));}
 for(let i=0;i<4;i++){const n=high*i/3;cc.strokeStyle='#395061';cc.lineWidth=1;cc.beginPath();cc.moveTo(x(0),y(n));cc.lineTo(x(range()),y(n));cc.stroke();cc.fillStyle='#b8cbdc';cc.fillText(Math.round(n)+'°',3,y(n));}
 const col=n=>!ref?'#a6d9fc':Math.abs(n-ref.value)<=tol()?'#c6f575':'#ff9b9f';
 for(let i=0;i<vals.length;i++){
  const a=vals[i],b=vals[i-1],n=a.metrics[k];cc.lineWidth=2;cc.strokeStyle=col(n);cc.fillStyle=col(n);
  if(b&&a.t-b.t<step*1.35){cc.beginPath();cc.moveTo(x(b.t),y(b.metrics[k]));cc.lineTo(x(a.t),y(n));cc.stroke();}
  cc.beginPath();cc.arc(x(a.t),y(n),2.1,0,2*Math.PI);cc.fill();
 }
 cc.strokeStyle='#ecf7ff';cc.beginPath();cc.moveTo(x(Math.min(range(),v.currentTime)),y(high));cc.lineTo(x(Math.min(range(),v.currentTime)),y(0));cc.stroke();
 cc.fillStyle='#b8cbdc';cc.fillText('0 s',x(0),h-12);cc.fillText(range().toFixed(1)+' s',x(range())-32,h-12);
 if(!vals.length){cc.fillStyle='#eef5f9';cc.fillText('Keine sichtbare Gelenkkette',x(0)+6,h/2);}
}
const jump=t=>{if(ready&&!busy){v.pause();v.currentTime=t;}};
chart.onclick=e=>{const box=chart.getBoundingClientRect();jump(range()*Math.max(0,Math.min(1,(e.clientX-box.left-41)/(box.width-55))));};
chart.onkeydown=e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();jump(Math.max(0,Math.min(range(),v.currentTime+(e.key==='ArrowRight'?.2:-.2))));}};
new ResizeObserver(drawChart).observe(chart);
function refreshPanel(){
 if(results.hidden)return;
 const k=key(), item=KPIS.find(x=>x[0]===k), good=measurable(k)?sampleValues(curveRows(),k):[];
 const vals=good.map(r=>r.metrics[k]);
 const lo=quantile(vals,.1),hi=quantile(vals,.9), percent=Math.round(good.length/records.length*100);
 $('#definition').textContent=item[2];
 $('#stats').textContent=(good.length>=5?('Typische Spanne: '+pretty(lo)+' bis '+pretty(hi)+' · '):'')+percent+' % der Stichproben messbar';
 const ref=refs[k];
 $('#reference-text').textContent=ref?'Referenz bei '+format(ref.t)+': '+pretty(ref.value)+' ± '+tol()+'°':'Keine Referenz. Pausiere an einer passenden Stelle und setze sie als Vergleich.';
 $('#clear-ref').disabled=!ref;
 $('#time-marks').replaceChildren();
 if(good.length>=5){
  const sorted=[...good].sort((a,b)=>a.metrics[k]-b.metrics[k]);
  for(const [caption,row] of [['Niedriger Wert',sorted[Math.round((sorted.length-1)*.12)]],['Höherer Wert',sorted[Math.round((sorted.length-1)*.88)]]]){
   const b=document.createElement('button');b.textContent=caption+' · '+format(row.t);b.onclick=()=>jump(row.t);$('#time-marks').append(b);
  }
 }
 const exercise=freeDrill(k,curveRows());
 $('#exercise-title').textContent=exercise.title;
 $('#exercise-text').textContent=exercise.text;
 current();
}
function populate(){
 if(!records.length)return;
 results.hidden=false;
 const readings=$('#readings');readings.replaceChildren();
 for(const [id,title] of KPIS){
  const cell=document.createElement('button'), degree=document.createElement('strong'), label=document.createElement('span');
  cell.className='reading';cell.dataset.key=id;label.textContent=title;cell.append(label,degree);
  cell.onclick=()=>{kselect.value=id;refreshPanel();};readings.append(cell);
 }
 refreshPanel();
}
$('#pin-ref').onclick=()=>{
 const t=v.currentTime,value=referenceAt(curveRows(),key(),t);
 if(value==null||!measurable(key()))return;
 refs[key()]={t,value};refreshPanel();
};
$('#clear-ref').onclick=()=>{delete refs[key()];refreshPanel();};
$('#tolerance').onchange=refreshPanel;
kselect.onchange=refreshPanel;
v.addEventListener('timeupdate',()=>{if(!busy&&!results.hidden)current();});
$('#export-csv').onclick=()=>{
 if(!records.length)return;
 const csv=['Sekunden;Knie_L_Grad;Knie_R_Grad;Huefte_L_Grad;Huefte_R_Grad;Rumpf_Grad',...curveRows().map(r=>[r.t.toFixed(3),...KPIS.map(([k])=>measurable(k)&&Number.isFinite(r.metrics[k])?r.metrics[k].toFixed(1):'')].join(';'))].join('\n');
 const object=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=object;a.download=manualAngles()?'OpenSkiCoach-Winkel-manuelle-Projektion.csv':'OpenSkiCoach-Winkel.csv';a.click();setTimeout(()=>URL.revokeObjectURL(object),2000);
};

const phasePanel=$('#style-panel'), phaseCan=$('#phase-chart'), pc=phaseCan.getContext('2d');
const evaluations=Object.create(null);
let marks=[], pickAxis=false, axisPoints=[], path=[];
const axisButton=$('#add-axis'), axisInfo=$('#axis-info');
const hit=document.createElement('div');
hit.hidden=true;hit.style.cssText='position:absolute;inset:0;z-index:5;cursor:crosshair;touch-action:manipulation';stage.append(hit);
function resetPhase(){
 marks=[];axisPoints=[];path=[];$('#suggest-turns').disabled=true;$('#axis-candidates').replaceChildren();pickAxis=false;hit.hidden=true;phasePanel.hidden=true;
 $('#fixed-camera').checked=false;$('#phase-first').value='';$('#turn-feedback').textContent='';
 axisInfo.textContent='Zwei Punkte: zuerst oben, dann in Richtung steil bergab. Die Messung bleibt ein Bildwinkel, kein Hangwinkel.';
 for(const id of Object.keys(evaluations))delete evaluations[id];
}
function publishPhase(){
 phasePanel.hidden=false;
 $('#demo-turns').hidden=!demoMode;
 $('#fixed-camera').disabled=demoMode||!!currentSample;
 $('#phase-mode').textContent=demoMode?'Slalommitschnitt mit Kamerabewegung. Zeitmarken sind editierbare Beispiele; der Hangwinkel bleibt hier offen.':'Mit deinen Schwungmarken berechnet die App Rhythmus und Winkelverläufe. Das ist keine automatische Erkennung der Skikanten.';
 refreshAxis();refreshPhase();
}
function addMark(t){
 if(!ready||busy||t<0||t>range())return;
 if(marks.some(x=>Math.abs(x-t)<.35)){$('#turn-feedback').textContent='Mindestens 0,35 Sekunden Abstand zwischen den Marken.';return;}
 marks.push(t);marks.sort((a,b)=>a-b);
 $('#turn-feedback').textContent='Marke bei '+format(t)+' gesetzt.';
 refreshPhase();
}
$('#add-turn').onclick=()=>{v.pause();addMark(v.currentTime);};
$('#demo-turns').onclick=()=>{
 if(!demoMode)return;
 marks=[.34,1.53,2.77,4.0,5.25,6.43,7.53];
 $('#turn-feedback').textContent='Vorbereitete Beispielmarken. Bitte nicht als automatisch gemessene Schwungwechsel lesen.';
 $('#phase-first').value='';refreshPhase();
};
$('#clear-turns').onclick=()=>{marks=[];$('#turn-feedback').textContent='Marken zurückgesetzt.';refreshPhase();};
const colors={L:'#c6f575',R:'#87dbff','?':'#9db3c7'};
function side(i){const f=$('#phase-first').value;return !f?'?':i%2?(f==='L'?'R':'L'):f;}
function drawPhases(){
 if(phasePanel.hidden)return;
 const w=phaseCan.clientWidth,h=phaseCan.clientHeight,d=Math.min(devicePixelRatio,2);
 if(w<80||h<60)return;
 if(phaseCan.width!==Math.round(w*d)||phaseCan.height!==Math.round(h*d)){phaseCan.width=Math.round(w*d);phaseCan.height=Math.round(h*d);}
 pc.setTransform(d,0,0,d,0,0);pc.clearRect(0,0,w,h);
 const ts=turnsOf(marks), keyNow=key();
 const curves=(measurable(keyNow)?ts:[]).map((t,i)=>({s:side(i),p:phaseGrid(curveRows(),t,keyNow)}));
 const max=Math.min(180,Math.max(45,Math.ceil(Math.max(0,...curves.flatMap(c=>c.p.filter(Number.isFinite)))/15)*15));
 const x=i=>36+i*(w-52)/24,y=n=>10+(1-n/max)*(h-39);
 pc.font='12px system-ui';pc.textBaseline='middle';
 for(let i=0;i<4;i++){const q=max*i/3;pc.strokeStyle='#395061';pc.lineWidth=1;pc.beginPath();pc.moveTo(x(0),y(q));pc.lineTo(x(24),y(q));pc.stroke();pc.fillStyle='#b8cbdc';pc.fillText(Math.round(q)+'°',3,y(q));}
 pc.fillStyle='#b8cbdc';pc.fillText('0 %',x(0),h-12);pc.fillText('100 %',x(24)-28,h-12);
 let has=false;
 for(const c of curves){
  pc.strokeStyle=colors[c.s];pc.fillStyle=colors[c.s];pc.lineWidth=2;pc.globalAlpha=.76;
  for(let i=0;i<c.p.length;i++){
   const n=c.p[i];
   if(!Number.isFinite(n))continue;
   has=true;pc.beginPath();pc.arc(x(i),y(n),1.6,0,Math.PI*2);pc.fill();
   if(Number.isFinite(c.p[i-1])){pc.beginPath();pc.moveTo(x(i-1),y(c.p[i-1]));pc.lineTo(x(i),y(n));pc.stroke();}
  }
 }
 pc.globalAlpha=1;
 if(!has)pc.fillText(ts.length?'Keine gültigen Winkel in diesen Schwüngen':'Setze zuerst zwei Schwungmarken',x(0)+6,h/2);
 $('#phase-label').textContent=(KPIS.find(x=>x[0]===keyNow)?.[1]??'Winkel')+' · '+($('#phase-first').value?'Grün: links, Blau: rechts. ':'Richtung noch nicht zugeordnet. ')+'0 % = Wechsel hinein, 100 % = Wechsel hinaus. Lücken sind fehlende Messungen.';
}
new ResizeObserver(drawPhases).observe(phaseCan);
function reviewSelect(label,keyName,t){
 const l=document.createElement('label'), s=document.createElement('select');
 l.textContent=label;
 for(const [id,text] of [['pending','Offen'],['yes','Erfüllt'],['no','Nicht erfüllt'],['unknown','Nicht beurteilbar']]){
  const o=document.createElement('option');o.value=id;o.textContent=text;s.append(o);
 }
 s.value=(evaluations[t.id]??{})[keyName]??'pending';
 s.onchange=()=>{(evaluations[t.id]??={})[keyName]=s.value;updateScore();};
 l.append(s);return l;
}
function targetTime(){
 const n=Number($('#score-target').value);
 return n>=.5&&n<=10?n:0;
}
function updateScore(){
 const ts=turnsOf(marks), target=targetTime(), result=scoreTask(ts,evaluations,target,.20);
 const counted=result.pass+result.fail;
 $('#score-total').textContent=ts.length?(counted?result.pass+' von '+counted+' beurteilten Schwüngen erfüllt':'Noch kein Schwung abschließend beurteilt')+(result.open?' · '+result.open+' offen / nicht beurteilbar':''):'Noch keine vollständigen Schwünge markiert.';
 const task=TASKS[$('#score-task').value]??TASKS.parallel;
 $('#task-context').textContent=task.hint;
 const lineFails=ts.filter(t=>evaluations[t.id]?.line==='no').length,
 formFails=ts.filter(t=>evaluations[t.id]?.form==='no').length,
 rhythmFails=result.verdicts.filter(r=>r.rhythm==='no').length;
 $('#score-drill-title').textContent='Passende Übung';
 $('#score-drill').textContent=lineFails>0&&lineFails>=formFails&&lineFails>=rhythmFails?
 'Spur üben: Wähle auf einer leichten, freien Piste einen breiten Korridor mit sichtbaren seitlichen Bezugspunkten. Fahre drei ruhige Schwünge darin und vergleiche die Spur im nächsten Video.':
 rhythmFails>0&&rhythmFails>formFails?
 'Rhythmus üben: Fahre auf einer leichten, freien Piste drei bequeme Schwünge in ähnlichem Tempo. Zähle den Wechsel leise mit. Vergleiche danach die Zeit zwischen den Marken, statt schneller zu fahren.':
 task.drill;
 const status={pass:'Erfüllt',fail:'Nicht erfüllt',unknown:'Nicht beurteilbar',pending:'Offen'};
 for(const box of $('#score-rows').children){
  const n=result.verdicts.find(x=>x.id===box.dataset.id);
  if(n)box.querySelector('.row-result').textContent=status[n.verdict]+(target?' · Zeit '+(n.rhythm==='yes'?'im Zielband':'außerhalb'):'');
 }
}
function refreshPhase(){
 if(phasePanel.hidden)return;
 const ts=turnsOf(marks), r=turnRhythm(ts), area=$('#style-summary');
 const unit=n=>n.toFixed(2).replace('.',',');
 const by=s=>ts.filter((t,i)=>side(i)===s).map(t=>t.dt);
 const lr=by('L'),rr=by('R');
 area.textContent=r?r.style+' · median '+unit(r.duration)+' s je Schwung · '+ts.length+' markiert. Typische Abweichung vom Takt: '+Math.round(r.mad*100)+' %.'+(lr.length>=2&&rr.length>=2?' Links '+unit(med(lr))+' s, rechts '+unit(med(rr))+' s.':'')+' Zeitklassen sind App-Richtwerte (≤1,35 s kurz, ≥2,4 s lang), kein gemessener Radius.':ts.length?ts.length+' vollständige Schwünge markiert. Drei oder mehr für eine erste Rhythmusschätzung.':'Noch keine vollständigen Schwünge markiert.';
 $('#turn-marks').replaceChildren();
 marks.forEach(t=>{
  const span=document.createElement('span'), go=document.createElement('button'),del=document.createElement('button');
  span.className='turn-mark';go.textContent=format(t);go.onclick=()=>jump(t);
  del.textContent='×';del.setAttribute('aria-label','Marke bei '+format(t)+' löschen');
  del.onclick=()=>{marks=marks.filter(q=>q!==t);refreshPhase();};
  span.append(go,del);$('#turn-marks').append(span);
 });
 const targetTask=TASKS[$('#score-task').value]??TASKS.parallel;
 $('#score-rows').replaceChildren();
 ts.forEach((t,i)=>{
  const div=document.createElement('div'),b=document.createElement('button'),note=document.createElement('span');
  div.className='score-row';div.dataset.id=t.id;
  b.textContent=(i+1)+' · '+format(t.a)+'–'+format(t.b)+' · '+unit(t.dt)+' s';
  b.onclick=()=>jump((t.a+t.b)/2);
  note.className='micro row-result';
  div.append(b,reviewSelect('Im Korridor','line',t),reviewSelect(targetTask.form,'form',t),note);
  $('#score-rows').append(div);
 });
 drawPhases();updateScore();
}
$('#phase-first').onchange=refreshPhase;
$('#score-task').onchange=()=>{for(const r of Object.values(evaluations))delete r.form;refreshPhase();};
$('#score-target').oninput=updateScore;
kselect.addEventListener('change',drawPhases);
$('#readings').addEventListener('click',drawPhases);
function frameBox(){
 const w=c.clientWidth,h=c.clientHeight;
 const s=Math.min(w/v.videoWidth,h/v.videoHeight),dw=s*v.videoWidth,dh=s*v.videoHeight;
 return {dw,dh,x:(w-dw)/2,y:(h-dh)/2};
}
function refreshAxis(){
 if(phasePanel.hidden)return;
 $('#axis-candidates').replaceChildren();$('#suggest-turns').disabled=true;
 axisButton.disabled=demoMode||!!currentSample||!$('#fixed-camera').checked;
 if(!$('#fixed-camera').checked||demoMode||currentSample){
  pickAxis=false;hit.hidden=true;path=[];axisPoints=[];
  axisInfo.textContent=demoMode?'Kamerabewegung im Beispiel: keine Fahrtrichtung zur Falllinie schätzen.':'Für die Bildschätzung brauchst du eine feste Kamera und zwei Punkte auf der Falllinie.';
  render();return;
 }
 if(axisPoints.length<2){render();return;}
 const ar=v.videoWidth/v.videoHeight, dx=(axisPoints[1].x-axisPoints[0].x)*ar,dy=axisPoints[1].y-axisPoints[0].y,d=Math.hypot(dx,dy);
 path=d>.06?axisPath(records,dx/d,dy/d,ar):[];$('#suggest-turns').disabled=!path.length;
 axisInfo.textContent=path.length?'Falllinie markiert. Winkel werden aus der Hüftbewegung im Bild geschätzt. 0° = bergab, 90° = quer.':'Die Linie ist zu kurz oder die Hüfte nicht durchgehend sichtbar. Keine Schätzung.';
 render();
}
$('#fixed-camera').onchange=refreshAxis;
axisButton.onclick=()=>{if(axisButton.disabled)return;v.pause();axisPoints=[];path=[];pickAxis=true;hit.hidden=false;axisInfo.textContent='Klicke zuerst den höheren Punkt im Bild.';render();};
$('#clear-axis').onclick=()=>{axisPoints=[];path=[];pickAxis=false;hit.hidden=true;$('#suggest-turns').disabled=true;$('#axis-candidates').replaceChildren();axisInfo.textContent='Falllinie entfernt.';render();};
hit.onclick=e=>{
 if(!pickAxis)return;
 const box=frameBox(), rect=hit.getBoundingClientRect();
 const x=(e.clientX-rect.left-box.x)/box.dw,y=(e.clientY-rect.top-box.y)/box.dh;
 if(x<0||x>1||y<0||y>1)return;
 axisPoints.push({x,y});
 if(axisPoints.length===2){pickAxis=false;hit.hidden=true;refreshAxis();}
 else {axisInfo.textContent='Klicke jetzt den zweiten Punkt in Richtung steil bergab.';render();}
};
function drawPhaseOverlay(){
 if(!axisPoints.length||!v.videoWidth)return;
 const b=frameBox();
 const xy=p=>[b.x+p.x*b.dw,b.y+p.y*b.dh];
 ctx.save();ctx.globalAlpha=1;
 const [x,y]=xy(axisPoints[0]);
 ctx.fillStyle='#87dbff';ctx.strokeStyle='#87dbff';ctx.lineWidth=3;
 ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fill();
 if(axisPoints.length===2){
  const [a,e]=xy(axisPoints[1]),angle=Math.atan2(e-y,a-x);
  ctx.setLineDash([6,5]);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,e);ctx.stroke();ctx.setLineDash([]);
  ctx.beginPath();ctx.moveTo(a,e);ctx.lineTo(a-12*Math.cos(angle-.5),e-12*Math.sin(angle-.5));ctx.lineTo(a-12*Math.cos(angle+.5),e-12*Math.sin(angle+.5));ctx.fill();
 }
 const sample=nearest(path,v.currentTime);
 if(sample&&Math.abs(sample.t-v.currentTime)<.13){
  const [u,h]=xy(sample), [a,e]=xy(axisPoints[1]), angle=Math.atan2(e-y,a-x)+sample.signed*Math.PI/180;
  const tip=[u+34*Math.cos(angle),h+34*Math.sin(angle)];
  ctx.strokeStyle='#ffe29b';ctx.beginPath();ctx.moveTo(u,h);ctx.lineTo(...tip);ctx.stroke();
  ctx.fillStyle='#162433';ctx.fillRect(8,8,145,27);
  ctx.fillStyle='#ffe29b';ctx.font='bold 14px system-ui';ctx.fillText('Bildwinkel '+Math.round(Math.abs(sample.signed))+'°',15,27);
 }
 ctx.restore();
}
$('#suggest-turns').onclick=()=>{
 if(!path.length)return;
 const found=[];
 // Peaks of across-hill travel in the image are review hints, not edge changes.
 for(let i=3;i<path.length-3;i++){
  const p=path[i], around=path.slice(i-3,i+4);
  if(around.at(-1).t-around[0].t>1||Math.abs(p.signed)<20||Math.abs(p.signed)>100)continue;
  if(around.some(q=>Math.abs(q.signed)>Math.abs(p.signed)))continue;
  const prev=found.at(-1); 
  if(prev&&p.t-prev.t<.55){if(Math.abs(p.signed)>Math.abs(prev.signed))found[found.length-1]=p;}
  else found.push(p);
 }
 const items=$('#axis-candidates');items.replaceChildren();
 for(const r of found.slice(0,14)){
  const seekButton=document.createElement('button');seekButton.textContent=format(r.t);seekButton.onclick=()=>jump(r.t);items.append(seekButton);
 }
 $('#axis-info').textContent=found.length?'Querfahrt-Stellen zum Prüfen: Springe hin und setze den tatsächlichen Wechsel selbst.':'Keine klaren Querfahrt-Stellen erkannt. Schwungwechsel direkt im Clip markieren.';
};

const viewSelect=$('#clip-view');
let currentSample=null;
const vpInfo=$('#view-info');
let curveCache=null;
const manualAngles=()=>!demoMode&&['side','oblique'].includes(viewSelect.value);
function curveRows(){
 if(!manualAngles())return records;
 if(curveCache?.source===records)return curveCache.rows;
 // Explicit manual review only. Never feed an override to the automatic report.
 const rows=records.map(r=>r.rawMetrics&&r.projection?.torsoGood?{...r,metrics:r.rawMetrics}:r);
 curveCache={source:records,rows};return rows;
}
function measurable(k){
 if(k==='tr')return true;
 if(demoMode)return !['front','rear','unknown'].includes(viewSelect.value);
 return !['front','rear'].includes(viewSelect.value)&&curveRows().some(r=>Number.isFinite(r.metrics?.[k]));
}
function applyView(){
 const mode=viewSelect.value;
 const values=mode==='front'||mode==='rear'?'Manueller Filter: Beugewinkel ausgeblendet.':mode==='side'||mode==='oblique'?'Manuelle Ansicht: ursprüngliche 2D-Projektionen sichtbar, auch außerhalb automatisch bestätigter Profile. Nur vergleichbare, selbst geprüfte Blickrichtungen verwenden. Diese Einstellung verändert den automatischen Score nicht.':
 'Automatik: Knie- und Hüftwinkel nur in ausreichend stabilen, plausibel seitlichen Profilmomenten. Bei breiter oder unklarer Projektion bleiben sie offen. Keine kalibrierte Kameraschätzung.';
 vpInfo.textContent=values+(currentSample?.note?' '+currentSample.note:'');
 for(const o of kselect.options)o.disabled=!measurable(o.value);
 if(!measurable(key()))kselect.value='tr';
 if(!results.hidden&&records.length){
  for(const el of $('#readings').children){const disabled=!measurable(el.dataset.key);el.disabled=disabled;el.title=disabled?'In dieser Perspektive nicht vergleichbar':'';}
  refreshPanel();
 }
 if(!phasePanel.hidden)drawPhases();
}
viewSelect.onchange=()=>{for(const k of Object.keys(refs))delete refs[k];applyView();};
const sampleMenu=$('#extra-example');
const specials=JSON.parse($('#extra-samples').textContent);
for(const [id,m] of Object.entries(specials)){
 const o=document.createElement('option');o.value=id;o.textContent=m.title;sampleMenu.append(o);
}
$('#open-extra').onclick=()=>{
 const id=sampleMenu.value,m=specials[id];
 if(!m)return;
 const payload=Uint8Array.from(atob(m.payload),c=>c.charCodeAt(0));
 load(new File([payload],id+'.mp4',{type:'video/mp4'}));
 currentSample=m;viewSelect.value='unknown';applyView();
 const credit=$('#source-extra');credit.replaceChildren();
 const a=document.createElement('a'),b=document.createElement('a');
 a.href=m.page;a.textContent=m.title;b.href=m.licenseUrl;b.textContent=m.license;
 credit.append('Beispiel: ',a,' · '+m.author+' · ',b,' · gekürzt, Ausschnitt angepasst, ohne Ton.');
 credit.hidden=false;
};
applyView();

const skPanel=$('#ski-features'), skFixed=$('#ski-fixed'), skResult=$('#ski-result'), skHelp=$('#ski-help');
const skCanvas=document.createElement('canvas'), skCtx=skCanvas.getContext('2d',{willReadFrequently:true});
const skHit=document.createElement('div');skHit.hidden=true;skHit.style.cssText='position:absolute;inset:0;z-index:7;cursor:crosshair;touch-action:manipulation';stage.append(skHit);
let skA=null,skB=null,skPick=null,skPending=null,skWork=false,skRevision=0;
function resetSki(close=false){
 skRevision++;skA=null;skB=null;skPick=null;skPending=null;skWork=false;skHit.hidden=true;
 if(close){skPanel.hidden=true;skFixed.checked=false;$('#ski-notes').replaceChildren();$('#ski-tag').value='';}
 skHelp.textContent=close?'Lade einen Clip und pausiere in einer gut sichtbaren Phase.':'Markierungen entfernt. Du kannst einen neuen Moment auswählen.';
 updateSki();render();
}
function publishSki(){
 if(!ready)return;
 skPanel.hidden=false;
 skFixed.disabled=!!currentSample;
 if(currentSample)skFixed.checked=false;
 $('#ski-example').hidden=currentSample?.view!=='rear';
 updateSki();
}
function skiImage(){
 if(v.readyState<2||!v.videoWidth||!v.videoHeight)return null;
 const s=Math.min(1,640/Math.max(v.videoWidth,v.videoHeight));
 const w=Math.round(s*v.videoWidth),h=Math.round(s*v.videoHeight);
 if(skCanvas.width!==w||skCanvas.height!==h){skCanvas.width=w;skCanvas.height=h;}
 skCtx.drawImage(v,0,0,w,h);
 const rgba=skCtx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
 for(let i=0;i<gray.length;i++)gray[i]=Math.round((rgba[i*4]*2+rgba[i*4+1]*5+rgba[i*4+2])/8);
 return {w,h,gray};
}
function skPointsPx(m,w=v.videoWidth,h=v.videoHeight){return m.points.map(p=>({x:p.x*w,y:p.y*h}));}
function skStop(){
 skPick=null;skPending=null;skHit.hidden=true;updateSki();render();
}
function updateSki(){
 $('#ski-confirm').hidden=!skPending;
 $('#ski-cancel').hidden=!skPick&&!skPending;
 $('#ski-b').disabled=!skA||skWork||!ready||busy;
 $('#ski-next').disabled=!skA||skWork||!ready||busy;
 $('#ski-propose').disabled=!skA?.image||skWork||!ready||busy;
 $('#ski-a').disabled=skWork||!ready||busy;
 const section=$('#ski-jumps');section.replaceChildren();
 for(const [text,mark] of [['Bild A',skA],['Bild B',skB]]){
  if(mark){const b=document.createElement('button');b.textContent=text+' · '+format(mark.t);b.onclick=()=>jump(mark.t);section.append(b);}
 }
 if(!skA||!skB){skResult.textContent='';return;}
 const measured=skiMetrics(skPointsPx(skA),skPointsPx(skB)), dt=skB.t-skA.t;
 if(dt<.09||dt>.65){skResult.textContent='Die Bilder sollten etwa 0,1 bis 0,65 s auseinanderliegen.';return;}
 if(!measured){skResult.textContent='Ski nicht beurteilbar.';return;}
 const axis=Number.isFinite(measured.axisChange)?'Änderung der Skiachse im Bild: '+Math.round(measured.axisChange)+'°. ':'';
 if(measured.reason){skResult.textContent=axis+measured.reason;return;}
 if(!skFixed.checked||skFixed.disabled){skResult.textContent=axis+'Ohne feste Kamera keine Spurabweichung.';return;}
 skResult.textContent=axis+'Skiachse zur Spur im Bild: '+Math.round(measured.mismatch)+'°.';
}
function skBegin(label){
 if(!ready||busy||skWork)return;
 if(label==='B'&&(!skA||v.currentTime-skA.t<.09||v.currentTime-skA.t>.65)){
  skHelp.textContent='Für Bild B etwa 0,1 bis 0,65 s nach Bild A wählen. Nutze „+0,25 s prüfen“.';
  return;
 }
 v.pause();skPending=null;skPick={label,t:v.currentTime,points:[]};skHit.hidden=false;
 skHelp.textContent='Bild '+label+': Klicke zuerst das Skiende an.';
 stage.scrollIntoView({block:'nearest'});updateSki();render();
}
$('#ski-a').onclick=()=>skBegin('A');
$('#ski-b').onclick=()=>skBegin('B');
$('#ski-cancel').onclick=()=>{skStop();skHelp.textContent='Punktauswahl abgebrochen.';};
$('#ski-fixed').onchange=()=>{updateSki();render();};
$('#ski-reset').onclick=()=>resetSki();
$('#ski-next').onclick=()=>{if(skA){skStop();jump(Math.min(v.duration-.03,skA.t+.25));}};
skHit.onclick=e=>{
 if(!skPick)return;
 const b=frameBox(), rect=skHit.getBoundingClientRect();
 const p={x:(e.clientX-rect.left-b.x)/b.dw,y:(e.clientY-rect.top-b.y)/b.dh};
 if(![p.x,p.y].every(x=>Number.isFinite(x)&&x>=0&&x<=1))return;
 skPick.points.push(p);
 if(skPick.points.length===1){skHelp.textContent='Jetzt die Spitze desselben Skis anklicken.';render();return;}
 if(skiNorm(skiVec(...skPointsPx(skPick)))<12){skPick.points.pop();skHelp.textContent='Die Punkte liegen zu nah. Markiere die sichtbare Skispitze.';render();return;}
 const mark=skPick;
 if(mark.label==='A'){
  try{mark.image=skiImage();}catch{}skA=mark;skB=null;
  skHelp.textContent='Startbild gesetzt. Springe etwa eine Viertelsekunde weiter und markiere den gleichen Ski im Folgebild.';
 }else{skB=mark;skHelp.textContent='Beide Bilder markiert. Du kannst jeden Punkt neu setzen.';}
 skStop();
};
$('#ski-propose').onclick=async()=>{
 if(!skA?.image||busy||skWork)return;
 const old=skA, id=++skRevision;
 skStop();skWork=true;updateSki();
 skHelp.textContent='Suche dieselben zwei Punkte im Folgebild …';
 try{
  const time=Math.min(v.duration-.04,old.t+.13);
  if(time-old.t<.09)throw Error('short');
  await seek(time);if(id!==skRevision)return;
  const image=skiImage(),found=image?proposeSkiPair(old.image,image,skPointsPx(old,image.w,image.h)):null;
  if(found){
   skPending={label:'B',t:v.currentTime,points:found.map(p=>({x:p.x/image.w,y:p.y/image.h}))};
   skHelp.textContent='Vorschlag im Bild prüfen. Bestätige nur, wenn beide Punkte wirklich am selben Ski sitzen.';
  }else skHelp.textContent='Keine eindeutige Entsprechung gefunden. Setze Bild B von Hand oder wähle eine klarere Stelle.';
 }catch{if(id===skRevision)skHelp.textContent='Kein geeignetes Folgebild. Wähle eine frühere Stelle.';}
 finally{if(id===skRevision){skWork=false;updateSki();render();}}
};
$('#ski-confirm').onclick=()=>{if(skPending){skB=skPending;skStop();skHelp.textContent='Vorschlag als Bild B übernommen.';}};
$('#ski-example').onclick=()=>{
 if(!ready||currentSample?.view!=='rear')return;
 skStop();
 skA={label:'A',t:.50,points:[{x:320/480,y:139/312},{x:284/480,y:112/312}]};
 skB={label:'B',t:.70,points:[{x:299/480,y:139/312},{x:274/480,y:112/312}]};
 skHelp.textContent='Von Hand markierter rechter Ski. Das Beispiel zeigt nur die Skiachse, weil die Kamera mitfährt.';
 updateSki();jump(.50);
};
$('#ski-save').onclick=()=>{
 const label=$('#ski-tag').value;if(!label||!ready)return;
 const t=v.currentTime, wrap=document.createElement('span'), tag=document.createElement('button'),remove=document.createElement('button');
 wrap.className='turn-mark';tag.textContent=format(t)+' · '+label;tag.onclick=()=>jump(t);remove.textContent='×';remove.setAttribute('aria-label','Beobachtung entfernen');remove.onclick=()=>wrap.remove();
 wrap.append(tag,remove);$('#ski-notes').append(wrap);$('#ski-tag').value='';
 skHelp.textContent='Eigene Beobachtung zur Zeitmarke gespeichert (nur für diesen geöffneten Clip).';
};
function drawSkiOverlay(){
 if(skPanel.hidden||!v.videoWidth)return;
 const f=frameBox(),xy=p=>[f.x+p.x*f.dw,f.y+p.y*f.dh];
 const from=[skA,skB,skPick,skPending].filter(m=>m&&Math.abs(v.currentTime-m.t)<.055);
 ctx.save();ctx.globalAlpha=1;
 for(const mark of from){
  const col=mark===skPending?'#ffe29b':'#87dbff';
  ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=3;
  const [a,b]=mark.points.map(xy);
  if(a&&b){ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();}
  for(const z of [a,b])if(z){ctx.beginPath();ctx.arc(...z,4,0,2*Math.PI);ctx.fill();}
 }
 if(skA&&skB&&skFixed.checked&&!skFixed.disabled&&Math.abs(skB.t-v.currentTime)<.055){
  const from=xy(skiMid(skA.points)),to=xy(skiMid(skB.points));ctx.strokeStyle='#ffe29b';ctx.setLineDash([6,4]);ctx.beginPath();ctx.moveTo(...from);ctx.lineTo(...to);ctx.stroke();
 }
 ctx.restore();
}
v.addEventListener('play',()=>{if(skPick){v.pause();skHelp.textContent='Erst Markierung beenden oder abbrechen.';}});
v.addEventListener('seeked',()=>{if(skPick&&Math.abs(v.currentTime-skPick.t)>.05)skStop();if(skPending&&Math.abs(v.currentTime-skPending.t)>.08)skStop();});

$('#ski-open').onclick=()=>{$('#manual-tools').open=true;skPanel.scrollIntoView({block:'start',behavior:'smooth'});};

const longHud=$('#long-progress'), longResume=$('#long-resume'), longAgain=$('#long-restart'), longInfo=$('#long-detail');
let longJob=null, activeDecode=null, activeRunner=null, activeBoxDetector=null, activeQualityRunner=null;
const qualityToggle=$('#quality-mode');
const fastToggle=$('#analysis-detail');
function syncQuality(){
 if(qualityToggle)qualityToggle.disabled=busy;
 fastToggle.disabled=busy||!!qualityToggle?.checked;
 if(qualityToggle?.checked)fastToggle.checked=false;
}
if(qualityToggle)qualityToggle.onchange=()=>{
 syncQuality();
 const status=$('#quality-status');
 if(status)status.textContent=qualityToggle.checked?'Aktiv für die nächste neue Videoanalyse. Bei vorbereitetem Beispiel „Analysieren“ drücken.':'Aus: bisheriges PoseNet-Tracking.';
};
syncQuality();
function resetLong(){
 if(activeDecode)activeDecode.close();
 if(activeRunner)activeRunner.close();
 if(activeQualityRunner){activeQualityRunner.close();activeQualityRunner=null;}
 if(activeBoxDetector){activeBoxDetector.close();activeBoxDetector=null;}
 activeDecode=null;activeRunner=null;longJob=null;longHud.hidden=true;
}
function decodeSession(src){
 const el=document.createElement('video');el.preload='auto';el.muted=true;el.playsInline=true;
 el.style.cssText='position:fixed;left:-4px;top:-4px;width:2px;height:2px;opacity:.01;pointer-events:none';
 el.setAttribute('aria-hidden','true');document.body.append(el);
 let closed=false,pending=null;
 function wait(events,ok,trigger,timeout){
  if(closed)return Promise.reject(Error('cancelled'));
  return new Promise((resolve,reject)=>{
   let timer;
   const clean=()=>{clearTimeout(timer);for(const n of events)el.removeEventListener(n,on);el.removeEventListener('error',fail);pending=null;};
   const done=()=>{clean();resolve();},fail=()=>{clean();reject(Error('frame unavailable'));};
   const on=()=>{if(ok())done();};
   for(const n of events)el.addEventListener(n,on);
   el.addEventListener('error',fail);timer=setTimeout(fail,timeout);pending=fail;
   try{trigger();on();}catch{fail();}
  });
 }
 return {
  el,
  start:()=>wait(['loadedmetadata','loadeddata','canplay'],()=>el.readyState>=1,()=>{el.src=src;el.load();},7000),
  at:t=>wait(['seeked','loadeddata','canplay','timeupdate'],()=>!el.seeking&&el.readyState>=2&&Math.abs(el.currentTime-t)<.04,()=>{if(Math.abs(el.currentTime-t)>.006||el.readyState<2)el.currentTime=t;},2300),
  close:()=>{closed=true;if(pending)pending();el.pause();el.removeAttribute('src');el.load();el.remove();}
 };
}
function longProgress(){
 const j=longJob;if(!j)return;
 const count=j.plan.targets.length, done=j.index;
 p.value=done/Math.max(1,count);
 const a=done===count?j.plan.end:done?j.plan.targets[done-1]:0, label=format(a).slice(0,-2)+' / '+format(j.plan.end).slice(0,-2);
 const eta=done>=8&&done<count&&j.workMs>0?Math.ceil(j.workMs/done*(count-done)/1000):null;
 longInfo.textContent='Videozeit '+label+' · '+Math.round(p.value*100)+' % · '+done+' von '+count+' Bildern · '+j.plan.rate+' Bilder/s'+(j.drops?' · '+j.drops+' Bildlücken':'')+(eta!=null?' · ca. '+Math.floor(eta/60)+' min '+eta%60+' s verbleibend':'');
 if(j.qualityRequested)longInfo.textContent+=' · RTMPose-S '+(j.qualityError?'nicht verfügbar / PoseNet-Fallback':(j.qualityUsed??0)+' verfeinerte Posen')+' · '+(j.rtmScans??0)+' RTMPose-Aufrufe';
 if(done===count)longInfo.textContent+=j.precomputed?' · vorberechnet (kein neuer Modellaufruf)':' · '+Math.round(j.workMs/1000)+' s Verarbeitung · '+j.scans+' Modellaufrufe';
 if(j.boxAssist&&!j.assistError&&j.assistReady){
  const observed=j.raw.filter(r=>r.aux?.mode==='box-observed').length,following=j.raw.filter(r=>r.aux?.mode==='box-following').length;
  assistMsg('Personenbox: '+observed+' direkte Bestätigungen · '+following+' mitgeführte Ausschnitte · '+(j.auxCalls??0)+' Zusatzaufrufe. Pose-Analyse unverändert.');
 }
 if(j.selected){
  const visual=j.raw.filter(r=>r.visual?.mode?.startsWith('features')).length,pose=j.raw.filter(r=>r.focus).length;
  guideStatus.textContent='Gezielte Verfolgung: '+visual+' von '+done+' Stichproben mit Bildmerkmalen · '+pose+' mit Pose. Keine Pose aus Bildmerkmalen erfunden.';
 }
}
function closeLongHandles(){
 if(activeDecode)activeDecode.close();if(activeRunner)activeRunner.close();
 if(activeQualityRunner){activeQualityRunner.close();activeQualityRunner=null;}
 if(activeBoxDetector){activeBoxDetector.close();activeBoxDetector=null;}
 activeDecode=null;activeRunner=null;
}
function finishLong(state){
 closeLongHandles();
 busy=false;syncQuality();$('#analyze').disabled=!ready;$('#cancel').hidden=true;p.hidden=true;
 longResume.hidden=state==='complete'||state==='guided-lost'||!longJob||longJob.index>=longJob.plan.targets.length;
 longAgain.hidden=false;
 if(longJob?.raw.length){
  records=annotateProjection(bridgePoses(longJob.raw,v.videoWidth/v.videoHeight),v.videoWidth/v.videoHeight,v.videoHeight);
  show(records);populate();publishPhase();applyView();reportFocus();updateCoach();
  if(state==='complete'){
   const shown=records.filter(r=>KPIS.some(([k])=>measurable(k)&&r.metrics[k]!=null)).length;
   if(currentSample?.id==='carving-demo'&&!longJob.precomputed&&new URLSearchParams(location.search).has('prepare-demo'))showCarvingExport();
   msg((longJob.precomputed?'Beispiel · vorberechnete PoseNet-Analyse geladen · ':'Analyse abgeschlossen · ')+(longJob.plan.end-longJob.plan.start).toFixed(1)+' s · '+Math.round(100*shown/records.length)+' % der Stichproben mit sichtbarem Messwert.'+(longJob.qualityRequested?(longJob.qualityError?' RTMPose-S nicht durchgängig verfügbar; PoseNet-Fallback.':' RTMPose-S / PoseNet-Hybrid.') :''));
  }
 }
 if(state==='paused')msg('Pausiert. Die bisherigen Ergebnisse bleiben sichtbar. Mit „Fortsetzen“ geht es an derselben Stelle weiter.');
 if(state==='decode')msg('Beim Lesen mehrerer Bilder gestoppt. Bisherige Daten bleiben erhalten. Versuch „Fortsetzen“ oder ein MP4 mit H.264.');
 if(state==='compute')msg('Die Berechnung hat nicht geantwortet. Bisherige Daten bleiben erhalten. „Fortsetzen“ startet die Berechnung neu.');
 longProgress();
 if(longJob?.boxAssist&&longJob.raw.some(r=>r.aux))$('#focus-preview').open=true;
 if(longJob?.selected){$('#focus-preview').open=true;if(state==='guided-lost'){
  longInfo.textContent=longInfo.textContent.split(' · ca. ')[0]+' · Verfolgung gestoppt';
  guideStatus.textContent='Gezieltes Tracking verloren oder nicht sicher gestartet. Wähle eine gut sichtbare Stelle erneut oder schalte den Modus aus. Bisherige Daten bleiben erhalten.';
  msg('Fahrer nicht mehr eindeutig verfolgt. Kein Wechsel zu einer anderen Person.');
  if(Number.isFinite(longJob.lostAt))v.currentTime=Math.min(v.duration-.05,longJob.lostAt);
 }}
 syncGuide();render();
}
const CARVING_SHA='8afd581037f87a135a192e65ac9c86411240a01325149117d1d5d0a182a99740';
async function readCarvingData(){
 const embedded=$('#carving-demo-poses');
 if(embedded)return JSON.parse(embedded.textContent);
 const response=await fetch('./carving-demo-poses.json?v=instant-demo-20261223');
 if(!response.ok)throw Error('Demo data '+response.status);
 return response.json();
}
async function matchesCarvingBytes(blob,data){
 if(data?.schema!==1||data.clipSha256!==CARVING_SHA)return false;
 // HTTPS or local secure contexts can verify the exact media bytes. Offline
 // standalone builds embed the matching media and JSON together.
 if(!globalThis.crypto?.subtle)return !!$('#carving-demo-payload');
 const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
 return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('')===CARVING_SHA;
}
function restoreCarvingDemo(data){
 const a=data?.analysis,p=a?.plan;
 if(data?.width!==v.videoWidth||data?.height!==v.videoHeight||Math.abs(data.duration-v.duration)>.03||
    !p||p.start!==0||Math.abs(p.end-v.duration)>.03||p.rate!==8||!Array.isArray(p.targets)||!Array.isArray(a.raw)||
    a.raw.length!==240||p.targets.length!==a.raw.length||
    a.raw.some((r,i)=>!Array.isArray(r?.pose)||!Number.isFinite(r.t)||Math.abs(r.t-p.targets[i])>.001))
   throw Error('Prepared demo does not match video or sampling plan');
 // Reuse the normal finalization pipeline, including temporal bridging,
 // perspective gates, scoring and coaching. No model is started.
 longJob={...a,index:a.raw.length,workMs:0,precomputed:true,boxAssist:false,selected:null};
 longHud.hidden=false;finishLong('complete');
}
// Developer-only export of the public, fixed demonstration clip. Never exports user files.
function showCarvingExport(){
 const data={schema:1,clipSha256:'8afd581037f87a135a192e65ac9c86411240a01325149117d1d5d0a182a99740',width:v.videoWidth,height:v.videoHeight,duration:v.duration,analysis:{plan:longJob.plan,raw:longJob.raw,drops:longJob.drops,scans:longJob.scans,detail:longJob.detail}};
 const old=$('#carving-export');if(old)old.remove();
 const button=document.createElement('button');button.id='carving-export';button.type='button';button.textContent='Carving-Demodaten exportieren';
 button.onclick=()=>{if(currentSample?.id!=='carving-demo'||busy||!longJob||longJob.index!==longJob.plan.targets.length)return;const object=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));const a=document.createElement('a');a.href=object;a.download='carving-demo-poses.json';a.click();setTimeout(()=>URL.revokeObjectURL(object),2000);};
 $('#source-extra').after(button);
}
function pauseLong(){
 if(!busy||!longJob)return;
 run++;finishLong('paused');
}
const waitVisible=async id=>{
 while(document.hidden&&id===run){
  msg('App im Hintergrund. Analyse wartet, bis du zurückkommst.');
  await new Promise(r=>setTimeout(r,350));
 }
};
async function runLong(resume=false){
 if(!ready||busy||skWork||!url)return;
 if(!resume&&guideToggle.checked&&!guideSelection){beginGuidePick();return;}
 const id=++run;skStop();v.pause();demoMode=false;
 if(!resume||!longJob){
  resetFocus();clear();
  const selected=guideToggle.checked&&guideSelection?{...guideSelection}:null;
  const qualityRequested=!!qualityToggle?.checked&&!selected;
  const detail=qualityRequested||!fastToggle.checked;
  longJob={plan:longPlan(v.duration,selected?.t??0,{detail}),qualityRequested,qualityUsed:0,rtmScans:0,qualityError:false,selected,guided:null,guidedBreak:false,detail,index:0,raw:[],drops:0,previous:null,segment:0,searchAt:-Infinity,motion:null,workMs:0,scans:0,boxAssist:!!assistToggle?.checked&&!selected,assistState:null,assistReady:false,assistError:false,auxAt:-Infinity,auxCalls:0};
 }
 const j=longJob;
 busy=true;stopGuidePick();syncGuide();lastPose=[];syncQuality();$('#analyze').disabled=true;$('#cancel').hidden=false;p.hidden=false;
 longHud.hidden=false;longResume.hidden=true;longAgain.hidden=true;
 longProgress();msg('Öffne Video und lade Bewegungsmodell …');
 let state='compute',fallback=false,backend=null;
 try{
  const d=decodeSession(url);activeDecode=d;
  try{await d.start();}catch{state='decode';return;}
  if(id!==run)return;
  const bootWorker=async preferGPU=>{
   if(activeRunner)activeRunner.close();
   activeRunner=poseRunner({detail:j.detail,preferGPU});
   return activeRunner.boot();
  };
  try{
   try{backend=await bootWorker(true);}
   catch(e){if(id!==run)return;backend=await bootWorker(false);}
   if(id!==run)return;
   msg(backend==='webgl'?'Analysiere mit GPU-Beschleunigung · App offen lassen.':backend==='wasm'?'Analysiere mit WASM · App offen lassen.':'Analysiere im Hintergrund · auf diesem Gerät kann es etwas länger dauern.');
  }catch{
   if(id!==run)return;
   if(activeRunner)activeRunner.close();activeRunner=null;
   fallback=true;
   if(!j.index)j.plan=longPlan(v.duration,j.selected?.t??0,{fallback:true,detail:j.detail});
   msg('Hintergrundbetrieb nicht verfügbar. Verwende den langsameren, speichersparenden Modus.');
  }
  const estimateModel=fallback?await getModel():null;
  const scan=async(video,roi)=>{
   j.scans++;
   if(fallback)return focusFallback(estimateModel,video,roi,j.detail);
   try{return await activeRunner.detect(video,roi);}
   catch(e){
    if(id!==run||backend!=='webgl')throw e;
    // A mobile graphics context may run out of memory mid-clip. Retry the same
    // crop on WASM without skipping its observation or discarding prior rows.
    msg('GPU nicht verfügbar · setze Analyse mit WASM fort.');
    backend=await bootWorker(false);
    if(id!==run)throw Error('cancelled');
    j.scans++;return activeRunner.detect(video,roi);
   }
  };
  if(id!==run)return;
  if(j.qualityRequested&&!j.qualityError){
   const qs=$('#quality-status');
   try{
    msg('Lade RTMPose-S · ca. 20 MB Modellarchiv (nur beim ersten Start) …');
    activeQualityRunner=createQualityRunner(percent=>{
     if(id!==run)return;
     msg(percent<100?'RTMPose-S wird geladen · '+percent+' %':'Initialisiere RTMPose-S lokal …');
    });
    await activeQualityRunner.boot();if(id!==run)return;
    if(qs)qs.textContent='RTMPose-S bereit. PoseNet übernimmt die Fahrersuche und regelmäßige Kontrollmessungen.';
    msg('Analysiere mit RTMPose-S und PoseNet · App offen lassen.');
   }catch(e){
    if(id!==run)return;
    activeQualityRunner?.close();activeQualityRunner=null;j.qualityError=true;
    if(qs)qs.textContent='RTMPose-S nicht verfügbar. PoseNet analysiert mit unveränderter Abtastrate.';
    msg('RTMPose-S nicht verfügbar · setze mit PoseNet fort.');
    console.warn('RTMPose-S initialization failed:',e?.message);
   }
  }
  let failed=0,auxModule=null;
  state='compute';
  if(j.boxAssist&&!j.assistError){
   j.assistReady=false;assistMsg('Lade optionalen lokalen Personendetektor …');
   try{
    const [module,runner]=await Promise.all([import('../../staging/box-assist.mjs?v=20261223'),import('../../staging/box-detector.mjs?v=20261223')]);
    if(id!==run)return;
    auxModule=module;activeBoxDetector=runner.createBoxRunner();
    await activeBoxDetector.boot();if(id!==run)return;
    j.assistReady=true;assistMsg('Personendetektor bereit. Pose-Analyse bleibt unverändert.');
   }catch(e){
    if(id!==run)return;
    if(activeBoxDetector){activeBoxDetector.close();activeBoxDetector=null;}
    auxModule=null;j.assistError=true;assistMsg('Zusatzdetektor nicht verfügbar. Normale Analyse läuft weiter.');
   }
  }else if(!j.boxAssist)assistMsg('Aus: normale Vorschau.');
  if(j.selected&&!j.guided){
   msg('Suche Körpermerkmale im angetippten Bereich …');
   try{await d.at(j.selected.t);}catch{state='decode';return;}
   if(id!==run)return;
   const ar=d.el.videoWidth/d.el.videoHeight,gray=guideSample(d.el);
   j.guided=await initializeGuided(roi=>{if(id!==run)throw Error('cancelled');return scan(d.el,roi);},gray,j.selected,j.selected.t,ar);
   if(id!==run)return;
   if(!j.guided){j.lostAt=j.selected.t;state='guided-lost';return;}
  }
  for(;j.index<j.plan.targets.length;){
   await waitVisible(id);if(id!==run)return;
   const t=j.plan.targets[j.index], started=performance.now();
   try{await d.at(t);}
   catch{
    if(id!==run)return;
    failed++;
    if(failed>=3){state='decode';return;}
    j.raw.push({t,pose:[],decodeMissing:true,segment:null});j.index++;j.drops++;j.workMs+=performance.now()-started;
    longProgress();continue;
   }
   if(id!==run)return;
   failed=0;
   const ar=d.el.videoWidth/d.el.videoHeight,previous=j.previous;
   let f;
   const detect=roi=>{if(id!==run)throw Error('cancelled');return scan(d.el,roi);};
   if(j.selected){
    const before=j.guided;
    f=await guidedFrame(detect,before,guideSample(d.el),t,ar);
    if(id!==run)return;
    // On a failed patch track, try one extra visual-only midpoint (not a
    // model sample). Useful for fast motion without doubling decode cost.
    if(f.lost&&!f.ambiguous&&before?.anchor&&t-before.anchor.t>=.10&&t-before.anchor.t<=.46){
     const mid=(t+before.anchor.t)/2;
     try{
      await d.at(mid);if(id!==run)return;
      const bridged=followAnchor(before.anchor,guideSample(d.el),mid);
      await d.at(t);if(id!==run)return;
      if(bridged)f=await guidedFrame(detect,{...before,anchor:bridged},guideSample(d.el),t,ar);
     }catch{if(id!==run)return;}
    }
    if(id!==run)return;
    j.guided=f.state;
    if(f.lost){j.lostAt=t;state='guided-lost';return;}
   }else{
    const small=motionSample(d.el);
    const motion=t-j.searchAt>=.85&&j.motion&&t-j.motion.t<.45?focusMotion(j.motion.gray,small.gray,small.w,small.h,ar):[];
    j.motion={gray:small.gray,t};
    if(activeQualityRunner&&!j.qualityError){
     const refine=async roi=>{
      if(id!==run)throw Error('cancelled');
      if(!activeQualityRunner||j.qualityError)return null;
      j.rtmScans++;
      try{return await activeQualityRunner.detect(d.el,roi);}
      catch(e){
       if(id!==run)throw Error('cancelled');
       activeQualityRunner?.close();activeQualityRunner=null;j.qualityError=true;
       const qs=$('#quality-status');if(qs)qs.textContent='RTMPose-S unterbrochen. Weitere Stichproben laufen mit PoseNet.';
       msg('RTMPose-S unterbrochen · setze mit PoseNet fort.');
       console.warn('RTMPose-S inference failed:',e?.message);
       return null;
      }
     };
     f=await qualityFrame({scan:detect,refine,previous,t,ar,searchAt:j.searchAt,index:j.index,motion,W:d.el.videoWidth,H:d.el.videoHeight});
     if(f.qualityAccepted)j.qualityUsed++;
    }else f=await focusFrame(detect,previous,t,ar,j.searchAt,j.index,motion,{fast:!j.detail});
   }
   if(id!==run)return;
   if(!j.selected)j.searchAt=f.searchAt;
   const lock=f.lock;
   if(lock){if(!previous||t-previous.t>.75||j.guidedBreak)j.segment++;j.previous=lock;j.guidedBreak=false;}
   if(j.selected&&!lock&&!f.visual)j.guidedBreak=true;
   const linked=lock||previous&&t-previous.t<=.46&&!f.ambiguous&&(!j.selected||!!f.visual);
   const box=lock&&{x:lock.box.x,y:lock.box.y,w:lock.box.w,h:lock.box.h};
   let aux=null;
   // This optional path runs after the original pose selection. It cannot
   // change f, lock, segment, raw pose coordinates, sampling or scores.
   if(auxModule&&activeBoxDetector&&j.boxAssist&&!j.assistError){
    try{
     if(!lock){j.assistState=null;j.auxAt=-Infinity;}
     else{
      let boxes=null;
      const region=auxModule.detectorRegion(lock,ar);
      if(region&&(t-j.auxAt>=auxModule.INTERVAL||j.assistState?.segment!==j.segment)){
       j.auxAt=t;j.auxCalls++;
       boxes=await activeBoxDetector.detect(d.el,region,.25);
       if(id!==run)return;
      }
      const result=auxModule.assistPreview(lock,boxes,j.assistState,t,j.segment,ar);
      j.assistState=result.state;aux=result.visual;
     }
    }catch(e){
     if(id!==run)return;
     activeBoxDetector?.close();activeBoxDetector=null;auxModule=null;j.assistError=true;j.assistState=null;
     assistMsg('Zusatzdetektor pausiert. Normale Analyse läuft weiter.');
    }
   }
   j.raw.push({t,pose:lock?.p??[],multiple:f.ambiguous,segment:linked?j.segment:null,
     face:lock?[lock.p[0],lock.p[2],lock.p[5],lock.p[7],lock.p[8]]:null,visual:f.visual??null,aux,focus:lock?{ar,box,crop:f.crop,preview:f.visual?.roi??focusNext(lock,ar)}:null});
   j.index++;j.workMs+=performance.now()-started;
   if(j.index%4===0||j.index===j.plan.targets.length){longProgress();await yieldUI();}
  }
  state='complete';
 }catch(e){if(id===run)console.warn('Analysis interrupted:',e?.message);}
 finally{if(id===run)finishLong(state);}
}
$('#analyze').onclick=()=>runLong(false);
$('#cancel').onclick=pauseLong;
longResume.onclick=()=>runLong(true);
longAgain.onclick=()=>runLong(false);

const focusPanel=$('#focus-panel'), focusCanvas=$('#focus-view'), focusCtx=focusCanvas.getContext('2d');
const reportPanel=$('#auto-report'), focusLabel=$('#focus-label');
function resetFocus(){resetPoseCheck();sk8panel.hidden=true;coachPanel.hidden=true;$('#legacy-details').hidden=true;$('#legacy-details').open=false;
 focusPanel.hidden=true;reportPanel.hidden=true;$('#go-auto').hidden=true;
 $('#focus-moments').replaceChildren();focusCtx.clearRect(0,0,focusCanvas.width,focusCanvas.height);
}
function reportFocus(){
 if(!longJob||!records.some(r=>r.focus!==undefined))return;
 const s=focusReport(records);
 reportPanel.hidden=false;$('#go-auto').hidden=false;focusPanel.hidden=!s.live&&!records.some(r=>r.visual);
 const pct=Math.round(100*s.live/Math.max(1,s.n));
 $('#focus-score').textContent=pct+' % der bisher ausgewerteten Stichproben mit sichtbarem Fahrer und mindestens vier sichtbaren Körperpunkten.'+
  (s.zoom?' In '+Math.round(100*s.zoom/Math.max(1,s.live))+' % davon wurde ein Ausschnitt analysiert.':'');
 $('#focus-lean').textContent=s.angle?'Rumpfneigung im Bild: meist '+s.angle[0]+'–'+s.angle[1]+'° zur Bildsenkrechten. Das ist kein Winkel zum Hang.':
  'Rumpfneigung: zu wenige durchgehend sichtbare Schultern und Hüften für eine Zusammenfassung.';
 const hip=$('#focus-hip');
 hip.hidden=!s.hipRange;
 const fmtShift=x=>(x>0?'+':x<0?'−':'')+Math.abs(x).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1});
 if(s.hipRange)hip.textContent='Hüfte seitlich zur Schuhmitte: '+s.hipRange.map(fmtShift).join(' bis ')+' Rumpflängen (− links, + rechts im Bild). Das ist keine Gewichtsverlagerung.';
 $('#focus-tip').textContent=pct<55?'Für bessere Messwerte: kürzerer Abstand, möglichst eine Person und den ganzen Körper im Bild.':
  s.moments.length?'Schau dir beide Momente an und vergleiche nur ähnliche Fahrtrichtung und Schwungphase. Ein größerer Winkel ist nicht automatisch besser.':
  'Im Tracking-Ausschnitt siehst du, in welchen Momenten das Modell den Körper zuverlässig erkennt.';
 const buttons=$('#focus-moments');buttons.replaceChildren();
 for(const [i,t] of s.moments.entries()){
  const b=document.createElement('button');b.type='button';b.textContent=(i?'Mehr Neigung':'Weniger Neigung')+' · '+format(t);
  b.onclick=()=>{v.pause();v.currentTime=t;stage.scrollIntoView({block:'nearest'});};buttons.append(b);
 }
}
function drawFocus(w,h,pose){
 if(focusPanel.hidden||busy||!v.videoWidth||!records.length)return;
 const t=v.currentTime,ar=v.videoWidth/v.videoHeight,i=upperNearest(records,t),a=records[i-1],b=records[i];
 const n=!a||b&&Math.abs(b.t-t)<Math.abs(a.t-t)?b:a;
 let f=n?.focus?(n.aux?{...n.focus,preview:n.aux.roi,box:n.aux.box}:n.focus):(n?.visual?{preview:n.visual.roi,box:n.visual.roi}:null);
 if(!n||Math.abs(n.t-t)>Math.max(.18,1/(longJob?.plan.rate??8)*.55))f=null;
 if(f){
  // Interpolation is visual only, within the same tracking segment.
  const A=a?.aux?.roi??a?.focus?.preview,B=b?.aux?.roi??b?.focus?.preview;
  const step=longJob?.plan.rate?1/longJob.plan.rate:.125;
  if(A&&B&&(!n?.aux||a?.aux&&b?.aux)&&a.segment!=null&&a.segment===b.segment&&b.t-a.t<Math.max(.24,step*1.1)){
   const u=focusClamp((t-a.t)/(b.t-a.t),0,1);
   f={...f,preview:Object.fromEntries(['x','y','w','h'].map(k=>[k,A[k]+u*(B[k]-A[k])]))};
  }
 }
 const z=focusCtx,W=focusCanvas.width,H=focusCanvas.height;
 if(!f){
  if(focusLabel.dataset.state!=='gap'){z.clearRect(0,0,W,H);focusLabel.textContent='Kein sicherer Ausschnitt an dieser Stelle.';focusLabel.dataset.state='gap';}
  return;
 }
 const r=f.preview, box=f.box;
 if($('#focus-box').checked){
  const k=Math.min(w/v.videoWidth,h/v.videoHeight),dw=k*v.videoWidth,dh=k*v.videoHeight;
  ctx.save();ctx.globalAlpha=1;ctx.strokeStyle='#48e2fa';ctx.lineWidth=2;if(n?.aux?.mode==='box-following')ctx.setLineDash([6,4]);
  ctx.strokeRect((w-dw)/2+box.x*dw,(h-dh)/2+box.y*dh,box.w*dw,box.h*dh);ctx.restore();
 }
 const viewMode=n?.aux?.mode??n?.visual?.mode??'ok';
 if(focusLabel.dataset.state!==viewMode){
  focusLabel.textContent=viewMode==='box-observed'?'Personenbox separat erkannt (cyan), Pose unverändert (grün).':viewMode==='box-following'?'Ausschnitt aus letzter Personenbox und aktueller Pose; gestrichelte Box ist mitgeführt.':viewMode==='pose-only'?'Kein sicherer Detektor-Treffer. Ausschnitt folgt weiterhin der normalen Pose.':viewMode==='features'?'Bildmerkmale (cyan) + Pose (grün): dynamischer Fahrerausschnitt.':viewMode==='features-only'?'Nur Bildmerkmale verfolgt. Keine ausreichend sichere Pose.':viewMode==='pose'?'Ausschnitt aus letzter bestätigter bzw. neuer Pose; Bildmerkmale nicht sicher.':'Der Ausschnitt folgt dem erkannten Fahrer.';
  focusLabel.dataset.state=viewMode;
 }
 if(!$('#focus-preview').open||v.readyState<2)return;
 z.clearRect(0,0,W,H);
 const sw=r.w*v.videoWidth,sh=r.h*v.videoHeight, k=Math.min(W/sw,H/sh),dw=sw*k,dh=sh*k,x=(W-dw)/2,y=(H-dh)/2;
 try{z.drawImage(v,r.x*v.videoWidth,r.y*v.videoHeight,sw,sh,x,y,dw,dh);}catch{return;}
 if(!$('#overlay').checked)return;
 const pt=q=>[x+(q.x-r.x)/r.w*dw,y+(q.y-r.y)/r.h*dh];
 z.save();z.beginPath();z.rect(x,y,dw,dh);z.clip();
 if(n?.visual?.features?.length&&Math.abs(n.t-t)<.105){
  z.fillStyle='#48e2fa';z.globalAlpha=.95;
  for(const q of n.visual.features){z.beginPath();z.arc(...pt(q),2.3,0,Math.PI*2);z.fill();}
 }
 z.strokeStyle='#b8f266';z.fillStyle='#dcffab';z.lineWidth=3;
 for(const [i,j] of links)if(tracked(pose[i])&&tracked(pose[j])){
  z.globalAlpha=(pose[i].filled||pose[j].filled)?.48:1;
  z.beginPath();z.moveTo(...pt(pose[i]));z.lineTo(...pt(pose[j]));z.stroke();
 }
 for(const i of new Set(links.flat()))if(tracked(pose[i])){
  z.globalAlpha=pose[i].filled?.48:1;z.beginPath();z.arc(...pt(pose[i]),3.2,0,Math.PI*2);z.fill();
 }
 z.restore();
}
$('#focus-box').onchange=render;
$('#focus-preview').addEventListener('toggle',render);
$('#advanced-options')?.addEventListener('toggle',render);

$('#go-auto').onclick=()=>sk8panel.scrollIntoView({block:'start',behavior:'smooth'});

const coachPanel=$('#coach-panel');
const coachStatus=$('#coach-status'), coachResult=$('#coach-result');
const coachSet=(id,s)=>$(id).textContent=s;
function updateCoach(){
 const review=updateSkills();
 coachPanel.hidden=false;$('#legacy-details').hidden=false;
 const s=review.coach;
 coachResult.hidden=s.status!=='ok';coachStatus.hidden=s.status==='ok';
 if(s.status!=='ok'){
  coachStatus.textContent=s.status==='more'?'Noch kein Score. Die Analyse muss abgeschlossen sein. Beim älteren vorab getrackten Slalombeispiel zuerst „Analysieren“ drücken.':
   s.status==='visibility'?'Nicht bewertbar: Schultern und Hüfte sind zu oft verdeckt oder zu klein im Bild. Filme eine Person vollständig, möglichst von einem festen, sicheren Standpunkt.':
   'Nicht bewertbar: Es ist keine lange, abwechselnde Serie im Rumpfsignal erkennbar. Für den Vergleich 6–10 ähnlich große Schwünge filmen, möglichst von vorn oder hinten, mit aufrecht gehaltener Kamera.';
  return;
 }
 coachSet('#coach-value',s.value+' / 10');
 coachSet('#coach-context',(review.mode==='provisional'?'Vorläufiger Bildscore · Perspektive nicht durchgehend sicher · ':'')+'Ausschnitt '+format(s.start)+'–'+format(s.end)+' · '+s.count+' auswertbare Wechselphasen im Rumpfsignal');
 coachSet('#coach-rhythm','Rhythmus '+s.rhythm+'/10 · typische Phase '+s.mid.toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1})+
  ' s, stärkere Abweichungen rund '+Math.round(s.variability*100)+' %.');
 coachSet('#coach-mirror','Links/rechts im Bild '+s.mirror+'/10 · typische stärkere Rumpfneigung '+Math.round(s.l)+'° links, '+Math.round(s.r)+'° rechts.');
 const advice=review.mode==='provisional'?review.focus:turnAdvice(s);
 coachSet('#coach-finding',advice.finding);
 coachSet('#coach-drill',advice.drill);
 const box=$('#coach-moments');box.replaceChildren();
 const moments=s.focus==='rhythm'?[['Auffällige Phase',s.worst]]:[['Bildlinks',s.pair[0]],['Bildrechts',s.pair[1]]];
 for(const [name,t] of moments){
  const b=document.createElement('button');b.type='button';b.textContent=name+' · '+format(t);
  b.onclick=()=>{v.pause();v.currentTime=t;stage.scrollIntoView({block:'nearest'});};box.append(b);
 }
}

const sk8panel=$('#skills-board'),sk8grid=$('#skills-grid'),sk8head=$('#skills-overall');
function sk8card(label,value,detail,foot,t){
 const card=document.createElement('article');card.className='sk8-card';
 const name=document.createElement('h4');name.textContent=label;
 const score=document.createElement('strong');score.textContent=value;
 const desc=document.createElement('p');desc.textContent=detail;
 const sub=document.createElement('small');sub.textContent=foot;
 card.append(name,score,desc,sub);
 if(Number.isFinite(t)){
  const b=document.createElement('button');b.type='button';b.textContent='Stelle ansehen · '+format(t);
  b.onclick=()=>{v.pause();v.currentTime=t;stage.scrollIntoView({block:'nearest'});};card.append(b);
 }
 sk8grid.append(card);
}
const sk8fmt=x=>x.toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1});
function updateSkills(){
 sk8panel.hidden=false;sk8grid.replaceChildren();
 const finished=!!longJob&&longJob.index>=longJob.plan.targets.length;
 const review=autoCoach(records,{ready:finished}),r=review.scores,s=review.coach;
 renderAuto(review,finished);renderPoseCheck(review,finished);
 sk8head.textContent=r.overall!=null?sk8fmt(r.overall)+' / 10':'— / 10';
 ($('#skills-title')??sk8panel.querySelector('h3')).textContent=review.mode==='provisional'?'Gesamtscore · vorläufiger Bildscore':'Gesamtscore · vergleichbare Bewegung';
 $('#skills-basis').textContent=r.overall!=null?(review.mode==='provisional'?'Bisherige Bewertungsmethode · Perspektive nicht durchgehend sicher. ':'')+'Auswertbarer Abschnitt '+format(s.start)+'–'+format(s.end)+' · '+r.parts.length+' von 3 Kontrollindikatoren.':'Keine ausreichend lange, abwechselnde und sichtbare Serie für einen Score. Einzelwerte erscheinen unabhängig davon, wenn sichtbar.';
 $('#skills-tip').textContent=review.mode==='provisional'?'Vorläufiger Score nur für Wiederholbarkeit der 2D-Bildbewegung. Nicht mit einem perspektivgeprüften Score oder einer Leistungsstufe gleichsetzen.':'Wiederholbarkeit ist nur ein Ausschnitt des Skikönnens. Mit Absicht unterschiedlich gefahrene Schwünge oder Kamerabewegungen können das Ergebnis verzerren.';
 if(r.status==='pending'){ $('#skills-basis').textContent=finished?'Zu wenige Stichproben für eine vergleichbare Bewertung.':'Nach Abschluss der Analyse werden die Scores berechnet.';return review; }
 const ok=s.status==='ok',vscore=x=>x==null?'—':x+' / 10';
 sk8card('Rhythmus',vscore(ok?s.rhythm:null),ok?'Typische Wechselphase '+sk8fmt(s.mid)+' s; Abweichung '+Math.round(s.variability*100)+' %.':'Keine ausreichend lange Wechselserie im Signal.','Takt der Rumpfbewegung im Bild.',ok?s.worst:null);
 sk8card('Links / Rechts',vscore(ok?s.mirror:null),ok?Math.round(s.l)+'° vs. '+Math.round(s.r)+'° typische stärkere Neigung.':'Kein ausreichend vergleichbares Wechselmuster.','Symmetrie der Rumpfneigung, kein Kraftvergleich.',ok?s.pair[0]:null);
 const flow=r.spanFlow??r.flow;
 sk8card('Bewegungsfluss',vscore(flow?.value),flow?Math.round(flow.ratio*100)+' % der verglichenen Schritte mit starkem, abruptem Wechsel im Bein-Signal.':'Zu wenige durchgehend sichtbare Beinbewegungen.','Hoher Wert = weniger abrupte Bildsignale; auch Trackingfehler sind möglich.',flow?.worst);
 const m=r.motion;
 sk8card('Dynamik / sportliche Aktivität',vscore(m?.value),m?(m.kind==='leg'?'Sichtbare Änderung der projizierten Beinlänge: '+sk8fmt(m.range)+' Rumpflängen (mittlere 80 %).':'Ersatzwert Rumpfdynamik: '+m.range+'° Wechselbereich der Rumpfneigung im Bild (nicht mit Bein-Scores vergleichen).'):'Beine und Rumpf nicht ausreichend sichtbar.','Hoher Wert = mehr sichtbare Bewegung, nicht höhere Geschwindigkeit oder besseres Skifahren.');
 const f=r.fore;
 sk8card('Vorlage / Rücklage',f?sk8fmt(f.value)+' / 10':'—',f?'Hüfte relativ zu Knöcheln: '+sk8fmt(f.median)+' Rumpflängen, Bereich '+sk8fmt(f.low)+' bis '+sk8fmt(f.high)+'.':'Keine ausreichend sichere seitliche Blickrichtung mit sichtbaren Schuhen und richtungsgebenden Knie- oder Gesichtspunkten.','1 = nach hinten, 5,5 = im Bild übereinander, 10 = nach vorne. Richtung aus Kniebeugung bzw. Kopf geschätzt; keine Lot-, Ski- oder Schwerpunktmessung.',f?.at);
 const tip=review.mode==='provisional'?null:techniqueAdvice(r);if(tip)$('#skills-tip').textContent=tip;
 return review;
}

// The compact top-level report; all values are local, evidence-limited and descriptive.
const reviewFmt=(x,d=1)=>Number.isFinite(x)?x.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
function reviewButton(label,t){
 const b=document.createElement('button');b.type='button';b.textContent=label+' · '+format(t);
 b.onclick=()=>{jump(t);stage.scrollIntoView({block:'nearest',behavior:'smooth'});};
 return b;
}
function reviewText(tag,text,cls){
 const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;
}
function renderAuto(review,finished){
 const {mode,quality:q,profile,focus,strength,turns,comparison}=review;
 $('#auto-quality').textContent=finished?
  'Sichtbarer Fahrer: '+q.percentages.visible+' % · breite Projektion: '+q.percentages.broad+' % · plausibles Seitenprofil: '+q.percentages.profile+' % · unklar: '+q.percentages.unknown+' % · Rumpf ausreichend sichtbar: '+q.percentages.torso+' % der Stichproben.'+(Number.isFinite(q.medianBoxPx)?' Verfolgte Bildbox typisch ~'+Math.round(q.medianBoxPx)+' px hoch.':''):
  'Auswertung noch nicht abgeschlossen. Ein echtes Bewegungsprofil erscheint nach der Analyse.';
 $('#drive-profile').textContent=finished?(profile?.text??'Fahrprofil noch nicht sicher erkennbar'):'Fahrprofil wird berechnet';
 $('#drive-detail').textContent=finished&&profile?profile.detail+'; nur Rumpf-Wechselsignal, kein tatsächlicher Kurvenradius.':'Automatik berücksichtigt die Blickrichtung; kein Skilevel, keine Geschwindigkeit oder Carving-Klassifikation.';
 const lead=$('#priority-focus');lead.hidden=!finished||!focus;
 if(focus){
  $('#priority-title').textContent=focus.title;$('#priority-finding').textContent=focus.finding;$('#priority-drill').textContent=focus.drill;
  const moments=$('#priority-moments');moments.replaceChildren();
  if(Number.isFinite(focus.at))moments.append(reviewButton('Stelle prüfen',focus.at));
 }
 const strengths=$('#auto-strengths');strengths.replaceChildren();
 if(finished)for(const text of strength)strengths.append(reviewText('li',text));
 $('#strength-block').hidden=!finished||!strength.length;
 const cards=$('#observed-kpis');cards.replaceChildren();
 for(const [key,name,unit,foot] of PROJECTION_KPIS){
  const r=q.stats[key],card=document.createElement('article');card.className='sk8-card';
  const unitDigits=unit==='°'||unit==='°/s'?0:2;
  card.append(reviewText('h4',name),reviewText('strong',r.median==null?'Nicht messbar':reviewFmt(r.median,unitDigits)+' '+unit),
   reviewText('p',r.median==null?'Zu wenig passende Beobachtungen.':('Typische Spanne '+reviewFmt(r.lo,unitDigits)+'–'+reviewFmt(r.hi,unitDigits)+' '+unit)),
   reviewText('small',r.n+' Beobachtungen · '+r.coverage+' % der Stichproben · '+foot));
  if(finished&&Number.isFinite(r.at))card.append(reviewButton('Beispiel ansehen',r.at));
  cards.append(card);
 }
 const tbox=$('#turn-candidates');tbox.replaceChildren();
 const pairbox=$('#turn-comparison');pairbox.replaceChildren();
 $('#turn-summary').textContent=finished&&turns.length?(mode==='provisional'?'Vorläufige Bildserie · ':'Eine zusammenhängende Vergleichsserie · ')+turns.length+' Kandidaten. Zeitpunkte sind Stichproben des Rumpfsignals, keine gemessenen Kantenwechsel.':'Keine ausreichend lange vergleichbare Folge. Kein erratener Schwungverlauf.';
 if(!finished)return;
 for(const t of turns){
  const card=document.createElement('article');card.className='turn-card';
  card.append(reviewText('h4','Phase '+t.index+' · '+(t.sign<0?'Bildlinks':'Bildrechts')),
   reviewText('p',reviewFmt(t.duration)+' s · Neigung ~'+Math.round(t.peak)+'° · Taktabweichung '+Math.round(t.deviation*100)+' %'+
    (Number.isFinite(t.stance)?' · Fußabstand '+reviewFmt(t.stance,2)+' ×':'') ));
  const actions=document.createElement('div');actions.className='mini-actions';
  const [a,b,c]=t.points;
  actions.append(reviewButton('Beginn~',a),reviewButton('Neigung',b),reviewButton('Ende~',c));card.append(actions);tbox.append(card);
 }
 if(comparison){
  pairbox.append(reviewText('h4','Vergleich derselben Bildseite'),reviewText('p','Eine Phase nah am typischen Takt und eine deutlich abweichende. Das ist keine Bewertung der gesamten Skitechnik.'));
  const actions=document.createElement('div');actions.className='mini-actions';
  actions.append(reviewButton('Typisch · Phase '+comparison.typical.index,comparison.typical.at),reviewButton('Abweichend · Phase '+comparison.deviant.index,comparison.deviant.at));pairbox.append(actions);
 }
}

// The pose check is separate from scores and keeps all video pixels on-device.
function resetPoseCheck(){
 poseEpoch++;poseJob=null;poseResult=null;posePinned=null;
 if(!$('#pose-check'))return;
 $('#pose-check').hidden=true;$('#pose-status').textContent='';$('#pose-suggestions').replaceChildren();$('#pose-cards').replaceChildren();
 $('#pose-pin').disabled=true;$('#pose-unpin').hidden=true;
}
function renderPoseCheck(review,finished){
 if(!$('#pose-check'))return;
 if(!finished||!longJob?.raw.length){$('#pose-check').hidden=true;return;}
 if(poseJob===longJob)return;
 poseJob=longJob;$('#pose-check').hidden=false;
 const choices=candidateFrames(longJob.raw,review,v.videoWidth/v.videoHeight,v.videoHeight),container=$('#pose-suggestions');
 container.replaceChildren();$('#pose-status').textContent=choices.length?'Vorgeschlagene Momente aus tatsächlich getrackten Bildern.':'Keine ausreichend große eindeutig getrackte Pose erkannt. Versuche eine näher aufgenommene Perspektive.';
 for(const q of choices){const b=document.createElement('button');b.type='button';b.textContent=q.label+' · '+format(q.t);b.onclick=()=>inspectPose(q.t,q.label);container.append(b);}
 $('#pose-current').onclick=()=>{if(!busy){v.pause();inspectPose(v.currentTime,'Manuelle Auswahl');}};
 $('#pose-pin').onclick=()=>{if(!poseResult)return;posePinned=poseResult;renderPoseCards();};
 $('#pose-unpin').onclick=()=>{posePinned=null;renderPoseCards();};
}
function renderPoseCards(){
 const container=$('#pose-cards');container.replaceChildren();
 const entries=posePinned&&posePinned!==poseResult?[posePinned,poseResult]:[poseResult];
 for(const r of entries.filter(Boolean)){
  const card=reviewText('div','', 'pose-card');
  card.append(reviewText('h4',(posePinned===r?'Vergleich · ':'')+r.label+' · '+format(r.t)));
  const canvas=document.createElement('canvas');canvas.width=r.canvas.width;canvas.height=r.canvas.height;
  canvas.getContext('2d').drawImage(r.canvas,0,0);canvas.setAttribute('aria-label','Ausschnitt mit übereinstimmenden Körperpunkten und eingezeichneten Bildwinkeln');card.append(canvas);
  if(!r.count){card.append(reviewText('p','Keine eindeutige übereinstimmende Pose. Keine Messwerte.','micro'));}
  else{
   card.append(reviewText('p',r.count+' / 12 Körperpunkte in beiden Ausschnitten übereinstimmend · Fahrer ca. '+r.px+' px im Original.','micro'));
   const list=document.createElement('ul');
   for(const m of r.metrics){const value=m.unit==='°'?Math.round(m.value/5)*5+'°':m.value.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+m.unit;
    const li=document.createElement('li');li.append(reviewText('strong',m.label+': '+value),reviewText('div',m.detail,'micro'));list.append(li);}
   card.append(list);
   card.append(reviewText('p',r.metrics.length?'Prüfe die markierten Gelenke im Original. Beim Vergleich ähnlicher Phasen auf gleichmäßige Beugung und Rumpfhaltung achten.':'Keine ausreichende Übereinstimmung für einen Winkel.','micro'));
  }
  container.append(card);
 }
 $('#pose-pin').disabled=!poseResult?.count||posePinned===poseResult;$('#pose-unpin').hidden=!posePinned;
}
async function inspectPose(t,label){
 if(poseWork||busy||!longJob||!url||!ready)return;
 const epoch=poseEpoch,id=run,job=longJob,ar=v.videoWidth/v.videoHeight;
 const row=nearestMeasured(job.raw,t,ar,v.videoHeight,Math.max(.09,.56/job.plan.rate));
 if(!row){$('#pose-status').textContent='An dieser Stelle keine ausreichend große, eindeutige Pose. Wähle einen vorgeschlagenen Moment.';return;}
 v.pause();v.currentTime=t;
 const context=nearest(records,row.t)?.projection;
 poseWork=true;poseResult=null;renderPoseCards();$('#pose-current').disabled=true;$('#pose-status').textContent='Lade das Einzelbildmodell und prüfe zwei Ausschnittgrößen …';
 const valid=()=>epoch===poseEpoch&&id===run&&job===longJob&&!busy;
 let decoder;
 try{
  const model=await getStaticModel(percent=>{if(valid())$('#pose-status').textContent=percent<100?'RTMPose-Modell wird geladen · '+percent+' %':'Initialisiere RTMPose lokal …';});if(!valid())return;
  decoder=decodeSession(url);await decoder.start();await decoder.at(t);if(!valid())return;
  const r=await refineStatic(model,decoder.el,row,context);if(!valid())return;
  if(!r)throw Error('Pose-Ausschnitt fehlt');
  poseResult={...r,t,label};
  $('#pose-status').textContent=r.count?'Einzelbild mit RTMPose-M (WASM) neu analysiert · zwei getrennte Ausschnittschätzungen.':'Beide Ausschnitte stimmen nicht ausreichend überein. Keine Winkel ausgegeben.';
  renderPoseCards();
 }catch(e){if(valid()){$('#pose-status').textContent='Einzelbildanalyse nicht verfügbar. Du kannst es erneut versuchen; Videoauswertung bleibt unverändert.';console.warn('Pose-Check',e);}}
 finally{decoder?.close();poseWork=false;$('#pose-current').disabled=false;}
}
