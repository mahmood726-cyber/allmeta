'use strict';
// The heterogeneity likelihood-ratio test must compare against the ML maximum, not a DL-tau2 alternative.
// Author R check (main 38c0eadf9): k=2 gave LR -0.41 and p = 1 on the page; metafor ML gives LR 0.04695, tau2 0.01654.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'TruthCert-PairwisePro-v1.0-bundle.html'), 'utf8');
const a = html.indexOf('function likelihoodRatioTest(yi, vi) {');
let d = 0, j = html.indexOf('{', a);
for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) { j = k; break; } }
const AlmTail = { pchisqUpper: (x) => { // chi-square(1) upper tail = erfc(sqrt(x/2))
  const z = Math.sqrt(x / 2), t = 1 / (1 + 0.5 * z);
  return t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))))); } };
const lrt = new Function('AlmTail', html.slice(a, j + 1) + '; return likelihoodRatioTest;')(AlmTail);
test('k=2: LR statistic and tau2 equal the ML values from metafor', () => {
  const r = lrt([-0.1, 0.5], [0.04, 0.09]);
  assert.ok(Math.abs(r.tau2_ML - 0.0165397357673) < 1e-6, r.tau2_ML);
  assert.ok(Math.abs(r.LR_statistic - 0.0469455211661) < 1e-6, r.LR_statistic);
  assert.ok(r.LR_statistic >= 0);
});
test('homogeneous data: tau2_ML is 0', () => {
  assert.equal(lrt([0.2, 0.2, 0.2], [0.04, 0.09, 0.0625]).tau2_ML, 0);
});
