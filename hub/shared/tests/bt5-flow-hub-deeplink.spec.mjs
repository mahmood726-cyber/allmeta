/** Hub: a link to one card (used all over the Courses page) shows that card. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

for (const id of ['card-gosh-plot', 'card-citation-dedup', 'card-bucher-indirect']) {
  test(`#${id} is on screen after the page settles`, async ({ page }) => {
    await page.goto(BASE + '/courses/');
    await page.click(`a[href="../#${id}"]`);
    await page.waitForFunction(() => Number(document.getElementById('validated-count').textContent) > 0);
    await page.waitForLoadState('load');
    await page.waitForTimeout(1500);
    await expect(page.locator('#' + id)).toBeInViewport({ ratio: 0.5 });
  });
}

test('the page does not jump once the reader has scrolled', async ({ page }) => {
  let release;
  const held = new Promise(r => { release = r; });
  await page.route('**/triage.json', async route => { await held; await route.continue(); });
  await page.goto(BASE + '/#card-gosh-plot');
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, -100000);
  await page.waitForTimeout(500);
  release();
  await page.waitForFunction(() => Number(document.getElementById('validated-count').textContent) > 0);
  await page.waitForTimeout(500);
  await expect(page.locator('#card-gosh-plot')).not.toBeInViewport();
});
