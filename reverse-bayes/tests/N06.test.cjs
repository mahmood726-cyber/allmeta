const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('prior interval convention is explicit beside inputs',()=>{
 const html=page().html.split('aria-label="Results"')[0];
 assert.match(html,/prior interval remains 95% at every/);
 assert.match(html,/posterior interval uses/);
});
