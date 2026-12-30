import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fixture = JSON.parse(readFileSync(new URL('./unit/h019-nma-conditioning.json', import.meta.url)));
const exact = fixture.cases.find(c => c.k === 1 && c.a === 1e12);
const control = fixture.cases.find(c => c.k === 1 && c.a === 1);
const csv = rows => rows.map(r => [r.study,r.t1,r.t2,r.est,r.se].join(',')).join('\n');

for (const width of [1280,390]) test(`H019: precision refusal clears old results and prevents fitted export at ${width}px`, async ({ page }) => {
  await page.setViewportSize({width,height:900});
  await page.goto('/nma/');
  await page.locator('#f-model').selectOption('fe');
  await page.locator('#f-scale').selectOption('log');
  await page.locator('#f-data').fill(csv(control.rows));
  await expect(page.locator('#league-host table')).toBeVisible();
  await page.locator('#f-data').fill(csv(exact.rows));
  await expect(page.locator('#warn-banner')).toContainText('ill-conditioned covariance/design matrix; insufficient numerical precision');
  for (const id of ['league-host','ref-host','sucra-host','het-host']) await expect(page.locator('#'+id)).toBeEmpty();
  await expect(page.locator('#f-data')).toHaveValue(csv(exact.rows));
  const downloads = [];
  page.on('download', d => downloads.push(d.suggestedFilename()));
  const dialogPromise = page.waitForEvent('dialog');
  const click = page.locator('#btn-league').click();
  const dialog = await dialogPromise;
  expect(dialog.message()).toContain('insufficient numerical precision');
  await dialog.accept(); await click;
  expect(downloads).toEqual([]);
  for (const model of ['fe','re']) {
    await page.locator('#f-model').selectOption(model);
    await expect(page.locator('#warn-banner')).toContainText('insufficient numerical precision');
  }
  await page.locator('#f-data').fill(csv(control.rows));
  await expect(page.locator('#league-host table')).toBeVisible();
  const fitted = await page.evaluate(rows => AlmNmaMultiarm.fit(rows,{ref:'A',model:'fe'}),control.rows);
  expect(fitted.ok).toBe(true);
  for (let i=0;i<2;i++) expect(Math.abs(Math.sqrt(fitted.cov[i][i])-control.commonSE[i])).toBeLessThanOrEqual(1e-6);
});
