import assert from 'node:assert/strict';
import {seedAnchor,followAnchor,robustTransform,guidedCrop,initializeGuided,guidedFrame} from '../src/tracking/visual-anchor.mjs';
function image(cx,cy,scale=1){
 const w=320,h=240,gray=new Uint8Array(w*h).fill(210);
 // Stable textured jacket/legs against featureless snow; project a translated
 // and scaled pattern without introducing any annotation as a pose prediction.
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=Math.floor((x-cx)/scale)+25,v=Math.floor((y-cy)/scale)+35;
  if(u>=0&&u<50&&v>=0&&v<70){
   const z=((u*17+v*53)^(u*31-v*19)^(u*v*7))&255;gray[y*w+x]=35+(z%145);
  }
 }
 return {w,h,gray};
}
const ar=320/240,center={x:140/320,y:110/240},box={x:115/320,y:75/240,w:50/320,h:70/240};
const first=image(140,110),second=image(154,118),a=seedAnchor(first,center,.30,ar,box,0);
assert(a.points.length>=8);
const tracked=followAnchor(a,second,.125);
assert(tracked&&tracked.inliers>=4,'features should follow the translated subject');
assert(Math.abs(tracked.center.x*320-154)<4&&Math.abs(tracked.center.y*240-118)<4);
const pairs=[{x:100,y:90},{x:120,y:91},{x:105,y:120},{x:125,y:123},{x:111,y:108}].map(from=>({from,to:{x:110+1.18*(from.x-110)+13,y:108+1.18*(from.y-108)-6}}));
pairs.push({from:{x:97,y:111},to:{x:210,y:220}},{from:{x:117,y:90},to:{x:20,y:30}});
const transform=robustTransform(pairs,{x:110,y:108},70);
assert(transform.inliers.length===5&&Math.abs(transform.scale-1.18)<.03&&Math.abs(transform.dx-13)<.1);
assert(guidedCrop({x:.99,y:.99},.22,ar).x+guidedCrop({x:.99,y:.99},.22,ar).w<=1.00001);
assert.equal(followAnchor(a,{w:320,h:240,gray:new Uint8Array(320*240)},.2),null);

function pose(cx,cy){
 const p=[];for(const [id,x,y] of [[0,0,-.12],[11,-.035,-.065],[12,.035,-.065],[23,-.025,.01],[24,.025,.01],[25,-.035,.07],[26,.035,.07],[27,-.035,.13],[28,.035,.13]])p[id]={x:cx+x,y:cy+y,visibility:.99};return p;
}
const state=await initializeGuided(async()=>[pose(center.x,center.y),pose(.8,.3)],first,center,0,ar);
assert(state?.confirmed&&Math.abs(state.confirmed.box.x-center.x)<.09);
const q=await guidedFrame(async()=>[pose(154/320,118/240),pose(.85,.35)],state,second,.125,ar);
assert(q.lock&&q.visual&&q.lock.box.x<.6,'selected driver, not another person');
const far=await guidedFrame(async()=>[pose(.88,.85)],q.state,image(168,126),.25,ar);
assert.equal(far.lock,null,'do not replace pose with unrelated skier');
const noTexture={w:320,h:240,gray:new Uint8Array(320*240)};
const lost=await guidedFrame(async()=>[pose(.88,.85)],q.state,noTexture,.9,ar);
assert(lost.lost&&lost.lock===null&&lost.state===null,'stop rather than switch after lost anchor');
console.log('Guided anchor: feature translation, robust zoom/outlier rejection, ROI clamping, ambiguity/identity guard and loss passed.');
