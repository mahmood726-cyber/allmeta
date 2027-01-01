'use strict';
// With zero residual df Q is rounding noise and I2 = (Q - 0) / Q displayed 100%; netmeta reports NA.
// Author R check on main 38c0eadf9 (nma-pro-v8.0.html line 776).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'nma-pro-v8.0.html'), 'utf8');
const a = html.indexOf('calcHeterogeneity(matrices,tau2){');
let d = 0, j = html.indexOf('{', a);
for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) { j = k; break; } }
const body = html.slice(a, j + 1);
const make = (Q, df) => {
  const obj = new Function('Stats', `return {${body.replace(/^calcHeterogeneity/, 'calcHeterogeneity')}}`)({ pchisqU: () => 1 });
  obj.fitGLS = () => ({ Q });
  obj.designDecomposition = () => { throw new Error('none'); };
  return obj.calcHeterogeneity({ y: [], v: [], X: [], n: 3, p: 3, dfQ: df, studies: [] }, 0);
};
test('I2 is undefined, not 100%, when residual df is zero', () => {
  assert.ok(Number.isNaN(make(1e-12, 0).I2));
});
test('I2 is unchanged when df > 0', () => {
  assert.ok(Math.abs(make(10, 4).I2 - 60) < 1e-12);
  assert.equal(make(0, 4).I2, 0);
});
