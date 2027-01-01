// mapriors, quick mode, binary: the comparison table's "CI Width (predicted)" for a model-based prior must be the
// width of the interval the forest plot shows (transformed endpoints), so it can never exceed 100 percentage points.
// On main the robust MAP row read 258.0% beside a forest interval of [0.0, 100.0].
import { test, expect } from '@playwright/test';

test('robust MAP predicted CI width is a probability width consistent with the forest', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/mapriors/index.html');
  await page.waitForFunction(() => !document.getElementById('runBtn').disabled, null, { timeout: 45000 });
  await page.selectOption('#engineMode', 'quick');
  await expect(page.locator('#runBtn')).toBeEnabled({ timeout: 60000 });
  await page.click('#runBtn');
  await expect(page.locator('#comparisonContent table')).toBeVisible();
  const widths = await page.$$eval('#comparisonContent tbody tr', rows =>
    rows.map(r => ({ name: r.cells[0].textContent, w: parseFloat(r.cells[3].textContent) })));
  for (const { name, w } of widths) {
    expect(w, name).toBeGreaterThanOrEqual(0);
    expect(w, name).toBeLessThanOrEqual(100);
  }
  const forest = await page.locator('#forestPlot').innerText();
  const m = forest.match(/Robust MAP[^\n]*\n([\d.]+)% \[([\d.]+), ([\d.]+)\]/);
  expect(m).not.toBeNull();
  const robust = widths.find(x => x.name === 'Robust MAP').w;
  expect(Math.abs(robust - (parseFloat(m[3]) - parseFloat(m[2])))).toBeLessThan(0.15);
});
