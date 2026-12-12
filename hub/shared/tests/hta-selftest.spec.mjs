import { test, expect } from '@playwright/test';

// The header's "Run Tests" button checks the engines in the user's own browser.
// A check that calls a missing method, or is skipped, tells the user nothing.
test('HTA built-in tests all run and pass', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/HTA/');
  await page.locator('.tutorial-overlay').click({ position: { x: 5, y: 5 } }); // a first visit opens two tutorials
  await page.getByText('Skip Tutorial').click();
  await page.locator('button', { hasText: '🧪 Run Tests' }).click();
  await expect(page.locator('#test-results-panel')).toContainText('passed');
  const r = await page.evaluate(() => HTATestSuite.results);
  expect(r.filter(x => x.status !== 'pass')).toEqual([]);
  expect(r).toHaveLength(12);
  expect(errors).toEqual([]);
});

test('the built-in tests can fail: a wrong pooled effect is reported', async ({ page }) => {
  await page.goto('/HTA/');
  await page.waitForFunction(() => window.HTATestSuite);
  const r = await page.evaluate(async () => {
    const real = MetaAnalysisMethods.prototype.calculatePooledEffect;
    MetaAnalysisMethods.prototype.calculatePooledEffect = function (...a) {
      const out = real.apply(this, a); out.random.effect += 0.001; return out;
    };
    await HTATestSuite.runAllTests();
    return HTATestSuite.results.filter(x => x.status === 'fail').map(x => x.name);
  });
  expect(r).toEqual(['DerSimonian-Laird τ² and pooled effect match R']);
});
