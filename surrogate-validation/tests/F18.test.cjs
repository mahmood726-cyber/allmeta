const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js'); const {rverify,example,read}=require('./helpers.cjs');
test('F18: local-file WebR has an explicit download fallback and dependencies are disclosed',()=>{
 const api=rverify(null,null); assert.match(api.webRUnavailable('file:'),/Download R script/);
 assert.equal(api.webRUnavailable('https:'),null);
 const source=read('surrogate-validation/r-verify.js'); assert.match(source,/webRUnavailable\(location.protocol\)/);
 const page=read('surrogate-validation/index.html');assert.match(page,/available local assets/);
 // requirement (not a fixed sentence): the R panel says WebR needs an http(s)-served page and names the fallback
 assert.match(source,/served over http\(s\)/); assert.match(source,/Download R script for a page opened from a file/);
});
