// effect-size-converter, correlation measures panel (correlation-escalc.js): a t statistic whose square overflows
// (|t| above about 1.3e154) must not be turned into a correlation of 0.
// Before the fix: PCOR, ZPCOR and UCOR from "t statistic" computed t / sqrt(t^2 + df) = t / Infinity = 0 and showed
// r = 0 with a 95% interval around no association, for the largest t a user can enter. The mathematical limit is
// sign(t) * 1. After the fix the limit is used, and the page refuses with its usual reason (a correlation of exactly
// +/-1 has zero sampling variance, or an infinite z). Ordinary inputs are unchanged (same formula, same bits).
// Found while checking the page against a register of faults reported in the R package effectsize
// (class: t to d / t to r conversion silently returning 0; register rows C058, C091).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function load() {
  const c = { window: {}, document: { readyState: 'loading', addEventListener() {}, getElementById() { return null; } } };
  vm.createContext(c);
  for (const f of ['../../../../shared/effect-size-accuracy.js', '../../../../effect-size-converter/correlation-escalc.js'])
    vm.runInContext(readFileSync(new URL(f, import.meta.url), 'utf8'), c);
  return c.window.AlmCorEscalc || Object.values(c.window).find(o => o && o.MEASURES && o.SOURCES);
}
const CE = load();
const outcome = (m, v, o) => { try { return CE.compute(m, v, o); } catch (e) { if (!(e && e.name === 'RangeError')) throw e; return { refused: e.message }; } };

test('a huge t never gives a correlation near 0 (PCOR, ZPCOR, UCOR from t)', () => {
  for (const t of [1e155, -1e155, 1e200, -1e200, 1.7e308]) {
    for (const [m, v] of [['PCOR', { ti: t, mi: 3, ni: 50 }], ['ZPCOR', { ti: t, mi: 3, ni: 50 }], ['UCOR', { ti: t, ni: 30 }]]) {
      const r = outcome(m, v, { source: 't' });
      assert.ok(r.refused || Math.abs(r.yi) > 0.99, `${m} t=${t}: gave yi=${r.yi} with interval ${r.lb}..${r.ub}`);
    }
  }
});

test('the t to r conversion is monotone in |t| across the overflow threshold', () => {
  let last = 0;
  for (const e of [0, 1, 2, 5, 10, 50, 100, 150, 153, 154, 155, 200, 308]) {
    const r = outcome('PCOR', { ti: Number('1e' + e), mi: 2, ni: 40 }, { source: 't' });
    const y = r.refused ? 1 : r.extra.ri;
    assert.ok(y >= last, `t=1e${e}: r=${y} fell below ${last}`);
    last = y;
  }
});

test('ordinary inputs are bit-for-bit the plain formula', () => {
  for (const [t, m, n] of [[2, 3, 50], [-0.7, 1, 12], [60, 1, 3], [1e-9, 4, 200], [12345.678, 2, 9], [1e150, 2, 9]]) {
    const r = outcome('PCOR', { ti: t, mi: m, ni: n }, { source: 't' });
    const want = t / Math.sqrt(t * t + n - m - 1);
    if (r.refused) assert.ok(Math.abs(want) === 1, `unexpected refusal for t=${t}: ${r.refused}`);
    else assert.equal(r.yi, want);
  }
  const u = outcome('UCOR', { ti: 2.5, ni: 20 }, { source: 't' });
  assert.equal(u.extra.ri, 2.5 / Math.sqrt(2.5 * 2.5 + 18));
});
