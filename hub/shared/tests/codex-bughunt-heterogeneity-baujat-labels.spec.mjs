// Baujat labels for long study names: two far-apart points must still be labelled (shortened), not dropped as "overlapping".
import { test, expect } from '@playwright/test';

test('long study names are shortened, not dropped, on the Baujat plot', async ({ page }) => {
  await page.goto('/heterogeneity/index.html');
  const a = 'International Multicenter Double-Blind Placebo-Controlled Randomized Trial of Statin Therapy A';
  const b = 'International Multicenter Double-Blind Placebo-Controlled Randomized Trial of Statin Therapy B';
  await page.fill('#f-data', `${a}, -0.50, 0.10\n${b}, 0.40, 0.12`);
  await page.waitForTimeout(400);
  const svg = page.locator('#svg-host svg').first();
  await expect(svg).toBeAttached();
  const info = await page.evaluate(() => {
    const s = document.querySelector('#svg-host svg');
    const labels = [...s.querySelectorAll('text')].map(t => t.textContent).filter(t => /International/.test(t));
    return { labels, note: (document.getElementById('baujat-label-note') || {}).textContent || '', svgText: s.textContent };
  });
  expect(info.labels.length).toBe(2);
  for (const l of info.labels) expect(l.length).toBeLessThanOrEqual(28);
  expect(info.note).not.toMatch(/would overlap/);
  expect(info.svgText).not.toMatch(/not labelled/);
  // the full name is still reachable as a tooltip
  await expect(svg.locator('title', { hasText: a })).toHaveCount(1);
});
