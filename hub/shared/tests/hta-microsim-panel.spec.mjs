// HTA Pro, Microsimulation panel. On main every run stopped with "Cannot read properties of undefined (reading
// 'toFixed')" (the panel read meanCost, the engine returns mean_costs) and no result was ever shown.
import { test, expect } from '@playwright/test';

async function open(page) {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  await page.evaluate(() => { app.loadDemoModel(); app.navigateToSection('microsim'); });
}
const run = async (page) => {
  await page.click('#btn-run-microsim');
  await expect(page.locator('#microsim-progress')).toBeHidden({ timeout: 60000 });
};

test('a run shows both strategies, close to the cohort model, and the seed box decides the stream', async ({ page }) => {
  await open(page);
  await page.fill('#microsim-patients', '4000');
  await run(page);
  await expect(page.locator('#microsim-results')).toBeVisible();
  const read = () => page.evaluate(() => ({
    cost: document.getElementById('microsim-mean-cost').textContent,
    qaly: document.getElementById('microsim-mean-qaly').textContent,
    qalyCI: document.getElementById('microsim-qaly-ci').textContent,
    rows: [...document.querySelectorAll('#microsim-arms tbody tr')].map(tr => [...tr.cells].map(td => td.textContent)),
    state: app.charts.microsimState?.data.datasets[0].data,
    trace: app.charts.microsimTrace?.data.datasets.map(d => [d.label, d.data.length, d.data[0].y])
  }));
  const first = await read();
  expect(first.cost).toMatch(/^GBP \d+\.\d\d$/);
  expect(first.rows).toHaveLength(2);
  expect(first.rows[1][0]).toContain('(comparator)');

  const cohort = await page.evaluate(() => {
    const strategies = Object.values(app.project.strategies);
    const engine = new MarkovEngine();
    const of = s => { const r = engine.run(app.project, s.parameter_overrides || {}); return [r.total_costs, r.total_qalys]; };
    return [of(strategies.find(s => !s.is_comparator)), of(strategies.find(s => s.is_comparator))];
  });
  const num = text => Number(text.replace(/[^0-9.-]/g, ''));
  for (const arm of [0, 1]) {
    expect(Math.abs(num(first.rows[arm][1]) / cohort[arm][0] - 1)).toBeLessThan(0.06);
    expect(Math.abs(num(first.rows[arm][3]) / cohort[arm][1] - 1)).toBeLessThan(0.05);
  }
  expect(num(first.rows[0][6])).toBeCloseTo(num(first.rows[0][1]) - num(first.rows[1][1]), 1);
  // charts: years in the states add up to the horizon, each trace starts from the starting distribution
  const horizon = await page.evaluate(() => app.project.settings.time_horizon);
  expect(first.state.reduce((a, b) => a + b, 0)).toBeCloseTo(horizon, 6);
  expect(first.trace.length).toBe(2 * first.state.length);
  expect(first.trace[0][1]).toBe(horizon + 1);

  await run(page);
  expect(await read()).toEqual(first);                 // same seed, same run
  await page.fill('#microsim-seed', '99');
  await run(page);
  expect((await read()).cost).not.toBe(first.cost);    // another seed, another run
});

test('Record History shows patient paths, project names are shown as text, bad settings are refused', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const strategy = Object.values(app.project.strategies).find(s => !s.is_comparator);
    strategy.label = '<img src=x onerror="window.__pwned=1">New';
  });
  await page.fill('#microsim-patients', '200');
  await run(page);
  await expect(page.locator('#microsim-paths')).toHaveCount(0);
  await page.selectOption('#microsim-record-history', 'true');
  await run(page);
  await expect(page.locator('#microsim-paths li')).toHaveCount(10);
  await expect(page.locator('#microsim-arms img')).toHaveCount(0);
  await expect(page.locator('#microsim-arms tbody tr').first()).toContainText('<img src=x');
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();

  const before = await page.textContent('#microsim-mean-cost');
  for (const [box, value] of [['#microsim-patients', ''], ['#microsim-patients', '100.5'], ['#microsim-seed', '-4']]) {
    const old = await page.inputValue(box);
    await page.fill(box, value);
    await page.click('#btn-run-microsim');
    await expect(page.locator('.toast.error, .toast-error').last()).toContainText(/whole number/);
    await page.fill(box, old);
  }
  expect(await page.textContent('#microsim-mean-cost')).toBe(before);
});
