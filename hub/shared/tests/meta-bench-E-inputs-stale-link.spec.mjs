// Pages that write the share link without looking at the result: data too long for a link must not leave the
// link of the previous analysis in the address (unit/meta-bench-E-inputs-url-state-overflow.test.mjs has the why).
import { test, expect } from '@playwright/test';

const PAGES = { 'pet-peese': '#src', 'proportion-ma': '#src', 'mh-peto': '#src', 'multilevel-ma': '#src',
  'funnel-plot': '#f-data', 'forest-plot': '#f-data', hsroc: '#f-data' };

for (const [app, box] of Object.entries(PAGES)) {
  test(app + ': after data too long for a link, the address no longer opens the earlier analysis', async ({ page }) => {
    await page.goto('/' + app + '/');
    const input = page.locator(box);
    // Set the value and press the page's button (or, without one, send input) even where the box sits on another tab.
    const fill = (v) => input.evaluate((el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    const run = () => page.evaluate((sel) => { const b = document.querySelector('#btn-run'); if (b) b.click(); else document.querySelector(sel).dispatchEvent(new Event('input', { bubbles: true })); }, box);
    const src = await input.inputValue();
    await run();
    await expect.poll(() => page.evaluate(() => location.hash.length)).toBeGreaterThan(10);
    const first = await page.evaluate(() => location.hash);
    const lines = src.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
    await fill(src.trimEnd() + '\n' + Array(Math.ceil(3500 / (lines[lines.length - 1].length + 1))).fill(lines[lines.length - 1]).join('\n'));
    await run();
    await expect.poll(() => page.evaluate(() => location.hash)).not.toBe(first);
    expect(await page.evaluate(() => window.alm.urlState.read())).toBeNull();
  });
}
