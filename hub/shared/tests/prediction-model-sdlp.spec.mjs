import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../prediction-model-ma/validate/sdlp-reference.json', import.meta.url), 'utf8'));
for (const width of [1280, 390]) test(`H010: large SD of LP through CSV, table and export at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/prediction-model-ma/');
  await page.locator('#f-hk').uncheck();
  for (const sd of [1000, 10000, 1e6]) {
    const r = ref.cases.find(x => x.sd === sd);
    await page.locator('#f-data').fill(`study,sdLP,N,O\nprecise,${sd},100,50`);
    await page.locator('#btn-run').click();
    await expect(page.locator('#tbl-main')).toBeVisible();
    const got = await page.evaluate(() => ({
      result: window.__almPredictionModel.result,
      opts: window.__almPredictionModel.opts,
      csv: window.__almPredictionModelExports.csv()
    }));
    expect(got.opts).toMatchObject({measure:'cstat', scale:'logit', method:'REML', test:'z', level:.95, approx:4});
    expect(got.result.used).toEqual([0]);
    for (const [key, want] of Object.entries({c:r.c, theta:r.theta, se:r.se})) {
      expect(Math.abs(got.result.study[0][key] - want), key).toBeLessThanOrEqual(1e-6);
    }
    for (const [key, want] of Object.entries({est:r.c, ciLb:r.ciLb, ciUb:r.ciUb})) {
      expect(Math.abs(got.result[key] - want), key).toBeLessThanOrEqual(1e-6);
    }
    expect(got.csv).toContain(String(got.result.est));
    await expect(page.locator('#tbl-studies')).toContainText('precise');
    if (sd === 1000) {
      await expect(page.locator('#tbl-studies')).toContainText('7.846');
      await expect(page.locator('#tbl-studies')).toContainText('5.110');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
