// Lane C pins (allmeta pages against fault classes found in publication-bias R packages, 24 Dec 2026).
// Class P15 (method-specific agreement) on FRESH data: pubbias-tests regtest variants, fail-safe N, test of excess
// significance, the selection-model panel (step function) and the fixed-weights panel against metafor 4.8-0, and the
// fixed-weights panel against weightr 2.0.2.
// R faults mirrored: weightr (loose/unit-dependent optimiser), metafor selmodel/regtest/fsn/tes variants.
// Reference: rbug-pb-c-fresh-metafor.R run in webR (R 4.5.1); values in rbug-pb-c-fresh-metafor.json (three simulated
// data sets A, B, C; B has a negative mean, i.e. effects in the direction that "greater" does not favour).
// Result on these inputs: the pages do not show a disagreement with R beyond R's own convergence tolerance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const S = require('../../../../pubbias-tests/selmodel-panel.js');
const F = require('../../../../pubbias-tests/fixed-weights.js');
const RG = require('../../../../pubbias-tests/regtest-variants.js');
const FS = require('../../../../pubbias-tests/fsn.js');
const T = require('../../../../pubbias-tests/tes.js');
const ref = JSON.parse(readFileSync(new URL('./rbug-pb-c-fresh-metafor.json', import.meta.url), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-8, Math.abs(b));
const key = (s) => s.replace(/[^A-Za-z0-9.=-]/g, '');

const REG = [['lm', 'sei', 'REML', 'z'], ['lm', 'vi', 'REML', 'z'], ['lm', 'ninv', 'REML', 'z'], ['rma', 'sei', 'REML', 'z'], ['rma', 'vi', 'DL', 'knha'], ['rma', 'sqrtninv', 'PM', 't'],
  ['rma', 'ni', 'ML', 'z'], ['rma', 'sqrtni', 'EB', 'adhoc'], ['rma', 'sei', 'SJ', 'z'], ['rma', 'ninv', 'HE', 't'], ['rma', 'sei', 'HS', 'z'], ['rma', 'vi', 'HSk', 'z'], ['rma', 'sei', 'FE', 'z']];
const FSN = [[{ type: 'Rosenthal' }, ''], [{ type: 'Rosenthal', pool: 'fisher' }, ', pool="fisher"'], [{ type: 'Rosenthal', alpha: 0.01 }, ', alpha=0.01'], [{ type: 'Binomial' }, ', type="Binomial"'], [{ type: 'Orwin' }, ', type="Orwin"'],
  [{ type: 'Orwin', target: 0.05 }, ', type="Orwin", target=0.05'], [{ type: 'Orwin', target: -0.05, weighted: false }, ', type="Orwin", target=-0.05, weighted=FALSE'], [{ type: 'Rosenberg' }, ', type="Rosenberg"'],
  [{ type: 'Rosenberg', alpha: 0.1 }, ', type="Rosenberg", alpha=0.1'], [{ type: 'General' }, ', type="General"'], [{ type: 'General', method: 'DL', alpha: 0.01 }, ', type="General", method="DL", alpha=0.01'],
  [{ type: 'General', target: 0.05 }, ', type="General", target=0.05'], [{ type: 'General', target: -0.02, method: 'ML' }, ', type="General", target=-0.02, method="ML"']];
const TES = [[{}, ''], [{ alternative: 'greater' }, ', alternative="greater"'], [{ alternative: 'less', alpha: 0.1 }, ', alternative="less", alpha=0.1'], [{ theta: 0.1 }, ', theta=0.1'],
  [{ H0: 0.05, tesAlternative: 'two.sided' }, ', H0=0.05, tes.alternative="two.sided"'], [{ test: 'chi2', tesAlternative: 'less', tesAlpha: 0.2 }, ', test="chi2", tes.alternative="less", tes.alpha=0.2'],
  [{ test: 'binom', alpha: 0.01 }, ', test="binom", alpha=0.01'], [{ test: 'chi2', correct: true }, ', test="chi2", correct=TRUE']];

for (const [name, d] of Object.entries(ref.sets)) {
  const R = (k) => { const v = ref.R[name + '.' + k]; assert.ok(v, 'reference has ' + name + '.' + k); return v; };

  test(name + ': regtest, 13 variants (z, p, limit estimate and CI)', () => {
    for (const [model, predictor, method, t] of REG) {
      const a = RG.regtest(d.yi, d.vi, { model, predictor, method, test: t, ni: d.ni }), r = R(`reg.${model}.${predictor}.${method}.${t}`);
      // regtest() does not pass control= on, so R's ML/REML/EB tau^2 stops at its default threshold 1e-5: looser there
      const tol = model === 'rma' && ['ML', 'REML', 'EB'].includes(method) ? 5e-4 : method === 'PM' && model === 'rma' ? 1e-5 /* uniroot() tolerance in R */ : 1e-9;
      const mine = [a.zval, a.pval].concat(a.est !== undefined ? [a.est, a.ciLb, a.ciUb] : []);
      mine.forEach((x, i) => assert.ok(rel(x, r[i]) < tol, `${model} ${predictor} ${method} ${t} [${i}]: page ${x}, R ${r[i]}`));
    }
  });

  test(name + ': fail-safe N, 13 calls (N exact; p and target)', () => {
    for (const [o, rarg] of FSN) {
      const a = FS.fsn(d.yi, d.vi, o), r = R(key('fsn' + rarg));
      assert.equal(a.fsnum, r[0], 'N for ' + rarg);
      // General: R's REML/ML fit behind the p-value uses the default threshold
      if (r[1] !== null) assert.ok(rel(a.pval, r[1]) < (o.type === 'General' ? 5e-3 : 1e-9), 'p for ' + rarg + ': ' + a.pval + ' vs ' + r[1]);
      if (r[2] !== null) assert.ok(rel(a.target, r[2]) < 1e-9, 'target for ' + rarg);
    }
  });

  test(name + ': test of excess significance, 9 calls (O, E, p, theta.lim)', () => {
    for (const [o, rarg] of TES) {
      const a = T.tes(d.yi, d.vi, o), r = R(key('tes' + rarg));
      [a.O, a.E, a.pval].concat(a.thetaLim || []).forEach((x, i) => { if (r[i] === null) assert.ok(Number.isNaN(x)); else assert.ok(rel(x, r[i]) < 1e-6, 'tes' + rarg + ' [' + i + ']: ' + x + ' vs ' + r[i]); });
    }
    const f = globalThis.AlmMaCore.pool(d.yi, d.vi, { method: 'REML' }), a = T.tes(d.yi, d.vi, { theta: f.mu, tau2: f.tau2, relTol: 1e-12 }), r = R('tes.rma');
    [a.O, a.E, a.pval].concat(a.thetaLim).forEach((x, i) => { if (r[i] === null) assert.ok(Number.isNaN(x)); else assert.ok(rel(x, r[i]) < 1e-4, 'tes(rma) [' + i + ']: ' + x + ' vs ' + r[i]); });
  });

  test(name + ': selection-model panel, step function: likelihood not below metafor\'s; same estimates where metafor converged inside the bounds', () => {
    for (const steps of [[0.025], [0.025, 0.5]]) {
      const r = R('sel.' + steps.join('_')), a = S.fit(d.yi, d.vi, { type: 'stepfun', steps });
      if (r[0] === 'ERR') continue;                       // selmodel() stopped; the panel returns a fit
      assert.ok(a.LRT >= r[3] - 1e-6, 'LRT ' + a.LRT + ' vs metafor ' + r[3]);
      const atBound = a.delta.some((x) => x.estimate > 99 || x.estimate < 1e-4) || r.slice(5).some((x) => x > 30);
      if (!atBound) { assert.ok(Math.abs(a.mu - r[0]) < 0.01 * r[1], 'mu ' + a.mu + ' vs ' + r[0]); assert.ok(rel(a.se, r[1]) < 0.02, 'se ' + a.se + ' vs ' + r[1]); }
    }
  });

  test(name + ': fixed-weights panel against metafor (both directions) and weightr', () => {
    for (const [id, steps, delta] of [['sev1', F.VW_STEPS, F.VW[1].delta], ['c3', [0.025, 0.5, 1], [1, 0.5, 0.2]]]) {
      for (const alt of ['greater', 'less']) {
        const a = F.fit(d.yi, d.vi, { steps, delta, alternative: alt }), r = R('fw.' + id + '.' + alt);
        assert.ok(Math.abs(a.mu - r[0]) < 1e-3 * r[1], id + ' ' + alt + ' mu ' + a.mu + ' vs metafor ' + r[0]);
        assert.ok(rel(a.se, r[1]) < 1e-3, id + ' ' + alt + ' se ' + a.se + ' vs metafor ' + r[1]);
        assert.ok(Math.abs(a.tau2 - r[2]) < 1e-5, id + ' ' + alt + ' tau2');
      }
      const a = F.fit(d.yi, d.vi, { steps, delta, alternative: 'greater' }), w = R('wr.' + id);
      assert.ok(Math.abs(a.mu - w[0]) < 1e-3 * a.se, id + ' mu ' + a.mu + ' vs weightr ' + w[0]);
      assert.ok(Math.abs(a.tau2 - w[1]) < 1e-4, id + ' tau2 vs weightr');
    }
  });
}
