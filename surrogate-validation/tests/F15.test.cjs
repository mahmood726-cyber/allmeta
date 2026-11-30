const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js'); const {rverify,example,read}=require('./helpers.cjs');
test('F15: counts and flags compare exactly; later-check scope is explicit',()=>{
 const pairs=example(),r=S.analyze({pairs}),script=rverify(r,pairs).buildScript();
 assert.match(script,/\.ok\[!\.e\] <- .*\.p\[!\.e\] == \.r\[!\.e\]/);
 const source=read('surrogate-validation/r-verify.js');
 // requirement (not a fixed sentence): the panel states the tolerance, that counts/flags are exact, that the
 // rounded display is not what is compared, and that the R version is printed
 assert.match(source,/1e-6 × max\(1, \|page value\|\)/);assert.match(source,/counts and flags exactly/);
 assert.match(source,/not the rounded display/);assert.match(source,/prints the R version/);
});
