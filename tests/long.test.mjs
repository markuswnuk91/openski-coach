import {strict as assert} from 'node:assert';
import {longPlan,bridgePoses,trackedSubject,upperNearest} from '../src/tracking/temporal.mjs';
assert.equal(longPlan(60).targets.length,300);
assert.equal(longPlan(120).targets.length,600);
assert.equal(longPlan(180).end,120);
assert.equal(longPlan(120,0,{fallback:true}).targets.length,360);
assert.ok(longPlan(120).targets.at(-1)>119);
function body(x=.35,y=0){
  const pose=[];
  for(const [id,dx,dy] of [[11,-.03,.22],[12,.03,.22],[23,-.025,.42],[24,.025,.42],[25,-.04,.59],[26,.05,.6],[27,-.015,.78],[28,.025,.78]])pose[id]={x:x+dx,y:dy+y,visibility:.99};
  return pose;
}
const a0=trackedSubject([body()],null,0,1.3);
assert.ok(a0);
assert.equal(trackedSubject([body(),body(.39)],a0,.2,1.3),null);
assert.ok(trackedSubject([body(.37),body(.7)],a0,.2,1.3));
let raw=Array.from({length:10},(_,i)=>({t:i*.2,pose:body(.35+i*.003),segment:4}));
raw[2].pose[27]=null;
let b=bridgePoses(raw,1.3);
assert.ok(b[2].pose[27].filled);assert.equal(b[2].metrics.kl,null);
raw[2].decodeMissing=true;b=bridgePoses(raw,1.3);assert.equal(b[2].pose[27],undefined);
raw[2].decodeMissing=false;raw[2].multiple=true;b=bridgePoses(raw,1.3);assert.equal(b[2].pose[27],undefined);
raw[2].multiple=false;raw[3].segment=5;b=bridgePoses(raw,1.3);assert.equal(b[2].pose[27],undefined);
raw[3].segment=4;raw[3].pose[27]=null;b=bridgePoses(raw,1.3);assert.equal(b[2].pose[27],undefined);
assert.equal(upperNearest(raw,.38),2);assert.equal(upperNearest(raw,15),raw.length);
console.log('16 checks passed: 120s sampler, subject ambiguity, 400ms gaps, no interpolation in KPIs, seek lookup.');
