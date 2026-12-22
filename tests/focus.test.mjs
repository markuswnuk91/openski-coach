import assert from 'node:assert/strict';
import {focusRect,focusTiles,focusUnique,focusPick,focusFrame,focusReport,focusMotion} from '../src/tracking/subject.mjs';
function pose(x,y,h=.12,v=.91){
 const p=[];
 for(const [i,dx,dy] of [[0,0,-.55],[11,-.16,-.32],[12,.16,-.32],[23,-.12,0],[24,.12,0],[25,-.17,.23],[26,.18,.23],[27,-.19,.45],[28,.2,.45]])p[i]={x:x+dx*h,y:y+dy*h,visibility:v};
 return p;
}
assert.deepEqual(focusRect(-1,2,.4,2),{x:0,y:.6,w:.2,h:.4});
for(const ar of [.46,1,1.8]){
 const ts=focusTiles(ar);assert(ts.length<=6);
 for(let ix=0;ix<=30;ix++)for(let iy=0;iy<=30;iy++)assert(ts.some(r=>ix/30>=r.x&&ix/30<=r.x+r.w&&iy/30>=r.y&&iy/30<=r.y+r.h));
}
const a=pose(.70,.58), b=pose(.20,.58);
assert.equal(focusUnique([a,pose(.704,.58)],1.8).length,1);
assert(focusPick([a,b],null,.1,1.8).ambiguous);
const one=focusPick([a],null,.1,1.8).lock;
assert(focusPick([pose(.71,.60),b],one,.25,1.8).lock);
assert.equal(focusPick([b],one,.25,1.8).lock,null);
assert.equal(focusUnique([pose(.6,.5,.006)],1.8).length,0);
let count=0;
const f=await focusFrame(async r=>{count++;return r&&r.x<=.7&&r.x+r.w>=.7&&r.y<=.58&&r.y+r.h>=.58?[a]:[];},null,.1,1.8,-Infinity,0);
assert(f.lock&&f.crop);assert(count<=8);
count=0;
assert((await focusFrame(async()=>{count++;return [a];},one,.25,1.8,0,1)).lock);
assert.equal(count,1);
count=0;await focusFrame(async()=>{count++;return [];},null,.22,1.8,.1,2);assert.equal(count,1);
// No lock: the fast mode checks the full frame but avoids repeated tile sweeps.
count=0;
await focusFrame(async()=>{count++;return [];},null,1.1,1.8,0,4,[],{fast:true});
assert.equal(count,1);
count=0;
await focusFrame(async()=>{count++;return [];},null,1.1,1.8,0,4,[],{fast:false});
assert.equal(count,1+focusTiles(1.8).length);
count=0;
await focusFrame(async()=>{count++;return [];},null,1.9,1.8,0,8,[],{fast:true});
assert.equal(count,1+focusTiles(1.8).length);
const w=120,h=80, bg=new Uint8Array(w*h), spot=bg.slice();
for(let y=31;y<38;y++)for(let x=80;x<86;x++)spot[y*w+x]=130;
assert(focusMotion(bg,spot,w,h,1.5).some(r=>r.x<.69&&r.x+r.w>.69&&r.y<.43&&r.y+r.h>.43));
assert.deepEqual(focusMotion(bg,bg.map(()=>130),w,h,1.5),[]);
const rows=Array.from({length:20},(_,i)=>({t:i*.2,pose:a,focus:{ar:1.8,crop:{}},metrics:{tr:10+i}}));
const summary=focusReport(rows);
assert.deepEqual(summary.angle,[12,27]);assert.equal(summary.moments.length,2);
assert(summary.hipRange);assert.equal(focusReport(rows.slice(0,7)).angle,null);
assert.equal(focusReport(rows.map(row=>({...row,pose:row.pose.map(p=>({...p,filled:true}))}))).hipRange,null);
console.log('Focus: coordinate bounds, tile coverage, ambiguity, acquisition, budget, motion and report checks passed.');
