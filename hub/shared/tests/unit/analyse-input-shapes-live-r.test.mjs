// Optional live R is deliberately separate from the stored-reference test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const r=process.env.RSCRIPT || 'Rscript', available=spawnSync(r,['--version'],{encoding:'utf8'});
test('local R regenerates stored artificial-input references', {skip:available.error?'Rscript is not installed':false},()=>{
  const dir=mkdtempSync(join(tmpdir(),'analyse-input-shapes-'));
  try {
    const dest=join(dir,'reference.json'), run=spawnSync(r,['--vanilla',fileURLToPath(new URL('./analyse-input-shapes.R',import.meta.url)),dest],{encoding:'utf8',timeout:120000});
    assert.equal(run.status,0,run.error?.message || run.stderr);
    const actual=JSON.parse(readFileSync(dest)),expected=JSON.parse(readFileSync(new URL('./analyse-input-shapes.json',import.meta.url)));
    function compare(a,b,path='') { if(typeof b==='number') assert.ok(Math.abs(a-b)<=1e-6,`${path}: ${a} vs ${b}`); else if(Array.isArray(b)) {assert.equal(a.length,b.length);b.forEach((v,i)=>compare(a[i],v,path+'.'+i));} else if(b && typeof b==='object') for(const k of Object.keys(b)) {if(k!=='reference') compare(a[k],b[k],path+'.'+k);} else assert.equal(a,b,path); }
    compare(actual,expected);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
