import { test, expect } from '@playwright/test';
import fs from 'node:fs';
// The 2x2 extra-tests panel shows what the R-validated module computes (unit/b3-pubbias-schwarzer-macaskill.test.mjs).
const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/pubbias-schwarzer-macaskill-reference.json', import.meta.url)));
const d = fx.datasets.find((x) => x.id === 'dat.li2007');
test('keyboard user gets Schwarzer and Macaskill for 2x2 input, matching R; input edits clear them', async ({ page }) => {
  await page.goto('/pubbias-tests/index.html');
  await page.selectOption('#format', 'binary');
  await page.fill('#src', d.e1.map((e, i) => `${e}, ${d.n1[i]}, ${d.e2[i]}, ${d.n2[i]}`).join('\n'));
  await page.getByRole('button', { name: 'Calculate Schwarzer and Macaskill tests' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#pbx-body tr')).toHaveCount(2);
  const z = await page.evaluate(() => AlmPubbiasExtra.last().map((t) => t.statistic));
  expect(Math.abs(z[0] - d.tests.Schwarzer.statistic)).toBeLessThan(1e-9);
  expect(Math.abs(z[1] - d.tests.Macaskill.statistic)).toBeLessThan(1e-9);
  await expect(page.locator('#pbx-body tr').first()).toContainText(Number(d.tests.Schwarzer.statistic).toPrecision(6));
  await page.fill('#src', '1, 10, 2, 10');
  await expect(page.locator('#pbx-body tr')).toHaveCount(0);
  await expect(page.locator('#pbx-status')).toHaveText('Not calculated for the current input.');
});
test('fewer than 10 studies: both rows are refusals with the reason', async ({ page }) => {
  await page.goto('/pubbias-tests/index.html');
  await page.selectOption('#format', 'binary');
  await page.fill('#src', '3, 50, 6, 50\n4, 60, 9, 61\n2, 40, 5, 38');
  await page.click('#pbx-run');
  await expect(page.locator('#pbx-body tr')).toHaveCount(2);
  await expect(page.locator('#pbx-body')).toContainText('needs at least 10 studies');
});
