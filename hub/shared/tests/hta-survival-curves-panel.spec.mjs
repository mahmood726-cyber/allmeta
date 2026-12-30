// HTA Pro: the survival meta-analysis panel said "Survival MA (fp) completed" over a chart titled "Pooled Survival
// Curves" that only drew the curves entered. The routines behind it return placeholder coefficients.
import { test, expect } from '@playwright/test';

test('the panel draws the entered curves, says that nothing is pooled, and reports rows it leaves out', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  await page.evaluate(() => { app.loadDemoModel(); app.navigateToSection('survival-ma'); });
  const run = async text => { await page.fill('#survival-data-input', text); await page.click('#btn-run-survival-ma'); };
  const curves = () => page.evaluate(() => app.charts.survivalMA && app.charts.survivalMA.data.datasets.map(d => [d.label, d.data.map(p => p.y)]));

  await run('study,treatment,time,cumHazard\nS1,A,0,0\nS1,A,6,0.1\nS1,A,12,0.25\nS2,A,0,0\nS2,A,12,x\nS2,A,24,0.6');
  await expect(page.locator('#survival-ma-note')).toContainText('2 entered curves drawn. No pooled curve is estimated.');
  await expect(page.locator('#survival-ma-note')).toContainText('1 row without a readable time');
  await expect(page.locator('#section-survival-ma')).not.toContainText('Pooled Survival Curves');
  await expect(page.locator('#toast-container')).not.toContainText('completed');
  const drawn = await curves();
  expect(drawn.map(c => c[0])).toEqual(['A (S1)', 'A (S2)']);
  expect(drawn[0][1][2]).toBeCloseTo(Math.exp(-0.25), 12);

  // survival typed in place of cumulative hazard used to be drawn as a rising curve
  await run('study,treatment,time,cumHazard\nS1,A,0,1\nS1,A,6,0.9\nS1,A,12,0.75');
  await expect(page.locator('.toast.error').last()).toContainText('falls over time');
  expect(await curves()).toBeFalsy();
});
