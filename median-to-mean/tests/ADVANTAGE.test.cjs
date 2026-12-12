const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const {createHash}=require('node:crypto');
test('exported tie diagnostic is bound to raw inputs, formulas and the result checksum',async()=>{
 const p=page();p.set({q1:'4.8'});
 const b=await p.ctx.M2MWorkflow.bundle();
 assert.match(b.payload.diagnostics.warning,/Equal quantiles.*rounding/);
 assert.equal(b.payload.enteredInputs.q1,'4.8');
 assert.equal(b.payload.formulas.length,b.payload.results.estimates.length);
 assert.equal(b.checksum,createHash('sha256').update(JSON.stringify(b.payload)).digest('hex'));
 const edited=JSON.parse(JSON.stringify(b.payload));delete edited.diagnostics;
 assert.notEqual(b.checksum,createHash('sha256').update(JSON.stringify(edited)).digest('hex'));
});
