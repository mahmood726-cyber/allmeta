const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('file protocol refuses WebR without starting a runtime download',async()=>{
 const {context,nodes}=page();let calls=0;
 context.location={protocol:'file:'};context.AlmWebR={runR:async()=>{calls++;throw Error('must not start');}};
 await context.RevBayesRCheck.verify();
 assert.equal(calls,0); assert.match(nodes['rcheck-status'].textContent,/file:.*Download R script/);
 assert.ok(context.RevBayesRCheck.buildScript(context._almLastRevBayes));
});
