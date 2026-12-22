const $=s=>document.querySelector(s);
let model;
async function getModel(){
  if(!model){model=(async()=>{
    const decode=b64=>Uint8Array.from(atob(b64), c=>c.charCodeAt(0));
    const data=JSON.parse(document.querySelector('#local-model').textContent);
    try{
      tf.wasm.setThreadsCount(1);
      const urls=Object.fromEntries(Object.entries(data.wasm).map(([name,value])=>[name,URL.createObjectURL(new Blob([decode(value)],{type:'application/wasm'}))]));
      tf.wasm.setWasmPaths(urls);
      try{if(!await tf.setBackend('wasm'))throw Error('WASM unavailable');}finally{Object.values(urls).forEach(URL.revokeObjectURL);}
    }catch{await tf.setBackend('cpu');}
    await tf.ready();
    const local=tf.io.fromMemory({modelTopology:data.topology,weightSpecs:data.specs,weightData:decode(data.weights).buffer});
    return posenet.load({architecture:'MobileNetV1',outputStride:16,inputResolution:257,multiplier:.75,quantBytes:2,modelUrl:local});
  })().catch(e=>{model=null;throw e;});}
  return model;
}
const pointIds=[0,2,5,7,8,11,12,13,14,15,16,23,24,25,26,27,28];
const sample=document.createElement('canvas'), sampleCtx=sample.getContext('2d',{willReadFrequently:true});
function poseRunner({detail=true,preferGPU=true}={}){
 const pending=new Map();let seq=0,dead=false;
 const code=$('#pose-worker-source').textContent;
 const workerUrl=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
 let worker;
 try{worker=new Worker(workerUrl);}
 catch(e){URL.revokeObjectURL(workerUrl);throw e;}
 const close=()=>{
  if(dead)return;dead=true;worker.terminate();URL.revokeObjectURL(workerUrl);
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('worker stopped'));}pending.clear();
 };
 worker.onmessage=e=>{
  const {id,result,error}=e.data;const p=pending.get(id);if(!p)return;
  pending.delete(id);clearTimeout(p.timer);
  if(error)p.reject(Error(error));else p.resolve(result);
 };
 worker.onerror=close;worker.onmessageerror=close;
 const call=(kind,args,limit,tx=[])=>new Promise((resolve,reject)=>{
  if(dead){reject(Error('worker unavailable'));return;}
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error(kind+' timeout'));close();},limit);
  pending.set(id,{timer,resolve,reject});
  try{worker.postMessage({id,kind,args},tx);}catch(e){pending.delete(id);clearTimeout(timer);reject(e);}
 });
 const frame=document.createElement('canvas'),ctx=frame.getContext('2d',{willReadFrequently:true});
 return {
  boot:()=>call('init',[
   ['tf-source','wasm-source','posenet-source'].map(n=>document.getElementById(n).textContent),
   JSON.parse($('#local-model').textContent),preferGPU
  ],preferGPU?28000:25000),
  detect:async(video,roi)=>{
   const {w,h,r}=focusPixels(frame,ctx,video,roi,detail);
   const p=ctx.getImageData(0,0,w,h).data;
   const poses=await call('scan',[p.buffer,w,h,roi?{x:0,y:0,w,h}:null],8500,[p.buffer]);
   return focusMap(poses,r);
  },
  close
 };
}
function focusPixels(canvas,ctx,video,roi,detail=true){
 const r=roi??{x:0,y:0,w:1,h:1},sw=video.videoWidth*r.w,sh=video.videoHeight*r.h;
 if(!(sw>=2&&sh>=2))throw Error('Missing video dimensions');
 // Crop from the original decoded frame first, then resize for the 257px model.
 const ratio=Math.min(1,(detail?(roi?480:560):320)/Math.max(sw,sh)), w=Math.max(2,Math.round(sw*ratio)),h=Math.max(2,Math.round(sh*ratio));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
 ctx.drawImage(video,r.x*video.videoWidth,r.y*video.videoHeight,sw,sh,0,0,w,h);
 return {r,w,h};
}
const focusMap=(poses,r)=>poses.map(p=>p.map(q=>q&&({...q,x:r.x+q.x*r.w,y:r.y+q.y*r.h})));
const motionCanvas=document.createElement('canvas'),motionCtx=motionCanvas.getContext('2d',{willReadFrequently:true});
function motionSample(video){
 const w=144,h=Math.max(40,Math.min(144,Math.round(w*video.videoHeight/video.videoWidth)));
 if(motionCanvas.width!==w||motionCanvas.height!==h){motionCanvas.width=w;motionCanvas.height=h;}
 motionCtx.drawImage(video,0,0,w,h);
 const rgba=motionCtx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
 for(let i=0;i<gray.length;i++)gray[i]=(rgba[4*i]*77+rgba[4*i+1]*150+rgba[4*i+2]*29)>>8;
 return {gray,w,h};
}
async function focusFallback(model,video,roi,detail=true){
 const {w,h,r}=focusPixels(sample,sampleCtx,video,roi,detail);
 const result=await model.estimateMultiplePoses(sample,{maxDetections:3,scoreThreshold:roi?.36:.43,nmsRadius:20});
 return focusMap(result.filter(p=>p.score>=(roi?.34:.38)).map(p=>{
  const pose=[];p.keypoints.forEach((k,i)=>{pose[pointIds[i]]={x:k.position.x/w,y:k.position.y/h,visibility:k.score};});
  return pose;
 }),r);
}

export {getModel,poseRunner,motionSample,focusFallback};
