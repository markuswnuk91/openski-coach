// The frozen v08 asset seed retains the licensed example media and pinned TFJS
// artifacts exactly as shipped. Only those eight named payloads are read.
// The legacy application's executable script is never run by staging.
const status = document.querySelector('#status');
const ids=['extra-samples','precomputed-pose','local-ski','local-model','tf-source','wasm-source','posenet-source'];
try {
  const response=await fetch(new URL('../../assets/runtime-v08.html',import.meta.url));
  if(!response.ok)throw Error('Asset seed: '+response.status);
  const old=new DOMParser().parseFromString(await response.text(),'text/html');
  for(const id of ids){
    const original=old.getElementById(id);
    if(!original)throw Error('Missing asset: '+id);
    const script=document.createElement('script');
    script.id=id;
    if(original.type)script.type=original.type;
    script.textContent=original.textContent;
    document.body.append(script);
  }
  const worker=await fetch(new URL('../tracking/pose-worker.js',import.meta.url));
  if(!worker.ok)throw Error('Worker source: '+worker.status);
  const node=document.createElement('script');node.type='text/plain';node.id='pose-worker-source';
  node.textContent=await worker.text();document.body.append(node);
  // Match the staging entry-point revision to avoid mixing fresh markup with cached app code.
  await import('./app.mjs?v=carving-demo-prepare-20261223');
} catch(error) {
  status.textContent='Staging konnte nicht gestartet werden. '+error.message;
  console.error(error);
}
