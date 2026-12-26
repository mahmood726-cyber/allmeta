// NMA Pro, Advanced tab: matching-adjusted indirect comparison.
import { test, expect } from '@playwright/test';

// arm, age, sex, outcome of 60 simulated patients
const PATIENTS = `
  T39m0 T64m0 T56f0 T54m0 T43f1 T56f0 T43m0 T60f0 T60f0 T43m1 T55f0 T57f0 T39m0 T62f0 T62m0 T34f0 T55m0 T62m0
  T51f0 T64m0 T53m1 T38m0 T54f1 T65m0 T59f0 T51m0 T50m0 T47m1 T47f0 T62f1 C51m0 C65f1 C79m0 C60f0 C61m1 C51f1
  C39m1 C44m0 C53m0 C69f1 C63m0 C61m0 C61m0 C55f1 C58m0 C55f0 C51m0 C61f0 C48m1 C48m1 C46m1 C40m1 C67f1 C60f0
  C55m0 C51f1 C47m0 C49m0 C52m1 C65f1`.trim().split(/\s+/).map(s => { const [, arm, age, sex, y] = s.match(/^(.)(\d+)(.)(\d)$/); return { arm, age: +age, male: sex === 'm' ? 1 : 0, outcome: +y }; });

// R 4.5.1: weights by optim(BFGS) on sum(exp(Z a)); weighted glm (logit, log, identity) with sandwich SE; [estimate, SE]
const R = { ess: 36.6215703523, OR: [-1.2932070092, 0.6920788879], RR: [-0.9550578779, 0.5168850872], RD: [-0.2432580124, 0.1296722845] };

test('MAIC weights balance the covariates and the estimates equal R; no NaN in the panel', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const run = (effectMeasure, target) => page.evaluate(([patients, target, effectMeasure]) =>
    MAICAnalysis.analyze({ treatment: 'T', comparator: 'C', patients }, target, { effectMeasure }), [PATIENTS, target, effectMeasure]);
  for (const em of ['OR', 'RR', 'RD']) {
    const r = await run(em, { meanAge: 60, propMale: 0.6 });
    expect(r.effectiveESS).toBeCloseTo(R.ess, 5);
    expect(r.adjustedEffect).toBeCloseTo(R[em][0], 7);
    expect(r.adjustedSE).toBeCloseTo(R[em][1], 7);
    expect(r.covariateBalance.map(c => c.after)).toEqual(['60.00', '0.60']);
  }
  expect((await run('OR', { meanAge: 90, propMale: 0.6 })).message).toContain('outside the range');

  await page.evaluate(async () => { BenchmarkDatasets.loadDataset('smoking'); await runAnalysis(); await runAdvancedMethod('maic'); });
  const text = await page.innerText('#advancedResultsContainer');
  expect(text).toContain('Adjusted Estimate');
  expect(text).not.toContain('NaN');
});
