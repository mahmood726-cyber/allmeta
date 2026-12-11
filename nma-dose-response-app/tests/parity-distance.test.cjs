const test = require('node:test'), assert = require('node:assert/strict');
const {load,fixture,compare} = require('./parity-helper.cjs');
test('netdistance: hops, duplicate edges, label order and disconnected components', t => {
  const api = load('distance'); let max=0;
  for(const c of fixture('distance')) max=Math.max(max,compare(api.distance(c.input).values,c.values));
  assert.throws(()=>api.distance({labels:['A','B'],edges:[['A','<bad>']]}), /row 1.*<bad>/);
  t.diagnostic(`max relative difference: ${max}`);
});
