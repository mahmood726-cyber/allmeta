// rate-glmm with "Test: t": the interval of ONE study must stay the normal interval. It was drawn with the t quantile
// of the pooled estimate (k - 1 df), so with two studies 5/100 v 9/110 read 0.6111 (0.0005 to 731).
// R 4.5.1, metafor 4.8-0: summary(escalc(measure = "IRR", x1i = c(5,8,3), t1i = c(100,200,90), x2i = c(9,12,1),
// t2i = c(110,180,95)), transf = exp) -> 0.61111 (0.20481, 1.82347), 0.60000 (0.24526, 1.46781), 3.16667 (0.32940, 30.44284)
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

for (const t of ['t', 'z']) test(`observed study intervals equal metafor escalc with test = ${t}`, async ({ page }) => {
  await page.goto('/rate-glmm/index.html');
  await page.locator('#f-data').fill('A,5,100,9,110\nB,8,200,12,180\nC,3,90,1,95');
  await page.locator('#f-test').selectOption(t);
  await page.locator('#btn-run').click();
  const rows = page.locator('#tbl-studies tbody tr');
  await expect(rows.nth(0)).toContainText('0.6111 (0.2048 to 1.823)');
  await expect(rows.nth(1)).toContainText('0.6000 (0.2453 to 1.468)');
  await expect(rows.nth(2)).toContainText('3.167 (0.3294 to 30.44)');
  // the pooled interval follows the chosen test (rma.glmm test = "t": -1.7491 to 1.0814 on the log scale)
  if (t === 't') await expect(page.locator('#tbl-main tbody tr').nth(0)).toContainText('0.7162 (0.1739 to 2.949)');
  const down = page.waitForEvent('download');
  await page.locator('#btn-csv').click();
  const line = readFileSync(await (await down).path(), 'utf8').split(/\r?\n/).find((l) => l.startsWith('study,A,')).split(',');
  expect(Math.abs(Number(line[4]) - Math.log(0.20481))).toBeLessThan(1e-4);
  expect(Math.abs(Number(line[5]) - Math.log(1.82347))).toBeLessThan(1e-4);
});
