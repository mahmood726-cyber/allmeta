const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('JSON includes analysed inputs, unrounded result and honest model/build scope',()=>{
 const h=load(); assert.equal(typeof h.c.BayesUI.analysisExport,'function');
 const result=h.c.__almRCheckInputs(); const out=h.c.BayesUI.analysisExport(h.api.readState(),result,null);
 assert.equal(out.analysis.page.mu,result.page.mu); assert.equal(out.analysis.studies.length,6);
 assert.match(out.model,/conditional/); assert.equal(out.producedBy,null); assert.match(h.html, /window.AlmBuildInfo/);
 assert.equal(h.c.BayesUI.analysisExport({},null,null).analysis,null);
 assert.match(h.html,/BayesUI.analysisExport\(state, _rcheck/);
});
