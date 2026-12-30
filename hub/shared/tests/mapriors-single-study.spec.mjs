// B6 beyond-R: single-study MAP prior panel on mapriors (Chromium).
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
test.describe('mapriors single-study MAP prior', () => {
  test('TOPCAT example from arXiv 2505.15502: interval, ESS, downloads', async ({ page }) => {
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(BASE + '/mapriors/'); await page.click('#ssm-open'); await expect(page.locator('#ssm-panel')).toBeVisible();
    await page.click('#ssm-run');
    const t = await page.locator('#ssm-out').innerText();
    expect(t).toContain('SD 0.36184'); expect(t).toMatch(/95% interval -0\.89859 to 0\.66459/); expect(t).toMatch(/P\(effect < 0\) = 0\.7113/); expect(t).toMatch(/\(ELIR, unit SD 4\.5\): 39[67]\./);
    const [d1] = await Promise.all([page.waitForEvent('download'), page.click('#ssm-dl')]); expect(d1.suggestedFilename()).toBe('map-single-study.json');
    const [d2] = await Promise.all([page.waitForEvent('download'), page.click('#ssm-r')]); expect(d2.suggestedFilename()).toBe('map-single-study-check.R');
    expect(errs).toEqual([]);
  });
  test('editing an input withdraws the result and downloads; a missing tau scale is refused', async ({ page }) => {
    await page.goto(BASE + '/mapriors/'); await page.click('#ssm-open'); await page.click('#ssm-run'); await expect(page.locator('#ssm-dl')).toBeEnabled();
    await page.fill('#ssm-y1', '0.3'); await expect(page.locator('#ssm-dl')).toBeDisabled(); await expect(page.locator('#ssm-out')).toHaveText('');
    await page.fill('#ssm-scale', ''); await page.click('#ssm-run'); await expect(page.locator('#ssm-status')).toContainText('tau prior');
  });
});
