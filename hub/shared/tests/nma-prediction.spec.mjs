import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// nma: "Prediction interval that allows for uncertain heterogeneity". Numbers against R: unit/nma-prediction.test.mjs.
const errors = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/nma/index.html');
  await page.selectOption('#f-example', 'Senn2013'); await page.click('#btn-example'); await page.click('#btn-run');
  await expect(page.locator('#league-host table')).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));

test('keyboard user gets every comparison; the page results do not change; CSV and R code', async ({ page }) => {
  const before = await page.locator('#league-host').innerHTML();
  await expect(page.locator('#pi-csv')).toBeDisabled();
  await page.locator('#pi-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#pi-status')).toHaveText('26 trials (1 multi-arm), 10 treatments, τ² = 0.109 (DerSimonian-Laird).');
  await expect(page.locator('#pi-body tr')).toHaveCount(45);
  const c = await page.evaluate(() => {
    const v = (id) => document.getElementById(id).value;
    return AlmNmaPrediction.analyse(window.__almNmaCompute(v('f-data'), v('f-ref'), { tau: 'DL' }).rows, { ref: v('f-ref') }).contrasts[0];
  });
  const cells = () => page.locator('#pi-body tr').first().locator('th,td').allTextContents();
  expect((await cells()).slice(0, 4)).toEqual([`${c.to} vs ${c.from}`, c.est.toFixed(3), `${c.ciLower.toFixed(3)} to ${c.ciUpper.toFixed(3)}`, `${c.lower.toFixed(3)} to ${c.upper.toFixed(3)}`]);
  await page.check('#pi-exp');
  expect((await cells()).slice(3, 4)).toEqual([`${Math.exp(c.lower).toFixed(3)} to ${Math.exp(c.upper).toFixed(3)}`]);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#pi-csv')]);
  expect(dl.suggestedFilename()).toBe('nma-prediction.csv');
  await expect(page.locator('#pi-r')).toContainText('cdf <- cummax');
  expect(await page.locator('#league-host').innerHTML()).toBe(before);
});

test('changed data clear the table; a network without degrees of freedom is refused with the reason', async ({ page }) => {
  await page.click('#pi-run'); await expect(page.locator('#pi-out')).toBeVisible();
  await page.fill('#f-data', 's1, A, B, 0.5, 0.2\ns2, B, C, 0.3, 0.25');
  await expect(page.locator('#pi-out')).toBeHidden(); await expect(page.locator('#pi-csv')).toBeDisabled();
  await page.click('#pi-run');
  await expect(page.locator('#pi-status')).toContainText('Not calculated: the network needs at least 2 degrees of freedom');
});

test('390 px: the panel stays inside the screen, and axe finds nothing in it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click('#pi-run'); await expect(page.locator('#pi-out')).toBeVisible();
  await page.locator('#pi-out details summary').click();
  expect(await page.evaluate(() => document.getElementById('alm-prediction').getBoundingClientRect().right <= innerWidth + 1)).toBe(true);
  expect((await new AxeBuilder({ page }).include('#alm-prediction').analyze()).violations.map((v) => v.id)).toEqual([]);
});
