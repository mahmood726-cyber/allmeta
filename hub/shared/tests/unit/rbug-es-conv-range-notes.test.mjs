// effect-size-converter and evalue: a Wald 95% limit outside the possible range of the measure is now said to be so.
// (Fault class "interval limits beyond the possible range" of a register of faults reported in the R package
// effectsize, rows C070 and C071; the pages showed e.g. a risk difference of 0.800 [0.537, 1.063] without comment.)
// The numbers are unchanged: they are metafor escalc's (and EValue's) Wald limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { page, esPlus } from './_rbug-es-conv-page.mjs';

const E = esPlus();
const T = { ai: 9, bi: 1, ci: 1, di: 9 };

test('es-plus: limits and estimates are exactly as before (escalc values)', () => {
  const r = E.compute('RD', T);
  assert.ok(Math.abs(r.yi - 0.8) < 1e-15 && Math.abs(r.vi - 2 * 0.9 * 0.1 / 10) < 1e-15);
  assert.ok(Math.abs(r.ub - (0.8 + 1.959963984540054 * Math.sqrt(0.018))) < 1e-15 && r.ub > 1);
  assert.equal(r.note, '', 'the zero-cell note is not used for this');
});

test('es-plus: a limit outside the possible range is reported, with the bounded alternative where one exists', () => {
  const cases = [
    ['RD', T, /upper limit is outside the possible range of a risk difference/],
    ['RD', { ai: 1, bi: 9, ci: 9, di: 1 }, /lower limit is outside the possible range of a risk difference/],
    ['PHI', T, /upper limit is outside the possible range of a phi coefficient.*Use ZPHI/],
    ['YUQ', T, /upper limit is outside the possible range of Yule's Q/],
    ['YUY', T, /upper limit is outside the possible range of Yule's Y/],
    ['COR', { ri: 0.95, ni: 5 }, /upper limit is outside the possible range of a correlation.*Use ZCOR/],
    ['COR', { ri: -0.95, ni: 5 }, /lower limit is outside the possible range of a correlation/],
    ['PR', { xi: 1, ni: 10 }, /lower limit is outside the possible range of a proportion.*PLO, PAS or PFT/],
    ['PR', { xi: 10, ni: 10 }, /upper limit is outside the possible range of a proportion/],
    ['PR', { xi: 1, ni: 2 }, /limits are outside the possible range of a proportion/],
    ['PLN', { xi: 10, ni: 10 }, /upper limit is outside the possible range of a log proportion \(a proportion above 1/],
    ['AS', { ai: 3, bi: 0, ci: 0, di: 3 }, /upper limit is outside the possible range of an arcsine/],
    ['IR', { xi: 1, ti: 10 }, /lower limit is outside the possible range of an incidence rate.*Use IRLN/],
  ];
  for (const [m, v, re] of cases) assert.match(E.compute(m, v).range, re, `${m} ${JSON.stringify(v)}`);
});

test('es-plus: no range note when the limits are inside the range, or for measures with no bound', () => {
  assert.equal(E.compute('RD', { ai: 40, bi: 60, ci: 30, di: 70 }).range, '');
  assert.equal(E.compute('COR', { ri: 0.3, ni: 50 }).range, '');
  assert.equal(E.compute('PR', { xi: 30, ni: 100 }).range, '');
  assert.equal(E.compute('PLN', { xi: 30, ni: 100 }).range, '');
  assert.equal(E.compute('IR', { xi: 30, ti: 100 }).range, '');
  for (const m of ['OR', 'RR', 'PETO', 'PBIT']) assert.equal(E.compute(m, T).range, '', m);
  assert.equal(E.compute('ZCOR', { ri: 0.95, ni: 5 }).range, '');
  assert.equal(E.compute('PLO', { xi: 10, ni: 10 }).range, '');
});

test('conversion table: a risk-difference interval beyond -1 or 1 is reported; the limits are unchanged', () => {
  const p = page();
  let rows = p.convert({ 'in-type': 'RD', 'in-est': 0.9, 'in-se': 0.1 });
  assert.ok(Math.abs(p.row(rows, 'RD').hi - (0.9 + 1.959963984540054 * 0.1)) < 1e-15);
  assert.match(p.warn(), /upper limit is outside the possible range of a risk difference \(-1 to 1\)/);
  rows = p.convert({ 'in-type': 'RD', 'in-est': -0.9, 'in-se': 0.1 });
  assert.match(p.warn(), /lower limit is outside the possible range/);
  p.convert({ 'in-type': 'RD', 'in-est': 0, 'in-se': 0.6 });
  assert.match(p.warn(), /limits are outside the possible range/);
  p.convert({ 'in-type': 'RD', 'in-est': 0.3, 'in-se': 0.1 });
  assert.doesNotMatch(p.warn(), /possible range/);
  p.convert({ 'in-type': 'MD', 'in-est': 0.9, 'in-se': 0.1 });
  assert.doesNotMatch(p.warn(), /possible range/);
});

test('evalue page: the risk-difference row says when its upper limit is above 1', () => {
  const load = createRequire(import.meta.url)('../../../../evalue/tests/page-harness.cjs');
  const pg = load();
  pg.run({ measure: 'RD', n11: 9, n10: 1, n01: 1, n00: 9 });
  const html = pg.els.get('tbody').innerHTML;
  assert.match(html, /<code>0\.8<\/code> \(CI <code>0\.537<\/code>&ndash;<code>1\.063<\/code>\)/);
  assert.match(html, /upper limit is above 1, outside the possible range of a risk difference/);
  pg.run({ measure: 'RD', n11: 40, n10: 60, n01: 30, n00: 70 });
  assert.doesNotMatch(pg.els.get('tbody').innerHTML, /possible range/);
});
