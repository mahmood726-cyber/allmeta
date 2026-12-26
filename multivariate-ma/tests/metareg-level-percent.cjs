'use strict';
// Bivariate meta-regression (multivariate-ma/metareg.js): the confidence level is a percentage and the field
// declares 1 to 99.9, as the inference and estimators panels of the same page enforce. Before the fix 0.95 (a
// proportion typed into the per cent field) was accepted and gave a "0.95%" interval: half-width qnorm(0.50475) SE
// = 0.0119 SE instead of 1.96 SE. Reference: z = qnorm(1 - (1 - level/100)/2) (exact).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const M = require('../metareg.js');
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'metareg-reference.json'), 'utf8'));
const c = ref.cases[0], data = { y: c.y, S: c.S, X: c.X, names: c.moderators };

test('a proportion typed as the level (0.95, 0.3, 0.999) is refused, not read as a tiny percentage', () => {
  for (const lv of [0.95, 0.3, 0.999, 0.5]) {
    const r = M.fit(data, { method: c.method, level: lv });
    assert.equal(r.status, 'refused', 'level ' + lv + ' gave ' + r.status);
    assert.match(r.reason, /^Confidence level must be a number from 1 to 99\.9 \(percent\)/);
  }
});

test('0, 100, above 99.9, negative and non-numeric levels are refused', () => {
  for (const lv of [0, 100, 99.95, -5, NaN, Number('abc'), Number('')]) assert.equal(M.fit(data, { method: c.method, level: lv }).status, 'refused', String(lv));
});

test('1 to 99.9 is accepted and the half-width is z SE (unchanged)', () => {
  const z = { 90: 1.6448536269514722, 95: 1.959963984540054, 99: 2.5758293035489004 };
  for (const lv of [90, 95, 99]) {
    const r = M.fit(data, { method: c.method, level: lv });
    assert.equal(r.status, 'ok', r.reason);
    r.coef.forEach(x => assert.ok(Math.abs((x.hi - x.lo) / 2 - z[lv] * x.se) < 1e-9 * Math.max(1, x.se), lv + ': ' + JSON.stringify(x)));
  }
  assert.equal(M.fit(data, { method: c.method, level: 1 }).status, 'ok');
  assert.equal(M.fit(data, { method: c.method, level: 99.9 }).status, 'ok');
  assert.equal(M.fit(data, { method: c.method }).level, 95);
});
