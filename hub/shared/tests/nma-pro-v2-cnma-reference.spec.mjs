// NMA Pro, Advanced tab: component effects when the trials only show differences between components.
import { test, expect } from '@playwright/test';

// R 4.5.1, netmeta 3.4-0, common effect against "No contact", the page's smoking example: [estimate, SE]
const R = {
  'Group counselling': [1.08026072, 0.13408855],
  'Individual counselling': [0.98612585, 0.12431794],
  'Self-help': [0.58489079, 0.13037246]
};

test('component effects are against the reference, not limits near 9800', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const run = opts => page.evaluate(o => EnhancedCNMA.analyze(BenchmarkDatasets.datasets.smoking.studies, { effectMeasure: 'OR', ...o }), opts);
  const res = await run({ reference: 'No contact' });
  expect(res.inactive).toBe('No contact');
  expect(res.componentEffects.map(c => c.component).sort()).toEqual(Object.keys(R));
  for (const c of res.componentEffects) {
    expect(c.estimate).toBeCloseTo(R[c.component][0], 5);
    expect(c.se).toBeCloseTo(R[c.component][1], 5);
  }
  const none = await run({ reference: 'Usual care + leaflet' });
  expect(none.applicable).toBe(false);
  expect(none.message).toContain('cannot be separated');

  await page.evaluate(async () => { BenchmarkDatasets.loadDataset('smoking'); await runAnalysis(); await runAdvancedMethod('ecnma'); });
  await expect(page.locator('#advancedResultsContainer')).toContainText('taken as inactive');
  expect(await page.innerText('#advancedResultsContainer')).not.toMatch(/9[78]\d\d\.|\?/);
});

test('estimable components are shown when others are not', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof EnhancedCNMA !== 'undefined');
  const run = rows => page.evaluate(rows => EnhancedCNMA.analyze(rows.map(([name, treatment1, treatment2, yi, se]) => ({ name, treatment1, treatment2, yi, se, vi: se * se })), { reference: 'P', effectMeasure: 'MD' }), rows);
  const close = (r, ref) => {
    expect(r.applicable).toBe(true);
    expect(r.componentEffects.map(c => c.component)).toEqual(Object.keys(ref));
    for (const c of r.componentEffects) { expect(c.estimate).toBeCloseTo(ref[c.component][0], 6); expect(c.se).toBeCloseTo(ref[c.component][1], 6); }
  };
  // netmeta 3.4-0: discomb(..., sm = "MD", inactive = "P"), Comp.common and seComp.common; the components left out are NA there
  const together = await run([['a', 'P', 'A', -0.3, 0.1], ['b', 'P', 'A', -0.2, 0.12], ['c', 'B+C', 'P', 0.5, 0.2], ['d', 'B+C', 'A', 0.1, 0.15], ['e', 'B+C', 'P', 0.6, 0.2]]);
  close(together, { A: [0.2823031329, 0.07198645088] });
  expect(together.notEstimable).toEqual(['B', 'C']);
  const twoParts = await run([['a', 'P', 'A', -0.3, 0.1], ['b', 'P', 'B', -0.5, 0.2], ['c', 'A', 'B', -0.3, 0.15], ['d', 'A+C', 'C', 0.4, 0.12], ['e', 'B+C', 'C', 0.35, 0.2]]);
  close(twoParts, { A: [0.3146486029, 0.07198645088], B: [0.5142464014, 0.10833197637] });
  expect(twoParts.notEstimable).toEqual(['C']);
});
