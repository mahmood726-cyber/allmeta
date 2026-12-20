// Layout of the four method pages added on 17 Dec 2026 (crossed-ma, dta-glmm, rate-glmm, missing-outcome-ma),
// found by the browser audit of that day's merges:
//   1. at desktop width result tables were wider than their panel, so the last columns (on missing-outcome-ma the
//      random-effects column of the main comparison) were out of sight behind a sideways scroll;
//   2. at phone width the chart was shrunk to the panel, which left its text about 6 px high.
import { test, expect } from '@playwright/test';

const PAGES = ['crossed-ma', 'dta-glmm', 'rate-glmm', 'missing-outcome-ma', 'metaplus-ma'];

async function open(page, name) {
  await page.goto(`/${name}/index.html`);
  await expect(page.locator('#tbl-main')).toBeVisible();
  await expect(page.locator('#plot svg')).toBeVisible();
}
// Every example of the page, plus the data shown on load.
async function eachExample(page, fn) {
  await fn('on load');
  const values = await page.locator('#f-example option').evaluateAll(os => os.map(o => o.value).filter(Boolean));
  for (const v of values) {
    await page.locator('#f-example').selectOption(v);
    await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60000 });
    await fn(v);
  }
}

for (const name of PAGES) {
  test(`${name}: at desktop width every result table fits its panel`, async ({ page }) => {
    test.setTimeout(240000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, name);
    await eachExample(page, async label => {
      const cut = await page.locator('.tablewrap').evaluateAll(ws => ws.filter(w => w.clientWidth > 0 && w.scrollWidth > w.clientWidth + 1)
        .map(w => `${w.querySelector('table').id || w.getAttribute('aria-label')}: ${w.scrollWidth} > ${w.clientWidth}`));
      expect(cut, `${label}: tables wider than their panel`).toEqual([]);
    });
  });

  test(`${name}: at phone width the chart keeps readable text and scrolls inside its own box`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, name);
    const r = await page.evaluate(() => {
      const host = document.getElementById('plot'), svg = host.querySelector('svg');
      const heights = [...svg.querySelectorAll('text')].map(t => t.getBoundingClientRect().height).filter(h => h > 0);
      const panel = host.closest('.panel').getBoundingClientRect(), h = host.getBoundingClientRect();
      return { minText: Math.min(...heights), hostRight: h.right, panelRight: panel.right, hostScrolls: host.scrollWidth > host.clientWidth,
               overflowX: getComputedStyle(host).overflowX, tabindex: host.getAttribute('tabindex'), label: host.getAttribute('aria-label') };
    });
    // was 6 px. The text box height depends on the system font's metrics (8.9998 px on the CI runner where it is
    // 9 or more locally), so the bound leaves half a pixel.
    expect(r.minText, JSON.stringify(r)).toBeGreaterThanOrEqual(8.5);
    expect(r.hostRight).toBeLessThanOrEqual(r.panelRight);                 // the chart box itself stays inside the panel
    expect(r.overflowX).toBe('auto');
    if (r.hostScrolls) { expect(r.tabindex).toBe('0'); expect(r.label).toBeTruthy(); }   // a scrolling box is reachable by keyboard
  });
}
