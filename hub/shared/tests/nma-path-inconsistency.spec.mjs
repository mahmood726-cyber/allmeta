// nma-inconsistency: panel "Do the evidence paths agree?" (path-inconsistency.js).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

// Senn 2013 as shipped with netmeta, from the page's stored reference
const input = JSON.parse(readFileSync(new URL('../../../nma-inconsistency/validate/netimpact-reference.json', import.meta.url), 'utf8')).cases.find((c) => c.id === 'Senn2013').input;
const SENN = input.studlab.map((s, i) => [input.treat1[i], input.treat2[i], input.TE[i], input.seTE[i], s].join(',')).join('\n');
const open = async (page, data) => {
  await page.goto('/nma-inconsistency/index.html');
  if (data) { await page.fill('#src', data); await page.selectOption('#f-model', 'FE'); }
  await page.click('#pi-run');
  await expect(page.locator('#pi-out')).toBeVisible();
};

test('published example: metformin vs placebo, Q on 6 df, p = 0.001, seven paths, largest conflict 4.64', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, SENN);
  const row = page.locator('#pi-all tbody tr', { has: page.locator('th', { hasText: /^metf vs plac$/ }) });
  await expect(row).toContainText('22.48 (6)');
  await expect(row).toContainText('0.001');
  await page.selectOption('#pi-comp', { label: 'metf vs plac' });
  await expect(page.locator('#pi-paths tbody tr')).toHaveCount(7);
  await expect(page.locator('#pi-detail')).toContainText('|z| = 4.64');
  expect(errors).toEqual([]);
});

test('changing the data or the model hides the old result; a refusal gives the reason', async ({ page }) => {
  await open(page, SENN);
  await page.selectOption('#f-model', 'DL');
  await expect(page.locator('#pi-out')).toBeHidden();
  await expect(page.locator('#pi-r')).toBeDisabled();
  await page.fill('#src', 'a,b,0.1,0.2\nc,d,0.1,0.2\nc,e,0.1,0.2');
  await page.click('#pi-run');
  await expect(page.locator('#pi-status')).toContainText('Not calculated: The treatment network is disconnected');
});

test('downloads: CSV has one row per comparison; the R code carries the shown result', async ({ page }) => {
  await open(page, SENN);
  const get = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(id)]); return readFileSync(await d.path(), 'utf8'); };
  const lines = (await get('#pi-csv')).trim().split('\n');
  expect(lines.length).toBe(46);
  expect(lines.find((l) => l.startsWith('metf,plac,'))).toMatch(/,7,7,22\.48\d+,6,0\.0009/);
  const r = await get('#pi-r');
  expect(r).toContain('stopifnot('); expect(r).not.toMatch(/undefined|NaN/);
});

test('phone width: the page does not widen; axe finds nothing in the panel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/nma-inconsistency/index.html');
  const before = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.click('#pi-run');
  await expect(page.locator('#pi-out')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(before);
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  const r = await new AxeBuilder({ page }).include('#alm-pathinc').analyze();
  expect(r.violations.map((v) => v.id + ': ' + v.nodes.map((n) => n.target).join(' | '))).toEqual([]);
});
