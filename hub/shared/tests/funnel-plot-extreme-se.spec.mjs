// funnel-plot: a study whose SE puts its inverse-variance weight out of range must not freeze the page on the
// previous plot (render() used to throw from trim-and-fill after the data box had changed).
import { test, expect } from '@playwright/test';

const VALID = 'A, 0.2, 0.1\nB, 0.3, 0.1\nC, 0.1, 0.2\nD, 0.5, 0.3\nE, 0.1, 0.15';
for (const se of ['1e-300', '1e-200']) {
  test(`SE ${se}: no uncaught error, plot redrawn, reason stated`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/funnel-plot/index.html');
    await expect(page.locator('#svg-host svg')).toBeVisible();
    await page.locator('#f-data').fill(VALID);
    const points = page.locator('#svg-host svg circle[fill="#2c5e8a"]');
    await expect(points).toHaveCount(5);
    const beforeY = Number(await points.nth(2).getAttribute('cy'));
    const before = await page.evaluate(() => ({
      fe: window._almLastFE(), egg: window._almLastEgg(),
      tf: window._almLastTrimFill(), lfk: window._almLastLFK(),
    }));
    await page.locator('#f-data').fill(VALID.replace('C, 0.1, 0.2', `C, 0.1, ${se}`));
    // The reason must be visible, wherever the page presents it; a low-k note alone is insufficient.
    const reason = page.getByText(/Trim-and-fill was not computed:.*inverse-variance weights.*numerical range/i);
    await expect(reason).toBeVisible();
    await expect(points).toHaveCount(5);
    await expect(points.nth(2)).toBeVisible();
    // Study C must move upwards for its new SE, not merely replace unrelated SVG markup.
    await expect.poll(async () => Number(await points.nth(2).getAttribute('cy'))).toBeLessThan(beforeY);
    expect(await page.evaluate(() => window._almLastTrimFill())).toBeNull();
    expect(errors).toEqual([]);

    // Returning to valid input restores every numeric result exactly and clears the stale reason.
    await page.locator('#f-data').fill(VALID);
    await expect(reason).toHaveCount(0);
    await expect.poll(async () => Number(await points.nth(2).getAttribute('cy'))).toBe(beforeY);
    expect(await page.evaluate(() => ({
      fe: window._almLastFE(), egg: window._almLastEgg(),
      tf: window._almLastTrimFill(), lfk: window._almLastLFK(),
    }))).toEqual(before);
    expect(errors).toEqual([]);
  });
}
