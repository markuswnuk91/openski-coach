import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {focusPick} from '../src/tracking/subject.mjs';
import {qualityCrop,qualityLock,qualityFrame,compatiblePose} from '../src/tracking/rtmpose-hybrid.mjs';
import {longPlan} from '../src/tracking/temporal.mjs';
import {unpackModel,sha256,MODEL_SHA,ZIP_SIZE} from '../staging/rtmpose-s-model.mjs';
const a=JSON.parse(readFileSync(new URL('../staging/carving-demo-poses.json',import.meta.url)));
const ar=a.width/a.height;
const row=a.analysis.raw.find(r=>r.focus&&[11,12,23,24,25,26,27,28].every(i=>r.pose[i]?.visibility>=.63));
const prev=focusPick([row.pose],null,row.t,ar).lock;
const native=Array.from({length:33},(_,i)=>row.pose[i]&&({x:row.pose[i].x,y:row.pose[i].y,nativeScore:.8}));
test('padded original-size crop is aspect preserving and predicted',()=>{
 const r=qualityCrop(prev,prev.t+.125,a.width,a.height,true);
 assert.ok(r&&Math.abs(r.w*a.width/(r.h*a.height)-.75)<.01);
 const p=qualityCrop({...prev,vx:.1},prev.t+.125,a.width,a.height,true);
 assert.ok(p.x>r.x);
});
test('native score mapping, missing joints and identity gate',()=>{
 assert.equal(compatiblePose([{x:.5,y:.5,nativeScore:.29}])[0],null);
 assert.equal(compatiblePose([{x:1.5,y:.5,nativeScore:.9}])[0],null);
 assert.equal(compatiblePose([{x:.5,y:.5,nativeScore:.3}])[0].visibility,.53);
 const good=qualityLock(native,prev,prev.t+.125,ar,true);
 assert.ok(good&&good.p[11].engine==='rtmpose-s'&&good.p[11].nativeScore===.8);
 assert.equal(qualityLock(native.map(p=>p&&({...p,x:p.x+.5})),prev,prev.t+.125,ar,true),null);
 assert.equal(qualityLock(native.map((p,i)=>[11,12].includes(i)?null:p),prev,prev.t+.125,ar,true),null);
});
test('local quality tracking skips model searches but not observations; wide check and fallback preserved',async()=>{
 let scans=0,rtm=0;
 const base={previous:prev,t:prev.t+.125,ar,searchAt:-Infinity,index:1,motion:[],W:a.width,H:a.height,scan:async()=>{scans++;return [row.pose];},refine:async()=>{rtm++;return native}};
 const local=await qualityFrame(base);
 assert.equal(scans,0);assert.equal(rtm,1);assert.ok(local.qualityAccepted);
 scans=0;rtm=0;
 const wide=await qualityFrame({...base,index:10});
 assert.ok(scans>=1&&rtm>=1&&wide.lock);
 scans=0;
 const fallback=await qualityFrame({...base,refine:async()=>[]});
 assert.ok(scans>=1&&fallback.lock&&!fallback.qualityAccepted);
 const ambiguous=await qualityFrame({...base,previous:null,index:0,scan:async()=>[row.pose,row.pose.map(p=>p&&({...p,x:p.x+.25}))]});
 assert.ok(ambiguous.ambiguous&&!ambiguous.qualityAccepted);
 assert.equal(longPlan(30,0,{detail:true}).targets.length,240);
 assert.equal(longPlan(120,0,{detail:true}).targets.length,600);
});
test('pinned model archive rejects altered bytes; optional real-archive integration',async()=>{
 await assert.rejects(unpackModel(new ArrayBuffer(16)),/Prüfsumme/);
 await assert.rejects(unpackModel(new ArrayBuffer(ZIP_SIZE)),/Prüfsumme/);
 if(process.env.RTM_S_ZIP){
  const archive=readFileSync(process.env.RTM_S_ZIP);
  const bytes=await unpackModel(archive.buffer.slice(archive.byteOffset,archive.byteOffset+archive.byteLength));
  assert.equal(await sha256(bytes),MODEL_SHA);
 }
});
