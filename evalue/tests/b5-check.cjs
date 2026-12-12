const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./fixtures/b5-oracle.json');
// Coordinator metric: |app-R|/max(1,|R|); iterative IC 1e-4, closed-form Prop 1e-6.
function close(a,b,tol,label) {
 if(typeof b==='number') assert.ok(typeof a==='number' && Math.abs(a-b)/Math.max(1,Math.abs(b))<=tol,`${label}: ${a} vs R ${b}`);
 else if(b==='NaN'||b==='NA') assert.ok(a==null||Number.isNaN(a),label);
 else if(b==='Inf'||b==='-Inf') assert.equal(a,b==='Inf'?Infinity:-Infinity,label);
 else if(Array.isArray(b)) {assert.equal(a.length,b.length,label);b.forEach((v,i)=>close(a[i],v,tol,label+'.'+i));}
 else if(b&&typeof b==='object') for(const k of Object.keys(b)) close(a[k],b[k],tol,label+'.'+k);
 else assert.equal(a,b,label);
}
module.exports=function(group) {
 test(group+' versus EValue 4.1.4',()=>{
  const api=require('../parity-b5.js');
  assert.equal(fixture.version,'4.1.4');
  const cases=fixture.cases.filter(c=>c.group===group);assert.ok(cases.length);
  for(const c of cases) {
   const run=()=>group==='meta-prop'?api.prop(c.input):api.interaction(c.input);
   if(c.expected.error) {assert.throws(run,/row .*=/,c.id);continue;}
   const actual=run();
   if(group==='meta-prop') close(actual.Prop,c.expected[0].Est,1e-6,c.id);
   else {
    // R's `bound` is the absolute solver residual, not the corrected statistic.
    close(actual.evalues,c.expected.evalues,1e-4,c.id);
    if(group==='ic-unknown') close(actual.candidates,c.expected.candidates,1e-4,c.id);
    if(group==='ic-table') close(actual.RDt,c.expected.RDt,1e-4,c.id);
   }
  }
 });
};
