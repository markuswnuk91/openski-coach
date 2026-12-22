import assert from 'node:assert/strict';
import {sk8sample,sk8dynamics,sk8evaluate} from '../src/scoring/technique.mjs';
function sample(t,{shift=-.24,leg=1.5,dir=1,face=true,wide=false,segment=1}={}){
 const x=.5,y=.52,tr=.16;const p=[];const q=(x,y)=>({x,y,visibility:.92});
 const w=wide?.09:.015;
 for(const [a,b,X,Y] of [[11,12,x,y-tr],[23,24,x,y],[27,28,x-dir*shift*tr,y+tr*leg]]){p[a]=q(X-w,Y);p[b]=q(X+w,Y);}
 return {t,segment,focus:{ar:1},pose:p,face:face?[q(x+dir*.035,y-.22),null,null,q(x,y-.22),null]:null,metrics:{tr:0}};
}
assert(sk8sample(sample(1)).fore<0);
assert(sk8sample(sample(1,{dir:-1})).fore<0);
assert(sk8sample(sample(1,{shift:.25})).fore>0);
assert.equal(sk8sample(sample(1,{wide:true})).fore,null);
assert.equal(sk8sample(sample(1,{face:false})).fore,null);
const signal=(amp,opts={})=>Array.from({length:100},(_,i)=>sample(i*.125,{...opts,leg:1.55+amp*Math.sin(i*.5)}));
const low=sk8dynamics(signal(.07)),high=sk8dynamics(signal(.25));assert(low.motion.value<high.motion.value);assert(high.fore.value<5.5);assert(high.flow.value>=9);
const chopped=sk8dynamics(signal(.25).map((r,i)=>({...r,segment:i})));assert.equal(chopped.flow,null);assert.equal(chopped.fore,null);
assert.equal(sk8dynamics(signal(.25,{wide:true})).fore,null);
assert.equal(sk8dynamics(signal(.25).map(r=>({...r,decodeMissing:true}))).motion,null);
assert.equal(sk8evaluate(signal(.25)).overall,null);
const skiing=signal(.25).map((r,i)=>{
 const a=24*Math.sin(Math.PI*r.t);const p=r.pose.map(x=>({...x}));p[11].x+=a*.004;p[12].x+=a*.004;
 return {...r,pose:p,metrics:{tr:Math.abs(a)}};
});
const s=sk8evaluate(skiing);assert(s.overall>=8);assert(s.parts.length===3);
assert.equal(sk8evaluate(skiing,{ready:false}).status,'pending');
console.log('Skills: mirrored fore/aft, frontal and low confidence guards, dynamics, flow, gaps and overall score verified.');
const flex=sample(1,{face:false});flex.pose[25]={x:.59,y:.64,visibility:.92};flex.pose[26]={x:.61,y:.64,visibility:.92};
assert(sk8sample(flex).fore<0);
console.log('Knee direction cue verified without visible face.');
