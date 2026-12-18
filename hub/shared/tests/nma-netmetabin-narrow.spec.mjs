import { test, expect } from '@playwright/test';
// nma rare-events panel on a phone: the results tables scroll inside their own box and do not push the page sideways
// (found by review: at 390 px the page grew to 469 px after a Mantel-Haenszel run and 534 px after an NCH run), a
// decimal comma is refused in the page, and one design is "1 design".
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
// how much wider the page is with the panel than without it
const added = (page) => page.evaluate(() => {
  const de = document.documentElement, host = document.getElementById('alm-netbin'), withPanel = de.scrollWidth;
  host.style.display = 'none'; const without = de.scrollWidth; host.style.display = '';
  return { added: withPanel - without, over: withPanel - de.clientWidth };
});

for (const width of [390, 320]) {
  test(`rare-events panel at ${width} px: no sideways scroll of the page before or after an analysis`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(ALM_BASE_URL + '/nma/index.html');
    await expect(page.locator('#nb-run')).toBeVisible();
    expect((await added(page)).added, 'on load').toBeLessThanOrEqual(1);
    for (const [ex, method] of [['Dong2013', 'MH'], ['Gurusamy2011', 'NCH']]) {
      await page.selectOption('#nb-example', ex); await page.click('#nb-load');
      await page.selectOption('#nb-method', method); await page.click('#nb-run');
      await expect(page.locator('#nb-comp-body tr').first()).toBeVisible();
      const a = await added(page);
      expect(a.added, ex + ' ' + method).toBeLessThanOrEqual(1);
      if (width >= 390) expect(a.over, ex + ' ' + method + ' whole page').toBeLessThanOrEqual(1);
      const box = await page.evaluate(() => { const w = document.getElementById('nb-comp').parentElement; return { scrolls: /auto|scroll/.test(getComputedStyle(w).overflowX), label: w.getAttribute('aria-label'), tab: w.tabIndex }; });
      expect(box.scrolls).toBe(true); expect(box.label).toBeTruthy(); expect(box.tab).toBe(0);
    }
    await page.locator('#nb-out details summary').click();
    expect((await added(page)).added, 'R code open').toBeLessThanOrEqual(1);
  });
}

test('rare-events panel: a decimal comma is refused in the page; one design is "1 design"', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/nma/index.html');
  await page.fill('#nb-data', '1, A, 0,5, 10\n1, B, 3, 10\n2, A, 1, 10\n2, B, 4, 10');
  await page.click('#nb-run');
  await expect(page.locator('#nb-status')).toContainText('Analysis refused: 1 problem(s) in the data');
  await expect(page.locator('#nb-errors li')).toHaveCount(1);
  await expect(page.locator('#nb-errors li').first()).toContainText('Line 1: 5 fields where 4 are expected');
  await expect(page.locator('#nb-out')).toBeHidden();
  await expect(page.locator('#nb-csv')).toBeDisabled();
  await page.fill('#nb-data', '1, A, 0, 10\n1, B, 3, 10\n2, A, 1, 10\n2, B, 4, 10');
  await page.click('#nb-run');
  await expect(page.locator('#nb-status')).toHaveText('Mantel-Haenszel network meta-analysis: 2 treatments, 2 studies, 1 design.');
});
