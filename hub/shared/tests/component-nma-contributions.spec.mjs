// component-nma: panel "Where each component effect comes from" (cnma-contributions.js).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const HYPO = `study | treat1 | treat2 | TE | seTE
1 | A | Placebo | -0.43 | 0.34
2 | B | Placebo | -0.39 | 0.32
3 | A | B | -0.12 | 0.33
4 | A+B | Placebo | -0.82 | 0.18
5 | A | C | 0.26 | 0.23
6 | C | Placebo | -0.51 | 0.46
7 | A+C | Placebo | -0.22 | 0.29
8 | A+C | C | -0.19 | 0.45`;

test('worked example of Yang et al. 2026: the page shows the published shares and paths for component B', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/component-nma/index.html');
  await page.fill('#cma-src', HYPO);
  await page.selectOption('#model', 'common');
  await page.click('#ccn-run');
  await expect(page.locator('#ccn-out')).toBeVisible();
  await page.selectOption('#ccn-comp', 'b');
  const cell = async (row) => Number(await page.locator('#ccn-edges tbody tr', { has: page.locator('th', { hasText: row }) }).locator('td').nth(1).textContent());
  // Table 3 of the paper, column B, in percent
  for (const [row, v] of [[/^b vs placebo$/, 22.1], [/^a vs b$/, 26.2], [/^a\+b vs placebo$/, 38.9]]) expect(Math.abs(await cell(row) - v)).toBeLessThan(0.11);
  await expect(page.locator('#ccn-paths tbody tr')).toHaveCount(5);
  await expect(page.locator('#ccn-summary')).toContainText('22.1% of the weight');
  await expect(page.locator('#ccn-range-note')).toContainText('50 random orders');
  expect(errors).toEqual([]);
});

test('changing the input hides the old result; bad input is refused with a reason', async ({ page }) => {
  await page.goto('/component-nma/index.html');
  await page.click('#ccn-run');
  await expect(page.locator('#ccn-out')).toBeVisible();
  await page.fill('#cma-src', 'study | treat1 | treat2 | TE | seTE\ns1 | a | placebo | x | 0.2');
  await expect(page.locator('#ccn-out')).toBeHidden();
  await expect(page.locator('#ccn-csv')).toBeDisabled();
  await page.click('#ccn-run');
  await expect(page.locator('#ccn-status')).toContainText('Not calculated:');
  await expect(page.locator('#ccn-out')).toBeHidden();
});

test('CSV and R downloads carry the shown result', async ({ page }) => {
  await page.goto('/component-nma/index.html');
  await page.click('#ccn-run');
  const get = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(id)]); return readFileSync(await d.path(), 'utf8'); };
  const csv = (await get('#ccn-csv')).trim().split('\n').map((l) => l.split(','));
  const low = csv[0].indexOf('lowest_share'), edges = csv.filter((r) => r[2] === 'comparison');
  expect(edges.length).toBeGreaterThan(3);
  for (const e of edges) {
    expect(e[low]).not.toBe('');
    expect(Number(e[low])).toBeLessThanOrEqual(Number(e[4]) + 1e-12);
    expect(Number(e[low + 1])).toBeGreaterThanOrEqual(Number(e[4]) - 1e-12);
  }
  const shares = csv.filter((r) => r[1] === 'drug' && r[2] === 'study').map((r) => Number(r[4]));
  expect(shares.length).toBeGreaterThan(3);
  expect(Math.abs(shares.reduce((a, b) => a + b, 0) - 1)).toBeLessThan(1e-9);
  const r = await get('#ccn-r');
  expect(r).toContain('discomb(TE, seTE, treat1, treat2, studlab');
  expect(r).not.toMatch(/undefined|NaN/);
});

test('phone width: tables scroll inside the panel and the page does not widen; axe finds nothing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/component-nma/index.html');
  const before = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.click('#ccn-run');
  await expect(page.locator('#ccn-out')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(before);
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  const r = await new AxeBuilder({ page }).include('#ccn-panel').analyze();
  expect(r.violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target).join(' | '))).toEqual([]);
});
