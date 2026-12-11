const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('L18: no width guarantee; copied-estimate variance versus width distinguished',()=>{
 const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.doesNotMatch(h,/never narrower/);
 assert.doesNotMatch(fs.readFileSync(path.join(__dirname,"../../shared/spec-collapse.js"),"utf8"),/never narrower/);
 assert.match(h,/square root of the number/);
 assert.match(h,/does not guarantee interval width or coverage/);
});
