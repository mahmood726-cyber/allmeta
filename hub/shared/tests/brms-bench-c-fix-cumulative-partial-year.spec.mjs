// cumulative-subgroup, cumulative view. When only some rows have a year the page cannot order by year and falls
// back to the order the rows are typed in. It did so without a word: the 2012 trial of this input was added last,
// after 2019, and the plot still printed the years beside the other steps. The page now says which order it used.
// (Found while testing the page against brms cause C004: a quantity reordered without the reader being told.)
import { test, expect } from '@playwright/test';

const ROWS = ['T-A, -0.22, 0.14, 2015, g1', 'T-B, -0.30, 0.12, , g1', 'T-C, -0.18, 0.10, 2018, g2', 'T-D, -0.42, 0.15, 2019, g2', 'T-E, 0.05, 0.11, 2012, g1'];

async function run(page, text) {
  await page.selectOption('#f-view', 'cumulative');
  await page.fill('#f-data', text);
  await page.waitForTimeout(700);
  return page.evaluate(() => ({
    labels: [...document.querySelectorAll('svg text')].map((t) => t.textContent).filter((s) => /^\+ T-/.test(s)),
    warn: document.getElementById('warn-banner').innerText,
  }));
}

test('one row without a year: the fallback to row order is stated', async ({ page }) => {
  await page.goto('/cumulative-subgroup/');
  await page.waitForFunction(() => window.alm && typeof window.alm.csvUpload === 'function');
  const r = await run(page, ROWS.join('\n'));
  expect(r.labels).toEqual(['+ T-A (2015)', '+ T-B', '+ T-C (2018)', '+ T-D (2019)', '+ T-E (2012)']);   // row order, as before
  expect(r.warn).toMatch(/1 of 5 rows has no year/);
  expect(r.warn).toMatch(/order the rows are written in, not by year/);
});

test('no message when every row has a year, when none has, or in the subgroup view', async ({ page }) => {
  await page.goto('/cumulative-subgroup/');
  await page.waitForFunction(() => window.alm && typeof window.alm.csvUpload === 'function');
  const all = await run(page, ROWS.map((r) => r.replace(', , g1', ', 2016, g1')).join('\n'));
  expect(all.warn).not.toMatch(/no year/);
  expect(all.labels[0]).toBe('+ T-E (2012)');
  const none = await run(page, ['T-A, -0.22, 0.14', 'T-B, -0.30, 0.12', 'T-C, -0.18, 0.10'].join('\n'));
  expect(none.warn).not.toMatch(/no year/);
  await page.selectOption('#f-view', 'subgroup');
  await page.fill('#f-data', ROWS.join('\n'));
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => document.getElementById('warn-banner').innerText)).not.toMatch(/no year/);
});

test('the live validator expects the message on the page it checks @slow', async ({ page }) => {
  test.setTimeout(300000);
  await page.goto('/cumulative-subgroup/');
  await page.waitForFunction(() => !!window.AlmCumSubValidation);
  await run(page, ROWS.join('\n'));
  const r = await page.evaluate(() => AlmCumSubValidation.runLive());
  expect(r.rows.filter((x) => !x.pass)).toEqual([]);
});
