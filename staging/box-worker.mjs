import * as ort from './ort.wasm.min.mjs';
import {decodeNano} from './box-person.mjs';
ort.env.wasm.numThreads=1;ort.env.logLevel='error';
ort.env.wasm.wasmPaths={mjs:new URL('./ort-wasm-simd-threaded.mjs',import.meta.url).href,wasm:new URL('./ort-wasm-simd-threaded.wasm',import.meta.url).href};
let session;
self.onmessage=async({data})=>{
 const {id,kind,args}=data;
 try{
  if(kind==='init'){
   session=await ort.InferenceSession.create(new URL('./box-nanodet.onnx',import.meta.url).href,{executionProviders:['wasm'],logSeverityLevel:3});self.postMessage({id,result:true});return;
  }
  const [buffer,r,w,h,left,top,min]=args;
  const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',new Float32Array(buffer),[1,3,416,416])});
  self.postMessage({id,result:decodeNano(out,r,w,h,left,top,min)});
 }catch(e){self.postMessage({id,error:String(e?.message??e)});}
};
