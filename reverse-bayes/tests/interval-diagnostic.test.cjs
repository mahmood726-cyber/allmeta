const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('interval diagnostic names asymmetric inputs on the analysis scale',()=>{
 const {context,nodes}=page(),api=context.RevBayesIO;
 assert.equal(api.intervalWarning({scale:'diff',est:2,lo:1,hi:3}),'');
 assert.equal(api.intervalWarning({scale:'ratio',est:2,lo:1,hi:4}),'');
 assert.match(api.intervalWarning({scale:'diff',est:1.2,lo:1,hi:3}),/Estimate.*not centred.*normal/);
 nodes.scale.value='diff';nodes.est.value='1.2';nodes.lo.value='1';nodes.hi.value='3';nodes.run.click();
 assert.match(nodes['interval-warning'].textContent,/not centred/);
 assert.ok(context._almLastRevBayes,'warning must not change calculations or refuse an input');
 nodes.est.value='2';nodes.run.click();assert.equal(nodes['interval-warning'].textContent,'');
 nodes.est.value='bad';nodes.run.click();assert.equal(nodes['interval-warning'].textContent,'');
});
