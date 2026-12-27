// rare-events-glmm: the publication-bias sensitivity panel (Zhou et al. 2026, doi 10.1002/sim.70595), driven by real clicks and typing.
// Expected numbers: the paper's tables, via validation/copas-heckman-rare/paper-tables.json.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), dir = '../../../validation/copas-heckman-rare/';
const DATA = require(dir + 'data.cjs'), PAPER = JSON.parse(readFileSync(new URL(dir + 'paper-tables.json', import.meta.url), 'utf8'));
const text = d => d.map(r => [r.label, r.events_T, r.n_T, r.events_C, r.n_C].join(', ')).join('\n');
const BENIGN = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;
test.describe.configure({ timeout: 180_000 });

let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/rare-events-glmm/index.html');
  await expect(page.locator('#summary .card').first()).toBeVisible();
  await page.locator('#chr-panel summary').click();
});
test.afterEach(() => { expect(errors).toEqual([]); });
const cells = async (page, p) => page.locator(`#chr-out tr[data-p="${p}"] td`).allInnerTexts();
const run = async page => { await page.locator('#chr-run').click(); await expect(page.locator('#chr-limits')).toBeVisible({ timeout: 120_000 }); };

test('magnesium trials: the table shows the paper\'s numbers as odds ratios, the first row is the page\'s CM.EL fit', async ({ page }) => {
  await page.locator('#src').fill(text(DATA.magnesium));
  await page.locator('#f-model').selectOption('CM.EL');
  const main = await page.locator('#summary').innerText();
  await run(page);
  const first = await cells(page, 1);
  expect(main).toContain(first[0]); expect(main).toContain(first[4].replace(' to ', ', '));
  for (const [pmin, M, theta, lo, hi] of PAPER.magnesium_HN) {
    const c = await cells(page, pmin), [a, b] = c[4].replace(' †', '').split(' to ').map(Number);
    expect(Math.abs(Number(c[2]) - M)).toBeLessThan(0.56);          // one decimal here, whole numbers in the paper
    expect(Math.abs(Math.log(Number(c[0])) - theta)).toBeLessThan(0.003);
    expect(Math.abs(Math.log(a) - lo)).toBeLessThan(0.004); expect(Math.abs(Math.log(b) - hi)).toBeLessThan(0.004);
  }
  await expect(page.locator('#chr-tip')).toContainText('changes from “OR below 1” to “interval includes 1”');
  await expect(page.locator('#chr-bound')).toContainText('too narrow');
  expect(await page.locator('#summary').innerText()).toBe(main);
});
test('results clear when any input changes, also in the middle of a run', async ({ page }) => {
  await run(page);
  await page.locator('#src').press('End'); await page.locator('#src').type('1');
  await expect(page.locator('#chr-out table')).toHaveCount(0);
  await expect(page.locator('#chr-status')).toContainText('Inputs changed');
  await page.reload(); await page.locator('#chr-panel summary').click();
  await page.locator('#chr-run').click();
  await expect(page.locator('#chr-status')).toContainText('of 10', { timeout: 60_000 });
  await page.locator('#chr-pmax').fill('0.99');
  await page.waitForTimeout(1500);
  await expect(page.locator('#chr-out table')).toHaveCount(0);
  await expect(page.locator('#chr-run')).toBeEnabled();
});
test('unusable input is refused in words, and study names are shown as text', async ({ page }) => {
  for (const [id, v, msg] of [['#chr-pmax', '1', 'largest study'], ['#chr-pmax', '', 'largest study'], ['#chr-floor', 'abc', 'smallest study'], ['#chr-floor', '0', 'smallest study']]) {
    await page.locator('#chr-pmax').fill('0.999'); await page.locator('#chr-floor').fill('0.5');
    await page.locator(id).fill(v); await page.locator('#chr-run').click();
    await expect(page.locator('#chr-status')).toContainText('Not computed'); await expect(page.locator('#chr-status')).toContainText(msg);
  }
  await page.locator('#chr-floor').fill('0.5');
  await page.locator('#src').fill('A, 1, 50, 2, 50\nB, 2, 50, 2, 50\nC, 1, 50, 3, 50\nD, 3, 50, 2, 50'); await page.locator('#chr-run').click();
  await expect(page.locator('#chr-status')).toContainText('same size');
  await page.locator('#src').fill(text(DATA.page) + '\n<img src=x onerror=alert(1)>, 0, 90, 0, 91');
  await run(page);
  await expect(page.locator('#chr-out')).toContainText('<img src=x onerror=alert(1)>'); await expect(page.locator('#chr-out img')).toHaveCount(0);
  await expect(page.locator('#chr-few')).toContainText('Only 8 studies'); expect(await page.locator('#chr-out').innerText()).not.toMatch(/NaN|undefined/);
});
test('no sideways page scroll at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.locator('#chr-floor').fill('0.5'); await run(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
test('no sideways page scroll at 390 px with wider letters, as with some fallback fonts', async ({ page }) => {
  await page.addStyleTag({ content: '*{letter-spacing:.12em!important}' });
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
