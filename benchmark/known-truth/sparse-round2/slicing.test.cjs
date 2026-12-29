// Artificial merge contracts only; native-R byte-identity evidence is separate.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { run, cli, selection, idsFor, orderedKeys, checkOrder } = require('./r-run-round2.cjs');
const { sha, write, read } = require('./run-round2.cjs');
test('slice CLI is strict and preserves unsliced arguments', () => {
  assert.deepEqual(cli(['--input','x','--slice','0/3']), { input:'x', slice:'0/3' });
  assert.equal(selection(cli(['--input','x'])), null);
  for (const slice of ['1/1','-1/2','0/0','0/2x','01/2','0/1.5']) assert.throws(()=>selection({slice}));
  assert.throws(()=>selection({slice:'0/2',merge:'2'}));
  assert.throws(()=>cli(['--slice','0/2','--slice','1/2']));
  assert.throws(()=>cli(['--merge']));
});
test('whole settings follow conditions position; empty slices and R numeric order', () => {
  const m={conditions:[{id:20},{id:3},{id:10}],reps:[501,2,1]};
  assert.deepEqual(idsFor(m,0,2),[20,10]); assert.deepEqual(idsFor(m,3,4),[]);
  const keys=orderedKeys(m,300,[20,3,10]);
  assert.equal(keys[0],'3/1/rma_default'); assert.equal(keys[18],'3/2/rma_default');
  checkOrder([],[]);assert.throws(()=>checkOrder([{id:3,rep:1,arm:'rma_mh'}],keys),/order/);
});
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'round2-merge-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const csv='id,rep,study,e1,n1,e0,n0\n', datasets=[];
  const m={mode:'smoke',seedBase:20260101,conditions:[{id:20},{id:3}],reps:[1,501],csvHash:sha(csv),datasetsHash:sha(JSON.stringify(datasets))};
  write(path.join(dir,'manifest.json'),m);write(path.join(dir,'datasets.json'),datasets);fs.writeFileSync(path.join(dir,'datasets.csv'),csv);
  for(let k=0;k<3;k++) {
    const ids=idsFor(m,k,3),records=orderedKeys(m,1000,ids).map(key=>{
      const [id,rep,arm]=key.split('/');return {id:Number(id),rep:Number(rep),arm,ok:false,reason:'artificial_contract_fixture'};
    });
    write(path.join(dir,`r-raw.slice-${k}-of-3.json`),{manifestHash:sha(JSON.stringify(m)),csvHash:m.csvHash,rReps:1000,
      slice:{k,n:3,ids},versions:{R:'contract',meta:'contract',metafor:'contract'},startup:'contract\n',records});
  }
  return dir;
}
function mutate(dir,fn) {
  const file=path.join(dir,'r-raw.slice-1-of-3.json'),data=read(file);fn(data);fs.writeFileSync(file,JSON.stringify(data));
}
test('merge reconstructs exact repetition/id/arm order with an empty slice; refuses overwrite', t=>{
  const dir=fixture(t);run({input:dir,merge:'3'});const r=read(path.join(dir,'r-results.json'));
  assert.equal(r.records.length,24);assert.equal(r.records[0].id,3);assert.equal(r.records[12].rep,501);
  assert.equal(r.startup,'contract\n');assert.throws(()=>run({input:dir,merge:'3'}),/already exists/);
});
for(const [name,change,pattern] of [
  ['missing slice',d=>fs.unlinkSync(path.join(d,'r-raw.slice-1-of-3.json')),/Missing/],
  ['duplicate slice file',d=>fs.copyFileSync(path.join(d,'r-raw.slice-1-of-3.json'),path.join(d,'r-raw.slice-1-of-3.copy.json')),/duplicate/],
  ['duplicate slice identity',d=>mutate(d,x=>x.slice.k=0),/identity/],
  ['manifest hash',d=>mutate(d,x=>x.manifestHash='wrong'),/hash/],
  ['CSV hash',d=>mutate(d,x=>x.csvHash='wrong'),/hash/],
  ['versions',d=>mutate(d,x=>x.versions.meta='wrong'),/versions/],
  ['startup',d=>mutate(d,x=>x.startup='wrong'),/startup/],
  ['repetition limit',d=>mutate(d,x=>x.rReps=300),/repetition/],
  ['wrong record order',d=>mutate(d,x=>x.records.reverse()),/order/],
  ['duplicate record',d=>mutate(d,x=>x.records[1]=x.records[0]),/duplicate/],
  ['missing record',d=>mutate(d,x=>x.records.pop()),/Missing/],
]) test('rejects '+name+' before writing merged outputs',t=>{
  const dir=fixture(t);change(dir);assert.throws(()=>run({input:dir,merge:'3'}),pattern);
  assert.equal(fs.existsSync(path.join(dir,'r-raw.json')),false);assert.equal(fs.existsSync(path.join(dir,'r-results.json')),false);
});
