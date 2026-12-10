const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L17 export retains refusal, raw records, omissions, prose and build provenance',()=>{
 const {w,d}=page(); const raw='Refused study,1,1,2,1,2\nAnother,2,1,3,1,2\nMissing,,,,,';
 w.AlmMvPage.load(raw,'cov','A','B'); const x=w.AlmMvPlusUI.resultsJSON();
 assert.equal(x.analysis.status,'refused'); assert.match(x.analysis.reason,/positive definite/); assert.equal(x.rawInput,raw);
 assert.equal(x.input.omitted[0].label,'Missing'); assert.equal(x.input.omitted[0].line,3); assert.match(x.input.omitted[0].reason,/missing/);
 assert.equal(x.methodsText,d.getElementById('plus-methods').value); assert.equal(x.resultsText,d.getElementById('plus-results').value);
 assert.equal(x.build,null); assert.equal(x.result,null);
 w.AlmBuildInfo={sha:'a'.repeat(40)}; assert.equal(w.AlmMvPlusUI.resultsJSON().build,'a'.repeat(40));
 d.getElementById('plus-from').value='0';d.getElementById('plus-to').value='0';w.AlmMvPlusUI.runSweep();
 const sweep=w.AlmMvPlusUI.resultsJSON().sweep[0]; assert.ok(sweep.optimizer);assert.ok(sweep.diagnostic);
});
