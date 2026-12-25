// The exact public OpenMMLab SDK ZIP, mirrored by the RTMLib maintainer on
// Hugging Face with Apache-2.0 metadata. No model bytes in this repository.
export const MODEL_URL='https://huggingface.co/Tau-J/RTMPose/resolve/e03a8d333ea186ebe0c0d28efee8c5683d1f62b0/rtmposev1/onnx_sdk/rtmpose-s_simcc-body7_pt-body7_420e-256x192-acd4a1ef_20230504.zip';
export const ZIP_SHA='7673922e531014906ca4f0f239b7e233b740146a10b632deaa2a28d45470d802';
export const MODEL_SHA='9aeb635b83f86aea45cf45d85798f7eba1a162de8e0d721c44e54fe5eebaf47d';
export const ZIP_SIZE=20496303,MODEL_SIZE=21890172;
const file='20230831/rtmpose_onnx/rtmpose-s_simcc-body7_pt-body7_420e-256x192-acd4a1ef_20230504/end2end.onnx';
export async function sha256(bytes){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function unpackModel(buffer){
 if(buffer.byteLength!==ZIP_SIZE||await sha256(buffer)!==ZIP_SHA)throw Error('RTMPose-S Archiv-Prüfsumme falsch');
 const dv=new DataView(buffer);
 // This pinned archive has ordinary local headers (no descriptors/ZIP64).
 // Read only the single expected entry; never unpack or write files.
 for(let off=0;off+30<=dv.byteLength&&dv.getUint32(off,true)===0x04034b50;){
  const flags=dv.getUint16(off+6,true),method=dv.getUint16(off+8,true),packed=dv.getUint32(off+18,true),size=dv.getUint32(off+22,true);
  const n=dv.getUint16(off+26,true),extra=dv.getUint16(off+28,true),start=off+30+n+extra,end=start+packed;
  if(flags!==0||start>dv.byteLength||end>dv.byteLength)throw Error('Unbekanntes Modellarchiv');
  const name=new TextDecoder().decode(new Uint8Array(buffer,off+30,n));
  if(name===file){
   if(method!==8||size!==MODEL_SIZE)throw Error('Unbekanntes Modellformat');
   const out=await new Response(new Blob([new Uint8Array(buffer,start,packed)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
   if(out.byteLength!==MODEL_SIZE||await sha256(out)!==MODEL_SHA)throw Error('RTMPose-S Modell-Prüfsumme falsch');
   return out;
  }
  off=end;
 }
 throw Error('RTMPose-S Modell nicht im Archiv');
}
export async function loadModel(onProgress=()=>{}){
 let cache;try{cache=await caches.open('openski-rtmpose-s-v1');}catch{}
 const cached=await cache?.match(MODEL_URL);
 if(cached){
  const bytes=await cached.arrayBuffer();
  if(bytes.byteLength===MODEL_SIZE&&await sha256(bytes)===MODEL_SHA){onProgress(100);return bytes;}
  await cache.delete(MODEL_URL);
 }
 const response=await fetch(MODEL_URL,{credentials:'omit',referrerPolicy:'no-referrer'});
 if(!response.ok||!response.body)throw Error('RTMPose-S Modell-Download '+response.status);
 const reader=response.body.getReader(),out=new Uint8Array(ZIP_SIZE);let offset=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>ZIP_SIZE)throw Error('Modellarchiv zu groß');out.set(value,offset);offset+=value.length;onProgress(Math.min(99,Math.round(100*offset/ZIP_SIZE)));}
 }catch(e){try{await reader.cancel();}catch{}throw e;}
 if(offset!==ZIP_SIZE)throw Error('Modell-Download unvollständig');
 const bytes=await unpackModel(out.buffer);
 try{await cache?.put(MODEL_URL,new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}));}catch{}
 onProgress(100);return bytes;
}
