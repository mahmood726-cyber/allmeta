const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
test('base-R runtime disclosure does not claim byte hashing',()=>{
 const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.doesNotMatch(h,/pinned and SHA-256 verified/);
 assert.match(h,/runtime bytes are not SHA-256 verified/);
});
