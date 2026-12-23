
export function createBoxRunner(){
 const worker=new Worker(new URL('./box-worker.mjs',import.meta.url),{type:'module'}),pending=new Map();let sequence=0,closed=false;
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});canvas.width=canvas.height=416;
 const request=(kind,args,transfer=[])=>new Promise((resolve,reject)=>{
  if(closed)return reject(Error('Box detector closed'));const id=++sequence,timeout=setTimeout(()=>{pending.delete(id);reject(Error('Person detector timeout'));},kind==='init'?25000:7500);
  pending.set(id,{resolve,reject,timeout});worker.postMessage({id,kind,args},transfer);
 });
 worker.onmessage=({data})=>{const p=pending.get(data.id);if(!p)return;pending.delete(data.id);clearTimeout(p.timeout);data.error?p.reject(Error(data.error)):p.resolve(data.result);};
 worker.onerror=({message})=>{for(const p of pending.values()){clearTimeout(p.timeout);p.reject(Error(message));}pending.clear();};
 const n=416,mean=[103.53,116.28,123.675],std=[57.375,57.12,58.395];
 const detect=(video,r,min)=>{
   const W=video.videoWidth,H=video.videoHeight,x=Math.max(0,Math.round(r.x*W)),y=Math.max(0,Math.round(r.y*H)),cw=Math.max(2,Math.min(W-x,Math.round(r.w*W))),ch=Math.max(2,Math.min(H-y,Math.round(r.h*H)));
   const ar=cw/ch,w=Math.max(1,ar>=1?n:Math.floor(n*ar)),h=Math.max(1,ar<=1?n:Math.floor(n/ar)),left=Math.floor((n-w)/2),top=Math.floor((n-h)/2);
   ctx.fillStyle='#000';ctx.fillRect(0,0,n,n);ctx.drawImage(video,x,y,cw,ch,left,top,w,h);
   const p=ctx.getImageData(0,0,n,n).data,buf=new Float32Array(3*n*n);
   for(let c=0;c<3;c++)for(let i=0;i<n*n;i++)buf[c*n*n+i]=(p[4*i+c]-mean[c])/std[c];
   return request('scan',[buf.buffer,{x:x/W,y:y/H,w:cw/W,h:ch/H},w,h,left,top,min],[buf.buffer]);
 };
 return {boot:()=>request('init',[]),detect,close:()=>{if(closed)return;closed=true;worker.terminate();for(const p of pending.values()){clearTimeout(p.timeout);p.reject(Error('cancelled'));}pending.clear();}};
}
