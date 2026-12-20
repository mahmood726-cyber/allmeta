// mapriors: the RBesT-model engine (MAPEngine in mapriors/index.html) against R.
// Reference: mapriors-r-validation.R -> mapriors-r-validation.json (see the header of the R script).
//   mixtures        RBesT 1.12-2 mixture code (CRAN source) + exact quantiles / Morita / ELIR
//   gmap            independent deterministic R quadrature of the gMAP model; bayesmeta 3.5 for 4 normal datasets
//   mixfit          RBesT's EM (mixfit / automixfit) on the page's own predictive draws
// The engine is read out of the page, not copied (mapriors-r-validation-engine.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEngine, MIXFIT_CASES, MIXFIT_DRAWS, MIXFIT_SEED } from './mapriors-r-validation-engine.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const R = JSON.parse(fs.readFileSync(path.join(here, 'mapriors-r-validation.json'), 'utf8'));
const E = loadEngine();
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && rel(got, want) <= tol, `${what}: page ${got}, R ${want} (difference ${rel(got, want).toExponential(2)}, limit ${tol})`);
const mk = (comps, family, sigma) => ({ family, sigma: sigma ?? undefined, comps: comps.map((x) => (family === 'beta' ? { w: x[0], a: x[1], b: x[2] } : { w: x[0], m: x[1], s: x[2] })) });

test('reference file: 20 mixtures, 16 gMAP datasets, 3 mixture fits', () => {
  assert.equal(R.mixtures.length, 20); assert.equal(R.gmap.length, 16); assert.equal(R.mixfit.length, 3);
  assert.match(R.reference, /RBesT 1\.12-2/);
});

// ---- Part A: mixtures ------------------------------------------------------------------------------------------
// Where RBesT's own number is off by more than 1e-4 (relative) from the exact value printed beside it.
const RBEST_ELIR_OFF = new Set(['beta7']);   // Beta(1.2, 40) component: RBesT's ELIR integration is wrong (43.67, exact 37.77)
for (const c of R.mixtures) {
  test(`mixture ${c.id} (${c.comps.length} component${c.comps.length > 1 ? 's' : ''}): summary, cdf, density, quantiles, ESS, robustify, postmix`, () => {
    const m = mk(c.comps, c.family, c.sigma), s = E.summary(m);
    near(s.mean, c.mean, 1e-12, 'mean'); near(s.sd, c.sd, 1e-12, 'sd');
    c.p.forEach((p, i) => {
      near(E.qmix(m, p), c.q[i], 1e-10, `qmix(${p}) against the exact quantile`);
      near(E.qmix(m, p), c.q_rbest[i], 1e-3, `qmix(${p}) against RBesT qmix (uniroot at eps^0.25)`);
      near(E.pmix(m, c.q[i]), c.cdf[i], 1e-12, `pmix at the ${p} quantile`);
      assert.ok(Math.abs(E.dmix(m, c.q[i]) - c.dens[i]) <= 1e-10 * Math.abs(c.dens[i]), `dmix at the ${p} quantile: page ${E.dmix(m, c.q[i])}, RBesT ${c.dens[i]}`);
    });
    near(E.ess(m, 'moment', c.sigma ?? undefined), c.ess.moment, 1e-12, 'moment ESS');
    const mor = E.ess(m, 'morita', c.sigma ?? undefined), el = E.ess(m, 'elir', c.sigma ?? undefined);
    near(mor, c.ess_exact.morita, 1e-7, 'Morita ESS against RBesT\'s formula at the exact mode');
    near(mor, c.ess.morita, 1e-4, 'Morita ESS against RBesT ess()');
    near(el, c.ess_exact.elir, 1e-9, 'ELIR ESS against the exact integral');
    if (RBEST_ELIR_OFF.has(c.id)) assert.ok(rel(c.ess.elir, c.ess_exact.elir) > 1e-3, 'RBesT is expected to be off here; if it now agrees, remove the exception');
    else near(el, c.ess.elir, 1e-4, 'ELIR ESS against RBesT ess()');
    const rob = E.robustify(m, c.robust.weight, c.family === 'beta' ? 0.5 : s.mean, 1, c.sigma ?? undefined);
    assert.equal(rob.comps.length, c.robust.comps.length);
    const cmp = (y, x, tol, what) => { near(y.w, x[0], tol, what + ' weight'); near(c.family === 'beta' ? y.a : y.m, x[1], tol, what + ' a|m'); near(c.family === 'beta' ? y.b : y.s, x[2], tol, what + ' b|s'); };
    c.robust.comps.forEach((x, i) => cmp(rob.comps[i], x, 1e-13, `robustify component ${i + 1}`));
    c.data.forEach((d, j) => {
      const pm = E.postmix(rob, c.family === 'beta' ? d : { m: d.m, n: d.n, sigma: c.sigma });
      c.post[j].forEach((x, i) => cmp(pm.comps[i], x, 1e-10, `postmix (data ${j + 1}) component ${i + 1}`));
    });
  });
}

// ---- Part B: the gMAP model ------------------------------------------------------------------------------------
for (const c of R.gmap) {
  const normal = c.family === 'normal';
  test(`gMAP ${c.id}: MAP prior and posterior of beta, tau against independent R quadrature`, () => {
    const options = normal
      ? { family: 'normal', data: c.y.map((y, i) => ({ y, se: c.se[i] })), tauScale: c.tauScale, betaMean: c.betaMean, betaSD: c.betaSD, sigma: 1 }
      : { family: 'binomial', data: c.r.map((r, i) => ({ r, n: c.n[i] })), tauScale: c.tauScale, betaMean: c.betaMean, betaSD: c.betaSD };
    const r = E.gMAP(options), sd = c.pred.sd;
    const within = (got, want, tol, scale, what) => assert.ok(Math.abs(got - want) <= tol * scale, `${c.id} ${what}: page ${got}, R ${want} (${(Math.abs(got - want) / scale).toExponential(2)} of the scale, limit ${tol})`);
    within(r.predictive.mean, c.pred.mean, 1e-9, sd, 'MAP mean');
    within(r.predictive.sd, c.pred.sd, 1e-9, sd, 'MAP SD');
    // Binomial quantiles: the R reference interpolates the conditional CDF of beta on 6,001 points (about 1e-6).
    [r.predictive.q2_5, r.predictive.q50, r.predictive.q97_5].forEach((q, i) => within(q, c.pred.q[i], normal ? 1e-9 : 1e-5, sd, `MAP ${[2.5, 50, 97.5][i]}% quantile`));
    within(r.beta.mean, c.beta.mean, 1e-9, c.beta.sd, 'beta mean');
    within(r.beta.sd, c.beta.sd, 1e-9, c.beta.sd, 'beta SD');
    within(r.tau.mean, c.tau.mean, 1e-9, c.tau.mean, 'tau mean');
    if (c.tau.median != null) within(r.tau.median, c.tau.median, 1e-8, c.tau.median, 'tau median');
    const bm = R.gmap_bayesmeta[c.id];
    if (bm) {   // bayesmeta discretises the tau posterior (its DIRECT grid), so it is the looser of the two references
      within(r.predictive.mean, bm.pred.mean, 2e-3, sd, 'MAP mean against bayesmeta');
      within(r.predictive.sd, bm.pred.sd, 2e-3, sd, 'MAP SD against bayesmeta');
      [r.predictive.q2_5, r.predictive.q50, r.predictive.q97_5].forEach((q, i) => within(q, bm.pred.q[i], 5e-3, sd, 'MAP quantile against bayesmeta'));
      within(r.beta.sd, bm.beta.sd, 5e-3, c.beta.sd, 'beta SD against bayesmeta');
      within(r.tau.mean, bm.tau.mean, 1e-6, c.tau.mean, 'tau mean against bayesmeta');
      within(r.tau.median, bm.tau.median, 1e-6, c.tau.median, 'tau median against bayesmeta');
    }
  });
}
test('bayesmeta was compared on 4 normal datasets', () => {
  const ids = R.gmap.map((c) => c.id);
  assert.equal(Object.keys(R.gmap_bayesmeta).length, 4);
  for (const id of Object.keys(R.gmap_bayesmeta)) assert.ok(ids.includes(id), id);
});

// ---- Part C: the mixture fit -----------------------------------------------------------------------------------
const drawsR = fs.readFileSync(path.join(here, 'mapriors-r-validation-draws.R'), 'utf8');
for (const c of R.mixfit) {
  test(`mixture fit ${c.id}: same draws, same components and AIC choice as RBesT's EM`, () => {
    const model = E.gMAP(MIXFIT_CASES[c.id]);
    const draws = Array.from(E.predictiveDraws(model, MIXFIT_DRAWS, MIXFIT_SEED));
    const archived = new RegExp('^' + c.id + ' <- c\\(([^)]*)\\)$', 'm').exec(drawsR)[1].split(',').map(Number);
    assert.equal(archived.length, c.n);
    assert.deepEqual(draws.map((v) => Number(v.toPrecision(17))), archived, 'the draws RBesT was given are the draws the page makes');
    const fit = E.fitMixture(model, { draws: MIXFIT_DRAWS, seed: MIXFIT_SEED }), beta = c.type === 'beta';
    assert.equal(fit.fit.K, c.automixfit_K, 'number of components chosen by AIC (k = 6)');
    fit.fit.candidates.forEach((cand, i) => {
      const ref = c.fits[i];
      assert.equal(cand.K, ref.K);
      // Normal EM: the same iteration, agreement to 1e-6. Beta EM: the page's M-step is solved more tightly than
      // RBesT's, so it stops at a log-likelihood that is never lower and at most 0.02 higher.
      if (beta) assert.ok(cand.logLikelihood >= ref.logLik - 1e-6 && cand.logLikelihood - ref.logLik <= 0.02, `K = ${ref.K} log-likelihood: page ${cand.logLikelihood}, RBesT ${ref.logLik}`);
      else assert.ok(Math.abs(cand.logLikelihood - ref.logLik) <= 1e-6, `K = ${ref.K} log-likelihood: page ${cand.logLikelihood}, RBesT ${ref.logLik}`);
      assert.ok(Math.abs(cand.aic - ref.aic) <= (beta ? 0.04 : 2e-6), `K = ${ref.K} AIC`);
    });
    const ref = c.fits[c.automixfit_K - 1].comps, tol = beta ? 1e-3 : 1e-7;
    fit.comps.forEach((y, i) => {
      near(y.w, ref[i][0], tol, `component ${i + 1} weight`);
      assert.ok(Math.abs((beta ? y.a : y.m) - ref[i][1]) <= tol * Math.abs(ref[i][1]), `component ${i + 1} a|m: page ${beta ? y.a : y.m}, RBesT ${ref[i][1]}`);
      assert.ok(Math.abs((beta ? y.b : y.s) - ref[i][2]) <= tol * Math.abs(ref[i][2]), `component ${i + 1} b|s: page ${beta ? y.b : y.s}, RBesT ${ref[i][2]}`);
    });
  });
}
