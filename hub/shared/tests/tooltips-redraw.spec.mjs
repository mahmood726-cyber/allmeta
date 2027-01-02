// A page that redraws its results asks for tips on the new terms each time. The tips of the removed terms used to stay,
// with two page-wide listeners each, so every redraw was slower than the one before it.
import { test, expect } from '@playwright/test';

const counts = page => page.evaluate(() => ({
  terms: document.querySelectorAll('abbr[data-gloss]').length,
  tips: document.querySelectorAll('.alm-tooltip').length,
  named: [...document.querySelectorAll('abbr[data-gloss]')].every(a => document.getElementById(a.getAttribute('aria-describedby'))),
}));

test('proportion-ma: redrawing leaves one tip per term', async ({ page }) => {
  await page.goto('/proportion-ma/index.html');
  await expect(page.locator('#het abbr').first()).toHaveAttribute('aria-describedby', /alm-tip/);
  const before = await counts(page);
  expect(before.terms).toBeGreaterThan(1);
  expect(before.tips).toBe(before.terms);
  for (let i = 0; i < 10; i++) await page.locator('#btn-run').click();
  expect(await counts(page)).toEqual({ terms: before.terms, tips: before.terms, named: true });

  const term = page.locator('#het abbr').first();
  await term.focus();
  await expect(page.locator('.alm-tooltip.is-visible')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.alm-tooltip.is-visible')).toHaveCount(0);
  await term.click();
  await expect(page.locator('.alm-tooltip.is-visible')).toHaveCount(1);
  await page.locator('h1').first().click();
  await expect(page.locator('.alm-tooltip.is-visible')).toHaveCount(0);
});

test('results put back as markup have working tips after the next scan', async ({ page }) => {
  await page.goto('/proportion-ma/index.html');
  await expect(page.locator('#het abbr').first()).toHaveAttribute('aria-describedby', /alm-tip/);
  await page.evaluate(() => { const h = document.getElementById('het'); h.innerHTML = h.innerHTML; alm.tooltips.rescan(); });
  const n = await counts(page);
  expect(n.tips).toBe(n.terms);
  await page.locator('#het abbr').first().focus();
  await expect(page.locator('.alm-tooltip.is-visible')).toHaveCount(1);
});
