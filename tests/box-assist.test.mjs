import assert from 'node:assert/strict';
import {assistPreview,matchDetected,detectorRegion,poseEnvelope} from '../staging/box-assist.mjs';
const ar=16/9;
function lockAt(x=.40,y=.40){
 const p=[];for(const [i,dx,dy] of [[0,0,-.10],[11,-.03,-.05],[12,.03,-.05],[13,-.055,0],[14,.055,0],[15,-.075,.03],[16,.075,.03],[23,-.025,.01],[24,.025,.01],[25,-.035,.10],[26,.035,.10],[27,-.035,.15],[28,.035,.15]])p[i]={x:x+dx,y:y+dy,visibility:.99};
 return {p,box:{x:x-.045,y:y-.10,w:.09,h:.25}};
}
const a=lockAt(),before=JSON.stringify(a),det={x:.32,y:.28,w:.16,h:.30,score:.8},other={x:.75,y:.50,w:.1,h:.25,score:.9};
assert.deepEqual(matchDetected([other,det],a,ar),det);
assert.equal(matchDetected([other],a,ar),null);
assert.equal(matchDetected([{...det,clipped:true}],a,ar),null);
const r=assistPreview(a,[det],null,0,1,ar);assert.equal(r.visual.mode,'box-observed');
assert.equal(JSON.stringify(a),before,'visual-only code must not mutate pose or lock');
const b=lockAt(.42,.42),r2=assistPreview(b,null,r.state,.125,1,ar);assert.equal(r2.visual.mode,'box-following');
assert.equal(assistPreview(b,[],r2.state,.25,1,ar).visual.mode,'pose-only','fresh detector miss must not be hidden');
assert.equal(assistPreview(b,null,r2.state,.25,2,ar).visual.mode,'pose-only','no cross-segment reuse');
assert.equal(assistPreview(null,null,r2.state,.25,1,ar).visual,null,'no pose means no claimed auxiliary rider');
for(const q of poseEnvelope(b).pts){const z=r2.visual.roi;assert(q.x>=z.x&&q.x<=z.x+z.w&&q.y>=z.y&&q.y<=z.y+z.h);}
const roi=detectorRegion(a,ar);assert(roi&&roi.x>=0&&roi.y>=0&&roi.x+roi.w<=1&&roi.y+roi.h<=1);
console.log('Display-only box: matched person, ambiguous/lost handling, immutable pose, full-body crop and segment guard passed.');
