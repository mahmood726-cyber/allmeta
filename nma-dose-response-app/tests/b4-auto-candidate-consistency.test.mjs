import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadPage } from './p61_page.cjs';

// Exercise the actual sample -> CSV parse -> summary path. This is a synthetic
// sample perturbation, not a clinical effect estimate or a stored fitted result.
const page = await loadPage(fileURLToPath(new URL('../', import.meta.url)));
const csv = page.document.getElementById('csvInput');
assert.ok(csv.value.includes('S1,DrugA,5,0.28,0.15'));
csv.value = csv.value.replace('S1,DrugA,5,0.28,0.15', 'S1,DrugA,5,0.85,0.15');
page.document.getElementById('parseCsv').click();
const { state, fitModel, predictModel } = page.ctx.__p61;
const near = (actual, expected, label) => assert.ok(
  Math.abs(actual - expected) < 1e-6, `${label}: ${actual} != ${expected}`);

test('Auto refits equivalent log-linear and FP(0) candidates at the final offsets', () => {
  const candidates = state.fitCandidates.DrugC;
  const log = candidates.find(f => f.model === 'log_linear');
  const fp = candidates.find(f => f.model === 'fp');
  assert.equal(fp.modelDetail, 'FP(0)');
  for (const dose of [0, 10, 30, 60]) {
    near(predictModel(fp, dose), predictModel(log, dose), `DrugC dose ${dose}`);
  }
  near(fp.aicc, log.aicc, 'equivalent candidate AICc');
});

test('Auto alternatives have freshly fitted coefficients and scores on the final adjusted data', () => {
  let checked = 0;
  for (const [treatment, candidates] of Object.entries(state.fitCandidates)) {
    const points = state.data.filter(row => row.treatment === treatment);
    for (const candidate of candidates) {
      if (candidate === state.fits[treatment]) continue;
      const residuals = points.map(p => p.value - predictModel(candidate, p.dose));
      const sse = points.reduce((sum, p, i) => sum + p.weight * residuals[i] ** 2, 0);
      const n = points.length, k = candidate.k;
      near(candidate.sse, sse, `${treatment} ${candidate.model} SSE`);
      near(candidate.aicc, n * Math.log(sse / n) + 2 * k + 2 * k * (k + 1) / (n - k - 1),
        `${treatment} ${candidate.model} AICc`);
      if (candidate.model === 'fp') {
        // Weighted residuals must be orthogonal to each retained FP basis term.
        for (const [j, power] of candidate.powers.entries()) {
          const score = points.reduce((sum, p, i) => {
            const x = p.dose + candidate.shift;
            let basis = power === 0 ? Math.log(x) : x ** power;
            if (j === 1 && power === candidate.powers[0]) basis *= Math.log(x);
            return sum + p.weight * residuals[i] * basis;
          }, 0);
          near(score, 0, `${treatment} FP normal equation ${j}`);
        }
      } else {
        const fresh = fitModel(points, candidate.model);
        assert.ok(fresh, `${treatment}: fresh ${candidate.model} fit`);
        for (const dose of [0, 10, 30, 60]) {
          near(predictModel(candidate, dose), predictModel(fresh, dose), `${treatment} ${candidate.model} dose ${dose}`);
        }
      }
      checked++;
    }
  }
  assert.ok(checked > 0, 'must check retained alternatives');
});

test('equivalent Auto candidates give the same averaged target and AUC as the selected fit', () => {
  const summary = state.lastStats.find(row => row.treatment === 'DrugC');
  assert.ok(summary);
  near(summary.targetAvg, summary.target, 'DrugC averaged target');
  near(summary.aucAvg, summary.auc, 'DrugC averaged AUC');
});
