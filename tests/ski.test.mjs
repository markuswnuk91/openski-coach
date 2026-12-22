import {strict as assert} from 'node:assert';
import {skiMetrics,matchSkiPoint,proposeSkiPair} from '../src/biomechanics/ski-axis.mjs';
const a=[{x:20,y:20},{x:60,y:20}], b=[{x:30,y:30},{x:70,y:30}];
assert.ok(Math.abs(skiMetrics(a,b).mismatch-45)<1e-8);
assert.equal(skiMetrics(a,b).axisChange,0);
assert.match(skiMetrics(a,a).reason,/Zu wenig/);
assert.match(skiMetrics([{x:0,y:0},{x:3,y:4}],b).reason,/klein/);
assert.match(skiMetrics(a,[{x:30,y:30},{x:30,y:70}]).reason,/stark/);
const w=120,h=85,gray=new Uint8Array(w*h),moved=new Uint8Array(w*h);
let seed=1303287;
for(let i=0;i<gray.length;i++){seed=(Math.imul(seed,1664525)+1013904223)|0;gray[i]=seed>>>24;}
for(let y=0;y<h-5;y++)for(let x=0;x<w-7;x++)moved[(y+5)*w+x+7]=gray[y*w+x];
const src={w,h,gray},dst={w,h,gray:moved};
const pair=proposeSkiPair(src,dst,a);
assert.ok(pair);
assert.deepEqual(pair.map(p=>[p.x,p.y]),[[27,25],[67,25]]);
assert.equal(matchSkiPoint({w,h,gray:new Uint8Array(w*h)},dst,a[0]),null);
console.log('8 ski geometry, matching and ambiguity checks passed');
