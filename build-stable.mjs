// Build a standalone stable page from the current modular staging UI.
// Pinned third-party runtime/model/media payloads are copied verbatim;
// generated release is independent of future changes to staging/src.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root=dirname(fileURLToPath(import.meta.url));
const read=p=>readFileSync(join(root,p),'utf8');
const version=JSON.parse(read('package.json')).version;
const opts=['src/web/app.mjs','--bundle','--format=iife','--platform=browser','--target=es2022','--charset=utf8','--legal-comments=inline','--log-level=warning'];
const build=process.env.ESBUILD
 ? execFileSync(process.env.ESBUILD,opts,{cwd:root,encoding:'utf8',maxBuffer:10e6})
 : execFileSync('npm',['exec','--yes','--package=esbuild@0.25.12','--','esbuild',...opts],{cwd:root,encoding:'utf8',maxBuffer:10e6});
const seed=read('assets/runtime-v08.html');
const tags=['extra-samples','precomputed-pose','local-ski','local-model','tf-source','wasm-source','posenet-source'].map(id=>{
 const m=seed.match(new RegExp('<script\\b[^>]*\\bid="'+id+'"[^>]*>[\\s\\S]*?<\\/script>','g'));
 if(!m||m.length!==1)throw Error('Missing or duplicated pinned payload: '+id);
 return m[0];
});
// Preserve the offline standalone release when this demo is later promoted.
if(read('staging/index.html').includes('id="carving-demo"')){
 const clip=Buffer.concat(['carving-demo.part-00','carving-demo.part-01'].map(name=>readFileSync(join(root,'staging',name)))).toString('base64');
 tags.push('<script type="text/plain" id="carving-demo-payload">'+clip+'</script>');
 tags.push('<script type="application/json" id="carving-demo-poses">'+read('staging/carving-demo-poses.json').replace(/</g,'\\u003c')+'</script>');
}
const worker=read('src/tracking/pose-worker.js');
if(/<\/script/i.test(worker)||/<\/script/i.test(build))throw Error('Unexpected raw closing script tag in generated code');
let html=read('staging/index.html');
const once=(from,to)=>{
 if(!html.includes(from)||html.indexOf(from)!==html.lastIndexOf(from))throw Error('Expected exactly one staging marker: '+String(from).slice(0,100));
 html=html.replace(from,()=>to);
};
once('<title>OpenSkiCoach · Staging</title>','<title>OpenSkiCoach · Ski-Video-Coach</title>');
once('STAGING · MODULAR','STABLE · '+version);
const banner=html.match(/<p style="padding:12px;[^>]*>🧪 STAGING[\s\S]*?<\/p>/);
if(!banner)throw Error('Missing staging banner');
once(banner[0],'');
once('OpenSkiCoach · Staging (Prototyp)','OpenSkiCoach · Stable '+version+' (Prototyp)');
once('Die Analyse läuft auf deinem Gerät. Staging lädt beim Start seine Modell- und Code-Dateien.','Die Analyse läuft lokal auf deinem Gerät. Die App funktioniert auch offline.');
html=html.replace(/href="\.\.\/(rechtliches\.html|CREDITS\.txt|APACHE-2\.0\.txt)/g,'href="./$1');
once('</p></footer>',' · <a href="./staging/">Staging (Entwicklung)</a></p></footer>');
const loader=html.match(/<script type="module" src="\.\.\/src\/web\/bootstrap\.mjs[^"]*"><\/script>/);
if(!loader)throw Error('Missing modular bootstrap');
once(loader[0],['<!-- Generated stable bundle from staging markup and src/web/app.mjs. -->',
 '<script type="text/plain" id="pose-worker-source">'+worker+'</script>',...tags,'<script>'+build+'</script>'].join('\n'));
if(html.includes('🧪 STAGING')||html.includes('src="../src/')||html.includes('href="../'))throw Error('Unexpected staging-only reference');
writeFileSync(join(root,'index.html'),html);
console.log('Built standalone stable '+version+' ('+Buffer.byteLength(html)+' bytes).');
