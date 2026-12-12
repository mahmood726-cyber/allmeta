const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
test('PSA copy describes selected iterations and main-thread execution',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.ok(!html.includes('NICE minimum'));
 assert.ok(!html.includes('analysis uses Web Workers'));
 assert.match(html,/id="btn-run-psa-full"[^>]*>Run PSA \(selected iterations\)/);
 assert.match(html,/main browser thread/);
});
