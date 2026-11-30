const test=require('node:test');
const assert=require('node:assert/strict');
const {serialize}=require('../export.js');
const fs=require('node:fs');const path=require('node:path');
test('legacy valueSE is explained in download and page as SD, not standard error',()=>{
 const x=JSON.parse(serialize({}, {ok:true,smaa:[{valueSE:0.123}]}));
 assert.match(x.fieldNotes.valueSE,/standard deviation.*divisor N.*not.*standard error/);
 assert.equal(x.result.smaa[0].valueSE,0.123);
 assert.match(fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),/valueSE.*standard deviation.*not.*standard error/);
});
