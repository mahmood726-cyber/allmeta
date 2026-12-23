// heterogeneity/tau2-more-panel.js (HSk, PMM, DLIT, SJIT, GENQ, GENQM) against metafor 4.8-0 rma()
// (heterogeneity/validate/tau2-more-reference.R, .json): every fit with R's default control and with tight control.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const P = require(join(root, 'heterogeneity', 'tau2-more-panel.js'));
const core = require(join(root, 'shared', 'ma-core.js'));
const ref = JSON.parse(readFileSync(join(root, 'heterogeneity', 'validate', 'tau2-more-reference.json'), 'utf8'));
const sets = new Map(ref.sets.map((s) => [s.set, s]));
const id = (f) => `${f.set}/${f.method}/${f.weights}/${f.control}`;
const fits = new Map(ref.fits.map((f) => [id(f), f]));
const rel = (a, b, floor) => (a === b ? 0 : Math.abs(a - b) / Math.max(floor || 0, Math.abs(b)));
const cache = new Map();
const page = (f) => { const key = `${f.set}/${f.method}/${f.weights}`; if (!cache.has(key)) { const s = sets.get(f.set); cache.set(key, P.estimate(s.yi, s.vi, f.method, { weights: f.weights || undefined, maxWork: 5e9 })); } return cache.get(key); };
const unit = (f) => Math.max(...sets.get(f.set).vi);
const ours = (m) => ref.fits.filter((f) => P.METHODS.includes(f.method) && (!m || m.includes(f.method)));
// compares every reported quantity of a fit with what the page has for that tau^2
function same(r, f, tau2, pooled, se, tol, label) {
  const u = unit(f);
  assert.ok(rel(tau2, f.tau2, 1e-9 * u) < tol, `${label} tau2 ${tau2} ${f.tau2}`);
  assert.ok(rel(se, f['se.tau2'], 1e-9 * u) < tol, `${label} se ${se} ${f['se.tau2']}`);
  assert.ok(rel(pooled.est, f.beta, 1e-6 * Math.sqrt(u)) < tol, `${label} beta`);
  assert.ok(rel(pooled.se, f.se) < tol, `${label} se(beta)`);
  assert.ok(rel(pooled.lower, f['ci.lb'], 1e-6 * Math.sqrt(u)) < tol && rel(pooled.upper, f['ci.ub'], 1e-6 * Math.sqrt(u)) < tol, `${label} ci`);
}

test('reference: 48 data sets, 1,104 fits by metafor 4.8-0', () => {
  assert.equal(ref.sets.length, 48); assert.equal(ref.fits.length, 1104);
  assert.match(ref.provenance.versions.metafor, /^4\.8/);
  assert.equal(ours().length, 48 * 20);
});

test('HSk and GENQ (closed form): equal rma() to 1e-11 with either control, including SE, I2, H2 and the pooled estimate', () => {
  let n = 0;
  for (const f of ours(['HSk', 'GENQ'])) {
    const r = page(f); n++;
    same(r, f, r.tau2, r.pooled, r.se, 1e-11, id(f));
    assert.ok(Math.abs(r.I2 - f.I2) < 1e-9 && rel(r.H2, f.H2) < 1e-11, `${id(f)} I2 H2`);
  }
  assert.equal(n, 48 * 2 + 48 * 3 * 2);
});

test('GENQ with equal weights is HE and with 1/variance is DL (the page\'s existing estimators)', () => {
  for (const s of ref.sets) {
    const he = P.estimate(s.yi, s.vi, 'GENQ', { weights: 'unit' }).tau2, dl = P.estimate(s.yi, s.vi, 'GENQ', { weights: 'invvar' }).tau2, u = Math.max(...s.vi);
    assert.ok(rel(he, core.tau2HE(s.yi, s.vi), 1e-9 * u) < 1e-10, `${s.set} HE`); assert.ok(rel(dl, core.tau2DL(s.yi, s.vi), 1e-9 * u) < 1e-10, `${s.set} DL`);
    assert.ok(rel(he, fits.get(`${s.set}/HE//tight`).tau2, 1e-9 * u) < 1e-10 && rel(dl, fits.get(`${s.set}/DL//tight`).tau2, 1e-9 * u) < 1e-10, s.set);
  }
});

test('PMM and GENQM: equal rma() with a tight tolerance; with R\'s default tolerance (1.2e-4 absolute) R is the one that is off', () => {
  let tight = 0, worstDefault = 0, defaultOff = 0, defaults = 0, rErrors = 0, zeroInR = 0;
  for (const f of ours(['PMM', 'GENQM'])) {
    const r = page(f), u = unit(f), label = id(f);
    if (f.error) {                                                   // metafor's search range ends at max(100, 10 mad^2)
      rErrors++; assert.equal(f.control, 'default'); assert.match(f.error, /tau2\.max/); assert.equal(r.rStops, "Value of 'tau2.max' too low"); assert.ok(r.tau2 > P._rTau2Max(sets.get(f.set).yi));
      continue;
    }
    if (f.control === 'tight') {
      tight++;
      // R's tolerance is absolute (1e-13) and Farebrother's series is good to 1e-10: allow for both
      same(r, f, r.tau2, r.pooled, r.se, 2e-7, label);
      if (f.method === 'PMM' && r.tau2 > 0) assert.ok(Math.abs(P._qAt(sets.get(f.set).yi, sets.get(f.set).vi, r.tau2).Q - r.target) < 1e-9 * r.target, `${label} equation`);
      assert.equal(r.tau2 === 0, f.tau2 === 0, `${label} zero`);
      assert.equal(r.rStops, f.set === 'outlier.large' ? "Value of 'tau2.max' too low" : undefined, label);
    } else {
      defaults++;
      const d = Math.abs(r.tau2 - f.tau2); worstDefault = Math.max(worstDefault, d);
      assert.ok(d < 1.3e-4, `${label} default ${r.tau2} ${f.tau2}`);                 // within R's stopping tolerance, never more
      if (rel(r.tau2, f.tau2, 1e-12 * u) > 1e-3) defaultOff++;
      if (f.tau2 === 0 && r.tau2 > 0) zeroInR++;
    }
  }
  assert.ok(worstDefault > 2e-5, String(worstDefault));
  assert.deepEqual({ tight, defaults, rErrors, defaultOff, zeroInR }, { tight: 192, defaults: 188, rErrors: 4, defaultOff: 21, zeroInR: 2 });
  // effects in thousandths: the true PMM tau^2 is 3.4e-7; rma() prints 8.8e-5 (257 times too large) or 0
  const t = page({ set: 'bcg.thousandths', method: 'PMM', weights: '' }), d = fits.get('bcg.thousandths/PMM//default'), b = page({ set: 'bcg', method: 'PMM', weights: '' });
  assert.ok(rel(t.tau2, b.tau2 / 1e6) < 1e-10); assert.ok(d.tau2 / t.tau2 > 250);
  assert.equal(fits.get('bcg.thousandths/GENQM/invse/default').tau2, 0); assert.ok(page({ set: 'bcg.thousandths', method: 'GENQM', weights: 'invse' }).tau2 > 3e-7);
});

test('DLIT and SJIT: the value rma() prints is reproduced exactly (same iteration, same stopping rule); the limit is Paule-Mandel', () => {
  let n = 0, worstPrinted = 0, positiveWhereLimitZero = 0, printedOff = 0;
  for (const f of ours(['DLIT', 'SJIT'])) {
    const r = page(f), s = sets.get(f.set), u = unit(f), label = id(f);
    assert.ok(!f.error, label);
    const pm = fits.get(`${f.set}/PM//tight`).tau2;
    assert.ok(rel(r.limit, pm, 1e-6 * u) < 1e-6, `${label} limit is PM ${r.limit} ${pm}`);
    assert.ok(rel(r.limit, core.tau2PM(s.yi, s.vi), 1e-9 * u) < 1e-7, `${label} limit is the page's PM`);
    if (r.limit > 0) assert.ok(Math.abs(P._qAt(s.yi, s.vi, r.limit).Q - (s.yi.length - 1)) < 1e-9 * s.yi.length, `${label} Q = k - 1`);
    if (f.control === 'default') {
      n++;
      assert.equal(r.tau2, r.tau2R); assert.equal(r.rStops, undefined);
      const d = rel(r.tau2R, f.tau2, 1e-12 * u); worstPrinted = Math.max(worstPrinted, d);
      same(r, f, r.tau2R, r.pooled, r.se, 1e-11, label);
      if (r.limit === 0 && f.tau2 > 0) positiveWhereLimitZero++;
      if (rel(f.tau2, r.limit, 1e-12 * u) > 1e-6) printedOff++;
    } else {
      // iterated to a threshold of 1e-13, R arrives at the limit (to its absolute threshold)
      assert.ok(Math.abs(f.tau2 - r.limit) < 1e-9 * Math.max(1, r.limit) + 1e-11, `${label} tight ${f.tau2} ${r.limit}`);
      if (r.limit > 1e-3 * u) assert.ok(rel(r.seLimit, f['se.tau2']) < 1e-7 && rel(r.pooledLimit.est, f.beta, 1e-6 * Math.sqrt(u)) < 1e-7, `${label} limit SE`);
    }
  }
  assert.ok(worstPrinted < 1e-11, String(worstPrinted));
  assert.deepEqual({ n, positiveWhereLimitZero, printedOff }, { n: 96, positiveWhereLimitZero: 11, printedOff: 58 });
  // stopping rule itself: a step that never settles fails once the counter passes maxiter, as rma() does
  const never = P._iterate((t) => t + 1, 0, 1e-5, 100); assert.equal(never.conv, false); assert.equal(never.iter, 101);
  const once = P._iterate(() => 0, 0, 1e-5, 100); assert.deepEqual(once, { tau2: 0, iter: 1, conv: true });
});

test('scale: multiplying the effects by c multiplies every tau^2 by c^2 (R\'s absolute tolerances do not)', () => {
  const s = sets.get('bcg');
  for (const c of [1e-3, 100]) for (const m of P.METHODS) for (const w of m.startsWith('GENQ') ? ['invse', 'unit', 'invvar'] : [undefined]) {
    const a = P.estimate(s.yi, s.vi, m, { weights: w }), b = P.estimate(s.yi.map((y) => y * c), s.vi.map((v) => v * c * c), m, { weights: w });
    const pick = (r) => (r.limit !== undefined ? r.limit : r.tau2);
    // GENQM rests on Farebrother's series (1e-10); the others are exact
    assert.ok(rel(pick(b), pick(a) * c * c) < (m === 'GENQM' ? 1e-7 : 1e-10), `${m} ${w} ${c}`);
    // I2 is scale free. For DLIT/SJIT the printed tau2 depends on R's absolute stopping rule, so compare the I2 of the limit instead
    // (never a value with itself)
    if (m.endsWith('IT')) { assert.ok(Number.isFinite(a.I2Limit) && Number.isFinite(b.I2Limit), `${m} I2 of the limit`); assert.ok(Math.abs(a.I2Limit - b.I2Limit) < 1e-6, `${m} I2 of the limit ${a.I2Limit} ${b.I2Limit}`); }
    else if (!m.startsWith('GENQ') || w !== 'invse') assert.ok(Math.abs(a.I2 - b.I2) < 1e-5, `${m} I2`);
  }
});

test('refusals, R code and CSV', () => {
  const refuse = (fn, re) => assert.throws(fn, (e) => e.refusal === true && re.test(e.message), String(re));
  refuse(() => P.estimate([0.1], [0.02], 'HSk'), /at least two studies/);
  refuse(() => P.estimate([0.1, 0.2], [0.02, 0], 'PMM'), /variance above 0/);
  refuse(() => P.estimate([0.1, 0.2], [0.02, 0.03], 'XYZ'), /unknown estimator/);
  refuse(() => P.estimate([0.1, 0.2], [0.02, 0.03], 'GENQ', { weights: 'nope' }), /unknown weights/);
  const s = sets.get('bcg'), res = P.compute(s.yi.map((y, i) => ({ est: y, v: s.vi[i] })), { weights: 'invse' });
  assert.deepEqual(res.rows.map((r) => r.method), P.METHODS);
  const script = P.rScript(res);
  assert.match(script, /rma\(yi, vi, method = "HSk"\)/); assert.match(script, /rma\(yi, vi, weights = 1\/sqrt\(vi\), method = "GENQM", control = list\(tol = 1e-12\)\)/);
  assert.match(script, /method = "PMM", control = list\(tol = 1e-12\)/);
  const csv = P.toCSV(res).trim().split('\n');
  assert.equal(csv[0], 'method,weights,tau2,se_tau2,tau,I2_percent,H2,estimate,se,ci_lower,ci_upper,limit_of_iteration,iterations,r_call,notes');
  assert.equal(csv.length, 1 + 6 + 13);
  assert.ok(rel(Number(csv[2].split(',')[2]), fits.get('bcg/PMM//tight').tau2) < 1e-9);
  // a work limit on Farebrother's series gives a row that says so, not a wrong number
  const big = sets.get('sim14'), capped = P.compute(big.yi.map((y, i) => ({ est: y, v: big.vi[i] })), { weights: 'unit', maxWork: 1e6, methods: ['GENQM'] });
  assert.match(capped.rows[0].refused, /work limit/);
});

test('GENQM with very unequal variances refuses at once at the work limit instead of freezing the page for seconds', () => {
  const vi = [1e-6, 1e-4, 1e-2, 1, 100], yi = [0.178, 1.027, -2.954, -0.7, -2.599];
  const t0 = Date.now();
  let msg = null; try { P.estimate(yi, vi, 'GENQM', { weights: 'unit' }); } catch (e) { msg = e.message; }
  const dt = Date.now() - t0;
  assert.ok(msg === null || /work limit/.test(msg), String(msg));
  assert.ok(dt < 2500, `took ${dt} ms`);
});

test('the default work limit (5e8 terms per evaluation) refuses the one reference set that needs 5e9 (sim14, unit weights, 120 studies) within about a second', () => {
  const s = sets.get('sim14'); const t0 = Date.now();
  assert.throws(() => P.estimate(s.yi, s.vi, 'GENQM', { weights: 'unit' }), (e) => e.refusal === true && /work limit/.test(e.message));
  assert.ok(Date.now() - t0 < 4000, `took ${Date.now() - t0} ms`);
  const ok = P.estimate(s.yi, s.vi, 'GENQM', { weights: 'invse' }); assert.ok(Number.isFinite(ok.tau2));
});

test('a refusal for the work limit is marked retryable, and a worker script exists that can rerun it with the old limit', async () => {
  const s = sets.get('sim14');
  const res = P.compute(s.yi.map((y, i) => ({ est: y, v: s.vi[i] })), { weights: 'unit', methods: ['GENQM'] });
  assert.ok(res.rows[0].refused && /work limit/.test(res.rows[0].refused), String(res.rows[0].refused));
  assert.equal(res.rows[0].canRetry, true);
  const { existsSync } = await import('node:fs');
  assert.ok(existsSync(new URL('../../../../heterogeneity/tau2-more-worker.js', import.meta.url)), 'heterogeneity/tau2-more-worker.js');
});
