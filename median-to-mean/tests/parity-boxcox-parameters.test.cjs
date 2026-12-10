"use strict";
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {page}=require('./page-harness.cjs');
const fixtures=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/boxcox-oracle.json'),'utf8'));
for(const c of fixtures.filter(c=>!c.result.error)) test('Box-Cox parameters: '+c.id,()=>{
 const api=require('../parity-b1.js').create(page().ctx),actual=api.parameters(c.input);
 for(const key of ['location','scale','shape']) {
  const want=c.result[key],rel=Math.abs(actual[key]-want)/Math.max(1e-12,Math.abs(want));
  assert.ok(Number.isFinite(actual[key])&&rel<=1e-4,`${c.id} ${key}: ${actual[key]} vs ${want}; relative ${rel}`);
 }
});
test('parameter outputs are exposed in the opt-in panel',()=>{
 const p=page(),m=require('../parity-b1.js');m.wire(p.document,m.create(p.ctx));
 p.document.getElementById('bc-run').listeners.click();
 const text=p.document.getElementById('bc-output').textContent;
 for(const label of ['Location','Scale','Lambda'])assert.ok(text.includes(label),label);
});

test('JSON includes all parameters and analysed inputs; programmatic edits prevent stale downloads',async()=>{
 const p=page(),m=require('../parity-b1.js');m.wire(p.document,m.create(p.ctx));
 const old=URL.createObjectURL;let blob;
 URL.createObjectURL=b=>{blob=b;return 'blob:parity-test';};
 try {
  p.document.getElementById('bc-run').listeners.click();
  p.document.getElementById('bc-download').listeners.click();
  const saved=JSON.parse(await blob.text());
  assert.equal(saved.input.n,50);
  assert.deepEqual(Object.keys(saved.result),['est.mean','est.sd','location','scale','shape']);
  assert.match(saved.reference,/avoid.mc=TRUE/);
  blob=null;p.document.getElementById('n').value='51';
  p.document.getElementById('bc-download').listeners.click();
  assert.equal(blob,null);assert.equal(p.document.getElementById('bc-download').disabled,true);
 }finally{URL.createObjectURL=old;}
});
