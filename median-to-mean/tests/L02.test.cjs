const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
for(const scenario of ['C1','C2','C3']) test(`${scenario} refuses unordered quantiles and clears prior output`,()=>{
  const p=page();p.set({scenario,a:9,q1:7,m:5,q3:3,b:1,n:25});
  assert.equal(p.ctx.__almLastM2M().refused,true);
  assert.equal(p.ctx.__almLastM2M().estimates.length,0);
  assert.equal(p.document.getElementById('results-body').children.length,0);
  assert.equal(p.document.getElementById('plot').children.length,0);
  assert.match(p.document.getElementById('warn-slot').innerHTML,/order must satisfy.*No estimate is shown/);
});
test('ordered ties remain estimated with the existing diagnostic',()=>{
  const p=page();p.set({q1:4.8});assert.equal(p.ctx.__almLastM2M().refused,undefined);
  assert.match(p.document.getElementById('input-check').textContent,/Equal quantiles/);
});
