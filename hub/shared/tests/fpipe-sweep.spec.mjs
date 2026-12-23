/**
 * fpipe-sweep.spec.mjs: review-pipeline pages must not scroll sideways on a phone once they hold data.
 *
 * Found by the browser sweep: after loading an example, extract / pico / rct-extractor grew a select or table
 * wider than the screen (grid column `1fr` takes the min-content width of its widest child), diff's change
 * table and synthesis-journal's top bar pushed the whole page sideways at 390 px.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function useEveryControl(page, path) {
  const sel = 'button, summary, select';
  const n = await page.locator(sel).count();
  for (let i = 0; i < Math.min(n, 80); i++) {
    const el = page.locator(sel).nth(i);
    try {
      if (!(await el.isVisible())) continue;
      const txt = await el.evaluate((e) => (e.innerText || e.id || '').slice(0, 40));
      // print / download / import controls open native dialogs that are not the subject here (Firefox closes the page on them)
      if (/clear|reset|delete|remove|send to|open|print|pdf|download|export|import|save|upload/i.test(txt)) continue;
      if (await el.evaluate((e) => e.tagName) === 'SELECT') {
        const opts = await el.locator('option').count();
        for (let k = 0; k < Math.min(opts, 6); k++) await el.selectOption({ index: k }, { timeout: 1500 });
      } else await el.click({ timeout: 1500, noWaitAfter: true });
      await page.waitForTimeout(40);
    } catch { /* not clickable */ }
    if (!page.url().includes(path)) await page.goto(ALM_BASE_URL + path);
  }
}

for (const p of ['extract', 'pico', 'rct-extractor', 'synthesis-journal', 'diff']) {
  test(`${p}: no sideways page scroll at 390 px after using the controls`, async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; window.open = () => null; });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${ALM_BASE_URL}/${p}/`);
    await page.waitForTimeout(500);
    await useEveryControl(page, `/${p}/`);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(r.sw, `scrollWidth ${r.sw} vs ${r.cw}`).toBeLessThanOrEqual(r.cw + 1);
  });
}
