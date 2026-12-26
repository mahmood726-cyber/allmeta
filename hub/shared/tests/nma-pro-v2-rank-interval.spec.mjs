// NMA Pro, Advanced tab: prediction-based ranking intervals.
import { test, expect } from '@playwright/test';

test('rank probabilities use the covariance of the estimates; a certain rank has a one-point interval', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof PredictionRankingInterval !== 'undefined');
  const run = (est, vcov, tau2) => page.evaluate(([est, vcov, tau2]) => {
    AppState.direction = 'lower';
    const treatments = ['P', 'A', 'B'], effects = { P: { estimate: 0 }, A: { estimate: est[0] }, B: { estimate: est[1] } };
    const r = PredictionRankingInterval.analyze(treatments.map(t => ({ treatment: t })), { treatments, tau2, effects: { effects, vcov, correctionFactor: 1 } }, { nSim: 40000, seed: 7 });
    return Object.fromEntries(r.predRanking.map(x => [x.treatment, x]));
  }, [est, vcov, tau2]);

  // R 4.5.1, 4 million draws of N(m, V + tau2 (I + J) / 2)
  const r = await run([-0.30, -0.35], [[0.04, 0.035], [0.035, 0.04]], 0.02);
  for (const [t, v] of Object.entries({ P: 0.0457, A: 0.3677, B: 0.5867 })) expect(Math.abs(r[t].probBest - v), t).toBeLessThan(0.012);
  expect([r.P.piLower, r.P.piUpper]).toEqual([1, 3]);

  const c = await run([5, 9], [[0.01, 0], [0, 0.01]], 0);
  expect(Object.values(c).map(x => [x.treatment, x.piLower, x.piUpper])).toEqual([['P', 1, 1], ['A', 2, 2], ['B', 3, 3]]);   // P was "1 to 3"
});
