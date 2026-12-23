import fs from 'node:fs'; import {createRequire} from 'node:module';import {nms,clamp} from './person-box.mjs';
const require=createRequire(import.meta.url),sharp=require('sharp'),ort=require('onnxruntime-web');
export async function createDetector(model){
 ort.env.wasm.numThreads=1;ort.env.logLevel='error';
 const session=await ort.InferenceSession.create(fs.readFileSync(model),{executionProviders:['wasm'],logSeverityLevel:3});const n=640,buf=new Float32Array(3*n*n);
 return async function detect(img,W,H,r,min){
   const x=Math.max(0,Math.round(r.x*W)),y=Math.max(0,Math.round(r.y*H)),cw=Math.max(2,Math.min(W-x,Math.round(r.w*W))),ch=Math.max(2,Math.min(H-y,Math.round(r.h*H)));
   const ratio=Math.min(n/cw,n/ch),w=Math.max(1,Math.floor(cw*ratio)),h=Math.max(1,Math.floor(ch*ratio));
   const p=await sharp(img,{raw:{width:W,height:H,channels:4}}).extract({left:x,top:y,width:cw,height:ch}).resize(w,h,{fit:'fill',kernel:'linear'}).ensureAlpha().raw().toBuffer();
   buf.fill(114);for(let c=0;c<3;c++)for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++)buf[c*n*n+yy*n+xx]=p[(yy*w+xx)*4+c];
   const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',buf,[1,3,n,n])}),a=Object.values(out)[0].data,res=[];let k=0;
   for(const stride of [8,16,32]){const side=n/stride;for(let i=0;i<side*side;i++,k++){
    const o=k*85,score=a[o+4]*a[o+5];if(score<min)continue;
    const cx=(a[o]+i%side)*stride,cy=(a[o+1]+Math.floor(i/side))*stride,bw=Math.exp(a[o+2])*stride,bh=Math.exp(a[o+3])*stride;
    const l=clamp((cx-bw/2)/w,0,1),t=clamp((cy-bh/2)/h,0,1),rr=clamp((cx+bw/2)/w,0,1),bb=clamp((cy+bh/2)/h,0,1);
    if(rr-l<.012||bb-t<.016)continue;
    res.push({x:(x+l*cw)/W,y:(y+t*ch)/H,w:(rr-l)*cw/W,h:(bb-t)*ch/H,score,clipped:(l<.015&&r.x>.001)||(t<.015&&r.y>.001)||(rr>.985&&r.x+r.w<.999)||(bb>.985&&r.y+r.h<.999)});
   }}
   return nms(res);
 };
}
