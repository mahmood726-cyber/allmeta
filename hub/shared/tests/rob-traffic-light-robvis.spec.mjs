/**
 * The traffic-light page against robvis 0.3.1 (R/rob_traffic_light.R, R/rob_summary.R):
 * fill colours of the "cochrane" and "colourblind" schemes, the four ROBINS-I levels and
 * their symbols, and the longer RoB 2 wordings robvis accepts (it reads the first letter).
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/rob-traffic-light/';

const cells = (page) => page.evaluate(() =>
  [...document.querySelectorAll('#svg-host circle[r="12"]')].map((c) => {
    const t = c.nextElementSibling;
    const own = t && t.tagName === 'text' && t.getAttribute('x') === c.getAttribute('cx');
    return { fill: c.getAttribute('fill').toLowerCase(), glyph: own ? t.textContent : '', ink: own ? t.getAttribute('fill') : '' };
  }));
const load = async (page, domains, data) => {
  await page.goto(APP_URL);
  if (domains) await page.fill('#f-domains', domains);
  await page.fill('#f-data', data);
};
const contrast = (a, b) => {
  const L = (h) => { const n = h.length === 4 ? h.slice(1).split('').map((c) => c + c) : h.slice(1).match(/../g);
    const [r, g, bl] = n.map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [L(a), L(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('RoB 2 fills are the robvis cochrane colours, with readable symbols', async ({ page }) => {
  await load(page, 'D1, D2, D3', 'Trial A, low, some, high');
  const c = await cells(page);
  expect(c.map((x) => x.fill)).toEqual(['#02c100', '#e2df07', '#bf0000']);
  for (const x of c) expect(contrast(x.fill, x.ink), x.fill).toBeGreaterThan(4.5);
});

test('colour-blind scheme is the robvis "colourblind" palette and survives a reload', async ({ page }) => {
  await load(page, 'D1, D2, D3', 'Trial A, low, some, high');
  await page.selectOption('#f-palette', 'colourblind');
  await page.reload();
  const c = await cells(page);
  expect(c.map((x) => x.fill)).toEqual(['#fee8c8', '#fdbb84', '#e34a33']);
  for (const x of c) expect(contrast(x.fill, x.ink), x.fill).toBeGreaterThan(4.5);
});

test('ROBINS-I draws four levels with the robvis symbols and colours', async ({ page }) => {
  await page.goto(APP_URL);
  await page.selectOption('#f-tool', 'robins-i');
  await page.fill('#f-domains', 'D1, D2, D3, D4, D5, Overall');
  await page.fill('#f-data', 'Trial A, low, moderate, serious, critical, no information, critical\nTrial B, l, m, s, c, n, c');
  const c = await cells(page);
  const want = [['#02c100', '+'], ['#e2df07', '\u2212'], ['#bf0000', '\u00d7'], ['#820000', '!'], ['#888888', ''], ['#820000', '!']];
  expect(c.map((x) => [x.fill, x.glyph])).toEqual([...want, ...want]);
  expect((await page.textContent('#warn-banner')).trim()).toBe('');
  const legend = await page.textContent('.legend-key');
  for (const w of ['Moderate', 'Serious', 'Critical']) expect(legend).toContain(w);
  // bar: each level is its own segment (2 studies, so every D1..D4 bar is one 100% segment)
  const bars = await page.$$eval('#svg-host rect[stroke-width="0"]', (r) => r.map((x) => x.getAttribute('fill').toLowerCase()));
  expect(bars.slice(0, 4)).toEqual(['#02c100', '#e2df07', '#bf0000', '#820000']);
});

test('ROBINS-I overall below the worst domain is named', async ({ page }) => {
  await page.goto(APP_URL);
  await page.selectOption('#f-tool', 'robins-i');
  await page.fill('#f-domains', 'D1, D2, Overall');
  await page.fill('#f-data', 'Trial A, low, critical, serious');
  expect(await page.textContent('#warn-banner')).toMatch(/Overall \(Serious\) is lower risk than the worst domain \(Critical\)/);
});

test('switching tool swaps the default domains and example, and back', async ({ page }) => {
  await page.goto(APP_URL);
  await page.selectOption('#f-tool', 'robins-i');
  expect(await page.inputValue('#f-domains')).toContain('Confounding');
  expect((await page.textContent('#warn-banner')).trim()).toBe('');
  await page.selectOption('#f-tool', 'rob2');
  expect(await page.inputValue('#f-domains')).toContain('Randomization');
  expect((await page.textContent('#warn-banner')).trim()).toBe('');
});

test('RoB 2 accepts "Low risk", "High risk of bias" and "Some concern"; four-level words are named', async ({ page }) => {
  await load(page, 'D1, D2, D3', 'Trial A, Low risk, Some concern, High risk of bias');
  expect((await cells(page)).map((x) => x.glyph)).toEqual(['+', '\u2212', '\u00d7']);
  expect((await page.textContent('#warn-banner')).trim()).toBe('');
  await page.fill('#f-data', 'Trial A, low, moderate, critical');
  expect((await cells(page)).map((x) => x.glyph)).toEqual(['+', '\u2212', '\u00d7']);
  expect(await page.textContent('#warn-banner')).toMatch(/choose ROBINS-I/);
});
