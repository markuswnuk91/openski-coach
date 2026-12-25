import * as ort from './rtm-v092-ort.wasm.min.mjs';
import {loadModel} from './rtm-v092-model.mjs';
ort.env.wasm.numThreads=1;
ort.env.logLevel='error';
ort.env.wasm.wasmPaths={mjs:new URL('./rtm-v092-ort-wasm-simd-threaded.mjs',import.meta.url).href,wasm:new URL('./rtm-v092-ort-wasm-simd-threaded.wasm',import.meta.url).href};
let session;
const ids=[0,2,5,7,8,11,12,13,14,15,16,23,24,25,26,27,28];
function best(data,start,n){let index=0,score=-Infinity;for(let i=0;i<n;i++)if(data[start+i]>score){score=data[start+i];index=i;}return [index,score];}
self.onmessage=async({data})=>{
 const {id,kind,args}=data;
 try{
  if(kind==='init'){
   const bytes=await loadModel(progress=>self.postMessage({id,progress}));
   session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],logSeverityLevel:3});self.postMessage({id,result:true});return;
  }
  if(!session||kind!=='frame')throw Error('RTMPose-S nicht bereit');
  const [buf,roi]=args;
  const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',new Float32Array(buf),[1,3,256,192])});
  const x=out.simcc_x,y=out.simcc_y;
  if(x.dims[1]!==17||y.dims[1]!==17||x.dims[2]!==384||y.dims[2]!==512)throw Error('Unbekannte RTMPose-Ausgabe');
  const pose=Array(33).fill(null);
  for(let i=0;i<17;i++){
   const [u,a]=best(x.data,i*384,384),[v,b]=best(y.data,i*512,512),score=Math.min(a,b);
   const p={x:roi.x+u/384*roi.w,y:roi.y+v/512*roi.h,nativeScore:score};
   if(score>=.3&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)pose[ids[i]]=p;
  }
  self.postMessage({id,result:pose});
 }catch(e){self.postMessage({id,error:String(e?.message??e)});}
};
