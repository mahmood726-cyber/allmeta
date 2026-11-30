const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {page}=require('./page-harness.cjs');
test('small sample advice does not assert unvalidated thresholds or superiority',()=>{
 const p=page(); p.set({n:4});
 const warning=p.document.getElementById('warn-slot').innerHTML;
 assert.doesNotMatch(warning,/~15|n=25|known to be unreliable/);
 assert.match(warning,/does not establish.*accuracy/i);
 const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
 assert.doesNotMatch(html,/strictly improve|Use Luo-for-mean and Shi-for-SD as the modern default/);
});
