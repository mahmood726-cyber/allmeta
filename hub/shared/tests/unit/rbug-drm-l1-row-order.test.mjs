// dosresmeta 2.2.0 register I007 (rows of one study that are not adjacent are silently mismatched: pooled
// slope -0.00047 instead of -0.00437 with two rows moved; reproduced here in R 4.5.1) and I099 (the first
// row is taken as the reference). The page groups rows by study label and finds the reference by its blank
// SE, so the order of the rows should not matter. These tests drive the real page parser and engine.
//
// What was measured (lane l1, 4 datasets x 8 orders x 63 model/covariance/approach/method cells):
//   fixed effect and method of moments: largest relative change 6.0e-13
//   REML and ML: up to 3.3e-7 (coefficients 1.2e-7). The optimiser stops at dosresmeta's tolerance
//     (reltol sqrt(eps)), and summation order moves that stopping point. With polish: true, 4.5e-12.
//   Paule-Mandel / DerSimonian-Laird path (DR.fit): 5.4e-15
// So the page does not show these specific faults on the tested inputs; REML/ML agree to 6 figures, not 12.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEngine, loadParse, EXAMPLE, cells, shuffled } from './helpers/rbug-drm-l1.mjs';

const DR = loadEngine(), parse = loadParse();
const ids = [...new Set(EXAMPLE.map((l) => cells(l)[0]))], of = (id) => EXAMPLE.filter((l) => cells(l)[0] === id);
const isRef = (l) => cells(l)[5] === '';
const ORDERS = {
  // the register's example: alcohol_cvd[c(1:3, 6:9, 4:5, 10:25), ]
  'two rows of study 1 moved behind study 2': [0, 1, 2, 5, 6, 7, 8, 3, 4, ...Array.from({ length: 16 }, (_, i) => i + 9)].map((i) => EXAMPLE[i]),
  'studies interleaved row by row': Array.from({ length: 5 }, (_, k) => ids.map((id) => of(id)[k]).filter(Boolean)).flat(),
  'rows reversed within each study': ids.flatMap((id) => of(id).slice().reverse()),
  'reference row last in each study': ids.flatMap((id) => of(id).filter((l) => !isRef(l)).concat(of(id).filter(isRef))),
  'studies in reverse order': ids.slice().reverse().flatMap(of),
  'whole dataset shuffled (seed 1)': shuffled(EXAMPLE, 1), 'whole dataset shuffled (seed 2)': shuffled(EXAMPLE, 2), 'whole dataset shuffled (seed 3)': shuffled(EXAMPLE, 3),
};
function numbers(r) {
  const o = [], push = (x) => { if (x == null) return; if (Array.isArray(x)) x.forEach(push); else if (typeof x === 'number') o.push(x); };
  push(r.coef); push(r.vcov); push(r.Psi); push(r.logLik); if (r.qtest) { push(r.qtest.Q); push(r.qtest.p); } push(r.I2); push(r.wald.chi2); push([r.gof.D, r.gof.R2]);
  push(r.predict([20, r.doseRange[1]], r.doseRange[0]).map((p) => [p.logRR, p.se]));
  return o;
}
const worst = (a, b) => { assert.equal(a.length, b.length); return Math.max(...a.map((x, i) => Math.abs(x - b[i]) / Math.max(Math.abs(x), Math.abs(b[i]), 1e-8))); };
const fitText = (lines, opts) => DR.fitDR(parse(lines.join('\n'), opts.covariance), opts);

test('I007 the register example: moving two rows does not change the pooled slope', () => {
  const a = fitText(EXAMPLE, { covariance: 'gl' }), b = fitText(ORDERS['two rows of study 1 moved behind study 2'], { covariance: 'gl' });
  assert.equal(a.ok && b.ok, true);
  assert.ok(Math.abs(a.coef[0] - -0.0043654166) < 5e-10, String(a.coef[0])); // dosresmeta, rows in order: -0.0043654118 (unrounded data)
  assert.ok(Math.abs(b.coef[0] - a.coef[0]) < 1e-9, `moved ${b.coef[0]} v ordered ${a.coef[0]}`); // dosresmeta: -0.00046591284
  assert.equal(b.k, 6); assert.equal(b.nobs, 19);
});

test('I007 parser: every order gives the same studies, rows and reference rows', () => {
  const key = (st) => JSON.stringify(st.map((s) => ({ id: s.id, rows: s.rows.map((r) => JSON.stringify(r)).sort() })).sort((x, y) => (x.id < y.id ? -1 : 1)));
  const base = key(parse(EXAMPLE.join('\n')));
  for (const [name, lines] of Object.entries(ORDERS)) {
    assert.equal(lines.length, 25, name);
    assert.equal(key(parse(lines.join('\n'))), base, name);
  }
});

const MODELS = [{ model: 'linear' }, { model: 'quadratic' }, { model: 'rcs', knots: 3 }];
for (const covariance of ['gl', 'h', 'indep']) {
  test(`I007 ${covariance}: fixed effect and method of moments are identical in every order (1e-11)`, () => {
    let max = 0;
    for (const m of MODELS) for (const [proc, method] of [['2stage', 'fixed'], ['2stage', 'mm'], ['1stage', 'fixed']]) {
      const opts = { ...m, covariance, proc, method }, base = fitText(EXAMPLE, opts);
      assert.equal(base.ok, true, base.error);
      for (const [name, lines] of Object.entries(ORDERS)) {
        const r = fitText(lines, opts); assert.equal(r.ok, true, name + ': ' + r.error);
        const d = worst(numbers(base), numbers(r)); max = Math.max(max, d);
        assert.ok(d < 1e-11, `${m.model} ${proc} ${method}, ${name}: relative change ${d}`);
      }
    }
    assert.ok(max < 1e-11);
  });
  test(`I007 ${covariance}: REML and ML agree to the optimiser's tolerance (1e-5), and to 1e-9 when carried to the optimum`, () => {
    for (const m of MODELS) for (const [proc, method] of [['2stage', 'reml'], ['2stage', 'ml'], ['1stage', 'reml'], ['1stage', 'ml']]) {
      const opts = { ...m, covariance, proc, method }, base = fitText(EXAMPLE, opts);
      assert.equal(base.ok, true, base.error);
      for (const [name, lines] of Object.entries(ORDERS)) {
        const r = fitText(lines, opts); assert.equal(r.ok, true, name + ': ' + r.error);
        assert.ok(worst(numbers(base), numbers(r)) < 1e-5, `${m.model} ${proc} ${method}, ${name}`);
        assert.ok(Math.abs(r.coef[0] - base.coef[0]) < 1e-6 * Math.abs(base.coef[0]), `${m.model} ${proc} ${method}, ${name}: coefficient`);
      }
    }
    // carried to the exact optimum, the order no longer shows (linear and quadratic; two orders)
    for (const m of MODELS.slice(0, 2)) for (const proc of ['2stage', '1stage']) {
      const opts = { ...m, covariance, proc, method: 'reml', polish: true }, base = fitText(EXAMPLE, opts);
      for (const name of ['studies interleaved row by row', 'whole dataset shuffled (seed 2)']) {
        const r = fitText(ORDERS[name], opts);
        assert.ok(worst(numbers(base), numbers(r)) < 1e-9, `polished ${m.model} ${proc}, ${name}: ${worst(numbers(base), numbers(r))}`);
      }
    }
  });
}

test('I007 Paule-Mandel, DerSimonian-Laird, REML and fixed effect on the older linear-trend path (DR.fit)', () => {
  for (const method of ['PM', 'DL', 'REML', 'FE']) {
    const base = DR.fit(parse(EXAMPLE.join('\n')).map((s) => s.rows), { method });
    assert.equal(base.k, 6);
    for (const [name, lines] of Object.entries(ORDERS)) {
      const r = DR.fit(parse(lines.join('\n')).map((s) => s.rows), { method });
      assert.equal(r.k, 6, name);
      for (const f of ['slope', 'se', 'tau2']) assert.ok(Math.abs(r[f] - base[f]) <= 1e-12 * Math.max(Math.abs(base[f]), 1e-8), `${method} ${f}, ${name}: ${r[f]} v ${base[f]}`);
    }
  }
});

test('I099 the reference row is found by its blank SE, wherever it is, and need not be the lowest dose', () => {
  // study 1 re-expressed against its 27 g/day row: log RRs shift by a constant, the slope of a line does not
  // change under independent covariance if the variances are kept (a pure relabelling check of the design)
  const st = parse(EXAMPLE.join('\n'), 'indep');
  const s1 = st[0].rows, moved = JSON.parse(JSON.stringify(st));
  moved[0].rows = s1.slice().reverse();
  const a = DR.fitDR(st, { covariance: 'indep', method: 'fixed' }), b = DR.fitDR(moved, { covariance: 'indep', method: 'fixed' });
  assert.ok(Math.abs(a.coef[0] - b.coef[0]) < 1e-15);
  assert.equal(a.studies[0].refDose, 0); assert.equal(b.studies[0].refDose, 0);
  // a study whose reference is its highest dose: doses are measured from that reference
  const top = [{ id: 'T', rows: [{ dose: 30, cases: 50, n: 200, logrr: 0, se: null, type: 'cc' }, { dose: 10, cases: 40, n: 200, logrr: -0.2, se: 0.2, type: 'cc' }, { dose: 0, cases: 30, n: 200, logrr: -0.6, se: 0.25, type: 'cc' }] }];
  const t = DR.fitDR(top, { covariance: 'indep' });
  assert.equal(t.studies[0].refDose, 30);
  // weighted least squares through the origin by hand: x = -20, -30; y = -0.2, -0.6; w = 25, 16
  const exact = (25 * -20 * -0.2 + 16 * -30 * -0.6) / (25 * 400 + 16 * 900);
  assert.ok(Math.abs(t.coef[0] - exact) < 1e-15, `${t.coef[0]} v ${exact}`);
});
