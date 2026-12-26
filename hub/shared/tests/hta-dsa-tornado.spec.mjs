// HTA Pro: Run DSA stopped with "this.normalInverseCDF is not a function" for every model with a distribution.
import { test, expect } from '@playwright/test';

test('HTA: Run DSA fills the tornado table, and names dominance instead of an ICER of 0', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('hta_tutorial_seen', 'true'); localStorage.setItem('hta-tutorial-completed', 'true'); });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => !!window.app);
  await page.evaluate(() => { window.app.loadDemoModel(); window.app.navigateToSection('charts'); });
  const run = () => page.evaluate(() => document.getElementById('btn-run-dsa').click());
  await run();
  const rows = page.locator('#dsa-results-body tr');
  await expect(rows).toHaveCount(9);
  await expect(rows.first()).toContainText('p_progression_drugA');
  await expect(rows.first()).toContainText('8328.84');
  await expect(rows.first()).toContainText('63101.76');
  await page.evaluate(() => { window.app.project.parameters.c_drugA.value = 1500; });
  await run();
  await expect(rows.first()).toContainText('dominant');
  await expect(page.locator('#dsa-results-body')).not.toContainText(/\b0\.00\b/);
  await expect(page.locator('#dsa-note')).toContainText('no ICER');
  await expect(page.locator('#dsa-note')).toContainText('its limits if uniform');
  await page.evaluate(() => {
    window.app.project.parameters.c_progressed = { value: 500 };
    window.app.project.parameters.p_progression_drugA = { value: 0.2, distribution: { type: 'uniform', min: 0.1, max: 0.4 } };
  });
  await run();
  await expect(rows.filter({ hasText: 'p_progression_drugA' })).toContainText('saved per QALY lost');
  await expect(page.locator('#dsa-note')).toContainText('above the threshold');
  await page.evaluate(() => window.app.loadDemoModel());   // the note goes with the table it describes
  await expect(rows).toHaveCount(0);
  await expect(page.locator('#dsa-note')).toHaveText('');
});
