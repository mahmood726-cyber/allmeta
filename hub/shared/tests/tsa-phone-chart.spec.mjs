/**
 * tsa-phone-chart.spec.mjs: the TSA chart on a phone, and rows written with decimal commas.
 *
 * 1. At 390 px the 780-unit chart was scaled to 362 px, so its 9-11 px labels were drawn 4-5 px tall: unreadable.
 *    The chart now keeps a readable size and scrolls sideways inside its own box; the page itself does not scroll.
 * 2. "A, -0,50, 0,25" was read without a word as label "A, -0, 50", estimate 0, SE 25 and pooled. The row is still
 *    read the same way (labels may contain commas and numbers), but the page now says how it read it.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/tsa/';

async function open(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(APP_URL);
  await page.waitForFunction(() => typeof window.__almTsaCompute === 'function' && document.querySelector('#svg-host svg'));
}
const chart = (page) => page.evaluate(() => {
  const host = document.getElementById('svg-host'), svg = host.querySelector('svg');
  const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
  const sizes = Array.from(svg.querySelectorAll('text')).map((t) => parseFloat(t.getAttribute('font-size') || getComputedStyle(t).fontSize));
  return { smallestText: Math.min(...sizes) * scale, hostScrolls: host.scrollWidth > host.clientWidth + 1,
    pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    tabindex: host.getAttribute('tabindex'), role: host.getAttribute('role'), name: host.getAttribute('aria-label') };
});

for (const width of [390, 320]) {
  test(`at ${width} px the chart labels stay readable and the chart scrolls in its own box`, async ({ page }) => {
    await open(page, width);
    const c = await chart(page);
    expect(c.smallestText, 'smallest chart label, in CSS px').toBeGreaterThanOrEqual(7.5);
    expect(c.hostScrolls, 'the chart box scrolls sideways').toBe(true);
    expect(c.pageScrolls, 'the page itself does not scroll sideways').toBe(false);
    expect(c.tabindex, 'the scrolling box can be reached with the keyboard').toBe('0');
    expect(c.role).toBe('group');
    expect(c.name).toMatch(/chart/i);
  });
}

test('at 1280 px the chart fits its box without scrolling', async ({ page }) => {
  await open(page, 1280);
  const c = await chart(page);
  expect(c.hostScrolls).toBe(false);
  expect(c.pageScrolls).toBe(false);
});

test('a row written with decimal commas is reported, with the way it was read', async ({ page }) => {
  await open(page, 1280);
  await page.fill('#f-data', 'A, -0,50, 0,25\nB, 0.10, 0.20\nC, -0.45, 0.18');
  await expect(page.locator('#warn-banner')).toBeVisible();
  const text = await page.locator('#warn-banner').textContent();
  expect(text).toMatch(/Line 1/);
  expect(text).toMatch(/decimal comma/i);
  expect(text).toContain('estimate 0');
  expect(text).toContain('SE 25');
});

test('a row whose estimate alone has a decimal comma is reported too', async ({ page }) => {
  await open(page, 1280);
  await page.fill('#f-data', 'A, -0,50, 0.25\nB, 0.10, 0.20');
  await expect(page.locator('#warn-banner')).toBeVisible();
  await expect(page.locator('#warn-banner')).toContainText(/Line 1.*decimal comma/i);
});

test('labels with commas and years, and ordinary rows, are not reported', async ({ page }) => {
  await open(page, 1280);
  await page.fill('#f-data', 'Smith, 2001, -0.18, 0.22\nTrial B 2017, -0.25, 0.18\nJones, 2019, 0.5, 0.12');
  await page.waitForTimeout(300);
  await expect(page.locator('#warn-banner')).not.toContainText(/decimal comma/i);
});
