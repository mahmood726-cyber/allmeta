const test=require('node:test'),assert=require('node:assert/strict');
const oracle=require('./fixtures/b6-oracle.json');
module.exports=group=>{
 test('oracle EValue 4.1.4',()=>assert.equal(oracle.version,'4.1.4'));
 for(const c of oracle.cases.filter(c=>c.group===group)) test(c.id+' |app-R|/max(1,|R|) <= 1e-6',()=>{
  const api=require('../parity-b6.js');
  const input=Object.fromEntries(Object.entries(c.input).map(([k,v])=>[k,v==='NA'?null:v]));
  if(c.expected.error) {assert.throws(()=>api.calculate(input),/row [^=]+=/);return;}
  const got=api.calculate(input).results;
  c.expected.forEach((r,i)=>Object.entries(r).forEach(([k,v])=>{
   const a=got[i][k];
   if(typeof v==='number') assert.ok(Number.isFinite(a)&&Math.abs(a-v)/Math.max(1,Math.abs(v))<=1e-6,`${c.id} ${r.Value}.${k}: ${a} vs ${v}`);
   else assert.equal(a,v,`${c.id} ${r.Value}.${k}`);
  }));
 });
};
