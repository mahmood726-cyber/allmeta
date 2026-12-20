/**
 * paper-storage-pill.spec.mjs: the "This browser only" storage pill on the paper page.
 *
 * shared/alm-auth.js fixes the pill to the top centre of the window. The paper page has its own top bar there
 * (back links and the "Double-check a stage" links), so below about 1100 px the pill lay over the label and the
 * Search link. On this page the pill now sits in the bar, in the flow of the page, and covers nothing.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

for (const width of [1280, 1000, 900, 600, 390, 320]) {
  test(`at ${width} px the storage pill covers nothing in the top bar`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(ALM_BASE_URL + '/paper/');
    await page.waitForSelector('#alm-auth button');
    const r = await page.evaluate(() => {
      const pill = document.querySelector('#alm-auth button').getBoundingClientRect();
      const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      const others = Array.from(document.querySelectorAll('.alm-paper-top a, .alm-paper-top .alm-stage-label, header a, header button, header h1'))
        .filter((e) => !e.closest('#alm-auth') && e.getBoundingClientRect().width > 0);
      const covered = others.filter((e) => hit(pill, e.getBoundingClientRect())).map((e) => e.textContent.trim().slice(0, 30));
      // every link of the bar can be clicked at its centre
      const blocked = Array.from(document.querySelectorAll('.alm-paper-top a')).filter((a) => {
        const b = a.getBoundingClientRect(), top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return !(top && (top === a || a.contains(top)));
      }).map((a) => a.textContent.trim());
      return { n: others.length, covered, blocked, pillVisible: pill.width > 0 && pill.top >= 0 && pill.right <= document.documentElement.clientWidth + 0.5 && pill.left >= -0.5,
        pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
    });
    expect(r.n).toBeGreaterThan(5);
    expect(r.covered, 'things under the pill').toEqual([]);
    expect(r.blocked, 'links that cannot be clicked').toEqual([]);
    expect(r.pillVisible, 'the pill is on screen').toBe(true);
    expect(r.pageScrolls, 'no sideways page scroll').toBe(false);
  });
}

test('the pill still opens the storage dialog', async ({ page }) => {
  await page.goto(ALM_BASE_URL + '/paper/');
  await page.click('#alm-auth button');
  await expect(page.locator('.alm-auth-modal')).toBeVisible();
});
