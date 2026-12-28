import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ref = JSON.parse(readFileSync(new URL('./unit/quantile-ma-wald-h023-reference.json', import.meta.url), 'utf8'));

for (const name of ['endpoint-variance-1e-15', 'endpoint-variance-1e-16']) {
  test(`quantile-ma H023: ${name} displays the reference Wald statistic`, async ({ page }) => {
    const c = ref.cases.find(c => c.name === name);
    await page.goto('/quantile-ma/index.html');
    await page.fill('#f-quantiles', c.input.quantiles.join(','));
    await page.fill('#f-data', c.input.studies.map(s =>
      [s.label, ...s.est.flatMap((y, i) => [y, s.se[i]])].join(',')).join('\n'));
    await page.click('#btn-run');
    const r = await page.evaluate(() => window.__lastQMA);
    expect(r.ok).toBe(true);
    expect(r.wald).not.toBeNull();
    expect(Math.abs(r.wald.statistic - c.wald.statistic)).toBeLessThanOrEqual(1e-6);
    expect(r.wald.df).toBe(c.wald.df);
    expect(Math.abs(r.wald.p / c.wald.p - 1)).toBeLessThanOrEqual(1e-6);
    await expect(page.locator('#result .verdict')).toContainText('200.00');
    await expect(page.locator('#result table')).toBeVisible();
    await expect(page.locator('#plot svg')).toBeVisible();
    const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(width[0]).toBeLessThanOrEqual(width[1] + 1);
  });
}
