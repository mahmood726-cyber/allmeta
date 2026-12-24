// Pages that write the share link without looking at the result: data too long for a link must not leave the
// link of the previous analysis in the address (unit/meta-bench-E-inputs-url-state-overflow.test.mjs has the why).
import { test, expect } from '@playwright/test';

for (const app of ['pet-peese', 'multilevel-ma', 'proportion-ma']) {
  test(app + ': after data too long for a link, the address no longer opens the earlier analysis', async ({ page }) => {
    await page.goto('/' + app + '/');
    const run = page.locator('#btn-run');
    await run.click();
    await expect.poll(() => page.evaluate(() => location.hash.length)).toBeGreaterThan(10);
    const first = await page.evaluate(() => location.hash);
    const src = await page.locator('#src').inputValue();
    const lines = src.split('\n').filter((l) => l.trim());
    await page.locator('#src').fill(src.trimEnd() + '\n' + Array(400).fill(lines[lines.length - 1]).join('\n'));
    await run.click();
    await expect.poll(() => page.evaluate(() => location.hash)).not.toBe(first);
    expect(await page.evaluate(() => window.alm.urlState.read())).toBeNull();
  });
}
