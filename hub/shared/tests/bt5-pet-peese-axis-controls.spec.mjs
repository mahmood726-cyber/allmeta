// The pet-peese funnel plot has "Effect axis" and "SE axis" limits; the plot ignored every value typed in them.
import { test, expect } from '@playwright/test';

const W = 600, H = 300, L = 60, T = 20, PW = W - L - 30, PH = H - T - 40;
const DATA = '0.10, 0.10\n0.30, 0.20\n0.50, 0.30\n0.20, 0.15\n0.90, 0.40';
const dots = page => page.locator('#funnel circle[fill="var(--accent)"]').evaluateAll(c => c.map(e => [Number(e.getAttribute('cx')), Number(e.getAttribute('cy'))]));

test('typed axis limits set the plotted range; empty boxes go back to the automatic one', async ({ page }) => {
  await page.goto('/pet-peese/index.html');
  await page.locator('#src').fill(DATA);
  await page.locator('#btn-run').click();
  const before = await dots(page);
  expect(before.length).toBe(5);
  const box = (axis, edge) => page.locator(`#alm-axis-mount input[data-axis="${axis}"][data-edge="${edge}"]`);
  await box('x', 'min').fill('-1');
  await box('x', 'max').fill('1');
  await box('y', 'max').fill('0.5');
  await box('y', 'max').press('Tab');
  const after = await dots(page);
  const want = DATA.split('\n').map(r => r.split(',').map(Number)).map(([y, s]) => [L + (y + 1) / 2 * PW, T + s / 0.5 * PH]);
  after.forEach((p, i) => { expect(p[0]).toBeCloseTo(want[i][0], 6); expect(p[1]).toBeCloseTo(want[i][1], 6); });
  for (const [a, e] of [['x', 'min'], ['x', 'max'], ['y', 'max']]) { await box(a, e).fill(''); await box(a, e).press('Tab'); }
  expect(await dots(page)).toEqual(before);
});

test('studies outside the typed limits are not drawn outside the plot, and the plot says how many', async ({ page }) => {
  await page.goto('/pet-peese/index.html');
  await page.locator('#src').fill(DATA);
  await page.locator('#btn-run').click();
  const max = page.locator('#alm-axis-mount input[data-axis="x"][data-edge="max"]');
  await max.fill('0.6');
  await max.press('Tab');
  expect((await dots(page)).length).toBe(4);
  await expect(page.locator('#pp-off-plot')).toHaveText('1 study outside the chosen axis limits, not drawn');
  // no dead control is left: a log scale cannot be drawn for effects that may be negative
  await expect(page.locator('#alm-axis-mount [data-edge="log"]')).toHaveCount(0);
});
