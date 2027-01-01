// A custom X-axis range that excludes 0 must not draw bars outside the plot area or put the caption over the labels.
import { test, expect } from '@playwright/test';

async function setAxis(page, min, max) {
  await page.goto('/bucher/index.html');
  await page.waitForFunction(() => !!window._almLastBucher);
  const inputs = page.locator('#alm-axis-mount input[type="number"]');
  await inputs.nth(0).fill(String(min));
  await inputs.nth(1).fill(String(max));
  await inputs.nth(1).dispatchEvent('change');
  await page.waitForTimeout(300);
}

const geometry = page => page.evaluate(() => {
  const svg = document.getElementById('plot');
  const cap = Array.from(svg.querySelectorAll('text')).pop();
  const clipped = Array.from(svg.querySelectorAll('rect, line')).filter(e => e.getAttribute('stroke-dasharray') == null && !e.closest('clipPath'));
  const unclipped = clipped.filter(e => !e.closest('[clip-path]'));
  const g = svg.querySelector('g[clip-path]');
  const id = g && /url\(#([^)]+)\)/.exec(g.getAttribute('clip-path'))[1];
  const cp = id && svg.querySelector('clipPath#' + id + ' rect');
  return {
    capX: Number(cap.getAttribute('x')),
    nShapes: clipped.length,
    nUnclipped: unclipped.length,
    clip: cp ? { x: Number(cp.getAttribute('x')), w: Number(cp.getAttribute('width')) } : null,
  };
});

test('Bucher: axis range excluding 0 centres the caption and clips the forest to the plot area', async ({ page }) => {
  await setAxis(page, 0.5, 1.5);
  const g = await geometry(page);
  expect(g.capX, 'caption inside plot area').toBeGreaterThanOrEqual(220);
  expect(g.capX).toBeLessThanOrEqual(570);
  expect(g.nShapes).toBeGreaterThan(0);
  expect(g.nUnclipped, 'forest shapes outside a clip group').toBe(0);
  expect(g.clip).toEqual({ x: 220, w: 350 });
});

test('Bucher: default range keeps the caption under x = 0 and is also clipped', async ({ page }) => {
  await page.goto('/bucher/index.html');
  await page.waitForFunction(() => !!window._almLastBucher);
  const g = await geometry(page);
  const zeroX = await page.evaluate(() => Number(document.querySelector('#plot line[stroke-dasharray]').getAttribute('x1')));
  expect(g.capX).toBeCloseTo(zeroX, 3);
  expect(g.nUnclipped).toBe(0);
});
