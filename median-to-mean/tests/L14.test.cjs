const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('generic export preserves raw inputs, diagnostics, formulas and build provenance',()=>{
 const p=page(); p.set({q1:'4.8'});
 const result=p.ctx.M2MWorkflow.exportResult();
 assert.equal(result.enteredInputs.q1,'4.8');
 assert.equal(result.inputs.q1,4.8);
 assert.match(result.diagnostics.warning,/Equal quantiles/);
 assert.equal(result.formulas.length,3);
 assert.ok(result.formulas.every(x=>x.source && x.formula));
 assert.equal(result.build.version,'unknown');
 p.set({n:1});
 assert.equal(p.ctx.M2MWorkflow.exportResult().refused,true);
 assert.match(p.ctx.M2MWorkflow.exportResult().warningHTML,/whole number/);
});
test('dedicated bundle carries input diagnostics and entered values too',async()=>{
 const p=page(); p.set({q1:'4.8'});
 const b=await p.ctx.M2MWorkflow.bundle();
 assert.match(b.payload.diagnostics.warning,/Equal quantiles/);
 assert.equal(b.payload.enteredInputs.q1,'4.8');
});
