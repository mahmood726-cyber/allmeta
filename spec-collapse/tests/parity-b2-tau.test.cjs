const {test}=require('node:test'),assert=require('node:assert/strict');
const {oracle,compare,text}=require('./parity-b2-helper.cjs'),P=require('../parity-b2.js');
test('F171 supplied tau2 including R negative clamp; tolerance 1e-6',()=>{
  for(const [id,c] of Object.entries(oracle)) if(id.startsWith('tau-')) compare(P.analyze(text(c),{test:'knha',tau2:c.options.tau2}).fit,c.expected);
  assert.throws(()=>P.analyze(text(oracle.variance),{tau2:NaN}),/tau.*NaN/i);
  assert.throws(()=>P.analyze(text(oracle.variance),{tau2:Infinity}),/tau.*Infinity/i);
});
