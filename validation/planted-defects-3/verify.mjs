// Direct original-source verification: one fresh process at a time, without preload.
import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url)),here=new URL('./',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('mutants.json',here),'utf8'));
const patterns=Object.assign({},...Object.values(manifest.pages).map(p=>p.testNamePatterns||{}));
const unit='hub/shared/tests/unit/';
const tests=[...new Set(Object.values(manifest.pages).flatMap(p=>p.tests).concat(
  readdirSync(new URL('../../'+unit,import.meta.url)).filter(p=>p.startsWith('planted-defects-3-')&&p.endsWith('.test.mjs')).map(t=>unit+t)))].sort();
const hash=s=>createHash('sha256').update(s).digest('hex');
const canonical=s=>s.replace(/\r\n?/g,'\n');
const sourceHashes=()=>Object.fromEntries(Object.values(manifest.pages).flatMap(p=>
  [[p.file,p.sourceSha256],...Object.entries(p.extraSourceSha256||{})].map(([file,digest])=>{
    const h=hash(canonical(readFileSync(new URL('../../'+file,import.meta.url),'utf8')));
    assert.equal(h,digest,`Unchanged engine: ${file}`);return[file,h];
  })));
const before=sourceHashes(),runs=[];let tap='';
function git(...args){const r=spawnSync('git',args,{cwd:root,encoding:'utf8'});assert.equal(r.status,0,args.join(' '));return r.stdout.trim();}
assert.equal(git('rev-parse','HEAD'),manifest.commit,'Checkout changed');
assert.equal(git('diff','--name-only','HEAD'),'','Only new files are authorized in this campaign');
for(const t of tests){
  assert.ok(existsSync(new URL('../../'+t,import.meta.url)),t);
  const args=['--test','--test-reporter=tap','--test-concurrency=1',...(patterns[t]?['--test-name-pattern',patterns[t]]:[]),t];
  console.log('Direct verification: '+t);
  const timeout=t.endsWith('/tsa-r-validation.test.mjs')?600000:120000;
  const r=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',timeout,maxBuffer:16*1024*1024});
  const out=(r.stdout||'')+(r.stderr||'');tap+=`\n# FILE ${t}\n`+out;
  writeFileSync(new URL('results/final-tests.tap',here),tap);
  assert.ifError(r.error);assert.equal(r.signal,null);assert.equal(r.status,0,t);
  const count=k=>{const m=[...r.stdout.matchAll(new RegExp(`^# ${k} (\\d+)$`,'gm'))];assert.equal(m.length,1,k);return Number(m[0][1]);};
  const counts=Object.fromEntries(['tests','pass','fail','cancelled','skipped','todo'].map(k=>[k,count(k)]));
  assert.equal(counts.tests,counts.pass);assert.ok(counts.tests>0);
  for(const k of ['fail','cancelled','skipped','todo'])assert.equal(counts[k],0,`${t}/${k}`);
  runs.push({file:t,command:['node',...args],...counts,tapSha256:hash(out),testSha256:hash(canonical(readFileSync(new URL('../../'+t,import.meta.url),'utf8')))});
}
assert.deepEqual(sourceHashes(),before);
assert.equal(git('diff','--name-only','HEAD'),'','Tracked files changed during verification');
const result={node:process.version,commit:git('rev-parse','HEAD'),trackedChanges:[],files:tests.length,
  ...Object.fromEntries(['tests','pass','fail','skipped'].map(k=>[k,runs.reduce((n,r)=>n+r[k],0)])),
  sourceSha256:before,tapSha256:hash(tap),runs};
writeFileSync(new URL('results/final-verification.json',here),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({files:result.files,tests:result.tests,pass:result.pass,fail:result.fail,skipped:result.skipped}));
