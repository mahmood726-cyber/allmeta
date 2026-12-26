// HTA Pro, EVPPI panel: after a PSA it reported "EVPPI calculated" above "£-" and an empty table.
import { test, expect } from '@playwright/test';

test('EVPPI after a PSA lists every varied parameter; total EVPI equals the EVPI panel', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  await page.evaluate(async () => {
    app.loadDemoModel();
    app.project.parameters.c_drugA.label = '<img src=x onerror="window.__pwned=1">';
    const strategies = Object.values(app.project.strategies);
    app.psaResults = await new PSAEngine({ iterations: 300, seed: 1 }).run(app.project,
      strategies.find(s => !s.is_comparator).parameter_overrides || {}, strategies.find(s => s.is_comparator).parameter_overrides || {});
    app.navigateToSection('evppi');
  });
  await page.fill('#evppi-wtp', '20000');
  await page.fill('#evppi-population', '1000');
  await page.fill('#evppi-years', '5');
  await page.click('#btn-calc-evppi');
  const rows = page.locator('#evppi-results-body tr');
  const varied = await page.evaluate(() => Object.values(app.project.parameters).filter(p => p.distribution).length);
  await expect(rows).toHaveCount(varied);
  const evpi = await page.evaluate(() => app.evpiCalculator.calculate(app.psaResults, 20000, 1000, 5).evpiPerPatient);
  expect(evpi).toBeGreaterThan(0);
  await expect(page.locator('#evppi-total-evpi')).toHaveText(`GBP ${evpi.toFixed(2)}`);
  await expect(page.locator('#evppi-value-head')).toHaveText('EVPPI (GBP/patient)');
  const cells = await rows.first().locator('td').allTextContents();
  expect(cells[0]).toBe('1');
  expect(Number(cells[3])).toBeCloseTo(parseFloat(cells[2]) * 1000 * 5 / 1e6, 2);
  expect(parseFloat(cells[4])).toBeCloseTo(100 * parseFloat(cells[2]) / evpi, 0);
  await expect(page.locator('#evppi-results-body img')).toHaveCount(0);
  await page.fill('#evppi-wtp', '');
  await page.click('#btn-calc-evppi');
  await expect(page.locator('.toast.error').last()).toContainText('Enter a WTP threshold');
});

test('the "Calculating" message is drawn before the regressions block the page', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  const seen = await page.evaluate(async () => {
    app.loadDemoModel();
    app.psaResults = await new PSAEngine({ iterations: 100, seed: 1 }).run(app.project, {}, {});
    let frames = 0, atStart = null;
    const engine = advancedUI.evppiCalculator, original = engine.calculateAll;
    engine.calculateAll = function (...args) { atStart = { frames, message: document.getElementById('loading-overlay').classList.contains('active') }; return original.apply(this, args); };
    const count = () => { frames++; requestAnimationFrame(count); };
    requestAnimationFrame(count);
    await advancedUI.calculateEVPPI();
    return { ...atStart, after: document.getElementById('loading-overlay').classList.contains('active') };
  });
  expect(seen.message).toBe(true);
  expect(seen.frames).toBeGreaterThan(0);
  expect(seen.after).toBe(false);
});
