'use strict';
// node --test IPD-Meta-Pro/tests/B5_PI_df_help.test.cjs
// B5 paper check: Help said "Prediction intervals: k-2 df per Riley et al. (2011)" and the formula card said
// t with k-2 df, but the main analysis (MetaAnalysis.predictionInterval) uses t with k - 1 df. Help and the formula
// card must describe the main analysis correctly and say which panels use k - 2.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PAGE = process.env.IPD_TEST_PAGE || path.join(__dirname, '..', 'ipd-meta-pro.html');
const html = fs.readFileSync(PAGE, 'utf8');

test('Help: prediction-interval line says k - 1 df for the main analysis and names the k - 2 panels', () => {
  const m = html.match(/<li><strong>Prediction intervals:<\/strong>([^<]*(?:<code>[^<]*<\/code>[^<]*)*)<\/li>/);
  assert.ok(m, 'Help prediction-interval line present');
  assert.match(m[1], /main analysis uses t with k − 1 df/);
  assert.match(m[1], /k − 2 df/);
  assert.doesNotMatch(m[1], /^\s*k-2 df per Riley/);
});

test('formula card for the prediction interval matches the main analysis (k - 1)', () => {
  const i = html.indexOf('predictionInterval: {\n\n        title: "Prediction Interval"');
  assert.ok(i > 0, 'formula card present');
  const card = html.slice(i, i + 900);
  assert.match(card, /t_\{k-1, 1-\\\\alpha\/2\}/);
  assert.match(card, /k-1 df \(main analysis/);
});

test('main analysis code really uses k - 1 df (guards the wording above)', () => {
  assert.match(html, /Every prediction interval in it is t with k - 1 df/);
  assert.match(html, /predictionInterval: \(result, confLevel = 0\.95\) =>/);
});
