import assert from 'node:assert/strict';
import {coachScore,coachLean} from '../src/scoring/turn-score.mjs';
function series(periods=[1,1,1,1,1,1,1,1,1,1],ampl=[24,24],dt=.125){
 const edges=periods.reduce((x,k)=>[...x,x.at(-1)+k],[0]);
 return Array.from({length:Math.floor(edges.at(-1)/dt)},(_,i)=>{
  const t=(i+.45)*dt;
  const j=edges.findIndex(p=>p>t)-1;
  const sign=j%2?1:-1,r=ampl[j%2]*Math.sin(Math.PI*(t-edges[j])/(edges[j+1]-edges[j]));
  const pose=[];for(const [id,x,y] of [[11,.4+sign*.09,.3],[12,.52+sign*.09,.3],[23,.4,.5],[24,.52,.5]])pose[id]={x,y,visibility:.92};
  return {t,segment:1,focus:{ar:1.6},pose,metrics:{tr:r}};
 });
}
const balanced=series(), equal=coachScore(balanced);
assert.equal(equal.status,'ok');assert.equal(equal.value,10);assert(equal.count>=6);
const timing=coachScore(series([1,.7,1.35,.8,1.4,.75,1.2,.69,1.26,.8]));
assert.equal(timing.status,'ok');assert(timing.rhythm<equal.rhythm);assert.equal(timing.focus,'rhythm');
const asym=coachScore(series(undefined,[16,30]));assert.equal(asym.status,'ok');assert(asym.mirror<equal.mirror);assert.equal(asym.focus,'mirror');
assert.notEqual(coachScore(series([1,1,1])).status,'ok');
assert.equal(coachScore(balanced,{ready:false}).status,'more');
assert.equal(coachScore(balanced.map(r=>({...r,segment:Math.floor(r.t/2)}))).status,'pattern');
assert.equal(coachScore(balanced.map(r=>({...r,decodeMissing:true}))).status,'visibility');
assert.equal(coachScore(balanced.map(r=>({...r,pose:r.pose.map(x=>({...x,filled:true}))}))).status,'visibility');
assert.equal(coachLean({...balanced[0],multiple:true}),null);
assert.equal(coachScore(balanced.map(r=>({...r,metrics:{tr:2}}))).status,'pattern');
const downsampled=coachScore(series(undefined,undefined,.2));assert.equal(downsampled.status,'ok');assert(downsampled.value>=8);
console.log('Coach score: consistent, variable, asymmetric, weak signal, cut, missing pose and 5Hz cases passed.');
