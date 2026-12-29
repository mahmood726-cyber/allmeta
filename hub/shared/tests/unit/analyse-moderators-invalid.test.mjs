import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const A=require('../../../../shared/analyse-my-data.js');
const M=require('../../../../shared/analyse-moderators.js');
const ref=JSON.parse(readFileSync(new URL('./analyse-moderators-invalid-r.json',import.meta.url)));
const csv=x=>'study,yi,sei,moderator,category\n'+ref.yi.map((y,i)=>`S${i},${y},${Math.sqrt(ref.vi[i])},${x[i]},${ref.category[i]}`).join('\n');
function input(x=ref.moderator) {
  const table=A.parseTable(csv(x)),det=A.detect(table),fx=A.toEffects(table,det);
  return {table,det,fx,cell:s=>table.rows[s.row-1][3]};
}

test('mixed numeric moderator remains selectable and fits only valid rows against native R',()=>{
  const {table,det,fx,cell}=input();
  assert.deepEqual(M.extraColumns(table,det).map(c=>[c.name,c.kind]),[['moderator','numeric'],['category','group']]);
  const r=M.metaReg(fx,cell);
  assert.equal(r.ok,true,r.error);
  for(const key of ['k','slope','tau2','QM','R2']) assert.ok(Math.abs(r[key]-ref[key])<=1e-6,`${key}: ${r[key]} vs ${ref[key]}`);
  assert.equal(r.excluded,1);
  assert.deepEqual(r.excludedRows,[{row:4,label:'S3',reason:'non-numeric moderator value'}]);
  assert.deepEqual(r.points.map(p=>p.label),['S0','S1','S2','S4','S5']);
  assert.match(M.rScript(table,det,fx),/x <- c\(1, 2, 3, 5, 6\)/);
});

test('missing and invalid cells are accounted for with original data rows and reasons',()=>{
  const {fx,cell}=input(['1','','3','oops','5','NA']);
  const r=M.metaReg(fx,cell);
  assert.equal(r.ok,true,r.error); assert.equal(r.k,3); assert.equal(r.excluded,3);
  assert.deepEqual(r.excludedRows,[
    {row:2,label:'S1',reason:'missing moderator value'},
    {row:4,label:'S3',reason:'non-numeric moderator value'},
    {row:6,label:'S5',reason:'missing moderator value'}
  ]);
});

for (const k of [0,1,2]) test(`fewer than 3 numeric rows: ${k} remain; candidate and exclusion details survive refusal`,()=>{
  const {table,det,fx,cell}=input(ref.moderator.map((v,i)=>i<k?v:(k?'oops':'')));
  assert.ok(M.extraColumns(table,det).some(c=>c.name==='moderator'&&c.kind==='numeric'));
  const r=M.metaReg(fx,cell);
  assert.equal(r.ok,false); assert.match(r.error,/at least 3/);
  assert.equal(r.k,k); assert.equal(r.excluded,6-k);
  assert.deepEqual(r.excludedRows.map(s=>s.row),Array.from({length:6-k},(_,i)=>i+k+1));
});

test('a category column that holds some numbers is still offered as groups',()=>{
  const kinds=x=>{const {table,det}=input(x);return M.extraColumns(table,det).filter(c=>c.name==='moderator').map(c=>c.kind);};
  assert.deepEqual(kinds(['2','2/3','2/3','2','2/3','2/3']),['group','numeric']);
  assert.deepEqual(kinds(['2','2/3','2','2','2/3','2']),['numeric','group']);
  assert.deepEqual(kinds(['1','2','1','2','1','2']),['numeric']);
  const {table,det,fx,cell}=input(['2','2/3','2/3','2','2/3','2/3']);
  assert.equal(M.subgroups(fx,cell).groups.length,2);
  assert.match(M.rScript(table,det,fx),/group <- c\("2", "2\/3"/);
});
