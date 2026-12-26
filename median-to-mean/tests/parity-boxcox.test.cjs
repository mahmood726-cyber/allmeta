"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {page}=require('./page-harness.cjs');
const fixtures=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/boxcox-oracle.json'),'utf8'));
function engine(){return require('../parity-b1.js').create(page().ctx);}
for(const c of fixtures) test('Box-Cox mean and SD: '+c.id,()=>{
 const api=engine();
 if(c.result.error){assert.throws(()=>api.boxCox(c.input), /row 1.*(n|q1|quantile)/i);return;}
 const actual=api.boxCox(c.input);
 for(const key of ['est.mean','est.sd']) {
  const want=c.result[key]; assert.ok(Number.isFinite(actual[key]), key+' finite');
  const relative=Math.abs(actual[key]-want)/Math.max(Math.abs(want),1e-12);
  assert.ok(relative<=1e-4,`${c.id} ${key}: ${actual[key]} vs ${want}; relative ${relative}`);
 }
});

test('opt-in UI leaves the original output intact, reports current inputs, clears stale results, and uses text nodes',()=>{
 const p=page(),before=p.snapshot();
 const module=require('../parity-b1.js');
 module.wire(p.document,module.create(p.ctx));
 assert.deepEqual(p.snapshot(),before);
 const panel=p.document.getElementById('bc-panel');
 assert.equal(panel.hidden,true);
 p.document.getElementById('bc-open').listeners.click();
 assert.equal(panel.hidden,false);
 p.document.getElementById('bc-run').listeners.click();
 const out=p.document.getElementById('bc-output');
 assert.match(out.textContent,/Estimated mean/);
 assert.deepEqual(p.snapshot(),before);
 p.document.getElementById('q1').value='<img src=x onerror=alert(1)>';
 p.document.getElementById('q1').listeners.input();
 assert.equal(p.document.getElementById('bc-download').disabled,true);
 p.document.getElementById('bc-run').listeners.click();
 assert.match(out.textContent,/row 1.*q1.val/i);
 assert.ok(out.textContent.includes('<img src=x onerror=alert(1)>'));
 assert.equal(out.innerHTML,'');
});
