'use strict';
// node --test IPD-Meta-Pro/tests/B5_PI_df_reference.test.cjs
// Which t degrees of freedom is the R reference for each prediction-interval panel? (B5 paper check, Mahmood's rule:
// switch a panel to k - 1 only where R shows k - 1 is its reference; otherwise keep k - 2 and say which reference.)
// R 4.5.1 (webR), metafor 4.8-0, meta 8.3-0, 8 data sets x DL/REML (B5_PI_df_reference.R -> B5_PI_df_reference.json):
//   metafor predict(rma(test = "t"))            t, k - 1 df
//   meta::metagen method.predict = "V"          t, k - 1 df   (meta 8.3 default)
//   meta::metagen method.predict = "HTS"        t, k - 2 df   (Higgins, Thompson & Spiegelhalter 2009)
//   meta::metagen method.predict = "HK-PR"      t, k - 2 df   (Partlett & Riley 2017, Hartung-Knapp SE; DL tau2 here)
// The page panels reproduce the matching meta method to ~1e-14, so the numbers stay; the help says which they follow.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { page } = require('./lane-harness.cjs');
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'B5_PI_df_reference.json'), 'utf8'));
const html = fs.readFileSync(process.env.IPD_TEST_PAGE || path.join(__dirname, '..', 'ipd-meta-pro.html'), 'utf8');
const TOL = 1e-10;
const close = (a, b, what) => assert.ok(Math.abs(a - b) <= TOL, `${what}: page ${a} vs R ${b}`);

test('R df pattern: HTS and HK-PR use k - 2, V and metafor t use k - 1', () => {
  for (const [name, r] of Object.entries(ref)) {
    assert.equal(r.htsDf, r.k - 2, name);
    assert.equal(r.vDf, r.k - 1, name);
    if (r.hkpr) assert.equal(r.hkprDf, r.k - 2, name);
  }
});

test('Enhanced panel: standard row = meta HTS (k - 2), Hartung-Knapp row = metafor t / meta V (k - 1)', () => {
  const p = page();
  for (const [name, r] of Object.entries(ref)) {
    p.sandbox.__r = r;
    const e = p.run('EnhancedPredictionInterval.calculate(__r.beta, __r.tau2, __r.se, __r.k)');
    assert.equal(e.standard.df, r.k - 2, name);
    close(e.standard.lower, r.hts[0], name + ' HTS lower'); close(e.standard.upper, r.hts[1], name + ' HTS upper');
    assert.equal(e.hartungKnapp.df, r.k - 1, name);
    close(e.hartungKnapp.lower, r.v[0], name + ' V lower'); close(e.hartungKnapp.upper, r.v[1], name + ' V upper');
    close(e.hartungKnapp.lower, r.metaforT[0], name + ' metafor t lower'); close(e.hartungKnapp.upper, r.metaforT[1], name + ' metafor t upper');
  }
});

test('HKSJ prediction interval (advanced methods) = meta method.predict "HK-PR" (k - 2) with DL tau2', () => {
  const p = page();
  for (const [name, r] of Object.entries(ref)) {
    if (!r.hkpr) continue;
    p.sandbox.__r = r;
    const h = p.run('BeyondR40.hksjPredictionInterval(__r.yi.map((y, i) => ({ yi: y, vi: __r.vi[i] })))');
    assert.equal(h.predictionInterval.df, r.k - 2, name);
    close(h.predictionInterval.lower, r.hkpr[0], name + ' HK-PR lower'); close(h.predictionInterval.upper, r.hkpr[1], name + ' HK-PR upper');
  }
});

test('Help names the R reference each prediction-interval panel follows', () => {
  const m = html.match(/<li><strong>Prediction intervals:<\/strong>([^<]*(?:<code>[^<]*<\/code>[^<]*)*)<\/li>/);
  assert.ok(m, 'Help prediction-interval line present');
  assert.match(m[1], /method\.predict = "HTS"/);
  assert.match(m[1], /method\.predict = "HK-PR"/);
  assert.match(m[1], /test = "t"/);
  assert.match(m[1], /Hartung.Knapp row uses k − 1 df/);
});

test('formula card says the k - 2 panels follow Higgins 2009 / Partlett-Riley 2017 (R: meta HTS, HK-PR)', () => {
  const i = html.indexOf('predictionInterval: {\n\n        title: "Prediction Interval"');
  assert.ok(i > 0, 'formula card present');
  const card = html.slice(i, i + 1200);
  assert.match(card, /Higgins[\s\S]*k-2 df[\s\S]*HTS/);
  assert.match(card, /HK-PR/);
});
