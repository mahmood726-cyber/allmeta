const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('F16 distinguishes local analysis from runtime provisioning',()=>{
 const h=fs.readFileSync('transportability/index.html','utf8');
 assert.match(h,/offline availability depends on deployment and browser storage/);
 assert.match(h,/package archives are SHA-256 checked/);
 assert.doesNotMatch(h,/then it is cached|Free, offline, in-browser/);
});
