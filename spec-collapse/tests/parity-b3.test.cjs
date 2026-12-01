const {test}=require('node:test'),assert=require('node:assert/strict');
const oracle=require('./fixtures/parity-b3/oracle.json');
const api=require('../parity-b3.js');
let max=0;
for(const [name,c] of Object.entries(oracle.cases)) test(name,()=>{
 const y=[c.y].flat(),se=[c.se].flat();
 const text=y.map((v,i)=>`${v===null?'NA':v},${se[i]},Study ${i+1}`).join('\n');
 if(c.expected.error) {assert.throws(()=>api.analyze(text,c.side),/Row|side/);return;}
 const out=api.analyze(text,c.side);assert.equal(out.side,c.side);
 for(const [key,r] of Object.entries(c.expected)) {
  // Iterative fit: |app - R| / max(1, |R|) <= 1e-4.
  const d=Math.abs(out[key]-r)/Math.max(1,Math.abs(r));max=Math.max(max,d);
  assert.ok(d<=1e-4,`${key}: ${out[key]} vs ${r}`);
 }
 if(name.startsWith('skew-')&&out.k0) assert.ok(out.imputed.length>0);
});
process.on('exit',()=>console.log('Maximum scaled relative difference:',max));
