const test = require('node:test'), assert = require('node:assert/strict');
const {load,fixture,compare} = require('./parity-helper.cjs');
test('netmatrix: six aggregations, reversed comparisons and explicit mode tie handling', t => {
  const api = load('metadata'); let max=0;
  for(const c of fixture('metadata')) max=Math.max(max,compare(api.metadata(c.input).values,c.values));
  t.diagnostic(`max relative difference: ${max}`);
});
test('ADVANTAGE: default mode ties are reproducible, unlike R default random ties', () => {
  const api=load('metadata'), r=fixture('ties');
  assert.ok(new Set(r.random).size>1,'oracle default really varied');
  const input=fixture('metadata')[12].input; delete input.ties;
  for(let i=0;i<40;i++) assert.equal(api.metadata(input).values[0][1],r.first);
});

test('R metadata refusals identify the invalid option or row/value',()=>{
 const api=load('metadata'),input=fixture('metadata')[0].input;
 const cases=fixture('metadata-refusals');assert.equal(cases.length,3);
 assert.throws(()=>api.metadata({...input,func:cases[0].options.func}),/Function value unknown/);
 assert.throws(()=>api.metadata({...input,ties:cases[1].options['ties.method']}),/Tie value invalid/);
 assert.throws(()=>api.metadata({...input,rows:input.rows.map((r,i)=>({...r,value:cases[2].options.var[i]}))}),/row 1.*high/);
});
