/** Forest, funnel and meta-regression plots: nothing cut off at the edge, no imputed study left out, no mark over the labels. */
import { test, expect } from '@playwright/test';

const load = async (page, app, data) => {
  await page.goto(`/${app}/`);
  await page.locator('#f-data').fill(data);
  await page.locator('#f-data').dispatchEvent('input');
};
const limits = async (page, min, max) => {
  await page.evaluate(([min, max]) => { window.__almAxis = Object.assign({}, window.__almAxis, { x: [min, max], y: [null, null] }); document.getElementById('f-data').dispatchEvent(new Event('input', { bubbles: true })); }, [min, max]);
};
// x-extent of every mark as drawn, cut by its clip path (own or of the group around it)
const extents = (page, sel) => page.evaluate(sel => {
  const svg = document.querySelector('#svg-host svg');
  return [...svg.querySelectorAll(sel)].map(e => {
    const b = e.getBBox(), c = e.closest('[clip-path]');
    let lo = b.x, hi = b.x + b.width, top = b.y, bottom = b.y + b.height;
    if (c) {
      const r = svg.querySelector('#' + c.getAttribute('clip-path').match(/#([^)]+)/)[1] + ' rect'), g = k => Number(r.getAttribute(k));
      lo = Math.max(lo, g('x')); hi = Math.min(hi, g('x') + g('width')); top = Math.max(top, g('y')); bottom = Math.min(bottom, g('y') + g('height'));
    }
    return { lo, hi, top, bottom };
  });
}, sel);

const FOREST = ['Short 2010, 0.30, 0.10', 'Rodriguez-Hernandez and colleagues 2019 (intention-to-treat), 0.10, 0.12',
  `${'Multicentre randomised trial of early mobilisation after stroke '.repeat(3).trim()}, 0.25, 0.15`, 'Lee 2015, 0.60, 0.20'];

test('forest-plot: long study names are not cut off, ordinary names keep the usual layout', async ({ page }) => {
  await load(page, 'forest-plot', FOREST.join('\n'));
  await expect(page.locator('#svg-host')).toContainText('Rodriguez-Hernandez');
  const r = await page.evaluate(() => {
    const svg = document.querySelector('#svg-host svg'), t = [...svg.querySelectorAll('text[text-anchor="end"]')];
    return { left: Math.min(...t.map(e => e.getBBox().x)), titles: t.map(e => e.querySelector('title')?.textContent).filter(Boolean), text: svg.textContent };
  });
  expect(r.left).toBeGreaterThanOrEqual(0);
  expect(r.text).toContain('Rodriguez-Hernandez and colleagues 2019 (intention-to-treat)');
  expect(r.titles).toEqual([FOREST[2].split(',')[0]]);
  await page.locator('#f-data').fill(FOREST.filter(l => l.length < 40).join('\n') + '\nKim 2001, 0.2, 0.1');
  await expect(page.locator('#svg-host')).toContainText('Kim 2001');
  expect(await page.locator('#svg-host svg').getAttribute('width')).toBe('780');
});

test('forest-plot: with chosen axis limits the marks stay between the names and the numbers', async ({ page }) => {
  await load(page, 'forest-plot', 'A 2010, 0.30, 0.10\nB 2011, 0.10, 0.12\nC 2012, 1.25, 0.15\nD 2013, -0.60, 0.20');
  await limits(page, 0.2, 0.4);
  const m = await extents(page, 'line[stroke="#15181d"], polygon, rect[fill="#2c5e8a"]');
  expect(m.length).toBeGreaterThan(8);
  for (const e of m.filter(e => e.hi > e.lo)) { expect(e.lo).toBeGreaterThanOrEqual(240); expect(e.hi).toBeLessThanOrEqual(600); }
});

test('funnel-plot: every study imputed by trim-and-fill is inside the plot, and no line leaves the frame', async ({ page }) => {
  // trim-and-fill mirrors a large effect to a point far left of the observed studies
  await load(page, 'funnel-plot', 'A, 0.10, 0.05\nB, 0.12, 0.06\nC, 0.15, 0.07\nD, 0.90, 0.10\nE, 1.40, 0.12\nF, 2.00, 0.12\nG, 0.05, 0.05\nH, 0.08, 0.06');
  const card = page.locator('.stat', { hasText: 'Trim-and-fill k' }).first();
  await expect(card).toContainText('imputed');
  const k0 = Number((await card.innerText()).match(/(\d+) imputed/)[1]);
  expect(k0).toBeGreaterThan(0);
  const imputed = await extents(page, 'circle[fill="none"]');
  expect(imputed.length).toBe(k0);
  for (const e of imputed) { expect(e.lo).toBeGreaterThanOrEqual(70); expect(e.hi).toBeLessThanOrEqual(690); }
  for (const e of await extents(page, 'line[stroke-dasharray]')) { expect(e.lo).toBeGreaterThanOrEqual(70); expect(e.hi).toBeLessThanOrEqual(690); }
  await limits(page, 0, 0.5);
  for (const e of (await extents(page, 'circle, line[stroke-dasharray]')).filter(e => e.hi > e.lo)) { expect(e.lo).toBeGreaterThanOrEqual(70); expect(e.hi).toBeLessThanOrEqual(690); }
});

test('meta-regression: the confidence band of three studies stays inside the frame', async ({ page }) => {
  await load(page, 'meta-regression', 'A, 0.30, 0.10, 10\nB, 0.55, 0.12, 20\nC, 0.42, 0.15, 30');
  await expect(page.locator('#svg-host svg polygon').first()).toBeAttached();
  const frame = await page.evaluate(() => { const b = document.querySelector('#svg-host svg rect[fill="#fbfaf6"]').getBBox(); return [b.y, b.y + b.height]; });
  const raw = await page.evaluate(() => { const b = document.querySelector('#svg-host svg polygon').getBBox(); return b.height; });
  expect(raw).toBeGreaterThan(frame[1] - frame[0]);
  const [band] = await extents(page, 'polygon');
  expect(band.top).toBeGreaterThanOrEqual(frame[0]); expect(band.bottom).toBeLessThanOrEqual(frame[1]);
});
