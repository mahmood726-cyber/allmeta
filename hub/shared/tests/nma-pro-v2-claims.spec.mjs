// NMA Pro: verdicts on the Results and Ranking tabs must follow from the numbers.
import { test, expect } from '@playwright/test';

const mk = rows => rows.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
const trials = mk([['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
  ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]]);
// almost the same risk (10%) in every arm: no treatment works
const nothing = mk([['s1', 'P', 10, 100, 'A', 9, 100], ['s2', 'P', 10, 100, 'A', 10, 100], ['s3', 'P', 10, 100, 'B', 10, 100], ['s4', 'P', 10, 100, 'B', 11, 100],
  ['s5', 'A', 10, 100, 'B', 10, 100], ['s6', 'P', 10, 100, 'C', 11, 100], ['s7', 'B', 10, 100, 'C', 11, 100], ['s8', 'A', 9, 100, 'C', 10, 100]]);

test('no "clear lead", "high inconsistency" or "Deploy" without support in the data', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const run = studies => page.evaluate(async studies => {
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    document.getElementById('smallStudyCorrectionSelect').value = 'none';
    await runAnalysis();
    const t = id => document.getElementById(id).textContent;
    return { q: AppState.qDecompResults, ranking: document.querySelector('.ranking-auto-interpret').textContent, conflict: t('conflictDetectionContainer'), band: t('decisionBandContainer') };
  }, studies);

  const r = await run(trials);
  // netmeta decomp.design: Q between designs 0.87, df 3, p = 0.832; netmeta B vs A: OR 0.75 (0.43 to 1.30)
  expect(r.q.pBetween).toBeCloseTo(0.832, 3);
  expect(r.q.inconsistencyLevel).toBe('Low');
  expect(r.conflict).not.toMatch(/inconsistency|disagree with the network/);
  expect(r.ranking).not.toContain('clear lead');
  expect(r.ranking).toContain('against A, ranked second, includes no difference');

  const n = await run(nothing);
  expect(n.band).not.toContain('Deploy');
  expect(n.band).toContain('not evidence that it works better');
});

test('a star network has no inconsistency level, and a split vote is not called "the same top treatment"', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(star => ({
    q: QDecompositionNMA.analyze(star, { reference: 'P', effectMeasure: 'OR', estimator: 'REML', smallStudyCorrection: 'none' }),
    split: computeDecisionBand({ voteShare: 0.9, weightShare: 0.9, consensusTreatment: 'P' }, { level: 'Low', topDisagreementCount: 1 }, { overall: 'Aligned' }),
    same: computeDecisionBand({ voteShare: 1, weightShare: 1, consensusTreatment: 'P' }, { level: 'Low', topDisagreementCount: 0 }, { overall: 'Aligned' })
  }), trials.filter(s => s.treatment1 === 'P').concat(mk([['s9', 'P', 19, 130, 'C', 15, 128]])));
  expect(r.q.dfBetween).toBe(0);
  expect(r.q.inconsistencyLevel).toBe('Not testable');
  expect(r.split.band).toBe('A');
  expect(r.split.rationale).not.toContain('name the same top treatment');
  expect(r.split.rationale).toContain('90% of the methods name P');
  expect(r.same.rationale).toContain('The methods name the same top treatment (P)');
});
