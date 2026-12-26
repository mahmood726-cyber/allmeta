// dosresmeta fault register, lane l4: is the frozen R reference (724 combinations, dosresmeta 2.2.0) generated
// in one of the register's fault regimes? Facts about the fixture are pinned here so that the paper sentence
// "agreed with dosresmeta in 724 of 724 combinations" can be read with the right qualifiers.
//   regime 1 (I-row order): rows of a study not adjacent in the data fed to R            -> not present
//   regime 2 (I016): fractional polynomial predict() without explicit shift and scale     -> not in this corpus
//   regime 3 (I015, I073): "converged" fits that sit below the maximum of their likelihood -> present, counted
//   regime 5: predict() with the default reference and a first row that is not the lowest  -> not present
//   regime 6 (I023, I024): per-coefficient Q with df = studies - terms, and Q on 0 df      -> present, counted
// Shipped-data conventions (I203, I204, I084, I085) are pinned on the engine at the end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('shared/dose-response.js', root), 'utf8'), ctx);
const DR = ctx.AlmDoseResponse;
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const corpus = read('dose-response-ma/validate/corpus/reference.json');
const fixture = read('hub/shared/tests/_dr_parity_fixture.json');
const fp = read('dose-response-ma/validate/fracpol-reference.json');
const studiesOf = (rows) => { const by = new Map(); for (const r of rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [], mod: r.mod }); by.get(r.id).rows.push(r); } return [...by.values()]; };
const optsOf = (f, extra) => ({ model: f.model.startsWith('rcs') ? 'rcs' : f.model, knots: f.model.startsWith('rcs') ? +f.model.slice(3) : undefined,
  covariance: f.covariance, proc: f.proc, method: f.method, mod: !!f.mod, ...extra });
const contiguous = (rows) => { const seen = new Set(); let last; for (const r of rows) { if (r.id !== last) { if (seen.has(r.id)) return false; seen.add(r.id); last = r.id; } } return true; };

test('regime 1: in every reference data set the rows of a study are adjacent', () => {
  for (const set of [corpus.datasets, fixture.datasets, fp.datasets]) for (const ds of set) assert.ok(contiguous(ds.rows), ds.dataset);
  assert.equal(corpus.datasets.length, 17); assert.equal(fixture.datasets.length, 16); assert.equal(fp.datasets.length, 19);
});

test('regimes 2 and 5: corpus predictions are on splines and polynomials, against an explicit lowest-dose reference', () => {
  const models = new Set(); let withPred = 0;
  for (const ds of corpus.datasets) {
    const lo = Math.min(...ds.rows.map((r) => r.dose));
    for (const f of ds.fits) { models.add(f.model); if (!f.ok || !f.pred) continue; withPred++;
      assert.equal(f.pred.dose[0], lo, `${ds.dataset}: the reference dose is the lowest dose`); assert.equal(f.pred.pred[0], 0); assert.equal(f.pred.se[0], 0); }
  }
  assert.deepEqual([...models].sort(), ['linear', 'quadratic', 'rcs3', 'rcs4', 'rcs5'], 'no fractional polynomial in the 724 combinations');
  assert.equal(withPred, 572); // 576 fitted less the 4 meta-regression fits, which carry no prediction
  // Three data sets have a study whose first row (the reference) is not its lowest dose; the reference above is
  // still the lowest dose of the data set, given explicitly (xref) by the generator.
  const refNotLowest = corpus.datasets.filter((ds) => studiesOf(ds.rows).some((s) => { const ref = s.rows.find((r) => !r.se); return ref.dose > Math.min(...s.rows.map((r) => r.dose)); })).map((d) => d.dataset);
  assert.deepEqual(refNotLowest, ['coffee_cancer', 'coffee_cvd', 'coffee_mort']);
  // Fractional polynomial reference: the grid starts at the lowest dose; the reference records, separately, what
  // predict() gives when shift and scale are left to be recomputed from newdata (differs in 14 of 19 data sets).
  let differ = 0, worst = 0;
  for (const d of fp.datasets) { assert.equal(d.grid[0], Math.min(...d.rows.map((r) => r.dose)));
    const p = d.predictDefault; if (!Array.isArray(p.newdataDefault)) continue;
    const g = Math.max(...p.newdataDefault.map((v, i) => Math.abs(v - p.explicit[i]))); if (g > 1e-6) differ++; worst = Math.max(worst, g); }
  assert.equal(differ, 14); assert.ok(Math.abs(worst - 0.7341) < 1e-4);
});

test('regime 3: pinned two-stage REML/ML fits that R calls converged but that are below the maximum', () => {
  const off = [], all = [];
  for (const ds of corpus.datasets) { const st = studiesOf(ds.rows);
    for (const f of ds.fits) { if (!f.ok || f.proc !== '2stage' || !(f.method === 'reml' || f.method === 'ml')) continue;
      assert.equal(f.converged, true, 'R reports convergence for every two-stage fit in the corpus');
      const p = DR.fitDR(st, optsOf(f, { polish: true })); assert.equal(p.ok, true, p.error);
      const n = f.coef.length, d = Math.max(...f.coef.map((c, i) => Math.abs(p.coef[i] - c) / Math.sqrt(f.vcov[i * n + i])));
      assert.ok(p.logLik - f.logLik > -1e-9, 'the fit carried to the optimum is never below the pinned log-likelihood');
      all.push(d); if (d > 1e-3) off.push(`${ds.dataset}/${f.model}/${f.method}${f.mod ? '~' + f.mod : ''}`); } }
  assert.equal(all.length, 165);
  assert.deepEqual(off.sort(), ['alcohol_esoph/quadratic/ml', 'alcohol_esoph/quadratic/reml', 'alcohol_lc/quadratic/ml', 'alcohol_lc/quadratic/reml',
    'coffee_mort/rcs3/ml', 'oc_breast/quadratic/reml', 'process_bc/quadratic/reml', 'red_bc/quadratic/ml'], '8 of 165 are more than 0.001 SE from the maximum');
  assert.equal(all.filter((d) => d > 0.1).length, 4);
});

test('regime 3: alcohol_esoph quadratic two-stage ML, pinned value against the maximum found independently in R', () => {
  // Lane evidence a3_r.R (own log-likelihood in base R, BFGS from six starts on rescaled coefficients):
  //   dosresmeta, converged = TRUE: 0.0476901, -0.000311939, logLik 115.049622
  //   maximum:                      0.0391624, -0.000106043, logLik 118.360510 (3.311 higher)
  //   dosresmeta with the dose divided by 10, back on the original scale: 0.0391521, -0.000106038
  const ds = corpus.datasets.find((d) => d.dataset === 'alcohol_esoph'), st = studiesOf(ds.rows);
  const f = ds.fits.find((x) => x.model === 'quadratic' && x.covariance === 'gl' && x.proc === '2stage' && x.method === 'ml');
  assert.ok(Math.abs(f.coef[0] - 0.0476901) < 5e-8 && Math.abs(f.coef[1] + 0.000311939) < 5e-10 && Math.abs(f.logLik - 115.049622) < 5e-7);
  const page = DR.fitDR(st, optsOf(f)), best = DR.fitDR(st, optsOf(f, { polish: true }));
  assert.ok(Math.abs(page.coef[1] - f.coef[1]) < 1e-3 * Math.sqrt(f.vcov[3]), 'default engine fit stops where dosresmeta stops');
  // Two independent R checks: dosresmeta itself with the dose in other units (tight), and the base-R search (0.002 SE).
  assert.ok(Math.abs(best.coef[0] - 0.0391521) < 5e-7 && Math.abs(best.coef[1] + 0.000106038) < 5e-9, `optimum ${best.coef}`);
  assert.ok(Math.abs(best.coef[0] - 0.0391624) < 0.002 * 0.009818 && Math.abs(best.coef[1] + 0.000106043) < 0.002 * 3.177e-5, `optimum ${best.coef}`);
  assert.ok(Math.abs(best.logLik - f.logLik - 3.311) < 2e-3);
  assert.ok(Math.abs(best.coef[1] - f.coef[1]) / Math.sqrt(f.vcov[3]) > 1.5, 'the quadratic coefficient is 1.58 pinned SE from the maximum');
});

test('regime 3: one-stage REML/ML, counts of pinned fits by the convergence flag R reported', () => {
  let yes = 0, no = 0;
  for (const ds of corpus.datasets) for (const f of ds.fits) if (f.ok && f.proc === '1stage' && (f.method === 'reml' || f.method === 'ml')) { if (f.converged) yes++; else no++; }
  assert.deepEqual([yes, no], [109, 120]); // paper_values.json: R_one_stage_not_converged = 120
});

test('regime 6: per-coefficient Q tests are pinned with df = studies - terms (I023); four have 0 df (I024)', () => {
  let withQ = 0, perCoef = 0, zeroDf = 0, pvals = 0;
  for (const ds of corpus.datasets) for (const f of ds.fits) { if (!f.ok || !f.qtest) continue; withQ++;
    if (f.qtest.Q.length > 1) { perCoef++;
      if (!f.mod) { const q = f.coef.length; assert.equal(f.qtest.df[0], q * (ds.k - 1));
        for (let j = 1; j < f.qtest.df.length; j++) { assert.equal(f.qtest.df[j], ds.k - q, `${ds.dataset}/${f.model}: df is studies minus terms`); pvals++; } } }
    if (f.qtest.df.some((d) => d === 0)) zeroDf++; }
  assert.deepEqual([withQ, perCoef, zeroDf, pvals], [267, 172, 4, 371]);
});

test('I204: a reference row with SE blank, null or 0 gives the same fit', () => {
  const ds = corpus.datasets.find((d) => d.dataset === 'alcohol_cvd'); // shipped with NA reference SEs
  const variants = [null, 0, '', undefined].map((v) => studiesOf(ds.rows.map((r) => (r.se ? r : { ...r, se: v }))));
  for (const o of [{ covariance: 'gl', method: 'reml' }, { covariance: 'h', method: 'fixed' }, { covariance: 'indep', proc: '1stage', method: 'fixed' }]) {
    const base = DR.fitDR(variants[0], { model: 'linear', ...o }); assert.equal(base.ok, true, base.error);
    for (const v of variants.slice(1)) { const r = DR.fitDR(v, { model: 'linear', ...o }); assert.equal(r.ok, true, r.error); assert.deepEqual(Array.from(r.coef), Array.from(base.coef)); assert.deepEqual(r.vcov.map((x) => Array.from(x)), base.vcov.map((x) => Array.from(x))); }
  }
});

test('I203: a reference row that is not first, and doses out of order, do not change the fit', () => {
  // coffee_cancer study 6 is shipped with its reference (1.5 cups) first and the lowest dose (0) second.
  const ds = corpus.datasets.find((d) => d.dataset === 'coffee_cancer'), st = studiesOf(ds.rows);
  const s6 = st.find((s) => s.id === '6'); assert.equal(s6.rows[0].dose, 1.5); assert.ok(!s6.rows[0].se); assert.equal(s6.rows[1].dose, 0);
  const reorder = (f) => st.map((s) => ({ ...s, rows: f(s.rows.slice()) }));
  const shapes = { sorted: (r) => r.sort((a, b) => a.dose - b.dose), reversed: (r) => r.reverse(), referenceLast: (r) => [...r.filter((x) => x.se), ...r.filter((x) => !x.se)] };
  for (const o of [{ model: 'linear', covariance: 'gl', proc: '2stage', method: 'reml' }, { model: 'quadratic', covariance: 'gl', proc: '1stage', method: 'fixed' }, { model: 'rcs', knots: 3, covariance: 'indep', proc: '2stage', method: 'fixed' }]) {
    const base = DR.fitDR(st, o); assert.equal(base.ok, true, base.error);
    for (const [name, f] of Object.entries(shapes)) { const r = DR.fitDR(reorder(f), o); assert.equal(r.ok, true, r.error);
      r.coef.forEach((c, i) => assert.ok(Math.abs(c - base.coef[i]) <= 1e-7 * Math.sqrt(base.vcov[i][i]), `${o.model}/${name}: coefficient ${i} ${c} against ${base.coef[i]}`));
      assert.ok(Math.abs(r.vcov[0][0] / base.vcov[0][0] - 1) < 1e-7, `${o.model}/${name}: variance`); }
  }
});

test('I084/I085: a study without case or total counts is named and excluded, never fitted with a missing value', () => {
  // dosresmeta stops red_bc and process_bc as shipped with "missing value where TRUE/FALSE needed".
  const ds = corpus.datasets.find((d) => d.dataset === 'red_bc');
  assert.deepEqual(ds.excluded_ids, ['10', '11', '14', '7', '8']); assert.deepEqual(corpus.datasets.find((d) => d.dataset === 'process_bc').excluded_ids, ['10', '11', '7', '8']);
  const st = studiesOf(ds.rows), broken = JSON.parse(JSON.stringify(st));
  broken[0].rows[1].cases = null; broken[1].rows.forEach((r) => { r.n = ''; });
  for (const covariance of ['gl', 'h']) {
    const r = DR.fitDR(broken, { model: 'linear', covariance, method: 'fixed' });
    assert.deepEqual(Array.from(r.excluded, (e) => e.id), [st[0].id, st[1].id]);
    assert.match(r.excluded[0].reason, /row 2: cases must be finite/);
    if (r.ok) assert.ok(r.coef.every(Number.isFinite) && r.k === st.length - 2);
  }
  // Counts are not needed for independent covariance: the same rows fit, as dosresmeta allows.
  const indep = DR.fitDR(broken, { model: 'linear', covariance: 'indep', method: 'fixed' }), full = DR.fitDR(st, { model: 'linear', covariance: 'indep', method: 'fixed' });
  assert.equal(indep.ok, true, indep.error); assert.equal(indep.excluded.length, 0); assert.equal(indep.coef[0], full.coef[0]);
  // The page refuses the whole analysis when any study is excluded (it does not silently pool the rest).
  const page = readFileSync(new URL('dose-response-ma/index.html', root), 'utf8');
  assert.match(page, /if \(!r\.ok \|\| r\.excluded\.length\) \{/);
  assert.match(page, /All studies must be usable; analysis refused\./);
});
