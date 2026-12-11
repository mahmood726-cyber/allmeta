const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
test('method description states fixed weights, independent measurements and shared ties',()=>{
 const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const e=fs.readFileSync(path.join(__dirname,'../../shared/benefit-risk-v1.js'),'utf8');
 assert.doesNotMatch(h,/defensible ranking|Standard ISPOR \/ Tervonen-SMAA framework/);
 assert.match(h,/fixed-weight MCDA/);assert.match(h,/independently/);assert.match(h,/ties share/);
 assert.doesNotMatch(e,/No mainstream SR tool/);
});
