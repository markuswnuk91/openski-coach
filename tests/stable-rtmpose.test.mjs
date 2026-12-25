import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {bridgePoses} from '../src/tracking/temporal.mjs';
import {annotateProjection} from '../src/biomechanics/auto-metrics.mjs';
import {autoCoach} from '../src/coaching/auto-coach.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const sha=p=>createHash('sha256').update(read(p)).digest('hex');
test('stable production opts in to RTMPose-S, not unrelated Staging experiments',()=>{
 const html=read('index.html').toString('utf8');
 assert.match(html,/STABLE · 0\.9\.2/);
 assert.match(html,/<input type="checkbox" id="quality-mode" checked>/);
 assert.match(html,/assets\/rtm-v092-worker\.mjs/);
 assert.match(html,/RTMPose-S nicht durchgängig verfügbar; PoseNet-Fallback/);
 assert.match(html,/carving-demo-rtm-v092\.json/);
 for(const id of ['pose-check','box-assist-toggle','guided-toggle'])assert.ok(!html.includes('id="'+id+'"'));
});
test('production assets are pinned to this release',()=>{
 const files={
  'rtm-v092-model.mjs':'9e31718bd04889bfb324c93bb92b8cfe2d16ba2acabd194c56ab1af6745d3121',
  'rtm-v092-worker.mjs':'57250592a5421e8a4dac05962398750d18da813cbba5b54fa8fc6ea27ac2867d',
  'rtm-v092-ort.wasm.min.mjs':'6ef726f355b791129f7ddf3f62e7877a16b9b777abe87004b8ab306e6b9cf265',
  'rtm-v092-ort-wasm-simd-threaded.mjs':'30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8',
  'rtm-v092-ort-wasm-simd-threaded.wasm':'71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4',
  'carving-demo-rtm-v092.json':'1adecc5f1263f9657ccd1f405f6a19d298ede7a811131b69c012c6d8f4c36a8e'
 };
 for(const [f,h] of Object.entries(files))assert.equal(sha('assets/'+f),h);
});
test('actual prepared RTMPose-S observations: fixed clip, all 240 samples, meaningful dashboard',()=>{
 const d=JSON.parse(read('assets/carving-demo-rtm-v092.json'));
 assert.equal(d.model,'rtmpose-s-hybrid');
 assert.equal(d.clipSha256,'8afd581037f87a135a192e65ac9c86411240a01325149117d1d5d0a182a99740');
 assert.equal(d.analysis.raw.length,240);
 assert.equal(d.analysis.plan.rate,8);
 assert.equal(d.analysis.drops,0);
 assert.ok(d.analysis.raw.every((r,i)=>r.t===d.analysis.plan.targets[i]&&r.focus&&r.pose.some(p=>p?.engine==='rtmpose-s')));
 const records=annotateProjection(bridgePoses(d.analysis.raw,d.width/d.height),d.width/d.height,d.height);
 const r=autoCoach(records,{ready:true});
 console.log('Stable prepared-RTMPose replay:',r.skills?.overall?.value??r.skills?.overall??r.coach?.score,r.dataQuality??r.quality);
 assert.ok(records.length===240&&records.filter(x=>x.focus).length===240);
});
