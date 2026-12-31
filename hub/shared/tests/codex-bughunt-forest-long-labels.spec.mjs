// Long study names at a larger or bold label size were cut off at the left edge of the forest plot
// (the label column was sized from a 12px regular measurement).
import { test, expect } from '@playwright/test';

test('88-character study names stay inside the plot at label size 18, bold', async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  const lines = [];
  for (let i = 1; i <= 8; i++) {
    lines.push(`International Multicenter Double-Blind Randomized Controlled Trial Study Number ${i} (2024), ${(-0.4 + i * 0.08).toFixed(2)}, 0.14`);
  }
  await page.fill('#f-data', lines.join('\n'));
  await page.click('#fpx-panel > summary');
  await page.click('#fpx-panel details.fpx-group summary:has-text("Studies")');
  await page.fill('#fpx-labelSize', '18');
  await page.check('#fpx-labelBold');
  await page.waitForTimeout(300);
  const clipped = await page.evaluate(() => {
    const svg = document.querySelector('#svg-host svg');
    const sr = svg.getBoundingClientRect();
    return [...svg.querySelectorAll('text')].filter(t => {
      const r = t.getBoundingClientRect();
      return r.width > 0 && (r.left < sr.left - 1 || r.right > sr.right + 1);
    }).map(t => t.textContent.slice(0, 40));
  });
  expect(clipped).toEqual([]);
  // the shortened names keep the full text as a tooltip
  await expect(page.locator('#svg-host svg title').first()).toBeAttached();
});
