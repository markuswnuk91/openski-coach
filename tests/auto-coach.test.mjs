import assert from 'node:assert/strict';
import {annotateProjection,projectionSummary,broadComparisonRows} from '../src/biomechanics/auto-metrics.mjs';
import {autoCoach,provisionalRows} from '../src/coaching/auto-coach.mjs';
import {sk8evaluate} from '../src/scoring/technique.mjs';
import {measureJoints} from '../src/biomechanics/joints.mjs';
import {stabilize} from '../src/biomechanics/metrics.mjs';
import {readFileSync} from 'node:fs';

const ar=1.3, pt=(x,y)=>({x,y,visibility:.99});
function broad(t,{shift=0,segment=1}={}){
 const pose=[];
 for(const [id,x,y] of [[11,.43+shift,.32],[12,.57+shift,.32],[23,.45,.52],[24,.55,.52],[25,.46,.66],[26,.54,.66],[27,.445,.8],[28,.555,.8],[15,.4,.42],[16,.6,.42]])pose[id]=pt(x,y);
 return {t,segment,pose,focus:{ar,box:{x:.4,y:.32,w:.25,h:.48}},metrics:measureJoints(pose,ar)};
}
function profile(t,{dir=1,segment=1,flex=true}={}){
 const pose=[];const x=a=>dir===1?a:1-a;
 for(const [id,a,y] of [[11,.49,.32],[12,.51,.32],[23,.491,.52],[24,.509,.52],[25,flex?.55:.491,.66],[26,flex?.57:.509,.66],[27,.491,.8],[28,.509,.8],[15,.60,.45],[16,.62,.45]])pose[id]=pt(x(a),y);
 return {t,segment,pose,focus:{ar},metrics:measureJoints(pose,ar)};
}
const seq=(fn,n=12,dt=.125)=>Array.from({length:n},(_,i)=>fn(i*dt));
let rows=annotateProjection(seq(broad),ar,720);
assert(rows.every(r=>r.projection.view==='broad'));
assert(rows.every(r=>r.metrics.kl===null&&Number.isFinite(r.rawMetrics.kl)));
assert(Math.abs(rows[0].projection.stance-1.10)<1e-10);
assert(rows.every(r=>r.projection.hands===null));
assert(rows[0].projection.trunkRate===null);
assert.equal(rows[1].projection.trunkRate,0);
assert(Number.isFinite(rows[0].projection.shinDiff));
assert.equal(projectionSummary(rows).stats.stance.coverage,100);
assert.equal(projectionSummary(rows.slice(0,4)).stats.stance.median,null);

const side=annotateProjection(seq(profile),ar,720);
assert(side.every(r=>r.projection.view==='profile'&&r.projection.dir===1&&r.projection.hands>0&&r.projection.stance===null&&Number.isFinite(r.metrics.kl)));
const mirror=annotateProjection(seq(t=>profile(t,{dir:-1})),ar,720);
assert(mirror.every(r=>r.projection.view==='profile'&&r.projection.dir===-1));
assert(Math.abs(mirror[2].projection.hands-side[2].projection.hands)<1e-9);
const uncertain=annotateProjection(seq(t=>profile(t,{flex:false})),ar,720);
assert(uncertain.every(r=>r.projection.view==='unknown'&&r.projection.stance===null&&r.projection.hands===null));
assert(uncertain.every(r=>Number.isFinite(r.projection.footSpread)&&Number.isFinite(r.projection.angulation)&&Number.isFinite(r.projection.shinDiff)));
assert.equal(uncertain[0].projection.trunkRate,null);
assert(Number.isFinite(uncertain[1].projection.trunkRate));
assert.equal(autoCoach(uncertain).scores.overall??null,null);
const missingAnkles=seq(t=>profile(t,{flex:false})).map(r=>{r.pose[27].filled=true;return r;});
assert(annotateProjection(missingAnkles,ar,720).every(r=>r.projection.footSpread===null&&r.projection.angulation===null&&r.projection.shinDiff===null));
const faceOnly=seq(t=>profile(t,{flex:false})).map(r=>({...r,face:[pt(.54,.22),null,null,pt(.49,.22),null]}));
assert(annotateProjection(faceOnly,ar,720).every(r=>r.projection.view==='unknown'));
assert(annotateProjection(seq(profile,2),ar,720).every(r=>r.projection.view==='unknown'));
assert(annotateProjection(seq(broad),ar,70).every(r=>r.projection.view==='unknown'&&r.projection.footSpread===null&&r.projection.angulation===null&&r.projection.trunkRate===null));
const filled=seq(broad).map(r=>({...r,pose:r.pose.map(x=>({...x,filled:true}))}));
assert(annotateProjection(filled,ar,720).every(r=>r.projection.view==='unknown'&&r.metrics.tr===null));
const gap=seq(broad);gap[5].multiple=true;rows=annotateProjection(gap,ar,720);
const filtered=broadComparisonRows(rows);
assert(filtered[5].segment===null&&filtered[4].segment!==filtered[6].segment);
assert(rows[6].projection.trunkRate===null);
const mixed=seq(t=>t<.75?broad(t):profile(t));
assert(annotateProjection(mixed,ar,720).some(r=>r.projection.view==='broad'));
assert(annotateProjection(mixed,ar,720).some(r=>r.projection.view==='profile'));
const wrists=seq(profile);wrists.forEach(r=>r.pose[15]={...r.pose[15],filled:true});
assert(annotateProjection(wrists,ar,720).every(r=>r.projection.hands===null));

function turns(periods=[1,1,1,1,1,1,1,1,1,1],dt=.125){
 const edges=periods.reduce((x,k)=>[...x,x.at(-1)+k],[0]);
 return Array.from({length:Math.floor(edges.at(-1)/dt)},(_,i)=>{
  const t=(i+.45)*dt,j=edges.findIndex(p=>p>t)-1;
  return broad(t,{shift:.076*(j%2?1:-1)*Math.sin(Math.PI*(t-edges[j])/(edges[j+1]-edges[j]))});
 });
}
const balanced=annotateProjection(turns(),ar,720), review=autoCoach(balanced);
assert.equal(review.coach.status,'ok');assert(review.turns.length>=6);
assert(review.scores.overall>=8&&review.strength.length>=1);
assert.equal(review.mode,'comparative');
// Regression: the view classifier intermittently abstains, while the actual
// pose observations still form a coherent alternation. Before the fallback,
// this was thrown out despite the stable-v08 image score being available.
const original=turns([1.0,1.4,.85,1.2,.9,1.35,1.0,1.4,.85,1.2]);
const legacy=sk8evaluate(original);
assert(Number.isFinite(legacy.overall));
const viewDropout=annotateProjection(original,ar,720).map((r,i)=>i%8>=5?{...r,projection:{...r.projection,view:'unknown'}}:r);
assert.equal(sk8evaluate(broadComparisonRows(viewDropout)).overall,null);
const recovered=autoCoach(viewDropout);
assert.equal(recovered.mode,'provisional');
assert.equal(recovered.scores.overall,legacy.overall);
assert.deepEqual(recovered.scores.parts,legacy.parts);
assert(recovered.turns.length>=4&&recovered.focus.title==='Bildsignal überprüfen');
// An unclassified view is allowed, but lost identity/ambiguous frames are not bridged.
const broken=viewDropout.map((r,i)=>i%16===7?{...r,multiple:true}:r);
assert.equal(autoCoach(broken).scores.overall??null,null);
const bad=viewDropout.map(r=>({...r,decodeMissing:true}));
assert.equal(autoCoach(bad).mode,'unavailable');
assert.equal(autoCoach(viewDropout,{ready:false}).scores.overall??null,null);
assert.equal(provisionalRows(broken)[7].segment,null);
assert.notEqual(provisionalRows(broken)[6].segment,provisionalRows(broken)[8].segment);
console.log('Score regression: original '+legacy.overall+'/10 restored as provisional without fabricating missing scores.');

assert(review.turns.every(t=>t.points[0]<=t.points[1]&&t.points[1]<=t.points[2]&&t.duration>=.52));
assert.equal(autoCoach(side).scores.overall??null,null);
assert.equal(autoCoach(balanced,{ready:false}).turns.length,0);
const interrupted=balanced.map((r,i)=>i%20===10?{...r,multiple:true}:r);
assert.notEqual(autoCoach(interrupted).coach.status,'ok');
console.log('Auto coach: perspective and direction gating, mirror, pixel-size/occlusion/filled/gap guards, raw angles, turn evidence and pending cases passed.');

// The bundled model-generated pose fixture is only a smoke test for useful
// partial feedback, not labelled ground truth or live decoder validation.
const example=JSON.parse(readFileSync(new URL('./fixtures/demo-poses.json',import.meta.url),'utf8')).map(([t,q])=>{
 const pose=[];for(const [i,x,y,visibility] of q)pose[i]={x,y,visibility};
 return {t,pose,segment:1,focus:{ar:16/9}};
});
const sampleReview=autoCoach(annotateProjection(stabilize(example,16/9),16/9,720));
assert(sampleReview.focus?.drill);
assert(Object.values(sampleReview.quality.stats).some(x=>Number.isFinite(x.median)));
assert(sampleReview.quality.percentages.visible>0);
console.log('Bundled pose fixture: partial metrics and a useful next step without inventing a score.');
