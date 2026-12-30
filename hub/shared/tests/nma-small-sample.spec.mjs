import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
// nma: "Few trials: Kenward-Roger intervals". Numbers against R: unit/nma-small-sample.test.mjs.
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
  await expect(page.locator('#ks-csv')).toBeDisabled();
  await page.locator('#ks-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#ks-status')).toHaveText('26 trials (1 multi-arm), 10 treatments, τ² = 0.09992 (REML).');
  await expect(page.locator('#ks-body tr')).toHaveCount(45);
  const c = await page.evaluate(() => {
    const v = (id) => document.getElementById(id).value;
    return AlmNmaSmallSample.analyse(window.__almNmaCompute(v('f-data'), v('f-ref'), { tau: 'REML' }).rows, { ref: v('f-ref') }).contrasts[0];
  });
  const cells = () => page.locator('#ks-body tr').first().locator('th,td').allTextContents();
  expect((await cells()).slice(0, 4)).toEqual([`${c.to} vs ${c.from}`, c.est.toFixed(3), `${c.lower.toFixed(3)} to ${c.upper.toFixed(3)}`, c.df.toFixed(1)]);
  await page.check('#ks-exp');
  expect((await cells()).slice(1, 4)).toEqual([Math.exp(c.est).toFixed(3), `${Math.exp(c.lower).toFixed(3)} to ${Math.exp(c.upper).toFixed(3)}`, c.df.toFixed(1)]);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#ks-csv')]);
  expect(dl.suggestedFilename()).toBe('nma-kenward-roger.csv');
  await expect(page.locator('#ks-r')).toContainText('PhiA <- Phi');
  expect(await page.locator('#league-host').innerHTML()).toBe(before);
});

test('changed data clear the table; a network without degrees of freedom is refused with the reason', async ({ page }) => {
  await page.click('#ks-run'); await expect(page.locator('#ks-out')).toBeVisible();
  await page.fill('#f-data', 's1, A, B, 0.5, 0.2\ns2, B, C, 0.3, 0.25');
  await expect(page.locator('#ks-out')).toBeHidden(); await expect(page.locator('#ks-csv')).toBeDisabled();
  await page.click('#ks-run');
  await expect(page.locator('#ks-status')).toContainText('Not calculated: the network has no degrees of freedom left');
});

test('390 px: the panel stays inside the screen, and axe finds nothing in it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click('#ks-run'); await expect(page.locator('#ks-out')).toBeVisible();
  await page.locator('#ks-out details summary').click();
  expect(await page.evaluate(() => document.getElementById('alm-smallsample').getBoundingClientRect().right <= innerWidth + 1)).toBe(true);
  expect((await new AxeBuilder({ page }).include('#alm-smallsample').analyze()).violations.map((v) => v.id)).toEqual([]);
});
