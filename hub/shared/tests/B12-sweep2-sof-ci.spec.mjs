/**
 * B12-sweep2-sof-ci.spec.mjs — grade-sof "Compute from effect" must not print an absolute-effect
 * interval that excludes its own point estimate. A confidence interval that does not contain the
 * estimate (typed in the wrong boxes, or from another outcome) used to give e.g.
 * "61 per 1,000 (76 to 86)". It is now refused with a reason, like the other bad inputs.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = BASE + '/grade-sof/';
const base = { assumed: '72 per 1,000', effectType: 'RR' };

test.describe('grade-sof: CI must contain the estimate', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(APP_URL);
    await page.waitForFunction(() => typeof window.__almSofAbs === 'function', { timeout: 10_000 });
  });
  const f = (page, o) => page.evaluate((x) => window.__almSofAbs(x), o);
  for (const [est, lo, hi] of [['0.85', '1.2', '1.06'], ['0.85', '0.9', '1.0'], ['0.85', '0.68', '0.7']]) {
    test(`estimate ${est} outside ${lo} to ${hi} is refused`, async ({ page }) => {
      expect(await f(page, { ...base, effect: est, ciLo: lo, ciHi: hi })).toBe(null);
    });
  }
  test('a valid interval, and one touching the estimate, still compute', async ({ page }) => {
    expect(await f(page, { ...base, effect: '0.85', ciLo: '0.68', ciHi: '1.06' })).toBe('61 per 1,000 (49 to 76)');
    expect(await f(page, { ...base, effect: '0.85', ciLo: '0.85', ciHi: '1.06' })).toBe('61 per 1,000 (61 to 76)');
  });
  test('the button shows the reason and keeps the old text', async ({ page }) => {
    await page.click('#btn-example');
    await page.evaluate(() => {
      const s = (n, x) => { const e = document.querySelector('[data-field="' + n + '"]'); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
      s('effect', '0.85'); s('ciLo', '1.2'); s('ciHi', '1.06');
    });
    await page.locator('[data-action=compute-abs]').first().click();
    await expect(page.locator('body')).toContainText(/lies outside its confidence interval/i);
    expect(await page.locator('[data-field=corresponding]').first().inputValue()).toBe('61 per 1,000 (49 to 76)');
  });
});
