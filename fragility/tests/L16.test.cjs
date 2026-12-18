const {test}=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs'); const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../r-check.js'),'utf8');
test('L16: R controls disclose pooled-only WebR and stored-value/archive distinction before activation',()=>{
 assert.match(src,/WebR: pooled check only/);
 assert.match(src,/stored unrounded values/);
 assert.match(src,/does not replay the archive gate/);
 assert.doesNotMatch(src,/compares every displayed number/);
 assert.doesNotMatch(src,/non-significant FI\/FQ\/path NOT checked/); // non-significant results are now compared with frag.ma too
});
