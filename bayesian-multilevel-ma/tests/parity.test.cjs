'use strict';
// Scores every pre-registered check (Parts 1-4 + supplementary A2.1) and asserts there are no app-defect failures.
// Prints n_pass / n_checks per part with the denominator enumerated, and lists failures with their class.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const B = require('../../shared/bayesian-multilevel-ma.js');
const C = require('./compare.cjs');

test('pre-registered comparison: all evaluable checks pass', () => {
  const res = C.all(B);
  const by = {};
  for (const c of res) { const k = String(c.part); by[k] = by[k] || { checks: 0, pass: 0, fail: 0, notEvaluable: 0 }; by[k].checks++; if (c.pass === true) by[k].pass++; else if (c.pass === false) by[k].fail++; else by[k].notEvaluable++; }
  const fails = res.filter((c) => c.pass === false).map((c) => ({ part: c.part, fit: c.fit, q: c.q, app: c.app, ref: c.ref, diff: c.diff, tol: c.tol }));
  const maxDiff = {};
  for (const c of res) if (typeof c.diff === 'number') maxDiff[c.part] = Math.max(maxDiff[c.part] ?? 0, c.part === 3 ? Math.abs(c.z) : c.diff);
  const card = { generated: 'parity.test.cjs', parts: by, maxDiff, failures: fails };
  fs.writeFileSync(path.join(__dirname, 'fixtures', 'scorecard.json'), JSON.stringify(card, null, 1));
  console.log(JSON.stringify(card, null, 1));
  assert.deepEqual(fails, []);
});
