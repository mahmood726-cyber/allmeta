// Cluster wild bootstrap (rve-meta/cwb.js) against wildmeta 0.3.2 with robumeta 2.1, R 4.6.0.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const C = require(path.join(__dirname, '../cwb.js')), UI = require(path.join(__dirname, '../cwb-ui.js'));
const text = '1,.45,.04,1,6;1,.38,.05,1,6;1,.55,.06,1,6;2,.22,.03,1,12;2,.31,.04,1,12;3,.18,.02,0,18;3,.25,.03,0,18;3,.30,.04,0,18;' +
  '4,.60,.05,1,4;4,.55,.06,1,4;5,.12,.02,0,24;5,.20,.03,0,24;5,.16,.025,0,24;6,.4,.05,0,8;7,.1,.03,1,20;7,.5,.03,1,21;8,.3,.02,0,3;9,.2,.05,1,9;10,-.1,.04,0,15;10,.7,.04,0,15';
const rows = text.split(';').map((l) => { const v = l.split(',').map(Number); return { cluster: v[0], yi: v[1], vi: v[2], X: [1, v[3], v[4]] }; });

test('F and the largest bootstrap F values equal wildmeta', () => {
  // attr(Wald_test_cwb(...), "original") and the top three attr(, "bootstraps") at R = 999, seed 1
  const ref = [[[1], 1.654734, [29.53307, 25.50599, 23.52709]], [[2], 9.373089, [22.98706, 21.07813, 19.77070]],
    [[1, 2], 5.167868, [22.65641, 22.46027, 22.37711]], [[0], 57.85458, [110.76183, 78.89567, 73.78489]]];
  for (const [coef, F, top] of ref) {
    const r = C.test(rows, coef, null, { keep: true });
    assert.ok(Math.abs(r.F / F - 1) < 1e-6, `${coef}: ${r.F}`);
    for (const t of top) assert.ok(r.distribution.some((f) => Math.abs(f / t - 1) < 1e-6), `${coef}: ${t} is not an enumerated value`);
  }
});

test('the exact p-value agrees with 999 random patterns of wildmeta within 4 Monte Carlo SE', () => {
  for (const [coef, p] of [[[1], 0.3403403], [[2], 0.08708709], [[1, 2], 0.1601602], [[0], 0.03803804]]) {
    const r = C.test(rows, coef);
    assert.equal(r.exact, true); assert.equal(r.patterns, 512); assert.equal(r.singular, 0);
    assert.ok(Math.abs(r.p - p) < 4 * Math.sqrt(r.p * (1 - r.p) / 999), `${coef}: ${r.p} against ${p}`);
  }
});

test('random patterns approach the exact p-value and are reproducible', () => {
  const e = C.test(rows, [2]).p, o = { maxExact: 5, draws: 9999, seed: 3 }, a = C.test(rows, [2], null, o);
  assert.equal(a.exact, false);
  assert.equal(a.p, C.test(rows, [2], null, o).p);
  assert.ok(Math.abs(a.p - e) < 4 * Math.sqrt(e * (1 - e) / 9999));
});

test('the interval inverts the test', () => {
  const i = C.interval(rows, 2), w = i.upper - i.lower;
  assert.ok(i.lower < i.estimate && i.estimate < i.upper);
  for (const [v, inside] of [[i.lower + 0.01 * w, true], [i.upper - 0.01 * w, true], [i.lower - 0.01 * w, false], [i.upper + 0.01 * w, false]])
    assert.equal(C.test(rows, [2], [v]).p > 0.05, inside, String(v));
});

test('too few clusters: no 5% rejection is possible and the interval is open', () => {
  const few = rows.filter((r) => r.cluster <= 5).map((r) => ({ ...r, X: [1] }));
  assert.ok(C.test(few, [0]).p >= 1 / 16);
  const i = C.interval(few, 0);
  assert.equal(i.lower, null); assert.equal(i.upper, null);
});

test('refusals and settings', () => {
  assert.throws(() => C.test(rows.filter((r) => r.cluster <= 3), [1]), /more clusters/);
  assert.throws(() => C.test(rows.map((r) => ({ ...r, X: [1, 1, 2] })), [1]), /collinear/);
  for (const bad of ['', 'x', '10', '2.5', '20000']) assert.throws(() => UI.parseDraws(bad), /whole number/);
  for (const bad of ['', '-1', '1.5']) assert.throws(() => UI.parseSeed(bad), /whole number/);
});

test('R script holds the data, the constraint and the app result', () => {
  const s = UI.rScript({ rows, test: [1, 2], coefNames: ['Intercept', 'a', 'b'], opts: { rho: 0.8, seed: 1 }, result: C.test(rows, [1, 2]) });
  assert.match(s, /constrain_zero\(c\(2, 3\)\)/); assert.match(s, /p = 0\.15234375 \(exact, 512/); assert.match(s, /Wald_test_cwb/);
});
