"""Private-data paired known-crop diagnostic; no dataset media or predictions exported."""
import json, zipfile, io, time, sys, pathlib, hashlib, math
import numpy as np
from PIL import Image
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
MAP={2:12,3:14,4:16,6:11,7:13,8:15,10:24,11:26,12:28,13:23,14:25,15:27}
VAL={'5UHRvqx1iuQ':[0,1],'oKQFABiOTw8':[0,1,2],'qxfgw1Kd98A':[0,1],'uLW74013Wp0':[0,1],'zW1bF2PsB0M':[0,1]}
TH=.53
root=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '.')
with zipfile.ZipFile(root/'labels.zip') as f: labels=json.loads(f.read(f.namelist()[0]))
def bbox(pts):
 a=np.array(list(pts.values())); lo=a.min(0); hi=a.max(0);return lo,hi,float((hi-lo).max())
def stats(xs):
 return {'n':len(xs),'mean':float(np.mean(xs)) if xs else None,'median':float(np.median(xs)) if xs else None,'p90':float(np.quantile(xs,.9)) if xs else None}
def angles(p):
 out={}
 for name,(i,j,k) in {'kl':(23,25,27),'kr':(24,26,28),'hl':(11,23,25),'hr':(12,24,26)}.items():
  if not all(q in p for q in (i,j,k)):continue
  a,b=p[i]-p[j],p[k]-p[j]; d=np.linalg.norm(a)*np.linalg.norm(b)
  if min(np.linalg.norm(a),np.linalg.norm(b))<1e-5:continue
  out[name]=180-np.degrees(np.arccos(np.clip(np.dot(a,b)/d,-1,1)))
 if all(i in p for i in [11,12,23,24]):
  d=(p[23]+p[24]-p[11]-p[12])/2
  if d[1]>0:out['tr']=np.degrees(np.arctan2(abs(d[0]),d[1]))
 return out
def crop(img,c,side):
 w,h=img.size
 x0=int(max(0,min(w-min(w,side),c[0]-side/2))); y0=int(max(0,min(h-min(h,side),c[1]-side/2)))
 x1=min(w,int(x0+side));y1=min(h,int(y0+side))
 return img.crop((x0,y0,x1,y1)),(x0,y0,x1-x0,y1-y0)
def detect(model,im,c,side):
 cut,(x,y,w,h)=crop(im,c,side)
 # cap decoded ROI to 480 source pixels as original pose adapter does
 if max(w,h)>480:cut=cut.resize((round(w*480/max(w,h)),round(h*480/max(w,h))),Image.Resampling.BILINEAR)
 t=time.perf_counter(); result=model.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.array(cut.convert('RGB')))); ms=(time.perf_counter()-t)*1000
 if len(result.pose_landmarks)!=1:return {},ms
 p={i:np.array([x+q.x*w,y+q.y*h]) for i,q in enumerate(result.pose_landmarks[0]) if i in MAP.values() and min(q.visibility or 0,q.presence or 0)>=TH and 0<=q.x<=1 and 0<=q.y<=1}
 return p,ms
def new():return {'frames':0,'locks':0,'matched':0,'gt':0,'pred':0,'p10':0,'p20':0,'angles':{},'latency':[]}
def add(s,g,p,scale,ms):
 s['frames']+=1;s['latency'].append(ms);s['locks']+=bool(p)
 shared=[i for i in [11,12,23,24] if i in g and i in p]
 identity=len(shared)>=2 and np.mean([np.linalg.norm(g[i]-p[i])/scale for i in shared])<=.3;s['matched']+=bool(identity)
 for i,a in g.items():
  s['gt']+=1
  if i not in p:continue
  s['pred']+=1;e=np.linalg.norm(a-p[i])/scale;s['p10']+=bool(e<=.1);s['p20']+=bool(e<=.2)
 a,b=angles(g),angles(p)
 for k,v in a.items():
  entry=s['angles'].setdefault(k,{'eligible':0,'matched_errors':[]});entry['eligible']+=1
  if identity and k in b:entry['matched_errors'].append(abs(v-b[k]))
def summary(s):
 return dict(frames=s['frames'],locks=s['locks'],matched=s['matched'],visibleGT=s['gt'],pred=s['pred'],pck10=s['p10']/s['gt'],pck20=s['p20']/s['gt'],latencyMs=stats(s['latency']),angles={k:{'eligible':v['eligible'],'mae':stats(v['matched_errors'])} for k,v in s['angles'].items()})
results={}
with zipfile.ZipFile(root/'images.zip') as z:
 for model_name in sys.argv[2:] or ['full','heavy']:
  opts=vision.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(root/(model_name+'.task'))),running_mode=vision.RunningMode.IMAGE,num_poses=1,min_pose_detection_confidence=.35,min_pose_presence_confidence=.35)
  single,dual=new(),new()
  with vision.PoseLandmarker.create_from_options(opts) as model:
   for vid,splits in VAL.items():
    for split in splits:
     for fid,entry in labels[vid][str(split)].items():
      im=Image.open(io.BytesIO(z.read(f'Images_webp/{vid}/{split}/{fid}.webp'))).convert('RGB');w,h=im.size
      full={j:np.array([entry['annotation'][i][0]*w,entry['annotation'][i][1]*h]) for i,j in MAP.items()}
      gt={j:full[j] for i,j in MAP.items() if entry['annotation'][i][2]==1}
      if not gt:continue
      lo,hi,sc=bbox(full); _,_,scale=bbox(gt)
      if scale<=0:continue
      c=(lo+hi)/2
      p,t=detect(model,im,c,max(.15*h,min(h,1.6*sc)))
      q,u=detect(model,im,c,max(.15*h,min(h,2.0*sc)))
      agree={i:(a+q[i])/2 for i,a in p.items() if i in q and np.linalg.norm(a-q[i])/max(sc,1)<=.075}
      add(single,gt,p,scale,t);add(dual,gt,agree,scale,t+u)
      if single['frames']%40==0:print(model_name,single['frames'],file=sys.stderr)
  results[model_name]={'single':summary(single),'dual':summary(dual),'sha256':hashlib.sha256((root/(model_name+'.task')).read_bytes()).hexdigest()}
  print(model_name,results[model_name]['single']['pck10'],results[model_name]['dual']['pck10'],file=sys.stderr)
print(json.dumps({'method':'EPFL official validation frames, GT-informed crop 1.6 and 2.0 body extents, same annotation mapping, missing points count as PCK misses, confidence min(presence,visibility) >= .53; dual rejects cross-crop disagreement > .075 extent; 2D image angles conditional on target match; CPU Python runtime not browser and not end-to-end tracking; oracle localization only','results':results},indent=2))
