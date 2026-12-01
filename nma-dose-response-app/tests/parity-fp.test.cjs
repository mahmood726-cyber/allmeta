const test = require('node:test'), assert = require('node:assert/strict');
const {load,fixture,compare} = require('./parity-helper.cjs');
test('fracpol: R powers, automatic/explicit scaling, disabled scaling and refusals', t => {
  const api = load('fp'); let max = 0;
  for (const c of fixture('fp')) {
    if (c.error) { assert.throws(() => api.fracpol(c.input), /row|powers/i); continue; }
    const r = api.fracpol(c.input);
    max = Math.max(max, compare(r.values,c.values), compare(r.scaling,c.scaling));
  }
  t.diagnostic(`max relative difference: ${max}`);
});
