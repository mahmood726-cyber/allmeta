// NMA Pro, Advanced tab: the risk-averse choice follows the direction of the outcome and counts uncertainty against.
import { test, expect } from '@playwright/test';

test('risk-averse decision: direction and sign of the variance penalty', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof runAdvancedMethod === 'function' && document.getElementById('runAnalysisBtn'));
  const choose = (effects, direction) => page.evaluate(async ([effects, direction]) => {
    AppState.studies = [1, 2, 3].map(i => ({ name: 'S' + i, treatment1: 'P', treatment2: 'A' }));
    AppState.direction = direction; AppState.effectMeasure = 'MD'; AppState.reference = 'P';
    AppState.results = { treatments: Object.keys(effects), reference: 'P', tau2: 0, effects: { effects } };
    await runAdvancedMethod('riskaverse');
    return document.getElementById('advancedResultsContainer').innerText;
  }, [effects, direction]);
  const P = { estimate: 0, se: 0 };
  // higher is better: A 1.00 - 0.5 x 0.01 = 0.995 beats P (0)
  expect(await choose({ P, A: { estimate: 1, se: 0.1 } }, 'higher')).toContain('Optimal: A');
  // lower is better, same benefit, B far less certain: A -1 (se 0.1) = 0.995, B -1 (se 1) = 0.5
  expect(await choose({ P, A: { estimate: -1, se: 0.1 }, B: { estimate: -1, se: 1 } }, 'lower')).toContain('Optimal: A');
  // B is a little better on average but uncertain: 1.1 - 0.5 = 0.6 against 0.995
  const t = await choose({ P, A: { estimate: -1, se: 0.1 }, B: { estimate: -1.1, se: 1 } }, 'lower');
  expect(t).toContain('Optimal: A (without risk aversion: B)');
  expect(t).toMatch(/B\s+1\.100\s+1\.0000\s+0\.600/);
});
