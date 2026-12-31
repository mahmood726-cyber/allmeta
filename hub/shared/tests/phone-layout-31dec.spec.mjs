/** 31 Dec: on a 390 px phone the page must not scroll sideways, and a wide plot keeps readable text. */
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 800 } });

for (const p of ['citation-chaser', 'robma', 'spec-collapse', 'hsroc', 'focus-studio']) {
  test(`${p}: no sideways page scroll at 390 px`, async ({ page }) => {
    await page.goto(`/${p}/index.html`);
    await page.waitForTimeout(500);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(sw).toBeLessThanOrEqual(392);
  });
}

test('forest-plot: preview chart keeps text above 8 px on a phone and scrolls inside its box', async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await page.locator('#btn-example').click();
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const s = [...document.querySelectorAll('svg[viewBox]')].find((x) => x.getBoundingClientRect().height > 100 && !x.closest('button,a,nav'));
    const t = [...s.querySelectorAll('text')].filter((x) => x.textContent.trim());
    const hs = t.map((x) => x.getBoundingClientRect().height).sort((a, b) => a - b);
    return { median: hs[Math.floor(hs.length / 2)], sw: document.documentElement.scrollWidth, ox: getComputedStyle(s.parentElement).overflowX };
  });
  expect(r.median).toBeGreaterThanOrEqual(8);
  expect(r.sw).toBeLessThanOrEqual(392);
  expect(r.ox).toBe('auto');
});

// The wider chart must scroll inside its box; where the layout lets the box grow, it must not push the whole page sideways.
for (const app of ['bayesian-ma', 'nma-meta-reg', 'prisma-flow', 'search-translator']) {
  test(`${app}: the wider chart does not make the page scroll sideways at 390 px`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/${app}/index.html`);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
}
