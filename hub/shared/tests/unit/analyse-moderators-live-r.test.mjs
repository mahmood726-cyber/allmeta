import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),A=require('../../../../shared/analyse-my-data.js');
const r=process.env.RSCRIPT || 'Rscript',available=spawnSync(r,['--version'],{encoding:'utf8'});
const ref=JSON.parse(readFileSync(new URL('./analyse-moderators-r-validation.json',import.meta.url)));
test('live metafor regenerates frozen moderator references',{skip:available.error?'Rscript unavailable':false},()=>{
  const dir=mkdtempSync(join(tmpdir(),'analyse-moderator-'));
  try {
    const out=join(dir,'reference.json'),run=spawnSync(r,['--vanilla',fileURLToPath(new URL('./analyse-moderators-r-validation.R',import.meta.url)),out],{encoding:'utf8',timeout:120000});
    assert.equal(run.status,0,run.stderr);
    const got=JSON.parse(readFileSync(out));
    function compare(a,b,p='') {if(typeof b==='number') assert.ok(Math.abs(a-b)<=1e-6,`${p}: ${a} vs ${b}`);else if(Array.isArray(b)) {assert.equal(a.length,b.length);b.forEach((x,i)=>compare(a[i],x,p+'.'+i));} else if(b && typeof b==='object') for(const k of Object.keys(b)) compare(a[k],b[k],p+'.'+k);else assert.equal(a,b,p);}
    compare(got.cases,ref.cases);compare(got.bcgRows,ref.bcgRows);compare(got.largeTrend,ref.largeTrend);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
for(const c of ref.cases) test(`live R download and rCheckScript retain MATCH 5/5: ${c.id}`,{skip:available.error?'Rscript unavailable':false},()=>{
  const dir=mkdtempSync(join(tmpdir(),'analyse-moderator-'));
  try {
    const text='study,yi,sei,moderator,category\n'+c.yi.map((y,i)=>`S${i},${y},${Math.sqrt(c.vi[i])},${c.x[i]??''},${c.group[i]??''}`).join('\n');
    const t=A.parseTable(text),d=A.detect(t),f=A.toEffects(t,d),a=A.analyse(f);
    const path=join(dir,'check.R');writeFileSync(path,A.rCheckScript(t,d,f,a));
    const run=spawnSync(r,['--vanilla',path],{encoding:'utf8',timeout:120000});
    assert.equal(run.status,0,run.stderr);assert.match(run.stdout,/MATCH 5\/5\s*$/);
    assert.match(run.stdout,/Exploratory moderator:/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
