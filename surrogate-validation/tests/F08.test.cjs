const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js'); const {read,example}=require('./helpers.cjs');
test('F08: labels distinguish the implemented moment correction from named models',()=>{
 const h=read('surrogate-validation/index.html'); assert.match(h,/moment-corrected R²/);
 assert.doesNotMatch(h,/Adjusted R² \(Daniels-Hughes|estimation-error-adjusted R²<\/strong> \(Daniels-Hughes/);
 assert.match(h,/does not fit the Daniels-Hughes/);
 assert.match(h,/Fitted null crossing/);
});
