// HTA Pro: results computed from one model must not stay on screen for the next one, and results that do not come
// from the model must not lose their chart.
import { test, expect } from '@playwright/test';

test('loading a model clears DES, microsimulation, EVPPI and calibration results, not the survival fit', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  await page.evaluate(() => { app.loadDemoModel(); app.navigateToSection('des'); });
  await page.click('#btn-run-des');
  await expect(page.locator('#des-results')).toBeVisible();
  await page.setInputFiles('#km-file-input', { name: 'km.csv', mimeType: 'text/csv', buffer: Buffer.from('time,survival\n0,1\n6,0.9\n12,0.7\n24,0.4\n') });
  await page.waitForFunction(() => advancedUI.kmData);
  await page.evaluate(() => advancedUI.fitSurvivalCurves());
  await page.waitForFunction(() => app.charts.survivalComparison);

  const shown = () => page.evaluate(() => ['des-results', 'microsim-results', 'evppi-results', 'calibration-results', 'survival-fit-results']
    .filter(id => document.getElementById(id).style.display !== 'none'));
  // the other three panels, as they look after a run
  await page.evaluate(() => { for (const id of ['microsim-results', 'evppi-results', 'calibration-results']) document.getElementById(id).style.display = 'block'; });
  await page.evaluate(() => {
    const other = app.createDemoProject();
    other.parameters.c_drugA.value = 1;
    return app.loadProject(other);
  });
  expect(await shown()).toEqual(['survival-fit-results']);
  expect(await page.evaluate(() => [!!app.charts.survivalComparison, !!app.charts.km])).toEqual([true, true]);
});

test('a new PSA hides the EVPPI of the earlier one', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  await page.evaluate(async () => {
    app.loadDemoModel();
    document.getElementById('psa-iterations').value = '100';
    await app.runPSA();
    document.getElementById('evppi-results').style.display = 'block';
    await app.runPSA();
  });
  expect(await page.evaluate(() => document.getElementById('evppi-results').style.display)).toBe('none');
});
