import * as ort from './ort.wasm.min.mjs';
ort.env.wasm.numThreads=1;
ort.env.logLevel='error';
ort.env.wasm.wasmPaths={mjs:new URL('./ort-wasm-simd-threaded.mjs',import.meta.url).href,wasm:new URL('./ort-wasm-simd-threaded.wasm',import.meta.url).href};
// Public, explicitly Apache-2.0 tagged ONNX export; the app does not redistribute
// the file. The only external request is for these weights, never a video.
const modelURL='https://huggingface.co/AXERA-TECH/RTMPose/resolve/993d81c9089449ccf1d686308ced140e97c2cbc5/rtmpose_m_256x192.onnx';
const sha='3f0bbe036e98aa62913e8b2b1e523cb7d614e1be3255fe9cf22df3c4a8342bd3';
let session;
async function load(id){
 let cache;try{cache=await caches.open('openski-rtmpose-v1');}catch{}
 const cached=await cache?.match(modelURL);
 let bytes;
 if(cached)bytes=await cached.arrayBuffer();
 else{
  const res=await fetch(modelURL,{credentials:'omit',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error('Modell-Download '+res.status);
  const reader=res.body.getReader(), chunks=[];let total=0;
  while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);total+=value.length;
    self.postMessage({id,progress:Math.min(99,Math.round(100*total/54330887))});}
  const out=new Uint8Array(total);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length;}bytes=out.buffer;
 }
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(digest!==sha){await cache?.delete(modelURL);throw Error('Modell-Prüfsumme falsch');}
 if(!cached&&cache)try{await cache.put(modelURL,new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}));}catch{}
 self.postMessage({id,progress:100});
 session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],logSeverityLevel:3});
}
const ids=[0,2,5,7,8,11,12,13,14,15,16,23,24,25,26,27,28];
function best(data,start,n){let index=0,score=-Infinity;for(let i=0;i<n;i++)if(data[start+i]>score){score=data[start+i];index=i;}return [index,score];}
self.onmessage=async({data})=>{
 const {id,kind,args}=data;
 try{
  if(kind==='init'){await load(id);self.postMessage({id,result:true});return;}
  const [buf,roi]=args;
  const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',new Float32Array(buf),[1,3,256,192])});
  const x=out.simcc_x,y=out.simcc_y;
  if(x.dims[1]!==17||y.dims[1]!==17||x.dims[2]!==384||y.dims[2]!==512)throw Error('Unbekannte RTMPose-Ausgabe');
  const pose=Array(33).fill(null);
  for(let i=0;i<17;i++){
   const [u,a]=best(x.data,i*384,384),[v,b]=best(y.data,i*512,512),score=Math.min(a,b);
   const p={x:roi.x+u/384*roi.w,y:roi.y+v/512*roi.h,visibility:score,engine:'rtmpose'};
   if(score>=.3&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)pose[ids[i]]=p;
  }
  self.postMessage({id,result:pose});
 }catch(e){self.postMessage({id,error:String(e?.message??e)});}
};
