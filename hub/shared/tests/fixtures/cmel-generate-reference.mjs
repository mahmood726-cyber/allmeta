// Offline regeneration from a supplied pristine-main engine and R 4.6.0 binary:
// node cmel-generate-reference.mjs <main/shared/rate-glmm.js> <Rscript>
// Constructed regression data only. No network, packages or optimiser in R.
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cases,sweep,run} from './cmel-likelihood-cases.mjs';

const [engine,rscript]=process.argv.slice(2);
if (!engine || !rscript) throw Error('Supply pristine-main engine and Rscript paths');
const require=createRequire(import.meta.url), G=require(resolve(engine));
const here=dirname(fileURLToPath(import.meta.url)), rows=[], inputs=[];
for(const [name,d] of Object.entries(cases)) {
  const f=run(G,d);
  if(f.error) throw Error(`${name}: baseline unexpectedly refused: ${f.error}`);
  inputs.push({name,d,theta:f.estimate,tau2:f.tau2,claimed:f.logLik});
}
for(const {kind,index,d} of sweep()) {
  const f=run(G,d);
  rows.push({kind,index,...(f.error?{error:f.error}:Object.fromEntries(['estimate','se','tau2','logLik'].map(k=>[k,f[k]])))});
  if(!f.error) inputs.push({name:`${kind}/${index}`,d,theta:f.estimate,tau2:f.tau2,claimed:f.logLik});
}
const temp=mkdtempSync(join(tmpdir(),'cmel-reference-'));
try {
  const input=join(temp,'inputs.json'), output=join(temp,'R.json');
  writeFileSync(input,JSON.stringify(inputs));
  const result=spawnSync(rscript,[join(here,'cmel-likelihood-reference.R'),input,output],{encoding:'utf8'});
  if(result.status!==0) throw Error(result.stderr || result.error || 'R oracle failed');
  const ref=JSON.parse(readFileSync(output,'utf8')), oracle=new Map(ref.results.map(r=>[r.name,r.logLik]));
  for(const row of rows) if(!row.error) row.accurateLogLik=oracle.get(`${row.kind}/${row.index}`);
  const named=inputs.filter(v=>!v.name.includes('/')).map(v=>({...v,logLik:oracle.get(v.name)}));
  const write=(name,value)=>writeFileSync(join(here,name),JSON.stringify(value,null,2)+'\n');
  write('cmel-main-sweep.json',{source:'pristine main engine',engineSHA256:createHash('sha256').update(readFileSync(engine)).digest('hex'),seed:6,oracle:'R 4.6.0 integrate(), cmel-likelihood-reference.R',rows});
  write('cmel-likelihood-reference.json',{R:ref.R,cases:named});
  console.log(`Generated ${rows.length} baseline rows; ${inputs.length} independent R evaluations`);
} finally {
  for (const name of ['inputs.json','R.json']) rmSync(join(temp,name),{force:true});
  rmdirSync(temp);
}
