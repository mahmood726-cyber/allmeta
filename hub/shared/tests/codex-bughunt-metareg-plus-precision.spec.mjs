// The "Load BCG example and fit" panel printed counts as 13.0000000000 and
// statistics with 12 significant digits. Counts are integers; statistics 4 s.f.
import { test, expect } from '@playwright/test';

test('meta-regression plus panel: counts are integers, statistics bounded precision', async ({ page }) => {
  await page.goto('/meta-regression/index.html');
  await page.waitForFunction(() => window.AlmMetaPlusUI);
  await page.locator('#plus-example').click();
  await expect(page.locator('#plus-results [data-summary="full"]')).toBeVisible();
  const txt = key => page.locator(`#plus-results [data-plus-number="${key}"]`).first().textContent();
  expect(await txt('full.k')).toBe('13');
  expect(await txt('full.p')).toBe('3');
  expect(await txt('reduced.p')).toBe('2');
  expect(await txt('comparison.df')).toBe('1');
  const all = await page.locator('#plus-results [data-plus-number]').allTextContents();
  const long = all.filter(t => t.replace(/^[-+]/, '').replace(/e[-+]?\d+$/i, '').replace(/[.\s]/g, '').replace(/^0+/, '').length > 6);
  expect(long, 'values with more than 4-6 significant digits: ' + long.join(', ')).toEqual([]);
  // exports keep full precision
  const exp = await page.evaluate(() => AlmMetaPlusUI.exportPayload().result.full.beta[1]);
  expect(String(exp).replace(/\D/g, '').replace(/^0+/, '').length).toBeGreaterThan(10);
  // the built-in audit agrees with what is displayed
  const audit = await page.evaluate(() => { const c = AlmMetaPlusUI.current(); return AlmMetaPlusDisplay.displayed(c.result, c.input); });
  expect(audit).toEqual([]);
});
