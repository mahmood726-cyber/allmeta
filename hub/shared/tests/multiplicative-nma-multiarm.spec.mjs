// multiplicative-nma: networks with multi-arm studies (multiarm.js).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../multiplicative-nma/validate/multiarm-reference.json', import.meta.url), 'utf8')).cases.find((c) => c.id === 'Senn2013');
const SENN = ref.rows.map(([s, a, b, y, e]) => [a, b, y, e, s].join(', ')).join('\n');
const open = async (page, data) => { await page.goto('/multiplicative-nma/index.html'); await page.fill('#data', data); await page.selectOption('#reference', ref.reference); };

test('Senn 2013 with its three-arm study: Q and standard errors equal netmeta common effect times sqrt(Q/df)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, SENN);
  await expect(page.locator('#stats')).toContainText(`Q = ${ref.Q.toFixed(3)} on ${ref.df} df`);
  await expect(page.locator('#stats')).toContainText('multi-arm studies: Willms1999 (3 contrasts)');
  for (const [t, est, seCommon, se] of ref.effects) {
    const row = page.locator('#out tr', { has: page.locator('td:first-child', { hasText: new RegExp(`^${t}$`) }) });
    await expect(row).toContainText(est.toFixed(3));
    await expect(row.locator('td').nth(2)).toHaveText(se.toFixed(4));
    await expect(row.locator('td').nth(3)).toHaveText(seCommon.toFixed(4));
  }
  await expect(page.locator('#verdict')).toContainText('AIC');
  expect(errors).toEqual([]);
});

test('an incomplete multi-arm study is refused with the reason, and the old result and R code go away', async ({ page }) => {
  await open(page, SENN);
  await expect(page.locator('#multiarm-r')).toBeVisible();
  await page.fill('#data', 'A, B, 0.4, 0.2, s1\nA, C, 0.9, 0.2, s1\nB, C, 0.4, 0.3, s2');
  await expect(page.locator('#out')).toContainText('enter all 3 contrasts');
  await expect(page.locator('#stats')).toHaveText('');
  await expect(page.locator('#multiarm-r')).toBeHidden();
});

test('the R code uses netmeta and carries the shown result; two-arm data keep the existing check', async ({ page }) => {
  await open(page, SENN);
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#btn-multiarm-r')]);
  const r = readFileSync(await d.path(), 'utf8');
  expect(r).toContain('netmeta(TE, seTE, t1, t2, study');
  expect(r).toContain(`m$df.Q == ${ref.df}`);
  expect(r).not.toMatch(/undefined|NaN|null/);
  await page.click('#btn-example');
  await expect(page.locator('#multiarm-r')).toBeHidden();
  await expect(page.locator('#rcheck-panel')).toBeVisible();
});

test('no serious accessibility problem and no sideways scrolling at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, SENN);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  // Measure the settled page: hub/app-style.css fades main/.panel in, and axe run mid-fade blends the ancestor opacity into every colour.
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
  const a = await new AxeBuilder({ page }).include('main').analyze();
  const bad = a.violations.filter((v) => ['serious', 'critical'].includes(v.impact));
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.any.map((c) => c.message)}`).join(' | ')}`)).toEqual([]);
});
