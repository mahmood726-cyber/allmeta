// A saturated design model (df = 0) has no residual: tau2 and I2 are unestimable and must be exported as null, not 0.
import {test, expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('nma-global-inconsistency exports unestimable heterogeneity as null and shows it as not estimable', async ({page}) => {
  await page.goto('/nma-global-inconsistency/index.html');
  await page.locator('#src').fill('A, B, 0.3, 0.1\nA, C, 0.8, 0.12\nB, C, 0.2, 0.11');
  await page.locator('#btn-run').click();
  const row = (await page.locator('#cmp-body tr').nth(1).innerText()).replace(/\s+/g, ' ');
  expect(row).toMatch(/Design \(full\) 0\.00 0 not estimable not estimable$/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('button[data-action=json]').first().click()]);
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(exported.full.df).toBe(0);
  expect(exported.full.I2).toBeNull();
  expect(exported.full.tau2).toBeNull();
});

test('nma-global-inconsistency still estimates tau2 and I2 when df > 0', async ({page}) => {
  await page.goto('/nma-global-inconsistency/index.html');
  await page.locator('#src').fill('A, B, -0.37, 0.12\nA, C, 0.61, 0.13\nB, C, 0.13, 0.19\nC, D, 0.7, 0.21');
  await page.locator('#btn-run').click();
  const cons = await page.evaluate(() => window._almLastNgi().cons);
  expect(cons.df).toBe(1);
  expect(Number.isFinite(cons.tau2)).toBe(true);
  expect(Number.isFinite(cons.I2)).toBe(true);
});
