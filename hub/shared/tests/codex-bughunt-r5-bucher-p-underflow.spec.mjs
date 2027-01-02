import { test, expect } from '@playwright/test';

// A indirect contrast so far from zero that the two-sided p underflows to 0 was printed as "0.000"
// (a p of exactly zero); it must read as a bound, like any other very small p.
test('bucher: underflowed p is not printed as 0.000', async ({ page }) => {
  await page.goto('/bucher/index.html');
  await page.evaluate(() => {
    const s = (i, v) => { document.getElementById(i).value = v; };
    s('dAC', 50); s('seAC', 1); s('dBC', -50); s('seBC', 1); s('scale', 'raw');
  });
  await page.click('#btn-run');
  const last = page.locator('#body tr').nth(2);
  await expect(last).toContainText('Bucher');
  const text = await last.innerText();
  expect(text).not.toMatch(/\b0\.000\b\s*$/);
  expect(text).toMatch(/<\s*1e-300/);
});
