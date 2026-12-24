// prediction-interval-ma: the share of true effects beyond a threshold, with its interval. The reference values come from
// R (validation/proportion-interval/reference.json, written by reference.R).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../validation/proportion-interval/reference.json', import.meta.url), 'utf8'));
const pct = x => (100 * x).toFixed(1) + '%';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/prediction-interval-ma/index.html');
  await expect(page.locator('#tbl-methods')).toBeVisible({ timeout: 60_000 });
  await page.locator('#f-also-boot').uncheck();
  await page.locator('#f-method').selectOption('HTS');
  return errors;
}
async function run(page, set, cut, tail) {
  await page.locator('#f-data').fill('study,y,se\n' + set.y.map((v, i) => `S${i + 1},${v},${set.se[i]}`).join('\n'));
  if (cut != null) await page.locator('#f-cut').fill(String(cut));
  if (tail) await page.locator('#f-tail').selectOption(tail);
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60_000 });
}

test('the share and its interval on screen equal R, above and below the threshold', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await open(page);
  for (const s of ref.sets.slice(0, 4)) {
    await run(page, s, s.c, 'above');
    await expect(page.locator('#share-normal')).toContainText('skewed or grouped effects');
    const got = await page.evaluate(() => window.__almPima.share);
    for (const [f, v] of [['est', s.est], ['lo', s.lo], ['hi', s.hi]]) expect(Math.abs(got[f] - v)).toBeLessThan(1e-7);
    await expect(page.locator('#share-main')).toContainText(`${pct(s.est)} (95% interval ${pct(s.lo)} to ${pct(s.hi)})`);
    await run(page, s, s.c, 'below');
    await expect(page.locator('#share-main')).toContainText(`${pct(1 - s.est)} (95% interval ${pct(1 - s.hi)} to ${pct(1 - s.lo)})`);
  }
  expect(errors).toEqual([]);
});

test('with exp() on, the threshold is a ratio and gives the same share as its log', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  const s = ref.sets[0];
  await run(page, s, Math.log(1.25), 'above');
  const a = await page.evaluate(() => window.__almPima.share);
  await page.locator('#f-exp').check();
  await run(page, s, 1.25, 'above');
  const b = await page.evaluate(() => window.__almPima.share);
  expect(Math.abs(a.lo - b.lo) + Math.abs(a.hi - b.hi) + Math.abs(a.est - b.est)).toBeLessThan(1e-9);
  await expect(page.locator('#share-main')).toContainText('above 1.25');
  await page.locator('#f-cut').fill('-1');
  await page.locator('#btn-run').click();
  await expect(page.locator('#input-issues')).toContainText('Threshold: enter a ratio above 0');
  await expect(page.locator('#share')).toContainText('No result');
});

test('an empty threshold means no effect, and a word is refused', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await run(page, ref.sets[0], '', 'above');
  expect(await page.evaluate(() => window.__almPima.share.c)).toBe(0);
  await expect(page.locator('#share-main')).toContainText('above 0 (no effect)');
  await page.locator('#f-cut').fill('small');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await page.locator('#btn-run').click();
  await expect(page.locator('#input-issues')).toContainText('Threshold: enter a number');
});

test('the R script and JSON carry the numbers, and the panel says what the interval assumes', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  const s = ref.sets[1];
  await run(page, s, s.c, 'above');
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-share-r').click()]);
  const text = readFileSync(await d.path(), 'utf8'), got = await page.evaluate(() => window.__almPima.share);
  expect(text).toContain(`page <- c(est = ${got.est}, lo = ${got.lo}, hi = ${got.hi})`);
  expect(text).toContain('MetaUtility::prop_stronger');
  await expect(page.locator('#share')).toContainText('normal distribution');
  const [j] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-json').click()]);
  expect(JSON.parse(readFileSync(await j.path(), 'utf8')).share.lo).toBe(got.lo);
});

test('the panel adds no sideways scrolling on a phone', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await run(page, ref.sets[0], 0.2, 'above');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
