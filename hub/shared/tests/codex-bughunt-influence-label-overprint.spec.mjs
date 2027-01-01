// Influence/Baujat plots: with many studies the labels must not become a solid text mass, and the
// "full-sample mean" caption must stay inside the leave-one-out plot on a custom x-axis.
import { test, expect } from '@playwright/test';

test('500 studies: printed point labels are capped, tooltips kept', async ({ page }) => {
  await page.goto('/influence/index.html');
  const rows = [];
  for (let i = 1; i <= 500; i++) rows.push(`${(-0.2 + ((i * 31) % 80 - 40) * 0.01).toFixed(4)}, ${(0.1 + (i % 12) * 0.015).toFixed(4)}, Study_${String(i).padStart(3, '0')}`);
  await page.evaluate((txt) => { document.getElementById('src').value = txt; document.getElementById('btn-run').click(); }, rows.join('\n'));
  await page.waitForTimeout(2500);
  const n = await page.evaluate(() => {
    const out = {};
    for (const id of ['influence-plot', 'baujat-plot']) {
      const s = document.getElementById(id);
      out[id] = { texts: s.querySelectorAll('g[data-i] > text').length, groups: s.querySelectorAll('g[data-i]').length };
    }
    return out;
  });
  expect(n['influence-plot'].groups).toBe(500);
  expect(n['baujat-plot'].groups).toBe(500);
  expect(n['influence-plot'].texts).toBeLessThanOrEqual(30);
  expect(n['baujat-plot'].texts).toBeLessThanOrEqual(30);
});

test('full-sample mean caption stays inside the leave-one-out plot on a custom x-axis', async ({ page }) => {
  await page.goto('/influence/index.html');
  await page.fill('#alm-axis-mount input[data-axis="x"][data-edge="min"]', '-0.5');
  await page.fill('#alm-axis-mount input[data-axis="x"][data-edge="max"]', '0.36');
  await page.dispatchEvent('#alm-axis-mount input[data-axis="x"][data-edge="max"]', 'change');
  await page.waitForTimeout(400);
  const cap = await page.evaluate(() => {
    const s = document.getElementById('loo-plot');
    const t = [...s.querySelectorAll('text')].find(x => /full-sample mean/.test(x.textContent));
    return t ? { r: t.getBoundingClientRect().right, sr: s.getBoundingClientRect().right } : null;
  });
  expect(cap).not.toBeNull();
  expect(cap.r).toBeLessThanOrEqual(cap.sr + 1);
});
