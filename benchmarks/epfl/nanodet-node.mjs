import fs from 'node:fs';
import {createRequire} from 'node:module';
import {decodeNano} from './person-box.mjs';
const require=createRequire(import.meta.url),sharp=require('sharp'),ort=require('onnxruntime-web');
export async function createDetector(model){
 ort.env.wasm.numThreads=1;ort.env.logLevel='error';
 const session=await ort.InferenceSession.create(fs.readFileSync(model),{executionProviders:['wasm'],logSeverityLevel:3});
 const n=416,mean=[103.53,116.28,123.675],std=[57.375,57.12,58.395],buf=new Float32Array(3*n*n);
 return async function detect(img,W,H,r,min){
   const x=Math.max(0,Math.round(r.x*W)),y=Math.max(0,Math.round(r.y*H)),cw=Math.max(2,Math.min(W-x,Math.round(r.w*W))),ch=Math.max(2,Math.min(H-y,Math.round(r.h*H)));
   const ar=cw/ch,w=Math.max(1,ar>=1?n:Math.floor(n*ar)),h=Math.max(1,ar<=1?n:Math.floor(n/ar)),left=Math.floor((n-w)/2),top=Math.floor((n-h)/2);
   const p=await sharp(img,{raw:{width:W,height:H,channels:4}}).extract({left:x,top:y,width:cw,height:ch}).resize(w,h,{fit:'fill',kernel:'linear'}).ensureAlpha().raw().toBuffer();
   for(let c=0;c<3;c++){const off=c*n*n;buf.fill(-mean[c]/std[c],off,off+n*n);for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++)buf[off+(yy+top)*n+xx+left]=(p[(yy*w+xx)*4+c]-mean[c])/std[c];}
   const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',buf,[1,3,n,n])});
   return decodeNano(out,{x:x/W,y:y/H,w:cw/W,h:ch/H},w,h,left,top,min);
 };
}
