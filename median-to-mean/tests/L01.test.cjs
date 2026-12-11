const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
for(const [scenario,fields] of Object.entries({C1:['a','q1','m','q3','b'],C2:['a','m','b'],C3:['q1','m','q3']})) {
  for(const field of fields) for(const value of ['', 'Infinity', '9oops']) test(`${scenario} refuses ${field}=${value}`,async()=>{
    const p=page(); p.set({scenario,[field]:value});
    assert.equal(p.ctx.__almLastM2M().refused,true);
    assert.equal(p.ctx.__almLastM2M().estimates.length,0);
    assert.equal(p.document.getElementById('results-body').children.length,0);
    assert.equal(p.document.getElementById('plot').children.length,0);
    assert.match(p.document.getElementById('warn-slot').innerHTML,/must be a number.*No estimate is shown/);
    await assert.rejects(()=>p.ctx.M2MWorkflow.bundle(),/valid inputs/);
    p.set({[field]:{a:2.1,q1:3.5,m:4.8,q3:6.1,b:9.9}[field]});
    assert.equal(p.ctx.__almLastM2M().refused,undefined);
  });
}
test('unused quantiles do not prevent estimation',()=>{
  for(const fields of [{scenario:'C2',q1:'',q3:''},{scenario:'C3',a:'',b:''}]) {
    const p=page();p.set(fields);assert.equal(p.ctx.__almLastM2M().refused,undefined);
  }
});
