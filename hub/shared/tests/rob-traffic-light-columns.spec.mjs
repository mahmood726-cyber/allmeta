/** rob-traffic-light: every rating stands under its own domain, and a rating that cannot be placed is named. */
import { test, expect } from '@playwright/test';
const APP = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/rob-traffic-light/';
const COL = { '#02C100': 'low', '#E2DF07': 'some', '#BF0000': 'high', '#888888': 'unclear' }; // robvis colours (#1894)
const draw = async (page, line) => {
  await page.goto(APP);
  await page.fill('#f-domains', 'D1, D2, D3, Overall');
  await page.selectOption('#f-view', 'tl');
  await page.fill('#f-data', line);
  return page.evaluate((c) => ({
    cells: [...document.querySelectorAll('#svg-host circle')].map((e) => c[e.getAttribute('fill')] || 'blank'),
    text: [...document.querySelectorAll('#svg-host text')].map((e) => e.textContent),
    notes: document.getElementById('warn-banner').innerText,
  }), COL);
};

test('a comma in the study label does not move the ratings', async ({ page }) => {
  const r = await draw(page, 'Smith, 2018, low, some, high, high');
  expect(r.cells).toEqual(['low', 'some', 'high', 'high']);
  expect(r.text).toContain('Smith, 2018');
  expect(r.notes).toBe('');
});
test('one rating too many is named, not dropped in silence', async ({ page }) => {
  const r = await draw(page, 'Khan 2022, low, low, low, low, high');
  expect(r.cells).toEqual(['low', 'low', 'low', 'low']);
  expect(r.notes).toContain('5 ratings for 4 domains; not shown: high');
});
test('lines that fit, a trailing comma and a mistyped rating read as before', async ({ page }) => {
  expect((await draw(page, 'Lee 2020, low, some, high, high,')).notes).toBe('');
  const r = await draw(page, 'Lee 2020, lowish, some, high, high');
  expect(r.cells).toEqual(['blank', 'some', 'high', 'high']);
  expect(r.notes).toContain('unrecognized rating "lowish"');
});
