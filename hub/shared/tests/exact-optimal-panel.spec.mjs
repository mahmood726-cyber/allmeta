// exact-rare-events: the panel with the optimal exact interval, driven by real clicks. Reference values from R
// (exact-rare-events/validate/optimal-reference.json).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const REF = JSON.parse(readFileSync(new URL('../../../exact-rare-events/validate/optimal-reference.json', import.meta.url), 'utf8')).sets;
const text = d => ['study,x,n,y,m', ...d.x.map((x, i) => ['S' + (i + 1), x, d.n[i], d.y[i], d.m[i]].join(','))].join('\n');
const BENIGN = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;
test.describe.configure({ timeout: 240_000 });
let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/exact-rare-events/index.html');
  await expect(page.locator('#tbl-combined')).toBeVisible({ timeout: 120_000 });
  await page.locator('#opt-panel summary').click();
});
test.afterEach(() => { expect(errors).toEqual([]); });
const nums = async (page, row) => (await page.locator('#tbl-optimal tbody tr').nth(row).innerText()).match(/\d+\.\d+/g).map(Number);

test('odds ratio and rate ratio match R, and the results above do not change', async ({ page }) => {
  await page.locator('#f-data').fill(text(REF.hine1989));
  const before = await page.locator('#result').innerText();
  for (const m of ['OR', 'RR']) {
    await page.locator('#opt-measure').selectOption(m); await page.locator('#opt-run').click();
    const got = (await nums(page, 0)).slice(0, 3);
    got.forEach((v, i) => expect(Math.abs(v - REF.hine1989[m][i])).toBeLessThan(1e-3));
  }
  expect(await page.locator('#result').innerText()).toBe(before);
});
test('all events in one arm: a limit of 0, explained; changed inputs clear it; bad rows are refused', async ({ page }) => {
  await page.locator('#f-data').fill(text(REF.onearm)); await page.locator('#opt-run').click();
  await expect(page.locator('#opt-out')).toContainText('All events are in one arm');
  await expect(page.locator('#tbl-optimal')).toContainText('0 to 0.8511');
  await page.locator('#f-data').fill('study,x,n,y,m\nA,11,10,1,10'); await expect(page.locator('#tbl-optimal')).toHaveCount(0);
  await page.locator('#opt-run').click(); await expect(page.locator('#opt-error')).toContainText('events cannot exceed');
  await expect(page.locator('#opt-r')).toHaveCount(0);
});
test('the R script downloads with the data and the page limits', async ({ page }) => {
  await page.locator('#f-data').fill(text(REF.hine1989)); await page.locator('#opt-run').click();
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#opt-r').click()]);
  const s = readFileSync(await d.path(), 'utf8');
  expect(d.suggestedFilename()).toBe('exact-common-ratio.R');
  expect(s).toContain('x <- c(2, 4, 6, 7, 7, 11)'); expect(s).toContain('mantelhaen.test'); expect(s).not.toMatch(/undefined|NaN|Infinity/);
});
