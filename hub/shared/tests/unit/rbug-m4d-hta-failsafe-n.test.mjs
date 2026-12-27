// HTA frontierMeta.js EditorialStandards.failSafeN against the page's metafor::fsn port (pubbias-tests/fsn.js, itself
// checked against metafor 4.8-0 on 169 data sets in b3-pubbias-fsn.test.mjs).
// Register class: MAd-26 (MAd 0.8-4 PubBias: fail-safe N with 1.96 where Rosenthal's formula has the one-tailed 1.645).
// On main the HTA function (not called from a page) also
//  * looked each study's variance up by the value of its effect, so equal effects shared one variance,
//  * returned the Rosenthal formula a second time under the name Rosenberg,
//  * returned Infinity for Orwin's N at its own default target of 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const F = require('../../../../HTA/src/engine/frontierMeta.js');
const FSN = require('../../../../pubbias-tests/fsn.js');
const es = new F.EditorialStandards();
const y = [0.5, 0.4, 0.6, 0.3, 0.5], v = [0.04, 0.05, 0.03, 0.06, 0.04];

test('Rosenthal: one-tailed critical value, as metafor::fsn (44 here; the two-tailed 1.96 gives 30)', () => {
  const r = es.failSafeN(y, v);
  assert.equal(FSN.fsn(y, v, { type: 'Rosenthal' }).fsnum, 44);
  assert.equal(r.rosenthal.N, 44);
  const z = y.reduce((s, e, i) => s + e / Math.sqrt(v[i]), 0);
  assert.equal(r.rosenthal.N, Math.ceil((z / 1.6448536269514722) ** 2 - y.length));
  assert.equal(es.failSafeN(y, v, 0, 0.01).rosenthal.N, FSN.fsn(y, v, { type: 'Rosenthal', alpha: 0.01 }).fsnum);
});

test('Rosenthal: studies with the same effect keep their own variances', () => {
  const y2 = [0.5, 0.5, 0.5, 0.3, 0.5], v2 = [0.04, 0.4, 0.004, 0.06, 0.04];
  assert.equal(es.failSafeN(y2, v2).rosenthal.N, FSN.fsn(y2, v2, { type: 'Rosenthal' }).fsnum);
});

test('Rosenberg: the weighted fixed-effect number, as metafor::fsn (32 here), not the Rosenthal number again', () => {
  const r = es.failSafeN(y, v);
  assert.equal(FSN.fsn(y, v, { type: 'Rosenberg' }).fsnum, 32);
  assert.equal(r.rosenberg.N, 32);
  const y2 = [0.5, 0.5, 0.5, 0.3, 0.5], v2 = [0.04, 0.4, 0.004, 0.06, 0.04];
  assert.equal(es.failSafeN(y2, v2).rosenberg.N, FSN.fsn(y2, v2, { type: 'Rosenberg' }).fsnum);
});

test('Orwin: a finite number at the default target (half the average effect), and the stated target is used', () => {
  const r = es.failSafeN(y, v);
  assert.equal(r.orwin.N, FSN.fsn(y, v, { type: 'Orwin', weighted: false }).fsnum);
  assert.ok(Math.abs(r.orwin.targetEffect - 0.23) < 1e-12);
  assert.equal(es.failSafeN(y, v, 0.1).orwin.N, FSN.fsn(y, v, { type: 'Orwin', weighted: false, target: 0.1 }).fsnum);
});

test('not significant to begin with: every number is 0, none is negative or NaN', () => {
  const r = es.failSafeN([0.05, -0.04, 0.02], [0.04, 0.05, 0.03]);
  assert.equal(r.rosenthal.N, 0); assert.equal(r.rosenberg.N, 0);
  assert.ok(Number.isFinite(r.orwin.N) && r.orwin.N >= 0);
});

test('Orwin: with negative effects a positive target is taken in their direction, as metafor does (18, not 0)', () => {
  const neg = y.map((e) => -e), r = es.failSafeN(neg, v, 0.1);
  assert.equal(r.orwin.N, 18); assert.equal(r.orwin.targetEffect, -0.1);                 // 5 (0.46 - 0.1) / 0.1
  assert.equal(r.orwin.N, es.failSafeN(y, v, 0.1).orwin.N); assert.equal(es.failSafeN(neg, v, -0.1).orwin.N, 18);
  assert.equal(es.failSafeN(y, v, -0.1).orwin.N, 18);
  assert.equal(r.orwin.N, FSN.fsn(neg, v, { type: 'Orwin', weighted: false, target: 0.1 }).fsnum);
});
