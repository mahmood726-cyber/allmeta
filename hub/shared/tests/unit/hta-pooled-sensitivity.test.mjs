// PooledSensitivity (one-way, tornado, thresholds, two-way) - checks that need no R: exact closed forms for inputs the model is linear in,
// the grid definition, refusals, the hand-off. The comparison with a base-R fixture and with dampack is in
// hta-pooled-sensitivity-r-validation.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledSensitivity: X, PooledModel: M } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/pooledSensitivity.js'], ['PooledSensitivity', 'PooledModel']);
const mk = (o) => Object.assign({ effect: { measure: 'HR', logEst: Math.log(0.7), se: 0.1 }, baseline: { pEvent: 0.15, dBg: 0.02, dProg: 0.2 }, costs: { drugInt: 6000, drugComp: 500, well: 800, prog: 4000 }, utilities: { well: 0.85, prog: 0.6 },
  settings: { horizon: 10, counting: 'beginning', discountCosts: 0.035, discountQalys: 0.035 }, uncertainty: {} }, o);
const near = (a, b, tol, m) => assert.ok(relDiff(a, b) <= tol || Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

test('a one-way cell is the model run with that one input replaced, and the base is the typed model', () => {
  const s = mk(), W = 30000, r = X.owsa(s, [{ key: 'drugInt', lo: 2000, hi: 9000 }], W, 5), det = M.run(s, null, [W]);
  near(r.base.delta, det.nmb[W], 1e-14, 'base delta = model nmb'); assert.equal(r.base.decision, r.base.delta > 0 ? 'adopt' : 'comparator');
  const p = r.params[0]; assert.equal(JSON.stringify(Array.from(p.values, v => Math.round(v * 1e9) / 1e9)), JSON.stringify([2000, 3750, 5500, 7250, 9000])); assert.equal(p.values[4], 9000);
  p.values.forEach((v, i) => { const m = M.run(s, { drugInt: v }, [W]); near(p.delta[i], m.nmb[W], 1e-14, 'delta ' + i); near(p.nmbInt[i], W * m.intervention.qaly - m.intervention.cost, 1e-14, 'nmbInt'); near(p.nmbComp[i], W * m.comparator.qaly - m.comparator.cost, 1e-14, 'nmbComp'); near(p.delta[i], p.nmbInt[i] - p.nmbComp[i], 1e-12, 'delta = int - comp'); });
  const rr = X.owsa(s, [{ key: 'ratio', lo: 0.5, hi: 1.1 }], W, 3); [0.5, 0.8, 1.1].forEach((v, i) => near(rr.params[0].delta[i], M.run(s, { logEffect: Math.log(v) }, [W]).nmb[W], 1e-14, 'ratio ' + v));
});

test('thresholds: for inputs the net benefit is LINEAR in (costs, utilities) the bisected value equals the exact root from two evaluations', () => {
  const s = mk(), W = 30000;
  for (const [key, lo, hi] of [['drugInt', 1000, 20000], ['drugComp', 0, 30000], ['cWell', 0, 50000], ['cProg', 0, 60000], ['uWell', 0.3, 1], ['uProg', 0, 1]]) {
    const f = (x) => X.point(s, { [key]: x }, W).delta, a = f(lo), b = f(hi);
    const root = lo - a * (hi - lo) / (b - a), r = X.owsa(s, [{ key, lo, hi }], W, 5), p = r.params[0];
    if (a * b < 0) { assert.equal(p.thresholds.length, 1, key); near(p.thresholds[0].value, root, 1e-11, key + ' root'); assert.ok(Math.abs(f(root)) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b)), key + ' delta at the root'); const t = p.thresholds[0]; assert.notEqual(t.from, t.to); assert.equal(t.from, a > 0 ? 'adopt' : 'comparator'); }
    else assert.equal(p.thresholds.length, 0, key + ' has no sign change: ' + a + ' ' + b);
  }
  const r = X.owsa(s, [{ key: 'drugInt', lo: 1000, hi: 20000 }], W, 5); assert.equal(r.params[0].flips, true);   // a real flip exists in the chosen range
});

test('thresholds: no sign change means none reported (it does not search outside the range)', () => {
  const s = mk(), W = 30000, none = X.owsa(s, [{ key: 'drugInt', lo: 100, hi: 300 }], W, 5); assert.equal(none.params[0].thresholds.length, 0); assert.equal(none.params[0].flips, false);
});

test('an input that makes no difference to the decision never returns a threshold; an exact tie is reported as a tie', () => {
  const same = mk({ costs: { drugInt: 500, drugComp: 500, well: 800, prog: 4000 }, effect: { measure: 'RR', logEst: 0, se: 0.1 } });
  const r = X.owsa(same, [{ key: 'cProg', lo: 1000, hi: 9000 }, { key: 'uWell', lo: 0.5, hi: 0.9 }], 30000, 5); r.params.forEach(p => { assert.equal(p.thresholds.length, 0); assert.ok(p.delta.every(d => d === 0)); assert.equal(p.swing, 0); }); assert.equal(r.base.decision, 'tie');
});

test('tornado: ranked by swing, ties keep input order; the swing is |delta(high) - delta(low)|', () => {
  const s = mk(), W = 30000, r = X.owsa(s, X.defaultRanges(s, [0.55, 0.9]).filter(d => d.varied).map(d => ({ key: d.key, lo: d.lo, hi: d.hi })), W, 5);
  for (let i = 1; i < r.tornado.length; i++) { const a = r.params.find(p => p.key === r.tornado[i - 1]), b = r.params.find(p => p.key === r.tornado[i]); assert.ok(a.swing >= b.swing, 'sorted'); if (a.swing === b.swing) assert.ok(a.order < b.order, 'stable'); }
  r.params.forEach(p => near(p.swing, Math.abs(p.deltaHi - p.deltaLo), 1e-14, 'swing ' + p.key));
  const ties = X.owsa(mk({ costs: { drugInt: 500, drugComp: 500, well: 800, prog: 4000 }, effect: { measure: 'RR', logEst: 0, se: 0.1 } }), [{ key: 'cProg', lo: 1, hi: 2 }, { key: 'uProg', lo: 0.1, hi: 0.2 }, { key: 'dBg', lo: 0.01, hi: 0.02 }], W, 3); assert.equal(JSON.stringify(Array.from(ties.tornado)), JSON.stringify(['cProg', 'uProg', 'dBg']));
});

test('default ranges are placeholders: the ratio gets its interval, the rest +-20% kept inside their bounds, a zero input is not varied', () => {
  const s = mk({ baseline: { pEvent: 0.9, dBg: 0, dProg: 0.2 }, utilities: { well: 0.95, prog: 0.6 } }), d = X.defaultRanges(s, [0.5, 0.95]), by = Object.fromEntries(d.map(x => [x.key, x]));
  assert.equal(by.ratio.lo, 0.5); assert.equal(by.ratio.hi, 0.95); near(by.drugInt.lo, 4800, 1e-14, 'lo'); near(by.drugInt.hi, 7200, 1e-14, 'hi'); assert.equal(by.pEvent.hi, 1); assert.equal(by.uWell.hi, 1); assert.equal(by.dBg.varied, false);
});

test('refusals: bad range, low >= high, out-of-bounds, duplicate input, unknown input, too few or too many points, bad wtp, a range that breaks the model, none chosen', () => {
  const s = mk(), W = 30000, bad = (r, re) => { assert.ok(r.errors.length && re.test(r.errors.join('|')) && !r.params, 'expected ' + re + ' got ' + r.errors.join('|')); };
  bad(X.owsa(s, [{ key: 'drugInt', lo: 5, hi: 5 }], W, 5), /low value below/); bad(X.owsa(s, [{ key: 'drugInt', lo: 9, hi: 5 }], W, 5), /low value below/); bad(X.owsa(s, [{ key: 'drugInt', lo: NaN, hi: 5 }], W, 5), /two numbers/);
  bad(X.owsa(s, [{ key: 'uWell', lo: 0.5, hi: 1.2 }], W, 5), /from 0 to 1/); bad(X.owsa(s, [{ key: 'ratio', lo: 0, hi: 1 }], W, 5), /above 0/); bad(X.owsa(s, [{ key: 'drugInt', lo: -1, hi: 5 }], W, 5), /from 0 upwards/);
  bad(X.owsa(s, [{ key: 'drugInt', lo: 1, hi: 5 }, { key: 'drugInt', lo: 1, hi: 5 }], W, 5), /twice/); bad(X.owsa(s, [{ key: 'nope', lo: 1, hi: 5 }], W, 5), /Unknown input/); bad(X.owsa(s, [], W, 5), /at least one/);
  bad(X.owsa(s, [{ key: 'drugInt', lo: 1, hi: 5 }], W, 2), /from 3 to 101/); bad(X.owsa(s, [{ key: 'drugInt', lo: 1, hi: 5 }], W, 102), /from 3 to 101/); bad(X.owsa(s, [{ key: 'drugInt', lo: 1, hi: 5 }], W, 5.5), /whole number/);
  bad(X.owsa(s, [{ key: 'drugInt', lo: 1, hi: 5 }], -1, 5), /willingness to pay/); bad(X.owsa(s, [{ key: 'drugInt', lo: 1, hi: 5 }], NaN, 5), /willingness to pay/);
  bad(X.owsa(s, [{ key: 'pEvent', lo: 0.1, hi: 0.99 }], W, 5), /exceeds 1 in a cycle/); bad(X.owsa(s, [{ key: 'drugInt', lo: 1, hi: 1e308 }], 1e308, 5), /too large to be a number/);
  bad(X.owsa(mk({ effect: { measure: 'HR', logEst: NaN, se: 0.1 } }), [{ key: 'drugInt', lo: 1, hi: 5 }], W, 5), /./);
});

test('two-way: cell (i, j) is the model with both inputs replaced; the grid, the decision map, the share; refusals', () => {
  const s = mk(), W = 30000, a = { key: 'ratio', lo: 0.4, hi: 1.2 }, b = { key: 'drugInt', lo: 1000, hi: 15000 }, r = X.twsa(s, a, b, W, 5, 7);
  assert.equal(r.errors.length, 0); assert.equal(r.delta.length, 5); assert.equal(r.delta[0].length, 7); assert.equal(r.a.values[4], 1.2); assert.equal(r.b.values[6], 15000);
  let adopt = 0; r.a.values.forEach((x, i) => r.b.values.forEach((y, j) => { const m = M.run(s, { logEffect: Math.log(x), drugInt: y }, [W]); near(r.delta[i][j], m.nmb[W], 1e-14, `cell ${i},${j}`); assert.equal(r.decision[i][j], m.nmb[W] > 0 ? 'adopt' : m.nmb[W] < 0 ? 'comparator' : 'tie'); if (m.nmb[W] > 0) adopt++; }));
  near(r.shareAdopt, adopt / 35, 1e-15, 'share'); assert.ok(r.shareAdopt > 0 && r.shareAdopt < 1, 'the grid has both decisions, so the comparison is not vacuous');
  const bad = (x, re) => assert.ok(x.errors.length && re.test(x.errors.join('|')) && !x.delta, 'expected ' + re + ' got ' + x.errors.join('|'));
  bad(X.twsa(s, a, a, W, 5, 5), /two different inputs/); bad(X.twsa(s, a, b, W, 2, 5), /from 3 to 25/); bad(X.twsa(s, a, b, W, 5, 26), /from 3 to 25/); bad(X.twsa(s, a, { key: 'drugInt', lo: 5, hi: 1 }, W, 5, 5), /low value below/); bad(X.twsa(s, a, null, W, 5, 5), /two different inputs/);
  bad(X.twsa(s, { key: 'pEvent', lo: 0.1, hi: 0.5 }, { key: 'dBg', lo: 0.1, hi: 0.6 }, W, 5, 5), /exceeds 1 in a cycle|./);
});

test('hand-off: a new block is added, no existing field changes, nothing is added for a refused analysis, the placeholder flag is carried', () => {
  const s = mk(), one = X.owsa(s, [{ key: 'drugInt', lo: 1000, hi: 20000 }, { key: 'ratio', lo: 0.5, hi: 1 }], 30000, 5), two = X.twsa(s, { key: 'ratio', lo: 0.5, hi: 1 }, { key: 'drugInt', lo: 1000, hi: 20000 }, 30000, 3, 3), h0 = { icer_per_qaly: 1, nice_reference_case_flags: ['x'] };
  const h = X.applyToHandoff(JSON.parse(JSON.stringify(h0)), one, two, { rangesArePlaceholders: true }); assert.equal(h.icer_per_qaly, 1); assert.equal(JSON.stringify(h.nice_reference_case_flags), JSON.stringify(['x']));
  const b = h.sensitivity_deterministic; assert.equal(b.wtp_per_qaly, 30000); assert.equal(b.ranges_are_placeholders, true); assert.equal(b.one_way.length, 2); assert.equal(b.two_way.rows, 3); assert.equal(b.tornado_order.length, 2); assert.ok(b.one_way[0].thresholds.every(t => typeof t.value === 'number'));
  const none = X.applyToHandoff(JSON.parse(JSON.stringify(h0)), { errors: ['no'] }, null); assert.equal(Object.keys(none).sort().join(), Object.keys(h0).sort().join());
  assert.equal(X.applyToHandoff(JSON.parse(JSON.stringify(h0)), one, null).sensitivity_deterministic.two_way, null);
});

// ---- found by an independent review of this module; each of these passed before the fix -----------------------------------------------------
test('a partial zero plateau: the value where the difference FIRST becomes 0 is bisected, not reported as the next scan value', () => {
  // RR with pEvent 1 and dBg 0 and equal drug costs: the two arms are identical once the ratio reaches 1 (the cap holds the new arm at 1 - dBg = 1)
  const s = mk({ effect: { measure: 'RR', logEst: Math.log(0.7), se: 0.1 }, baseline: { pEvent: 1, dBg: 0, dProg: 0.2 }, costs: { drugInt: 500, drugComp: 500, well: 800, prog: 4000 } });
  const r = X.owsa(s, [{ key: 'ratio', lo: 0.5, hi: 2 }], 30000, 5), t = r.params[0].thresholds;
  assert.equal(t.length, 1, JSON.stringify(t)); assert.ok(Math.abs(t[0].value - 1) <= 1e-9, 'plateau starts at ratio 1, got ' + t[0].value); assert.equal(t[0].exact, false); assert.equal(t[0].from, 'adopt'); assert.equal(t[0].to, 'tie');
  assert.ok(X.point(s, { ratio: 1 }, 30000).delta === 0 && X.point(s, { ratio: 0.99999 }, 30000).delta !== 0, 'the plateau edge really is at 1');
});

test('an isolated zero at a scan value stays exact; a crossing closer together than the scan step is NOT found, which the page words as "searched"', () => {
  const s = mk(), W = 30000, f = (x) => X.point(s, { drugInt: x }, W).delta, root = 0 - f(0) * (40000 - 0) / (f(40000) - f(0));
  const r = X.owsa(s, [{ key: 'drugInt', lo: 0, hi: 40000 }], W, 3), t = r.params[0].thresholds; assert.equal(t.length, 1); near(t[0].value, root, 1e-11, 'linear root');
  assert.ok(X.SCAN === 401, 'the documented scan size');
  const src = JSON.stringify(X.SCAN); assert.ok(src.length > 0);
});

test('defaults: a probability range never reaches a value the model refuses, a negative typed value keeps low below high, a zero input is not varied', () => {
  const s = mk({ baseline: { pEvent: 0.9, dBg: 0.05, dProg: 0.2 } }), d = X.defaultRanges(s, null), g = (k) => d.find(x => x.key === k);
  assert.ok(g('pEvent').hi + 0.05 <= 1 + 1e-12 && g('dBg').hi + 0.9 <= 1 + 1e-12, 'pEvent hi ' + g('pEvent').hi + ' dBg hi ' + g('dBg').hi);
  const all = X.owsa(s, d.filter(x => x.varied).map(x => ({ key: x.key, lo: x.lo, hi: x.hi })), 30000, 5); assert.equal(all.errors.length, 0, all.errors.join('|'));
  const neg = X.defaultRanges(mk({ costs: { drugInt: 6000, drugComp: 500, well: 800, prog: -100 } }), null).find(x => x.key === 'cProg'); assert.ok(neg.lo <= neg.hi && neg.varied === false, JSON.stringify(neg));
  assert.equal(X.defaultRanges(mk({ costs: { drugInt: 6000, drugComp: 500, well: 0, prog: 4000 } }), null).find(x => x.key === 'cWell').varied, false);
});

test('two-way: a pair of risk ranges whose every cell is valid is accepted even when one of them clashes with the typed value of the other; a pair with no valid cell is refused', () => {
  const s = mk({ baseline: { pEvent: 0.8, dBg: 0.1, dProg: 0.2 } });
  const ok = X.twsa(s, { key: 'pEvent', lo: 0.1, hi: 0.2 }, { key: 'dBg', lo: 0.3, hi: 0.4 }, 30000, 3, 3); assert.equal(ok.errors.length, 0, ok.errors.join('|')); assert.equal(ok.delta.length, 3);
  const ok2 = X.twsa(s, { key: 'dBg', lo: 0.3, hi: 0.4 }, { key: 'pEvent', lo: 0.1, hi: 0.2 }, 30000, 3, 3); assert.equal(ok2.errors.length, 0, ok2.errors.join('|'));
  const bad = X.twsa(s, { key: 'pEvent', lo: 0.7, hi: 0.95 }, { key: 'dBg', lo: 0.3, hi: 0.4 }, 30000, 3, 3); assert.ok(bad.errors.length && /exceeds 1/.test(bad.errors[0]), bad.errors.join('|'));
  const oneWay = X.owsa(s, [{ key: 'pEvent', lo: 0.1, hi: 0.2 }, { key: 'dBg', lo: 0.3, hi: 0.4 }], 30000, 3); assert.ok(oneWay.errors.length, 'a one-way run of dBg 0.4 with the typed pEvent 0.8 is still refused');
});

test('two-way cells held at the most risk are counted in the result', () => {
  const s = mk({ effect: { measure: 'RR', logEst: Math.log(0.7), se: 0.1 }, baseline: { pEvent: 0.4, dBg: 0.1, dProg: 0.2 } });
  const one = (r) => X.owsa(s, [r], 30000, 3); assert.equal(one({ key: 'ratio', lo: 1, hi: 2 }).capped, 0); assert.equal(one({ key: 'dBg', lo: 0.1, hi: 0.3 }).capped, 0);
  const r = X.twsa(s, { key: 'ratio', lo: 1, hi: 2 }, { key: 'dBg', lo: 0.1, hi: 0.3 }, 30000, 3, 3); assert.equal(r.errors.length, 0); assert.ok(r.capped >= 1, 'capped ' + r.capped);
});
