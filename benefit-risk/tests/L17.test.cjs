const test=require('node:test');
const assert=require('node:assert/strict');
const {evpiText}=require('../presentation.js');
const fs=require('node:fs');const path=require('node:path');
test('EVPI explains its expected-value baseline without a research threshold or population shortcut',()=>{
 for(const e of [0,0.009,0.2]) {
  assert.match(evpiText(e),/maximum simulated mean/);
  assert.match(evpiText(e),/does not decide whether.*research/i);
  assert.doesNotMatch(evpiText(e),/unlikely to change|fairly robust/);
 }
 assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),/multiply by the affected population|whether more research is worth it/);
});
