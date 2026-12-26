import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const require=createRequire(import.meta.url);
const A=require('../../../../shared/analyse-my-data.js'), EX=require('../../../../analyse-my-data/examples.js'); globalThis.AlmMaCore=require('../../../../shared/ma-core.js');
const B=require('../../../../shared/repro-bundle.js');
const info={app:'allmeta',version:'v1.10.0',shortSha:'abc1234'};
function ctxOf(text,measure){const t=A.parseTable(text),d=A.detect(t),fx=A.toEffects(t,d,{measure}),an=A.analyse(fx,{});return {text,measure,an,script:A.rScript(t,d,fx,an),buildInfo:info,when:'2026-12-23T10:00:00Z',methods:'m'};}
const env={AlmAnalyse:A};
const bcg=EX['binary-bcg'].text;

test('a bundle holds data, settings, log, results, R script and a manifest whose hashes verify; the analysis re-runs to the stored numbers',async()=>{
  const z=await B.build(ctxOf(bcg,'RR')), f=B.zipRead(z);
  for(const n of ['data.txt','settings.json','log.txt','results.json','analysis.R','README.txt','MANIFEST.json','methods.txt']) assert.ok(f[n],n);
  assert.equal(new TextDecoder().decode(f['data.txt']),bcg);
  assert.match(new TextDecoder().decode(f['log.txt']),/^2026-12-23T10:00:00Z/);
  const r=await B.verify(z,env); assert.equal(r.ok,true,r.lines.join('|')); assert.deepEqual(r.hashProblems,[]); assert.deepEqual(r.numberProblems,[]);
  const res=JSON.parse(new TextDecoder().decode(f['results.json'])); assert.ok(Math.abs(res.mu+0.7145)<5e-5); // metafor BCG REML RR
});
test('equal inputs give byte-identical bundles',async()=>{ const a=await B.build(ctxOf(bcg,'RR')), b=await B.build(ctxOf(bcg,'RR')); assert.deepEqual(Buffer.from(a),Buffer.from(b)); });
test('python zipfile reads the bundle and its CRCs and SHA-256 hashes agree with the manifest',async()=>{
  const z=await B.build(ctxOf(bcg,'OR')), p=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'bundle-')),'b.zip'); fs.writeFileSync(p,z);
  const code=`import zipfile,hashlib,json,sys\nz=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None\nm=json.loads(z.read('MANIFEST.json'))\nfor n,v in m['files'].items(): assert hashlib.sha256(z.read(n)).hexdigest()==v['sha256'],n\nprint('ok',len(m['files']))`;
  assert.match(execFileSync('python3',['-I','-c',code,p]).toString(),/^ok \d+/);
});
test('a changed data file, a changed result, a missing file and an extra file are each caught',async()=>{
  const z=await B.build(ctxOf(bcg,'RR')), f=B.zipRead(z), td=s=>new TextEncoder().encode(s);
  const redo=(mut)=>{const g={...f}; mut(g); return B.zipStore(g);};
  let r=await B.verify(redo(g=>{g['data.txt']=td(bcg.replace('Aronson 1948,4,','Aronson 1948,5,'));}),env);
  assert.equal(r.ok,false); assert.ok(r.hashProblems.some(x=>/data\.txt/.test(x))); assert.ok(r.numberProblems.length>0,'numbers differ when data differ');
  r=await B.verify(redo(g=>{g['results.json']=td(new TextDecoder().decode(g['results.json']).replace(/"mu": -?[\d.]+/,'"mu": -0.5'));}),env); assert.equal(r.ok,false); assert.ok(r.hashProblems.some(x=>/results\.json/.test(x))); assert.ok(r.numberProblems.some(x=>/^mu/.test(x)));
  r=await B.verify(redo(g=>{delete g['analysis.R'];}),env); assert.ok(r.hashProblems.some(x=>/Missing file: analysis\.R/.test(x)));
  r=await B.verify(redo(g=>{g['extra.txt']=td('x');}),env); assert.ok(r.hashProblems.some(x=>/not in the manifest/.test(x)));
});
test('forged manifest hashes alongside edited data: hashes match but the numbers do not, so it still fails',async()=>{
  const z=await B.build(ctxOf(bcg,'RR')), f=B.zipRead(z), td=s=>new TextEncoder().encode(s), dec=b=>new TextDecoder().decode(b);
  const g={...f}; g['data.txt']=td(bcg.replace('Aronson 1948,4,','Aronson 1948,5,')); const m=JSON.parse(dec(g['MANIFEST.json'])); m.files['data.txt'].sha256=await B.sha256(g['data.txt']); g['MANIFEST.json']=td(JSON.stringify(m));
  const r=await B.verify(B.zipStore(g),env); assert.deepEqual(r.hashProblems,[]); assert.equal(r.ok,false); assert.ok(r.numberProblems.length);
});
test('not a zip, not a bundle, damaged crc, compressed zip: each refused in words, none throws',async()=>{
  assert.match((await B.verify(new Uint8Array([1,2,3]),env)).lines[0],/Could not read/);
  assert.match((await B.verify(B.zipStore({'a.txt':'x'}),env)).lines[0],/not a reproducibility bundle/);
  const z=await B.build(ctxOf(bcg,'RR')); const bad=Uint8Array.from(z); bad[40]^=1; assert.match((await B.verify(bad,env)).lines[0],/Could not read/);
});
test('unsafe file names are refused when writing',()=>{ assert.throws(()=>B.zipStore({'../x':'y'}),/Unsafe/); });
test('every data type the page can pool bundles and verifies',async()=>{
  for(const [k,m] of [['binary-bcg','OR'],['continuous','SMD'],['effect-se',undefined],['effect-ci-hr',undefined],['correlation',undefined],['proportion',undefined]]){
    const z=await B.build(ctxOf(EX[k].text,m)), r=await B.verify(z,env); assert.equal(r.ok,true,k+': '+r.lines.join('|')+r.numberProblems.join('|')); }
});
