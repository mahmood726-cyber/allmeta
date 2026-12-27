import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Harmonic mean p-value" panel of the p-curve page: what a user sees equals R, refusals, clearing, narrow screens.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'validation', 'hmp', 'reference.json'), 'utf8'));
const errors = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0; page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/p-curve/index.html');
  await expect(page.locator('#hmp-run')).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));
const value = async (page, row, key) => Number(await page.locator(`#hmp-body tr[data-row="${row}"] td[data-key="${key}"]`).getAttribute('data-value'));
const run = async (page, text) => { await page.fill('#hmp-data', text); await page.click('#hmp-run'); };

test('keyboard user runs the example: values equal R, warnings are on the page, the p-curve is untouched', async ({ page }) => {
  const before = await page.locator('#tests-body').innerHTML();
  await expect(page.locator('#alm-hmp')).toContainText('at least one study has an effect');
  await expect(page.locator('#alm-hmp')).toContainText('Two-sided p-values ignore direction');
  await page.locator('#hmp-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#hmp-status')).toHaveText('Combined 8 p-values.');
  for (const m of ['cauchy', 'fisher', 'bonferroni']) expect(Math.abs(await value(page, m, 'p') / ref.other[m] - 1)).toBeLessThan(1e-11);
  await expect(page.locator('#hmp-body tr[data-row="exact"] td[data-key="p"]')).toHaveText('0.0237');
  await expect(page.locator('#hmp-body tr[data-row="landau"] td[data-key="p"]')).toHaveText('0.02413');
  await expect(page.locator('#hmp-body tr[data-row="arbitrary"] td[data-key="p"]')).toHaveText('0.09007');
  await expect(page.locator('#hmp-summary')).toContainText('0.02119');
  await expect(page.locator('#hmp-rcall')).toContainText('p.hmp(p, w, L = length(p))');
  expect(await page.locator('#tests-body').innerHTML()).toBe(before);
});
test('R reference with unequal weights; study order does not matter; results clear when an input changes', async ({ page }) => {
  // p = h in every study has harmonic mean h whatever the weights
  await run(page, 'p weight\n0.05 6\n0.05 3\n0.05 1');
  const x = ref.weighted.rows.find((r) => r.h === 0.05).p;
  expect(Math.abs(await value(page, 'exact', 'p') / x - 1)).toBeLessThan(1e-10);
  await run(page, '0.01 6\n0.2, 3\n0.9;1'); const a = await value(page, 'exact', 'p');
  await run(page, '0.9 1\n0.01 6\n0.2 3'); expect(await value(page, 'exact', 'p')).toBe(a);
  await page.fill('#hmp-alpha', '0.01');
  await expect(page.locator('#hmp-out')).toBeHidden(); await expect(page.locator('#hmp-status')).toContainText('Inputs changed');
});
test('refusals and warnings', async ({ page }) => {
  for (const [t, m] of [['', 'at least two'], ['0.1', 'at least two'], ['0.1\n0', 'exactly 0'], ['0.1\n1.2', 'between 0 and 1'], ['0,1\n0,2', 'decimal comma'], ['<0.001\n0.2', 'is a limit'], ['0.1\nabc', 'not a plain number'],
    ['0.1 1\n0.2', 'every line'], ['0.1 1\n0.2 -1', 'positive'], ['0.1 1 2\n0.2 1 2', 'optionally'], ['0.1\n<img src=x onerror=alert(1)>', 'is a limit']]) {
    await run(page, t); await expect(page.locator('#hmp-status')).toContainText('Refused'); await expect(page.locator('#hmp-status')).toContainText(m); await expect(page.locator('#hmp-out')).toBeHidden();
  }
  await expect(page.locator('#alm-hmp img')).toHaveCount(0);
  await page.click('#hmp-copy'); await expect(page.locator('#hmp-status')).toContainText('Copied 12 entries');
  await page.click('#hmp-run'); await expect(page.locator('#hmp-notes')).toContainText('Every p-value is below 0.05');
  await run(page, '1e-200\n1'); await expect(page.locator('#hmp-body tr[data-row="cauchy"]')).toContainText('no answer');
  await expect(page.locator('#hmp-body tr[data-row="exact"] td[data-key="p"]')).toHaveText('2.000e-200');
  await expect(page.locator('#alm-hmp')).not.toContainText('NaN');
  await run(page, '1e-200\n1e-200'); await expect(page.locator('#hmp-body tr[data-row="fisher"] td[data-key="p"]')).toHaveText('< 1e-300');   // true value about 9e-398, below the smallest number a browser holds
});
test('no sideways overflow at 390 px; 1000 weighted p-values finish without freezing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click('#hmp-run');
  expect(await page.evaluate(() => { const s = document.getElementById('alm-hmp'); return [s.scrollWidth - s.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth]; })).toEqual([0, 0]);
  await page.fill('#hmp-data', Array.from({ length: 1000 }, (_, i) => `${(i + 1) / 1001} ${i + 1}`).join('\n'));
  const ms = await page.evaluate(() => { const t = performance.now(); window.AlmHmpUI.run(); return performance.now() - t; });
  await expect(page.locator('#hmp-status')).toHaveText('Combined 1000 p-values.'); expect(ms).toBeLessThan(6000);
});
test('the whole page fits 390 px with wider letters, as with some fallback fonts', async ({ page }) => {
  await expect(page.locator('#tests-body tr').first()).toBeVisible();
  await page.addStyleTag({ content: '*{letter-spacing:.12em!important}' });    // the CI runner's font is wider than most desktops'
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click('#hmp-run');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  const spill = await page.evaluate(() => [...document.querySelectorAll('main > .panel')].filter((s) => s.scrollWidth > s.clientWidth).map((s) => s.id || s.querySelector('h2').textContent));
  expect(spill).toEqual([]);
});
