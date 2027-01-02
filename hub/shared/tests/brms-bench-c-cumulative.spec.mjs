// Lane C of the brms bench (cause C004: results from a sorted copy paired with labels in the original order).
// cumulative-subgroup, cumulative view: each step of the plot carries the label and year of the study added at that
// step, whatever order the rows are typed in; studies of the same year keep the order they were typed in.
import { test, expect } from '@playwright/test';

const ROWS = ['T-A, -0.22, 0.14, 2015, g1', 'T-B, -0.30, 0.12, 2016, g1', 'T-C, -0.18, 0.10, 2018, g2', 'T-D, -0.42, 0.15, 2019, g2', 'T-E, 0.05, 0.11, 2012, g1'];

async function steps(page, text) {
  await page.selectOption('#f-view', 'cumulative');
  await page.fill('#f-data', text);
  await page.waitForTimeout(700);
  return page.evaluate(() => {
    const labels = [...document.querySelectorAll('svg text')].map((t) => t.textContent).filter((s) => /^\+ T-/.test(s));
    return { labels };
  });
}

test('rows typed out of year order are cumulated by year and every step is labelled with its own study', async ({ page }) => {
  await page.goto('/cumulative-subgroup/');
  await page.waitForFunction(() => window.alm && typeof window.alm.csvUpload === 'function');
  const sortedText = ROWS.slice().sort((a, b) => a.split(', ')[3] - b.split(', ')[3]).join('\n');
  const a = await steps(page, sortedText);
  expect(a.labels).toEqual(['+ T-E (2012)', '+ T-A (2015)', '+ T-B (2016)', '+ T-C (2018)', '+ T-D (2019)']);
  for (const order of [[4, 3, 2, 1, 0], [2, 0, 4, 1, 3], [1, 4, 0, 3, 2]]) {
    const b = await steps(page, order.map((i) => ROWS[i]).join('\n'));
    expect(b.labels).toEqual(a.labels);
  }
});

test('studies of one year keep the order they were typed in', async ({ page }) => {
  await page.goto('/cumulative-subgroup/');
  await page.waitForFunction(() => window.alm && typeof window.alm.csvUpload === 'function');
  const tied = ROWS.map((r) => r.replace(/201[5689]/, '2015')).reverse();
  const r = await steps(page, tied.join('\n'));
  expect(r.labels).toEqual(['+ T-E (2012)', '+ T-D (2015)', '+ T-C (2015)', '+ T-B (2015)', '+ T-A (2015)']);
});
