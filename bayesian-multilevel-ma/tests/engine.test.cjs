'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('../../shared/bayesian-multilevel-ma.js');
const { corpus, PRIORS } = require('./compare.cjs');

test('normal CDF is accurate to 1e-14 at reference points (R pnorm)', () => {
  const ref = [[-6, 9.865876450376981e-10], [-3, 0.0013498980316300946], [-1.959963984540054, 0.025], [-0.5, 0.3085375387259869], [0, 0.5], [1, 0.8413447460685429], [2.5, 0.9937903346742238], [5, 0.9999997133484281]];
  for (const [z, p] of ref) assert.ok(Math.abs(B.pnorm(z) - p) < 1e-14, `pnorm(${z})=${B.pnorm(z)} vs ${p}`);
});

test('refuses unidentified or too-small designs with a stated reason and no numbers', () => {
  const r3 = B.fit(corpus.S3), r4 = B.fit(corpus.S4), r5 = B.fit(corpus.S5);
  assert.equal(r3.ok, false); assert.match(r3.reason, /one cluster/i);
  assert.equal(r4.ok, false); assert.match(r4.reason, /one effect/i);
  assert.equal(r5.ok, false); assert.match(r5.reason, /at least 3/);
  for (const r of [r3, r4, r5]) assert.equal(r.mu, undefined);
});

test('refuses invalid input and invalid priors', () => {
  const base = corpus.S2;
  assert.match(B.fit(base.map((r, i) => (i === 2 ? { ...r, v: 0 } : r))).reason, /variance must be positive/);
  assert.match(B.fit(base.map((r, i) => (i === 1 ? { ...r, y: NaN } : r))).reason, /not a finite number/);
  assert.match(B.fit(base.map((r, i) => (i === 0 ? { ...r, cluster: '' } : r))).reason, /missing cluster/);
  assert.match(B.fit(base, { sbPrior: { type: 'halfnormal', scale: 0 } }).reason, /positive finite scale/);
  assert.match(B.fit(base, { swPrior: { type: 'halft', scale: 1, df: -1 } }).reason, /df > 0/);
  assert.match(B.fit(base, { muPrior: { type: 'normal', mean: 0, sd: 0 } }).reason, /positive finite SD/);
  assert.match(B.fit(base, { sbPrior: { type: 'gamma', scale: 1 } }).reason, /prior type/);
});

test('deterministic: two fits give bit-identical results; quadrature converges', () => {
  const a = B.fit(corpus.K), b = B.fit(corpus.K);
  assert.equal(a.mu.mean, b.mu.mean); assert.equal(a.sigmaBetween.hi, b.sigmaBetween.hi); assert.equal(a.predictive.newCluster.lo, b.predictive.newCluster.lo);
  assert.ok(a.quadrature.converged && a.quadrature.relErrEstimate < 1e-9);
});

test('internal consistency: CrI ordered, predictive wider than credible, existing cluster narrower than new cluster', () => {
  for (const ds of ['K', 'A', 'S2']) {
    const r = B.fit(corpus[ds]);
    assert.ok(r.mu.lo < r.mu.median && r.mu.median < r.mu.hi);
    assert.ok(r.sigmaBetween.lo < r.sigmaBetween.median && r.sigmaBetween.median < r.sigmaBetween.hi);
    assert.ok(r.predictive.newCluster.lo < r.mu.lo && r.predictive.newCluster.hi > r.mu.hi);
    const pe = r.predictive.existingCluster;
    assert.ok(pe.hi - pe.lo < r.predictive.newCluster.hi - r.predictive.newCluster.lo);
    assert.ok(r.icc.mean > 0 && r.icc.mean < 1 && r.i2Between.mean + r.i2Within.mean < 1);
  }
});

test('flat prior on mu and a tight normal prior both work; the tight prior pulls mu toward its mean', () => {
  const flat = B.fit(corpus.K, { ...PRIORS.P1, muPrior: { type: 'flat' } });
  const tight = B.fit(corpus.K, { ...PRIORS.P1, muPrior: { type: 'normal', mean: -1, sd: 0.05 } });
  assert.ok(flat.ok && tight.ok);
  assert.ok(Math.abs(flat.mu.mean - B.fit(corpus.K).mu.mean) < 1e-3);
  assert.ok(tight.mu.mean < flat.mu.mean - 0.5);
});

test('existing-cluster selection by name, unknown name warns instead of guessing', () => {
  const r = B.fit(corpus.K, { existingCluster: '644' });
  assert.equal(r.predictive.existingCluster.cluster, '644');
  const u = B.fit(corpus.S2, { existingCluster: 'nope' });
  assert.equal(u.predictive.existingCluster, null);
  assert.ok(u.warnings.some((w) => /not found/.test(w)));
});

test('few clusters are flagged as prior-driven', () => {
  const r = B.fit(corpus.S2);
  assert.ok(r.warnings.some((w) => /3 clusters/.test(w)));
});

test('REML panel PI uses t(k-1) and is wider than the normal-quantile PI', () => {
  const r = B.remlPanel(corpus.S2);
  assert.equal(r.piDf, 5);
  assert.ok(r.piLo < r.piZLo && r.piHi > r.piZHi);
});

test('cluster ids are grouped after stripping a byte-order mark and surrounding spaces', () => {
  const rows = corpus.S2.map((r, i) => ({ ...r, cluster: (i === 0 ? '\uFEFF' : '') + ' ' + r.cluster + ' ' }));
  const a = B.fit(rows), b = B.fit(corpus.S2);
  assert.equal(a.nClusters, b.nClusters);
  assert.equal(a.mu.mean, b.mu.mean);
});

test('the page example is exactly dat.konstantopoulos2011 (corpus K), with no stray bytes', () => {
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(!/\uFEFF|\u00EF\u00BB\u00BF/.test(html), 'BOM or mojibake BOM in page');
  const t = html.split('aria-label="Effect sizes: cluster, yi, vi">')[1].split('</textarea>')[0];
  const rows = t.trim().split(/\r?\n/).map((l) => { const p = l.split(/\s*,\s*/); return { cluster: p[0], y: +p[1], v: +p[2] }; });
  assert.deepEqual(rows, corpus.K.map((r) => ({ cluster: r.cluster, y: r.y, v: r.v })));
});
