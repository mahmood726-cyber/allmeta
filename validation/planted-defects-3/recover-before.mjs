// Recover ONLY complete pre-checkpoint before-phase evidence from this campaign's scratch TAP.
// Originals/tests must still equal the pinned source and committed HEAD; incomplete runs are discarded.
// Usage: node validation/planted-defects-3/recover-before.mjs tsa tsa-before-5484
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const [id,runName]=process.argv.slice(2), root=fileURLToPath(new URL('../../',import.meta.url));
assert.match(runName,new RegExp(`^${id}-before-\\d+$`));
const manifest=JSON.parse(readFileSync(new URL('mutants.json',import.meta.url),'utf8'));
const spec=manifest.pages[id];assert.ok(spec);
const scratch=path.join(root,'.codex-scratch/fxD3/runs'),runDir=path.join(scratch,runName);
const hash=s=>createHash('sha256').update(s).digest('hex'),canonical=s=>s.replace(/\r\n?/g,'\n');
assert.equal(hash(canonical(readFileSync(path.join(root,spec.file),'utf8'))),spec.sourceSha256);
const testHashes=Object.fromEntries(spec.tests.map(t=>[t,hash(canonical(readFileSync(path.join(root,t),'utf8')))]));
// This recovery applies only to unedited committed originals, never new untracked test bytes.
for(const f of [spec.file,...spec.tests]){
  const r=spawnSync('git',['show','HEAD:'+f],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
  assert.equal(r.status,0,f);
  assert.equal(hash(canonical(r.stdout)),hash(canonical(readFileSync(path.join(root,f),'utf8'))),`Original changed: ${f}`);
}
function one(label){
  const tap=path.join(runDir,label+'.tap'),trace=path.join(runDir,label+'.trace');
  if(!existsSync(tap)||!existsSync(trace))return null;
  const text=readFileSync(tap,'utf8'),counts={};
  for(const key of ['tests','pass','fail','cancelled','skipped','todo']){
    const matches=[...text.matchAll(new RegExp(`^# ${key} (\\d+)$`,'gm'))];
    if(matches.length!==1)return null;counts[key]=Number(matches[0][1]);
  }
  if(!counts.tests||counts.cancelled||counts.skipped||counts.todo||counts.tests!==counts.pass+counts.fail)return null;
  assert.match(text,/^1\.\.\d+$/m);assert.ok(readFileSync(trace,'utf8').trim());
  const failures=[...text.matchAll(/^not ok .*$/gm)].map(m=>m[0]);
  assert.equal(failures.length>0,counts.fail>0);
  return {killed:counts.fail>0,failures,tests:counts.tests,skipped:counts.skipped,tapSha256:hash(text)};
}
function run(label){
  const files=[];
  for(let i=0;i<spec.tests.length;i++){
    const r=one(`${label}-file${i+1}`);if(!r)return null;
    files.push({file:spec.tests[i],...r});
    if(r.killed)return {killed:true,failures:r.failures,files};
  }
  return {killed:false,failures:[],tests:files.reduce((s,r)=>s+r.tests,0),skipped:0,files};
}
const baseline=run('baseline');assert.ok(baseline);assert.equal(baseline.killed,false);
const records=[];
for(const m of spec.mutants){const r=run(m.id);if(!r)break;records.push({...m,...r,proof:null});}
const scopeHash=hash(JSON.stringify({source:spec.sourceSha256,tests:Object.entries(testHashes).sort(),
  mutants:spec.mutants.map(({id,line,context,from,to})=>({id,line,context,from,to}))}));
const dest=path.join(scratch,`${id}-before-checkpoint.json`);assert.ok(!existsSync(dest),'Never overwrite a checkpoint');
writeFileSync(dest,JSON.stringify({scopeHash,baseline,addedBaseline:null,records,
  recovery:{runDirectory:'.codex-scratch/fxD3/runs/'+runName,commit:manifest.commit,testHashes,
    note:'Only complete traced TAP recovered; current originals/tests verified byte-equivalent after LF normalization to HEAD. Incomplete mutant excluded.'}},null,2)+'\n');
console.log(JSON.stringify({recoveredBaselineTests:baseline.tests,recoveredMutants:records.length,nextMutant:spec.mutants[records.length]?.id}));
