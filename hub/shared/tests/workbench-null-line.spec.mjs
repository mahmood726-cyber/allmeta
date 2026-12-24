/**
 * workbench: the dashed reference line of the forest tile is drawn at the "Null value" field. Before the fix it was
 * always drawn at 0 while the report printed "Null value: <field>" (a setting that was accepted and not used; the
 * class of row 20 of the register of faults reported for R package meta).
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const DATA = 'A, 0.10, 0.10\nB, 0.30, 0.10\nC, 0.50, 0.10\nD, 0.20, 0.10';

async function line(page) {
  // the only dashed line of the forest tile, and the x position of each study square (width 4)
  return page.evaluate(() => {
    const svg = document.querySelector('#tile-forest svg');
    const l = svg.querySelector('line[stroke-dasharray]');
    const sq = [...svg.querySelectorAll('rect[width="4"]')].map(r => Number(r.getAttribute('x')) + 2);
    return { x: l ? Number(l.getAttribute('x1')) : null, sq };
  });
}
async function load(page, nullValue) {
  await page.goto(ALM_BASE_URL + '/workbench/', { waitUntil: 'load' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.fill('#f-data', DATA);
  await page.fill('#f-null', nullValue);
  await page.locator('#f-null').dispatchEvent('input');
  await expect(page.locator('#tile-forest svg')).toBeVisible();
}

test('the reference line is drawn at the null value given (0.3 is where study B sits)', async ({ page }) => {
  await load(page, '0.3');
  const r = await line(page);
  expect(r.sq).toHaveLength(4);
  expect(r.x).not.toBeNull();
  expect(r.x).toBeCloseTo(r.sq[1], 6);          // study B has estimate 0.3
});

test('null value 0, the default: the line is where it was, at 0', async ({ page }) => {
  await load(page, '0');
  const r = await line(page);
  // x is linear in the effect: x(0) from studies A (0.1) and B (0.3)
  const x0 = r.sq[0] - 0.1 * (r.sq[1] - r.sq[0]) / 0.2;
  expect(r.x).toBeCloseTo(x0, 6);
});

test('a null value outside the plotted range, or not a number, draws no line', async ({ page }) => {
  await load(page, '5');
  expect((await line(page)).x).toBeNull();
  await load(page, 'abc');
  expect((await line(page)).x).toBeNull();
});
