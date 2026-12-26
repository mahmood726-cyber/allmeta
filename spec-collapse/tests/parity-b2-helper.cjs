const assert=require('node:assert/strict');
const oracle=require('./fixtures/parity-b2/oracle.json');
let max=0;
// Closed form: |app-R| / max(1, |R|) <= 1e-6, including near zero.
function compare(actual,expected) {
  for(const [key,r] of Object.entries(expected)) {
    if(r===null) {assert.ok(!Number.isFinite(actual[key]),key);continue;}
    const d=Math.abs(actual[key]-r)/Math.max(1,Math.abs(r));max=Math.max(max,d);
    assert.ok(d<=1e-6,`${key}: ${actual[key]} vs ${r}; difference ${d}`);
  }
}
function text(c,variance=false) {const v=[c.v].flat();return [c.y].flat().map((y,i)=>`${y},${v[i]===null?'NA':variance?v[i]:Math.sqrt(v[i])},Study ${i+1}`).join('\n');}
process.on('exit',()=>console.log('Maximum scaled relative difference:',max));
module.exports={oracle,compare,text};
