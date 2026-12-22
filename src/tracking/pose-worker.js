let engine,packing;
const map=[0,2,5,7,8,11,12,13,14,15,16,23,24,25,26,27,28];
const decode=b64=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
async function start(scripts,data){
 const urls=scripts.map(code=>URL.createObjectURL(new Blob([code],{type:'text/javascript'})));
 try{importScripts(...urls);}finally{urls.forEach(URL.revokeObjectURL);}
 const wasm=Object.fromEntries(Object.entries(data.wasm).map(([name,value])=>[name,URL.createObjectURL(new Blob([decode(value)],{type:'application/wasm'}))]));
 try{
  tf.wasm.setThreadsCount(1);tf.wasm.setWasmPaths(wasm);if(!await tf.setBackend('wasm'))throw Error('WASM unavailable');
 }catch{await tf.setBackend('cpu');}
 finally{Object.values(wasm).forEach(URL.revokeObjectURL);}
 await tf.ready();
 const local=tf.io.fromMemory({modelTopology:data.topology,weightSpecs:data.specs,weightData:decode(data.weights).buffer});
 engine=await posenet.load({architecture:'MobileNetV1',outputStride:16,inputResolution:257,multiplier:.75,quantBytes:2,modelUrl:local});
 return tf.getBackend();
}
async function scan(data,w,h,roi){
 const x=roi?.x??0,y=roi?.y??0,cw=roi?.w??w,ch=roi?.h??h;
 // Convert transferred pixels to RGB without creating a DOM canvas in the worker.
 packing??=new Int32Array(w*h*3);if(packing.length<w*h*3)packing=new Int32Array(w*h*3);
 let n=0;
 for(let row=0;row<ch;row++){
  let i=((y+row)*w+x)*4;
  for(let col=0;col<cw;col++,i+=4){packing[n++]=data[i];packing[n++]=data[i+1];packing[n++]=data[i+2];}
 }
 const image=tf.tensor3d(packing.subarray(0,n),[ch,cw,3],'int32');
 try{
  const result=await engine.estimateMultiplePoses(image,{maxDetections:3,scoreThreshold:roi ? .36 : .43,nmsRadius:20});
  return result.filter(p=>p.score>=(roi ? .34 : .38)).map(p=>{
   const pose=[];
   p.keypoints.forEach((k,i)=>{pose[map[i]]={x:(x+k.position.x)/w,y:(y+k.position.y)/h,visibility:k.score};});
   return pose;
  });
 }finally{image.dispose();}
}
self.onmessage=async e=>{
 const {id,kind,args}=e.data;
 try{
  const result=kind==='init'?await start(args[0],args[1]):await scan(new Uint8ClampedArray(args[0]),args[1],args[2],args[3]);
  self.postMessage({id,result});
 }catch(e){self.postMessage({id,error:String(e?.message??e)});}
};
