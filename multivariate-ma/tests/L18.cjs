const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L18 R output cannot overwrite the page JSON filename',()=>{
 const {w}=page(), script=w.AlmMvPlusUI.rScript();
 assert.match(script,/writeLines\([^\n]+"multivariate-ma-r-results.json"/);
 assert.doesNotMatch(script,/"multivariate-ma-results.json"/);
 assert.match(script,/separate directory for each R run/);
});
