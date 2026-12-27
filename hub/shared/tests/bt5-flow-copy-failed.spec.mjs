/** design, prospero-templater: "copied" is shown only when the browser did copy. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const setClipboard = (page, ok) => page.evaluate(ok => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => (ok ? Promise.resolve() : Promise.reject(new DOMException('denied', 'NotAllowedError'))) } });
  document.execCommand = () => false;
}, ok);

for (const ok of [true, false]) {
  test(`prospero-templater: ${ok ? 'copied' : 'refused'}`, async ({ page }) => {
    await page.goto(BASE + '/prospero-templater/');
    await setClipboard(page, ok);
    await page.click('#btn-md');
    await expect(page.locator('#btn-md')).toHaveText(ok ? 'Copied!' : /Copy failed/);
  });
  test(`design: ${ok ? 'copied' : 'refused'}`, async ({ page }) => {
    await page.goto(BASE + '/design/');
    await setClipboard(page, ok);
    await page.evaluate(() => document.getElementById('btn-copy-bool').click());
    await expect(page.getByText(ok ? 'Boolean copied.' : /Copy failed/)).toBeVisible();
  });
}
