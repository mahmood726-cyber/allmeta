import { test, expect } from '@playwright/test';
// bayesian-nma MCMC panel on a phone: nothing may push the page sideways, before or after a run (found by review:
// the results tables widened the whole page to 688 px at 390 px, and the selects did the same at 320 px), and a
// line whose numbers have decimal commas is refused in the page, not run as other numbers.
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
async function setNum(page, id, v) { await page.fill(id, String(v)); await page.dispatchEvent(id, 'change'); }
// How far the page scrolls sideways because of the MCMC panel. At 390 px the whole page must fit. At 320 px the page's
// own results panel (not part of this change) is already 351 px wide, so there the panel must add nothing to that.
const sideways = (page) => page.evaluate(() => {
  const de = document.documentElement, host = document.getElementById('alm-mcmc'), withPanel = de.scrollWidth;
  if (de.clientWidth >= 390) return withPanel - de.clientWidth;
  host.style.display = 'none'; const without = de.scrollWidth; host.style.display = '';
  return withPanel - without;
});

for (const width of [390, 320]) {
  test(`MCMC panel at ${width} px: no sideways scroll of the page before or after a run`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(ALM_BASE_URL + '/bayesian-nma/index.html');
    await expect(page.locator('#mc-run')).toBeVisible();
    for (const ex of ['smoking', 'thrombolytic']) {
      await page.selectOption('#mc-example', ex); await page.click('#mc-load');
      expect(await sideways(page), ex + ' loaded').toBeLessThanOrEqual(1);
      await setNum(page, '#mc-adapt', 200); await setNum(page, '#mc-iter', 400);
      await page.click('#mc-run');
      await expect(page.locator('#mc-status')).toContainText(/^Done in /, { timeout: 120_000 });
      await expect(page.locator('#mc-eff-body tr').first()).toBeVisible();
      expect(await sideways(page), ex + ' after the run').toBeLessThanOrEqual(1);
      // the wide tables can still be read: they scroll inside their own box
      const box = await page.evaluate(() => { const w = document.getElementById('mc-rank').parentElement; return { scrolls: /auto|scroll/.test(getComputedStyle(w).overflowX), fits: w.getBoundingClientRect().right <= document.documentElement.clientWidth + 1, label: w.getAttribute('aria-label'), tab: w.tabIndex }; });
      expect(box.scrolls).toBe(true); if (width >= 390) expect(box.fits).toBe(true); expect(box.label).toBeTruthy(); expect(box.tab).toBe(0);
    }
    await page.locator('details summary', { hasText: 'R code for the same model' }).click();
    expect(await sideways(page), 'R code open').toBeLessThanOrEqual(1);
  });
}

test('MCMC panel: a decimal comma is refused in the page and nothing is run', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/bayesian-nma/index.html');
  await page.selectOption('#mc-kind', 'binom');
  await page.fill('#mc-data', 's1, A, 0,5, 10\ns1, B, 3, 10\ns2, A, 1, 10\ns2, B, 4, 10');
  await page.click('#mc-run');
  await expect(page.locator('#mc-status')).toHaveText('Not run: 1 problem in the data.');
  await expect(page.locator('#mc-errors li')).toHaveCount(1);
  await expect(page.locator('#mc-errors li').first()).toContainText('Line 1: 5 fields where 4 are expected');
  await expect(page.locator('#mc-out')).toBeHidden();
  await page.selectOption('#mc-kind', 'normal');
  await page.fill('#mc-data', 's1; A; 1,5; 0,3\ns1; B; 2.5; 0.3\ns1; C; 2; 0.3');
  await page.click('#mc-run');
  await expect(page.locator('#mc-status')).toHaveText('Not run: 1 problem in the data.');
  await expect(page.locator('#mc-errors li').first()).toContainText('Line 1: “1,5” is not a plain decimal number'); // the message names the token (decimal comma)
  await expect(page.locator('#mc-out')).toBeHidden();
});
