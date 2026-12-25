// The experimental video runner owns a separate S-model worker. It is closed
// on pause, reset, complete or error; the optional static M runner is unchanged.
export function createQualityRunner(onProgress){
 const worker=new Worker(new URL('../../staging/pose-rtm-s-worker.mjs?v=rtm-s-20261225',import.meta.url),{type:'module'});
 let seq=0,dead=false;const pending=new Map(),canvas=document.createElement('canvas');canvas.width=192;canvas.height=256;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 const close=()=>{if(dead)return;dead=true;worker.terminate();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('RTMPose-S geschlossen'));}pending.clear();};
 worker.onerror=close;
 worker.onmessage=({data})=>{const p=pending.get(data.id);if(!p)return;if(data.progress!=null){onProgress?.(data.progress);return;}clearTimeout(p.timer);pending.delete(data.id);data.error?p.reject(Error(data.error)):p.resolve(data.result);};
 const request=(kind,args,transfer=[])=>new Promise((resolve,reject)=>{
  if(dead)return reject(Error('RTMPose-S nicht verfügbar'));
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);close();reject(Error('RTMPose-S Zeitlimit'));},kind==='init'?120000:12000);
  pending.set(id,{timer,resolve,reject});try{worker.postMessage({id,kind,args},transfer);}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}
 });
 const mean=[123.675,116.28,103.53],std=[58.395,57.12,57.375];
 return {boot:()=>request('init',[]),close,detect:async(video,roi)=>{
  const W=video.videoWidth,H=video.videoHeight;
  const x=roi.x*W,y=roi.y*H,cw=roi.w*W,ch=roi.h*H;
  ctx.fillStyle='#000';ctx.fillRect(0,0,192,256);
  ctx.drawImage(video,-x/cw*192,-y/ch*256,W/cw*192,H/ch*256);
  const rgba=ctx.getImageData(0,0,192,256).data,n=192*256,buf=new Float32Array(n*3);
  for(let c=0;c<3;c++)for(let i=0;i<n;i++)buf[c*n+i]=(rgba[4*i+c]-mean[c])/std[c];
  return request('frame',[buf.buffer,roi],[buf.buffer]);
 }};
}
