// Bug-bench, lane mf-models, page level: classes of fault seen in metafor, driven through the shipped pages.
//   M37      meta-regression with a missing moderator value: the row is set aside with a visible note, the fit and the
//            plot are redrawn for the remaining studies, nothing crashes
//   M42/M43  a setting changed after a fit never leaves the old numbers on screen as if they were current
//   M39      prediction-interval-ma: the chosen method is the one shown
//   M29/M30  fail-safe N: the panel says which pooling was used
import { test, expect } from '@playwright/test';

const watch = (page) => { const errors = []; page.on('pageerror', e => errors.push(String(e))); return errors; };

test('M37 meta-regression: a missing moderator value sets the row aside with a note; fit and plot follow', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/meta-regression/index.html');
  await page.locator('#btn-example').click();
  await page.locator('#btn-run').click();
  const stats = page.locator('.stats').first();
  await expect(stats).toContainText(/K\s*8/i);
  const full = await stats.innerText();
  const lines = (await page.locator('#f-data').inputValue()).split('\n');
  for (const blank of ['', 'NA', '-']) {
    const L = lines.slice(); L[3] = 'Trial C, -0.15, 0.11,' + (blank ? ' ' + blank : '');
    await page.locator('#f-data').fill(L.join('\n'));
    await page.locator('#btn-run').click();
    await expect(stats).toContainText(/K\s*7/i);
    expect(await stats.innerText()).not.toBe(full);
    await expect(page.locator('#warn-banner')).toContainText(/Line 4/);
    await expect(page.locator('svg').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('M42/M43 pubbias-tests fail-safe N: changing the type or pooling after a run removes the old result; the rerun names what it used', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/pubbias-tests/index.html');
  await page.locator('#fsn-run').click();
  const body = page.locator('#fsn-body');
  await expect(body).toContainText(/Rosenthal \(stouffer\)/);
  const first = await body.innerText();
  await page.locator('#fsn-pool').selectOption('fisher');
  expect(await body.innerText(), 'the Stouffer numbers are not left standing under a Fisher setting').not.toBe(first);
  await page.locator('#fsn-run').click();
  await expect(body).toContainText(/Rosenthal \(fisher\)/);
  await expect(body).toContainText(/\(Fisher\)/);
  for (const type of ['Orwin', 'Rosenberg', 'Binomial', 'General']) {
    const before = await body.innerText();
    await page.locator('#fsn-type').selectOption(type);
    expect(await body.innerText()).not.toBe(before);
    await page.locator('#fsn-run').click();
    await expect(body).toContainText(new RegExp('^\\s*Type\\s*' + type, 'm'));
  }
  expect(errors).toEqual([]);
});

test('M39 prediction-interval-ma: the method chosen is the method shown; a change of method or level never leaves the old interval', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/prediction-interval-ma/index.html');
  await page.locator('#f-example').selectOption('small-6');
  await page.locator('#f-also-boot').uncheck();
  const result = page.locator('#result');
  const seen = new Set();
  for (const m of ['HTS', 'HK', 'SJ', 'KR', 'APX']) {
    await page.locator('#f-method').selectOption(m);
    await page.locator('#btn-run').click();
    // The status line keeps its text while hidden, so wait for it to be shown: it is hidden from the change of
    // method until the run (started 30 ms after the click) has finished. Reading earlier gives the previous table.
    await expect(page.locator('#analysis-status')).toBeVisible();
    const t = await result.innerText();
    expect(t).toMatch(new RegExp('\\b' + m + '\\b'));
    seen.add(t);
  }
  expect(seen.size).toBe(5);
  const at95 = await result.innerText();
  await page.locator('#f-level').selectOption('0.99');
  // either cleared / marked out of date, or refitted: never the 95% text unchanged under a 99% setting after a run
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible();
  await expect(result).toContainText(/99\s*%/);
  expect(await result.innerText()).not.toBe(at95);
  expect(errors).toEqual([]);
});
