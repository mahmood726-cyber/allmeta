// HTA Pro engines that no page loads yet (maicSTC.js, winRatio.js, fpNMA.js, distributionalCEA.js)
// against an independent base-R reference (hta-unloaded-engines-r-validation.R -> .json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFixture, relDiff } from './_hta_load.mjs';

const require = createRequire(import.meta.url);
const E = '../../../../HTA/src/engine/';
const { MAICSTCEngine } = require(E + 'maicSTC.js');
const { WinRatioEngine } = require(E + 'winRatio.js');
const { FPNMAEngine } = require(E + 'fpNMA.js');
const { DistributionalCEAEngine } = require(E + 'distributionalCEA.js');
const fx = readFixture('hta-unloaded-engines-r-validation.json');
const close = (a, b, tol, msg) => assert.ok(relDiff(a, b) <= tol || Math.abs(a - b) <= tol * 1e-3, `${msg}: page ${a} R ${b}`);

const ipdOf = (c, y) => c.X.map((row, i) => ({ id: i, outcome: y[i], covariates: Object.fromEntries(row.map((v, j) => ['x' + (j + 1), v])) }));
const aggOf = (c, outcome) => ({ means: Object.fromEntries(c.target.map((v, j) => ['x' + (j + 1), v])), outcome, n: c.agg.n });

test('MAIC: method-of-moments weights, effective sample size and weighted mean (continuous outcome)', () => {
  for (const c of fx.maic) {
    const r = new MAICSTCEngine({ tol: 1e-12, maxIter: 500 }).maic(ipdOf(c, c.y), aggOf(c, { effect: c.agg.effect, se: c.agg.se }), { outcomeType: 'continuous' });
    assert.ok(r.diagnostics.convergence, c.id + ' converged');
    r.weights.forEach((w, i) => close(w, c.w[i], 1e-8, `${c.id} weight ${i}`));
    close(r.effectiveSampleSize, c.ess, 1e-9, c.id + ' ESS');
    close(r.ipdWeightedOutcome.effect, c.wmean, 1e-10, c.id + ' weighted mean');
    close(r.indirectEffect.effect, c.ind, 1e-9, c.id + ' indirect effect');
    r.balanceTable.forEach((b, j) => close(b.ipdWeightedMean, c.target[j], 1e-9, `${c.id} balance x${j + 1}`));
  }
});

test('MAIC: standard errors are the robust (sandwich) ones of NICE DSU TSD 18, continuous and binary', () => {
  for (const c of fx.maic) {
    const eng = new MAICSTCEngine({ tol: 1e-12, maxIter: 500 });
    const r = eng.maic(ipdOf(c, c.y), aggOf(c, { effect: c.agg.effect, se: c.agg.se }), { outcomeType: 'continuous' });
    close(r.ipdWeightedOutcome.se, c.se, 1e-8, c.id + ' SE');
    close(r.indirectEffect.se, c.indse, 1e-8, c.id + ' indirect SE');
    const b = eng.maic(ipdOf(c, c.yb), aggOf(c, { effect: c.agg.p, se: 0 }), { outcomeType: 'binary' });
    close(b.ipdWeightedOutcome.effect, c.logit, 1e-8, c.id + ' weighted log-odds');
    close(b.ipdWeightedOutcome.se, c.seb, 1e-8, c.id + ' log-odds SE');
    close(b.indirectEffect.effect, c.indb, 1e-8, c.id + ' binary indirect effect');
    close(b.indirectEffect.se, c.indbse, 1e-8, c.id + ' binary indirect SE');
  }
});

test('STC: regression, prediction at the aggregate means and its SE equal lm() / predict()', () => {
  for (const c of fx.maic) {
    const r = new MAICSTCEngine().stc(ipdOf(c, c.y), aggOf(c, { effect: c.agg.effect, se: c.agg.se }), { outcomeType: 'continuous' });
    const coef = [r.coefficients.intercept, ...c.target.map((_, j) => r.coefficients['x' + (j + 1)])];
    coef.forEach((b, j) => close(b, c.stc.coef[j], 1e-6, `${c.id} coefficient ${j}`));
    close(r.residualVariance, c.stc.sigma2, 1e-8, c.id + ' residual variance');
    close(r.predictedOutcome, c.stc.pred, 1e-9, c.id + ' prediction');
    close(r.predictionSE, c.stc.predse, 1e-7, c.id + ' prediction SE');
    close(r.diagnostics.rSquared, c.stc.r2, 1e-8, c.id + ' R squared');
    close(r.indirectEffect.effect, c.stc.ind, 1e-9, c.id + ' indirect effect');
    close(r.indirectEffect.se, c.stc.indse, 1e-7, c.id + ' indirect SE');
  }
});

const armOf = d => d.dt.map((_, i) => ({ outcomes: { death: { time: d.dt[i], event: d.de[i] }, hosp: { time: d.ht[i], event: d.he[i] }, qol: { value: d.q[i] } } }));
const H = ['death', 'hosp', 'qol'];

test('win ratio: counts, ratio, net benefit; interval and p-value from the U-statistic variance', () => {
  for (const c of fx.winratio) {
    const r = new WinRatioEngine().compute(armOf(c.T), armOf(c.C), H, c.fu === null ? {} : { followUp: c.fu });
    assert.deepEqual([r.wins, r.losses, r.ties], [c.wins, c.losses, c.ties], c.id + ' counts');
    close(r.winRatio, c.wr, 1e-12, c.id + ' win ratio');
    close(r.netBenefit, c.nb, 1e-12, c.id + ' net benefit');
    close(r.seLogWinRatio, c.selog, 1e-9, c.id + ' SE of log win ratio');
    close(r.ci[0], c.ci[0], 1e-8, c.id + ' lower'); close(r.ci[1], c.ci[1], 1e-8, c.id + ' upper');
    close(r.pValue, c.pval, 1e-7, c.id + ' p');
    assert.ok(r.seLogWinRatio > c.naive_selog, c.id + ': wider than sqrt(1/W + 1/L), which treats the pairs as independent');
  }
});

test('win odds and its U-statistic standard error', () => {
  for (const c of fx.winratio) {
    const r = new WinRatioEngine().winOdds(armOf(c.T), armOf(c.C), H, c.fu === null ? {} : { followUp: c.fu });
    close(r.winOdds, c.wo, 1e-12, c.id + ' win odds');
    close(r.seLogWinOdds, c.selogwo, 1e-9, c.id + ' SE of log win odds');
  }
});

test('the U-statistic SE is the sampling SD of the log win ratio (R simulation, 1,500 trials of 40 per arm)', () => {
  const s = fx.winratio_sim;
  assert.ok(Math.abs(s.mean_se_ustat / s.sd_logwr - 1) < 0.05, `U-statistic SE ${s.mean_se_ustat} vs SD ${s.sd_logwr}`);
  assert.ok(s.mean_se_naive / s.sd_logwr < 0.3, 'sqrt(1/W + 1/L) is several times too small');
});

test('fractional-polynomial log-HR curves: weighted least squares equals R for every power set, including repeated powers', () => {
  for (const c of fx.fp) {
    const data = [{ treatment: 'A', timePoints: [], hazardRatios: [], ses: [] }, { treatment: 'B', timePoints: c.t, hazardRatios: c.hr, ses: c.se }];
    for (const order of [1, 2]) {
      const m = new FPNMAEngine().fit(data, { order, reference: 'A' });
      const ref = c.fits.filter(f => f.powers.length === order);
      assert.equal(m.modelFit.length, ref.length);
      for (const f of ref) {
        const got = m.modelFit.find(g => g.powers.join() === f.powers.join());
        close(got.deviance, f.rss, 1e-7, `${c.id} powers ${f.powers} weighted RSS`);
      }
      const best = ref.find(f => f.powers.join() === m.bestPowers.join());
      m.treatmentEffects[0].coefficients.forEach((b, j) => close(b, best.coef[j], 1e-6, `${c.id} best ${m.bestPowers} coefficient ${j}`));
      const minRss = Math.min(...ref.map(f => f.rss));
      close(best.rss, minRss, 1e-9, `${c.id}: the chosen powers have the smallest weighted RSS`);
    }
  }
});

test('Atkinson and Kolm inequality indices equal the closed forms in R', () => {
  const eng = new DistributionalCEAEngine();
  for (const c of fx.equity) {
    const sg = c.prop.map((p, i) => ({ proportion: p, health: c.health[i] }));
    c.eps.forEach((e, k) => close(eng.atkinsonIndex(sg, e), c.atkinson[k], 1e-10, `${c.id} Atkinson eps ${e}`));
    c.alpha.forEach((a, k) => close(eng.kolmIndex(sg, a), c.kolm[k], 1e-9, `${c.id} Kolm alpha ${a}`));
  }
});
