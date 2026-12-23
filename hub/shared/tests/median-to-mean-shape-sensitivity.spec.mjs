// B8 beyond-R: shape sensitivity panel on median-to-mean (Chromium).
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL_ = BASE + '/median-to-mean/';
test.describe('median-to-mean shape sensitivity', () => {
  test('runs on a skewed three-number summary, shows a wide SD range, leaves main results unchanged, downloads JSON', async ({ page }) => {
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL_);
    await page.selectOption('#scenario', 'C3');
    await page.fill('#n', '15'); await page.fill('#q1', '2'); await page.fill('#m', '4'); await page.fill('#q3', '11');
    await page.click('#btn-run');
    const before = await page.locator('#results-body').innerText();
    await page.click('#ss-open');
    await expect(page.locator('#ss-panel')).toBeVisible();
    await page.fill('#ss-b', '100');
    await page.click('#ss-run');
    await expect(page.locator('#ss-summary')).toContainText('SD across', { timeout: 30000 });
    expect(await page.locator('#ss-body tr').count()).toBeGreaterThanOrEqual(4);
    const txt = await page.locator('#ss-summary').innerText();
    expect(txt).toMatch(/does not pin the SD down/);
    expect(await page.locator('#results-body').innerText()).toBe(before);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#ss-download')]);
    expect(dl.suggestedFilename()).toBe('median-to-mean-shape-sensitivity.json');
    expect(errs).toEqual([]);
  });
  test('editing an input withdraws the result and the download', async ({ page }) => {
    await page.goto(URL_); await page.click('#ss-open'); await page.fill('#ss-b', '40'); await page.click('#ss-run');
    await expect(page.locator('#ss-download')).toBeEnabled({ timeout: 30000 });
    await page.fill('#m', '5');
    await expect(page.locator('#ss-download')).toBeDisabled();
    await expect(page.locator('#ss-body tr')).toHaveCount(0);
  });
  test('refuses unordered quantiles with a message, no table', async ({ page }) => {
    await page.goto(URL_); await page.click('#ss-open'); await page.selectOption('#scenario', 'C3');
    await page.fill('#q1', '9'); await page.fill('#m', '4'); await page.fill('#q3', '11'); await page.click('#ss-run');
    await expect(page.locator('#ss-status')).toContainText('increasing order', { timeout: 10000 });
    await expect(page.locator('#ss-body tr')).toHaveCount(0);
  });
});
