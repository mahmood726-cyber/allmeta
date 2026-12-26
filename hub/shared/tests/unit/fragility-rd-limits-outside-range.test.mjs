// fragility: with the risk difference, the pooled 95% interval and the prediction interval are symmetric about the
// estimate and can pass the bounds of a risk difference. Before the fix "10,10,0,10 / 9,10,1,10" printed
// 0.876 (0.731 to 1.021) and a prediction interval of -0.065 to 1.817 with no remark.
// Reference: a difference of two risks lies in [-1, 1] (exact). The numbers themselves are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Pol = require('../../../../fragility/page-policy.js');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const F = require('../../../../shared/fragility.js');
const page = readFileSync(new URL('../../../../fragility/index.html', import.meta.url), 'utf8');
const studies = [{ e1: 10, n1: 10, e0: 0, n0: 10 }, { e1: 9, n1: 10, e0: 1, n0: 10 }];

test('the engine returns RD limits above 1 for these data (pinned, unchanged)', () => {
  const r = F.fragility(studies, { measure: 'RD' });
  assert.ok(r.pooled.hi > 1, 'upper limit ' + r.pooled.hi);
  assert.ok(r.pooled.piHi > 1, 'upper prediction limit ' + r.pooled.piHi);
  assert.equal(r.pooled.hi.toFixed(3), '1.021'); assert.equal(r.pooled.piHi.toFixed(3), '1.817');
});

test('the page policy names the intervals that leave -1 to 1', () => {
  assert.equal(typeof Pol.rdRangeNote, 'function');
  const r = F.fragility(studies, { measure: 'RD' });
  const note = Pol.rdRangeNote('RD', r.pooled);
  assert.match(note, /cannot be below −1 or above 1/);
  assert.match(note, /confidence interval and the prediction interval/);
  assert.match(Pol.rdRangeNote('RD', { lo: 0.2, hi: 0.6, piLo: -1.2, piHi: 0.9 }), /The prediction interval shown runs past/);
});

test('no note inside the range, for a ratio measure, or with nothing pooled', () => {
  assert.equal(Pol.rdRangeNote('RD', { lo: -0.2, hi: 0.3, piLo: -1, piHi: 1 }), '');
  const r = F.fragility(studies, { measure: 'OR' });
  assert.equal(Pol.rdRangeNote('OR', r.pooled), '');
  assert.equal(Pol.rdRangeNote('RD', null), '');
  assert.equal(Pol.rdRangeNote('RD', { lo: 0.1, hi: 0.4, piLo: null, piHi: null }), '');
});

test('the page prints the note in the results table', () => {
  assert.match(page, /FragilityPagePolicy\.rdRangeNote\(measure, r\.pooled\)/);
});
