import { test, expect } from '@playwright/test';
import fs from 'node:fs';
// The random-effects panel shows what the R-validated module computes (unit/b1-mh-peto-random-effects.test.mjs).
const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/mh-peto-random-reference.json', import.meta.url)));
const d = fx.datasets.find((x) => x.id === 'dat.bcg');
const text = d.e1.map((e, i) => `S${i + 1}, ${e}, ${d.n1[i]}, ${d.e2[i]}, ${d.n2[i]}`).join('\n');
test('keyboard user gets the metabin random-effects summary for the chosen measure; the common-effect results are unchanged', async ({ page }) => {
  await page.goto('/mh-peto/index.html');
  await page.fill('#src', text); await page.selectOption('#measure', 'OR'); await page.click('#btn-run');
  const before = await page.locator('#results').innerHTML();
  await page.selectOption('#mhre-tau', 'DL'); await page.selectOption('#mhre-ci', 'HK');
  await page.getByRole('button', { name: 'Calculate random-effects summary' }).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mhre-body tr')).toHaveCount(1);
  const f = d.fits.find((x) => x.sm === 'OR' && x.method === 'DL' && x.ci === 'HK');
  const r = await page.evaluate(() => AlmMhRandom.last());
  expect(Math.abs(r.te - f.TE)).toBeLessThan(1e-8);
  await expect(page.locator('#mhre-body')).toContainText(Math.exp(f.TE).toFixed(3));
  expect(await page.locator('#results').innerHTML()).toBe(before);
  await page.selectOption('#mhre-tau', 'PM');
  await expect(page.locator('#mhre-body tr')).toHaveCount(0);
  await expect(page.locator('#mhre-status')).toHaveText('Not calculated for the current input.');
});
