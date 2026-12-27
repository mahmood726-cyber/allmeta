// HTA Pro, Discrete Event Simulation panel: discount box, strategies, currency, settings.
import { test, expect } from '@playwright/test';

test('the discount box is used once edited, every strategy is run, bad settings are refused', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  await page.evaluate(() => {
    app.loadDemoModel();
    app.project.settings.discount_rate_costs = app.project.settings.discount_rate_qalys = 0.03;
    Object.values(app.project.strategies).find(s => !s.is_comparator).label = '<img src=x onerror="window.__pwned=1">New';
    app.navigateToSection('des');
  });
  const run = async () => { await page.click('#btn-run-des'); await expect(page.locator('#des-progress')).toBeHidden({ timeout: 60000 }); };
  const card = id => page.textContent('#des-mean-' + id);
  await run();
  await expect(page.locator('#des-discount')).toHaveValue('0.03');
  await expect(page.locator('#des-strategies')).toContainText('Costs are discounted at 3% and QALYs at 3%');
  const first = [await card('cost'), await card('qaly')];
  expect(first[0]).toMatch(/^GBP \d+\.\d\d$/);
  const rows = page.locator('#des-strategies tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(page.locator('#des-strategies img')).toHaveCount(0);
  await expect(rows.filter({ hasText: '(comparator)' })).toHaveCount(1);

  await page.fill('#des-discount', '0');
  await run();
  expect(parseFloat(await card('qaly'))).toBeGreaterThan(parseFloat(first[1]) * 1.05);
  // undiscounted QALYs = utility x years, summed over the states in the table
  const byHand = await page.evaluate(() => {
    const years = Object.fromEntries([...document.querySelectorAll('#des-state-stats-body tr')].map(tr => [tr.cells[0].textContent, Number(tr.cells[3].textContent)]));
    const model = advancedUI.convertToDesModel(app.project);
    return Object.entries(model.states).reduce((sum, [id, s]) => sum + s.utilityPerTime * years[id], 0) / Number(document.getElementById('des-patients').value);
  });
  expect(parseFloat(await card('qaly'))).toBeCloseTo(byHand, 3);

  const before = await card('cost');
  await page.fill('#des-max-time', '');
  await page.click('#btn-run-des');
  await expect(page.locator('.toast.error').last()).toContainText('maximum time above 0');
  expect(await card('cost')).toBe(before);

  // a rate typed for one model is not carried into the next
  await page.evaluate(() => { const next = app.createDemoProject(); next.settings.discount_rate_costs = 0.04; next.settings.discount_rate_qalys = 0.02; return app.loadProject(next); });
  await expect(page.locator('#des-discount')).toHaveValue('0.04');
  await page.fill('#des-max-time', '50');
  await run();
  await expect(page.locator('#des-strategies')).toContainText('Costs are discounted at 4% and QALYs at 2%');
});
