// F-lane layout sweep: no sideways page scroll at 390 px (and 1280 px for parity).
import { test, expect } from '@playwright/test';

const noSideways = (page) => page.evaluate(() => ({
  sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
}));

for (const [path, w] of [
  ['/webr-validator/', 390], ['/local-install/', 390], ['/parity/', 390], ['/parity/', 1280],
]) {
  test(`${path} has no sideways page scroll at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto(path);
    await page.waitForTimeout(800);
    const { sw, cw } = await noSideways(page);
    expect(sw).toBeLessThanOrEqual(cw);
  });
}

test('parity table scrolls inside its own region (focusable) on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/parity/');
  const region = page.locator('.tbl-scroll');
  await expect(region).toHaveAttribute('tabindex', '0');
  const m = await region.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
  expect(m.sw).toBeGreaterThan(m.cw);
});

test('local-install stays inside 390px even with a wider system font (CI fonts differ)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/local-install/');
  await page.addStyleTag({ content: 'body{font-family:"DejaVu Sans",Verdana,sans-serif !important} pre,code{font-family:"DejaVu Sans Mono",monospace !important}' });
  const { sw, cw } = await noSideways(page);
  expect(sw).toBeLessThanOrEqual(cw);
});
