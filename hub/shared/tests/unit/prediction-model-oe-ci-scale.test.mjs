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
// Marked todo: the fix changes the weights of every O:E row entered with an interval and no SE, and departs from
// metamisc 0.4.0 on that route (opts.asMetamisc could keep the package's value for the parity tests, as it already
// does for the sd(LP) route). Needs a decision before the engine is changed.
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

test('O:E with an interval, log scale: the standard error used for the weight is the one the shown interval implies', { todo: 'needs a decision: departs from metamisc::oecalc on this route' }, () => {
  PM.oe(ROWS, { scale: 'log' }).forEach((s, i) => {
    const implied = (s.ciub - s.cilb) / (2 * Z);
    assert.ok(Math.abs(s.se - implied) <= 1e-9 * implied, `O:E ${ROWS[i].OE} (${ROWS[i].cilb} to ${ROWS[i].ciub}): SE used ${s.se}, SE of the interval shown ${implied}`);
  });
});

test('O:E with an interval, identity scale: the raw-scale width is the right one and is used', () => {
  PM.oe([{ OE: 1.2, cilb: 0.9, ciub: 1.5 }], { scale: 'identity' }).forEach(s => assert.ok(Math.abs(s.se - 0.6 / (2 * Z)) < 1e-12));
});

test('c-statistic with an interval, logit scale: SE from the transformed limits (the consistent treatment)', () => {
  const lg = p => Math.log(p / (1 - p));
  PM.cstat([{ cstat: 0.8, cilb: 0.7, ciub: 0.87 }], { scale: 'logit' }).forEach(s => assert.ok(Math.abs(s.se - (lg(0.87) - lg(0.7)) / (2 * Z)) < 1e-12));
});
