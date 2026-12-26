// effect-size-converter, correlation measures panel (correlation-escalc.js): two silent cases now carry a note.
// 1. A Wald 95% limit beyond -1 or 1 for a measure that cannot leave [-1, 1] (PHI, YUQ, YUY, RTET, RPB, UCOR, PCOR,
//    SPCOR). Before: e.g. PHI for 10/1/0/10 showed 0.909 [0.747, 1.071] with no comment. The numbers are escalc's and
//    do not change; the result now says the limit is outside the possible range and names the z-transformed measure.
//    (Simulation, 5,000 tables, n = 40, phi = 0.8: 37 to 43% of PHI intervals had a limit above 1.)
// 2. SPCOR / ZSPCOR with a squared semi-partial correlation larger than the model R2, which is impossible for a
//    predictor in that model. escalc computes it, and so does the page (unchanged numbers); it now says "Check the inputs".
// Found while checking the page against a register of faults reported in the R package effectsize (classes: interval
// limits beyond the possible range, rows C070 C071; impossible inputs accepted without a word, rows C086 to C089).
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
const said = (r, re) => r.notes.some(n => re.test(n));

test('a Wald limit outside [-1, 1] is said, with the z-transformed alternative', () => {
  const cases = [
    ['PHI', { ai: 10, bi: 1, ci: 0, di: 10 }, {}, /ZPHI/],
    ['PHI', { ai: 0, bi: 10, ci: 10, di: 1 }, {}, /below -1/],
    ['PCOR', { ri: 0.95, mi: 1, ni: 6 }, { source: 'r' }, /ZPCOR/],
    ['UCOR', { ri: 0.95, ni: 6 }, {}, /ZCOR/],
    ['RPB', { ti: 2, n1i: 1, n2i: 2 }, { source: 't' }, /ZPB/],
    ['SPCOR', { ri: 0.97, mi: 2, ni: 8, r2i: 0.95 }, { source: 'r' }, /ZSPCOR/],
  ];
  for (const [m, v, o, re] of cases) {
    const r = CE.compute(m, v, o);
    assert.ok(r.lb < -1 || r.ub > 1, `${m}: expected a limit outside the range, got ${r.lb}..${r.ub}`);
    assert.ok(said(r, /outside the possible range/), `${m}: no range note in ${JSON.stringify(r.notes)}`);
    assert.ok(said(r, re), `${m}: note does not match ${re}: ${JSON.stringify(r.notes)}`);
  }
});

test('no range note when both limits are inside, and never for z-transformed measures', () => {
  assert.ok(!said(CE.compute('PHI', { ai: 20, bi: 10, ci: 5, di: 25 }), /possible range/));
  assert.ok(!said(CE.compute('PCOR', { ri: 0.3, mi: 2, ni: 60 }, { source: 'r' }), /possible range/));
  const z = CE.compute('ZPHI', { ai: 10, bi: 1, ci: 0, di: 10 });
  assert.ok(z.ub > 1 && !said(z, /possible range/));
});

test('the notes change no number', () => {
  const r = CE.compute('PHI', { ai: 10, bi: 1, ci: 0, di: 10 }, { vtype: 'LS' });
  assert.ok(Math.abs(r.yi - 0.9090909090909091) < 1e-15);
  assert.ok(Math.abs(r.vi - 0.0071716413) < 1e-9);
  assert.ok(Math.abs(r.ub - (r.yi + 1.959963984540054 * Math.sqrt(r.vi))) < 1e-15);
});

test('SPCOR: squared semi-partial above the model R2 is flagged, consistent inputs are not', () => {
  const bad = CE.compute('SPCOR', { ri: 0.6, mi: 3, ni: 50, r2i: 0.1 }, { source: 'r' });
  assert.ok(said(bad, /Check the inputs/) && said(bad, /larger than the model R²/));
  assert.ok(Math.abs(bad.vi - 0.009648) < 1e-12);   // unchanged escalc value
  const badT = CE.compute('ZSPCOR', { ti: 5, mi: 3, ni: 50, r2i: 0.05 }, { source: 't' });
  assert.ok(said(badT, /Check the inputs/));
  const ok = CE.compute('SPCOR', { ti: 2, mi: 3, ni: 50, r2i: 0.3 }, { source: 't' });
  assert.ok(!said(ok, /Check the inputs/));
  const edge = CE.compute('SPCOR', { ri: Math.sqrt(0.25), mi: 1, ni: 50, r2i: 0.25 }, { source: 'r' });   // one predictor: sr2 = R2
  assert.ok(!said(edge, /Check the inputs/));
});

// Second check: with both limits outside, the note named only the upper one and blamed a boundary that r = 0 is not near.
test('both limits outside [-1, 1]: the note names both', () => {
  for (const r of [CE.compute('RPB', { ti: 0, n1i: 1, n2i: 2 }, { source: 't' }), CE.compute('YUQ', { ai: 1, bi: 1, ci: 1, di: 1 })]) {
    assert.ok(r.lb < -1 && r.ub > 1);
    assert.ok(said(r, /limits are below -1 and above 1/), JSON.stringify(r.notes));
    assert.ok(!said(r, /close to the boundary/));
  }
});
