// Fractional polynomial dose-response models (dose-response-ma/fracpol.js, shared/dose-response.js
// model "fp") against R: dosresmeta 2.2.0 and the exact maximum of the log-likelihood found in R.
// Reference: dose-response-ma/validate/fracpol-reference.json (fracpol-reference.R + fracpol-merge.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const REF = JSON.parse(readFileSync(new URL('../../../../dose-response-ma/validate/fracpol-reference.json', import.meta.url), 'utf8'));
const DR = require('../../../../shared/dose-response.js');
const FP = require('../../../../dose-response-ma/fracpol.js');

const studiesOf = (rows) => { const by = new Map(); for (const r of rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [] }); by.get(r.id).rows.push(r); } return [...by.values()]; };
const full = (v, q) => { const M = Array.from({ length: q }, () => new Array(q).fill(0)); let t = 0; for (let b = 0; b < q; b++) for (let a = b; a < q; a++) { M[a][b] = v[t]; M[b][a] = v[t]; t++; } return M; };
const seOf = (vech, q) => full(vech, q).map((r, i) => Math.sqrt(r[i]));
const TOL = { exactLogLik: 1e-6, exactCoef: 1e-3 };
// dosresmeta can stop inside its search with a Cholesky error on a covariance matrix that is positive definite
// in exact arithmetic (seen with power -2 and Hamling covariance); the engine completes those fits.
const rNumericalStop = (f, r) => !f.ok && r.ok && (f.method === 'ml' || f.method === 'reml') && /chol|leading minor|positive definite|singular/i.test(f.error || '');
const REPEATED = (p) => p.length === 2 && p[0] === p[1];
const opts = (f, extra) => Object.assign({ model: 'fp', powers: f.p, proc: f.proc, method: f.method, covariance: 'gl' }, extra);

test('reference: data sets, 44 power sets each, real R versions', () => {
  assert.equal(REF.dosresmeta, '2.2.0'); assert.ok(REF.R && REF.mixmeta);
  assert.ok(REF.datasets.length >= 12, `${REF.datasets.length} data sets`);
  for (const name of ['alcohol_cvd', 'sim_pos', 'sim_small', 'sim_large']) assert.ok(REF.datasets.some((d) => d.dataset === name), name);
  for (const d of REF.datasets) {
    assert.equal(d.fits.length, 44 * 6, d.dataset);
    assert.equal(new Set(d.fits.map((f) => f.p.join(','))).size, 44);
  }
});

test('grid: 8 first-degree and 36 second-degree power sets in fpgrid order', () => {
  assert.equal(FP.grid(null, '1').length, 8); assert.equal(FP.grid(null, '2').length, 36); assert.equal(FP.grid(null, 'both').length, 44);
  assert.deepEqual(FP.grid(null, '2').slice(0, 3), [[-2, -2], [-2, -1], [-2, -0.5]]);
  assert.deepEqual(FP.grid([1, 0, 1], '2'), [[0, 0], [0, 1], [1, 1]]);
});

test('default shift and scale equal fracpol() on 400 dose vectors (and are refused where fracpol stops)', () => {
  assert.equal(REF.scaling.length, 400);
  let given = 0;
  for (const t of REF.scaling) {
    let s = null; try { s = DR.fpScaling(t.x, null, null); } catch (e) { s = null; }
    if (t.s[0] === null) { assert.equal(s, null, JSON.stringify(t.x)); continue; }
    given++; assert.ok(s && s.shift === t.s[0] && s.scale === t.s[1], `${JSON.stringify(t.x)}: ${JSON.stringify(s)} vs ${t.s}`);
  }
  assert.ok(given > 350);
});

test('REML log-likelihood moves by log(10) when the dose is divided by 10; the ML log-likelihood does not (why REML cannot rank powers)', () => {
  for (const d of REF.datasets) {
    const st = studiesOf(d.rows), ll = (method, mult) => DR.fitDR(st, { model: 'fp', powers: [1], shift: d.shift, scale: d.scale * mult, proc: '1stage', method, polish: true }).logLik;
    assert.ok(Math.abs(ll('ml', 1) - ll('ml', 10)) < 1e-7, d.dataset);
    assert.ok(Math.abs(ll('reml', 10) - ll('reml', 1) - Math.log(10)) < 1e-7, d.dataset);
  }
  // dosresmeta shows the same shift wherever both of its fits reached the maximum
  assert.ok(REF.remlScale.filter((r) => Math.abs(r.reml[1] - r.reml[0] - Math.log(10)) < 1e-4 && Math.abs(r.ml[1] - r.ml[0]) < 1e-4).length >= REF.remlScale.length - 3);
});

for (const d of REF.datasets) {
  const st = studiesOf(d.rows);
  test(`${d.dataset}: default shift and scale as dosresmeta::fracpol`, () => {
    const r = DR.fitDR(st, { model: 'fp', powers: [1, 1], proc: '1stage', method: 'fixed' });
    assert.ok(r.ok, r.error); assert.equal(r.shift, d.shift); assert.equal(r.scale, d.scale);
  });

  test(`${d.dataset}: same path as dosresmeta (no extra iterations) reproduces dosresmeta`, () => {
    const bad = [];
    for (const f of d.fits) {
      const tag = `${f.p}/${f.proc}/${f.method}`, it0 = f.method === 'ml' || f.method === 'reml';
      // (see below: iterative fits where dosresmeta did not reach the maximum are not compared on its path)
      if (f.ok && it0 && !(f.exact && Math.abs(f.exact.logLik - f.logLik) <= 1e-6)) continue;
      const r = DR.fitDR(st, opts(f));
      if (r.ok !== f.ok && !rNumericalStop(f, r)) { bad.push(`${tag}: dosresmeta ${f.ok ? 'fits' : 'refuses'}, engine ${r.ok ? 'fits' : 'refuses: ' + r.error}`); continue; }
      if (!f.ok) continue;
      const q = f.coef.length, se = seOf(f.vcov, q), iter = f.method === 'ml' || f.method === 'reml', two = f.proc === '2stage';
      // Closed-form fits (fixed effect, moments): 1e-6 SE. Iterative fits are compared on dosresmeta's own path only
      // where dosresmeta reached the maximum (within 1e-6 of the exact log-likelihood): where it stopped early
      // (Nelder-Mead, 100 evaluations) or at a lower local maximum, its stopping point depends on the last bits
      // of the arithmetic, and the fit is judged against the exact optimum in the next test instead.
      if (iter && !(f.exact && Math.abs(f.exact.logLik - f.logLik) <= 1e-6)) continue;
      const dc = Math.max(...f.coef.map((b, i) => Math.abs(r.coef[i] - b) / se[i]));
      // (two-stage fits of a repeated power pool nearly collinear study coefficients: 1e-4 SE closed-form, 1e-3 SE iterative)
      if (!(dc <= (two ? (iter ? 1e-3 : 1e-4) : iter ? 1e-5 : 1e-6))) bad.push(`${tag}: coef ${dc.toExponential(2)} SE`);
      // a two-stage log-likelihood carries rounding noise when the study covariance matrices are close to singular
      if (f.logLik != null) { const dl = Math.abs(r.logLik - f.logLik); if (!(dl <= (two ? 1e-4 : iter ? 1e-5 : 1e-6))) bad.push(`${tag}: logLik ${dl.toExponential(2)}`); }
      if (f.pred && !iter) {
        const p = r.predict(d.grid, d.grid[0]);
        const dp = Math.max(...f.pred.pred.map((v, i) => f.pred.se[i] > 0 ? (Math.abs(p[i].logRR - v) + Math.abs(p[i].se - f.pred.se[i])) / f.pred.se[i] : Math.abs(p[i].logRR - v)));
        if (!(dp <= 1e-5)) bad.push(`${tag}: prediction ${dp.toExponential(2)} SE`);
      }
    }
    assert.deepEqual(bad, []);
  });

  test(`${d.dataset}: carried to the maximum, ML and REML fits equal the exact optimum found in R and are never below dosresmeta`, () => {
    const bad = []; let nUnstable = 0;
    for (const f of d.fits) {
      if (!f.exact) continue; // also where dosresmeta stopped with an error: the exact fit exists and the engine must reach it
      const tag = `${f.p}/${f.proc}/${f.method}`, r = DR.fitDR(st, opts(f, { polish: true })), e = f.exact, q = e.coef.length, se = seOf(e.vcov, q);
      if (!r.ok) { bad.push(`${tag}: ${r.error}`); continue; }
      // One-stage log-likelihoods to 1e-6. A two-stage log-likelihood is built from the covariance matrices of the
      // study coefficients, which are close to singular for a repeated power: its value carries rounding noise
      // of up to ~1e-4 in R and here, so it is held to 1e-3 and the estimates themselves are compared below.
      const tl = f.proc === '2stage' ? 1e-3 : TOL.exactLogLik;
      // A repeated power (x^p and x^p log x) with a between-study matrix on the boundary (correlation 1) is the one
      // one-stage case where the VALUE of the log-likelihood carries rounding noise (~1e-5) at the same point:
      // there it is accepted to 1e-4 only when Psi itself agrees with R's to 1e-8 relative.
      const dll = Math.abs(r.logLik - e.logLik), samePsi = () => { const P = r.Psi.flat(), E = full(e.Psi, q).flat(), m = Math.max(...E.map(Math.abs)); return E.every((v, i) => Math.abs(P[i] - v) <= 1e-8 * m); };
      // 11 of the ~2,470 exact fits (10 of them milk_mort, shift 1 and scale 100 with negative powers) have a
      // likelihood so badly conditioned that R's own independent fit stops with a slope that is not zero: there
      // the value is not reproducible, the estimates are compared, and the engine must flag the fit (below).
      const unstable = e.grad > 1e-6;
      if (unstable) nUnstable++;
      if (!unstable && dll > tl && !(REPEATED(f.p) && dll <= 1e-4 && samePsi())) bad.push(`${tag}: logLik ${(r.logLik - e.logLik).toExponential(2)} from the exact optimum`);
      if (!unstable && f.ok && r.logLik < f.logLik - tl) bad.push(`${tag}: log-likelihood ${(r.logLik - f.logLik).toExponential(2)} below dosresmeta`);
      const dc = Math.max(...e.coef.map((b, i) => Math.abs(r.coef[i] - b) / se[i]));
      if (!(dc <= TOL.exactCoef)) bad.push(`${tag}: coef ${dc.toExponential(2)} SE from the exact optimum`);
      const ds = Math.max(...se.map((v, i) => Math.abs(Math.sqrt(r.vcov[i][i]) - v) / v));
      if (!(ds <= (unstable ? 5e-2 : TOL.exactCoef))) bad.push(`${tag}: SE ${ds.toExponential(2)} relative`);
    }
    assert.deepEqual(bad, []);
    assert.ok(nUnstable <= (d.dataset === 'milk_mort' ? 10 : 1), `${nUnstable} unstable exact fits`);
  });

  test(`${d.dataset}: Hamling covariance and shift = 1, scale = 1`, () => {
    const bad = [];
    for (const [block, extra] of [[d.hamling, { covariance: 'h' }], [d.shift1scale1, { shift: 1, scale: 1 }]]) {
      for (const [i, f] of block.entries()) {
        if (i % 3) continue; // every third power set keeps this block quick; the main grid is checked in full
        const tag = `${extra.covariance || 's11'}/${f.p}`, r = DR.fitDR(st, opts(f, Object.assign({ polish: true }, extra)));
        if (r.ok !== f.ok && !rNumericalStop(f, r)) { bad.push(`${tag}: ok ${r.ok} vs ${f.ok} ${r.error || f.error}`); continue; }
        if (!f.ok) continue;
        // dosresmeta only in these blocks: the engine, carried to the maximum, is never below it
        if (r.logLik < f.logLik - TOL.exactLogLik) bad.push(`${tag}: log-likelihood ${(r.logLik - f.logLik).toExponential(2)} below dosresmeta`);
      }
    }
    assert.deepEqual(bad, []);
  });

  test(`${d.dataset}: search ranks the 44 curves as the exact one-stage ML deviances do`, () => {
    const s = FP.search(st, { degree: 'both', rank: 'ml' });
    assert.ok(s.ok, s.error);
    const ref = d.fits.filter((f) => (f.ok || f.exact) && f.proc === '1stage' && f.method === 'ml').map((f) => ({ p: f.p.join(','), exact: !!f.exact, unstable: !!f.exact && f.exact.grad > 1e-6, aic: -2 * (f.exact ? Math.max(f.exact.logLik, f.ok ? f.logLik : -Infinity) : f.logLik) + 2 * (f.p.length + f.p.length * (f.p.length + 1) / 2) }));
    // every power set is fitted by the panel; R has a value for each one its independent fit could be made for
    assert.equal(s.ranked.length, 44);
    assert.ok(ref.length >= 37, `${ref.length} reference fits`);
    const byP = new Map(ref.map((x) => [x.p, x]));
    for (const m of s.ranked) {
      const x = byP.get(m.powers.join(','));
      if (x && x.unstable) continue; // R's own fit did not reach a zero slope: no reference value
      if (!x) continue; // R made no fit at all for this power set (recorded in the reference as exactError)
      const tol = 2 * (REPEATED(m.powers) ? 1e-4 : TOL.exactLogLik); // see the note on repeated powers above
      // where R's independent fit could not be made, only dosresmeta's value exists and the engine may be above it
      if (x.exact) assert.ok(Math.abs(m.aic - x.aic) <= tol, `${m.label}: AIC ${m.aic} vs ${x.aic}`);
      else assert.ok(m.aic <= x.aic + tol, `${m.label}: AIC ${m.aic} above dosresmeta's ${x.aic}`);
    }
    if (ref.length === 44 && ref.every((x) => x.exact && !x.unstable)) assert.ok(Math.abs(s.best.aic - Math.min(...ref.map((x) => x.aic))) <= 2e-4);
    for (let i = 1; i < s.ranked.length; i++) assert.ok(s.ranked[i].aic >= s.ranked[i - 1].aic);
    // the one FP1 curve whose likelihood neither R nor the engine can maximise cleanly is flagged, and no curve of a well-behaved data set is
    if (d.dataset === 'milk_mort') assert.equal(s.models.find((m) => m.label === FP.label([-2])).unstable, true);
    if (d.dataset === 'alcohol_cvd') assert.equal(s.ranked.filter((m) => m.unstable).length, 0);
  });
}

test('fixed-effect ranking gives the closed-test p-values (chi-squared, 3, 2 and 1 df)', () => {
  const d = REF.datasets.find((x) => x.dataset === 'alcohol_cvd'), s = FP.search(studiesOf(d.rows), { rank: 'fixed' });
  const dev = (p) => -2 * d.fits.find((f) => f.proc === '1stage' && f.method === 'fixed' && f.p.join(',') === p).logLik;
  const fx = d.fits.filter((f) => f.proc === '1stage' && f.method === 'fixed');
  const min = (deg) => Math.min(...fx.filter((f) => f.p.length === deg).map((f) => -2 * f.logLik));
  assert.ok(Math.abs(s.tests[0].chi2 - (dev('1') - min(2))) < 1e-8); assert.equal(s.tests[0].df, 3);
  assert.ok(Math.abs(s.tests[1].chi2 - (min(1) - min(2))) < 1e-8); assert.equal(s.tests[1].df, 2);
  assert.ok(Math.abs(s.tests[2].chi2 - (dev('1') - min(1))) < 1e-8); assert.equal(s.tests[2].df, 1);
  // pchisq(x, 1, lower.tail = FALSE) = 2 * pnorm(-sqrt(x)); for 2 df exp(-x / 2)
  assert.ok(Math.abs(s.tests[1].p - Math.exp(-s.tests[1].chi2 / 2)) < 1e-12);
  assert.ok(s.tests.every((t) => t.p >= 0 && t.p <= 1));
  assert.equal(FP.search(studiesOf(d.rows), { rank: 'ml' }).tests[0].p, null);
});

test('refusals: dose plus shift must be positive; one or two powers; no meta-regression', () => {
  const d = REF.datasets.find((x) => x.dataset === 'alcohol_cvd'), st = studiesOf(d.rows);
  const neg = DR.fitDR(st, { model: 'fp', powers: [0, 1], shift: 0, proc: '1stage', method: 'fixed' });
  assert.equal(neg.ok, false); assert.match(neg.error, /greater than 0/);
  assert.equal(DR.fitDR(st, { model: 'fp', powers: [0, 1, 2], proc: '1stage', method: 'fixed' }).ok, false);
  assert.equal(DR.fitDR(st, { model: 'fp', powers: [], proc: '1stage', method: 'fixed' }).ok, false);
  assert.equal(DR.fitDR(st, { model: 'fp', powers: [1], scale: -1, proc: '1stage', method: 'fixed' }).ok, false);
  assert.throws(() => FP.search(st, { rank: 'reml' }), /maximum likelihood or fixed effect/);
});

test('what dosresmeta predict() does with newdata when shift and scale are left at their defaults is on record', () => {
  let differ = 0;
  for (const d of REF.datasets) {
    const pd = d.predictDefault; assert.equal(pd.coefSame, true);
    assert.equal(typeof pd.xrefArgument, 'string', 'predict(xref =) stops with an error for fracpol terms');
    if (Array.isArray(pd.newdataDefault) && Math.max(...pd.newdataDefault.map((v, i) => Math.abs(v - pd.explicit[i]))) > 1e-6) differ++;
    // the engine agrees with the explicit-scaling predictions
    const st = studiesOf(d.rows), f = d.fits.find((x) => x.proc === '1stage' && x.method === 'ml' && x.p.join(',') === '0.5,1');
    const r = DR.fitDR(st, opts(f)), p = r.predict(d.grid, d.grid[0]);
    assert.ok(Math.max(...p.map((v, i) => Math.abs(v.logRR - pd.explicit[i]))) < 1e-4, d.dataset);
  }
  assert.ok(differ >= 1, 'at least one data set shows the difference');
});

test('R code and CSV carry the explicit shift and scale and the chosen powers', () => {
  const d = REF.datasets.find((x) => x.dataset === 'alcohol_cvd'), st = studiesOf(d.rows), s = FP.search(st, {});
  const fin = FP.fit(st, s.best.powers, { shift: s.shift, scale: s.scale, method: 'reml' });
  const code = FP.rCode(st, s, s.best.powers, 'reml', [10, 20], 0);
  assert.match(code, /shift <- 0\.1; scale <- 10/); assert.match(code, /fracpol\(dose, p = p, shift = shift, scale = scale\)/);
  assert.match(code, /xref_pos = 1/); assert.ok(code.includes(`fitfp(c(${s.best.powers.join(', ')}), "reml")`));
  const csv = FP.csv(s, fin, fin.predict([10, 20], 0));
  assert.equal(csv.split('\n').filter((l) => l.startsWith('ranking')).length, 44); assert.match(csv, /shift,0\.1/);
});
