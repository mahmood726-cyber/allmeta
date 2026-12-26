const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('R export refuses nonfinite stored results by field instead of making NA',()=>{
 for(const key of ['z','pObs','za']) for(const bad of [NaN,Infinity,-Infinity]){
 const {context}=page(), s=context._almLastRevBayes; s.r[key]=bad;
 assert.throws(()=>context.RevBayesRCheck.buildScript(s),new RegExp(key));
 }
 for(const key of ['priorSD','priorVar','priorSDoverEffect']){
 const {context}=page(), s=context._almLastRevBayes; s.r.sceptical[key]=NaN;
 assert.throws(()=>context.RevBayesRCheck.buildScript(s),new RegExp(key));
 }
});
test('legitimate absent prior stays NA; ratio overflow stays Inf; comparator fails closed',()=>{
 const {context,nodes}=page(); nodes.est.value='1.3';nodes.run.click();
 assert.match(context.RevBayesRCheck.buildScript(context._almLastRevBayes),/tau_s = NA/);
 const s=context._almLastRevBayes; s.r=context.AlmReverseBayes.analyze(1.96000001,1);
 s.scale='ratio'; s.est=Math.exp(1.96000001);s.lo=Math.exp(1.96000001-1.959963984540054);s.hi=Math.exp(1.96000001+1.959963984540054);
 const script=context.RevBayesRCheck.buildScript(s);
 // Test an overflowed exponentiated bound without corrupting its finite log endpoint.
 s.r.sceptical.priorInterval95=[-800,800];
 assert.match(context.RevBayesRCheck.buildScript(s),/prior95_hi = Inf/);
 assert.match(script,/is\.nan\(a\).*is\.nan\(b\)/);
 assert.match(script,/absent_prior/);
 assert.match(script,/is\.infinite/);
});
