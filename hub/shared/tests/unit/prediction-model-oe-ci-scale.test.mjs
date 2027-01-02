// prediction-model-ma, O:E ratio given with a confidence interval only (route "OE and CI(OE)"), analysed on the log
// scale (the page default). Found by the R-package bug bench (lane mf-escalc), class of metafor audit row M05: the
// sampling variance of a transformed measure does not belong to the transformation actually applied.
//
// shared/prediction-model.js follows metamisc::oecalc (resoe.OE.ci): SE(OE) = (upper - lower) / (2 z) on the RATIO
// scale, then SE(log OE) = SE(OE) / OE by the delta method. A reported O:E interval is all but always symmetric on
// the log scale; for such an interval the exact log-scale SE is (log upper - log lower) / (2 z). The page shows the
// study with the reported limits (log lower, log upper) but weights it with the other SE, so the row's interval and
// its standard error disagree: by 2.8% for 1.5 (1.0 to 2.25), 15% for 0.5 (0.2 to 1.25), 35% for 1 (0.25 to 4).
// The c-statistic route of the same file does use the transformed limits (logit upper - logit lower).
//
// Decision (24 Dec 2026): the engine reproduces metamisc 0.4.0 on this route, so the default numbers stay, and a
// visible note says when the standard error the shown interval implies differs from the one used by more than 1%,
// with the pooled result those standard errors would give (valmeta().oeIntervalNote; the page prints it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PM = require('../../../../shared/prediction-model.js');
const Z = 1.959963984540054;
const ROWS = [
  { OE: 1.5, cilb: 1.0, ciub: 2.25 }, { OE: 1, cilb: 0.25, ciub: 4 }, { OE: 0.8, cilb: 0.6, ciub: 0.8 * 0.8 / 0.6 },
  { OE: 2, cilb: 1.6, ciub: 2.5 }, { OE: 0.5, cilb: 0.2, ciub: 1.25 },
];   // every interval is exactly symmetric round log(OE)

test('O:E with an interval, log scale: the limits shown for the study are the reported limits', () => {
  PM.oe(ROWS, { scale: 'log' }).forEach((s, i) => {
    assert.equal(s.source, 'OE and CI(OE)');
    assert.ok(Math.abs(s.cilb - Math.log(ROWS[i].cilb)) < 1e-12 && Math.abs(s.ciub - Math.log(ROWS[i].ciub)) < 1e-12);
    assert.ok(Math.abs((s.cilb + s.ciub) / 2 - s.theta) < 1e-12, 'symmetric round log(OE)');
  });
});

test('O:E with an interval, log scale: the default standard error stays the package value (ratio-scale width / O:E)', () => {
  PM.oe(ROWS, { scale: 'log' }).forEach((s, i) => {
    const pkg = (ROWS[i].ciub - ROWS[i].cilb) / (2 * Z) / ROWS[i].OE;
    assert.ok(Math.abs(s.se - pkg) <= 1e-12 * pkg, `O:E ${ROWS[i].OE}: ${s.se} vs ${pkg}`);
  });
});

test('O:E with an interval, log scale: each study also carries the standard error its shown interval implies', () => {
  PM.oe(ROWS, { scale: 'log' }).forEach((s, i) => {
    const implied = (s.ciub - s.cilb) / (2 * Z);
    assert.ok(Math.abs(s.seFromLimits - implied) <= 1e-12 * implied, `O:E ${ROWS[i].OE}: ${s.seFromLimits} vs ${implied}`);
  });
  // other routes and the identity scale carry none
  assert.equal(PM.oe([{ OE: 1.2, se: 0.1 }], { scale: 'log' })[0].seFromLimits, undefined);
  assert.equal(PM.oe([{ OE: 1.2, cilb: 0.9, ciub: 1.5 }], { scale: 'identity' })[0].seFromLimits, undefined);
});

test('valmeta: the pooled default is unchanged and a note gives the pooled result under the interval-implied SEs', () => {
  const v = PM.valmeta('OE', ROWS, { method: 'REML', test: 'knha' });
  assert.ok(Math.abs(v.est - 1.158) < 5e-4, String(v.est));                       // as before the note (and as metamisc)
  const n = v.oeIntervalNote;
  assert.ok(n, 'note present');
  assert.deepEqual(n.rows, [0, 1, 2, 4], 'rows whose two SEs differ by more than 1% (row 3, 2 (1.6 to 2.5), differs by 0.8%)');
  assert.ok(Math.abs(n.maxPercent - 35.3) < 0.1, String(n.maxPercent));
  assert.ok(Math.abs(n.est - 1.133) < 5e-4 && Math.abs(n.ciLb - 0.5779) < 5e-4 && Math.abs(n.ciUb - 2.2209) < 5e-4, JSON.stringify(n));   // Hartung-Knapp
  const z = PM.valmeta('OE', ROWS, { method: 'REML', test: 'z' });                                                                        // Wald
  assert.ok(Math.abs(z.ciLb - 0.697) < 5e-4 && Math.abs(z.ciUb - 1.923) < 5e-4, 'default, Wald');
  assert.ok(Math.abs(z.oeIntervalNote.ciLb - 0.688) < 5e-4 && Math.abs(z.oeIntervalNote.ciUb - 1.864) < 5e-4, 'note, Wald');
  // independent check: pooling the implied SEs directly gives the same numbers
  const st = PM.oe(ROWS, { scale: 'log' }), f = PM.pool(st.map(s => s.theta), st.map(s => s.seFromLimits), { method: 'REML', test: 'knha' });
  assert.ok(Math.abs(Math.log(n.est) - f.b) < 1e-12 && Math.abs(Math.log(n.ciLb) - f.ciLb) < 1e-12);
});

test('valmeta: no note when it would say nothing', () => {
  assert.equal(PM.valmeta('OE', [{ OE: 2, cilb: 1.6, ciub: 2.5 }, { OE: 1.1, cilb: 1.0, ciub: 1.21 }], {}).oeIntervalNote, null, 'both SEs within 1%');
  assert.equal(PM.valmeta('OE', ROWS, { scale: 'identity' }).oeIntervalNote, null, 'identity scale: the ratio-scale width is the right one');
  assert.equal(PM.valmeta('OE', [{ OE: 1.5, se: 0.3 }, { OE: 0.9, se: 0.2 }], {}).oeIntervalNote, null, 'SE supplied');
  assert.equal(PM.valmeta('OE', ROWS.map(r => ({ ...r, se: 0.2 })), {}).oeIntervalNote, null, 'SE supplied wins over the interval');
  assert.equal(PM.valmeta('cstat', [{ cstat: 0.8, cilb: 0.7, ciub: 0.87 }, { cstat: 0.7, cilb: 0.6, ciub: 0.78 }], {}).oeIntervalNote, undefined, 'c-statistic');
});

test('the note does not depend on the order of the rows', () => {
  const a = PM.valmeta('OE', ROWS, {}).oeIntervalNote, b = PM.valmeta('OE', ROWS.slice().reverse(), {}).oeIntervalNote;
  assert.ok(Math.abs(a.est - b.est) < 1e-12 && Math.abs(a.ciLb - b.ciLb) < 1e-12 && a.rows.length === b.rows.length);
});

test('O:E with an interval, identity scale: the raw-scale width is the right one and is used', () => {
  PM.oe([{ OE: 1.2, cilb: 0.9, ciub: 1.5 }], { scale: 'identity' }).forEach(s => assert.ok(Math.abs(s.se - 0.6 / (2 * Z)) < 1e-12));
});

test('c-statistic with an interval, logit scale: SE from the transformed limits (the consistent treatment)', () => {
  const lg = p => Math.log(p / (1 - p));
  PM.cstat([{ cstat: 0.8, cilb: 0.7, ciub: 0.87 }], { scale: 'logit' }).forEach(s => assert.ok(Math.abs(s.se - (lg(0.87) - lg(0.7)) / (2 * Z)) < 1e-12));
});
