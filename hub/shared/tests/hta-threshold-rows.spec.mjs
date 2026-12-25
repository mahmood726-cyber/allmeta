// HTA Pro, threshold panel: treatment-level inputs (cost-effectiveness, distance to the best treatment).
import { test, expect } from '@playwright/test';
test('rows that cannot be used are named, repeats are refused, and no earlier table stays', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  await page.evaluate(() => { app.loadDemoModel(); app.navigateToSection('threshold'); });
  const run = async text => {
    await page.fill('#threshold-data-input', text);
    await page.evaluate(() => advancedUI.runThresholdAnalysis());
  };
  const rows = page.locator('#threshold-results-table tr'), note = page.locator('#threshold-summary');

  await page.selectOption('#threshold-context', 'cea');
  // A to B at 10,000 / 1; B to C at 60,000 / 0.5 = 120,000, above the largest listed value
  await run('strategy,cost,qaly\nA,1000,1\nB,11000,2\nC,71000,2.5\nD,abc,3');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText(/10,?000/);
  await expect(note).toContainText('not usable: D.');
  await expect(note).toContainText(/switch to C at 120,?000/);
  await run('strategy,cost,qaly\nA,1000,1\nB,11000,2\nA,500,2');
  await expect(rows).toHaveCount(0);

  await page.selectOption('#threshold-context', 'nma-distance');
  await run('treatment,effect,se\nA,0.5,0.1\nB,0.3,0.1\nC,0.2,0');
  await expect(rows).toHaveCount(2);
  await expect(note).toContainText('not usable: C.');
  await run('treatment,effect,se\nA,0.5,0.1');
  await expect(rows).toHaveCount(0);
  await expect(note).toBeHidden();
});
