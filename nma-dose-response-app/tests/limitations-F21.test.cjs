const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('../ui-policy.js');
test('F21: multi-covariate inputs are refused and heuristic weighting is labelled',()=>{
 const reasons=globalThis.NmaUiPolicy.unavailableControls();
 for(const id of ['covariateColumns','detectCovariatesButton']) assert.match(reasons[id] || '', /single|one numeric/i);
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.ok(!html.includes('Mild (Copas)')); assert.ok(!html.includes('Multiple covariates enable multivariate meta-regression'));
});
