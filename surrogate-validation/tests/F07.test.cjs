const {test}=require('node:test'); const assert=require('node:assert/strict');
const S=require('../../shared/surrogate-v1.js'); const {read,example}=require('./helpers.cjs');
test('F07: refusal names the predicates that actually triggered',()=>{
 const p=[0,1,2,3].map((i)=>({s:1,f:i*10,seF:.1})); const r=S.analyze({pairs:p});
 assert.match(r.adj_reason,/surrogate.*constant/i); assert.doesNotMatch(r.verdict,/final.outcome effects barely vary|artefact/);
 assert.doesNotMatch(r.adj_reason,/TRUE final effect is/);
 const flat=S.analyze({pairs:p.map((x,i)=>({...x,s:i,f:1}))});
 assert.match(flat.adj_reason,/Q.*degrees of freedom/); assert.match(flat.adj_reason,/adjusted final variance/);
});
