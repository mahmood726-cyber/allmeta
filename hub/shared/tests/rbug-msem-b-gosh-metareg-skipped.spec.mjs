// allmeta vs metaSEM 2.0 register, lane B, classes M1 / M10 (rows 57, 2: studies dropped or kept without saying so).
// gosh-metareg read each line with parseFloat and dropped every line it could not read without any message, and
// the page showed no count of studies at all:
//   - 14 lines, 4 with a blank / NA / text moderator: 10 studies analysed, nothing said;
//   - "6 mg" in the moderator column was read as 6, "6x9" as 6, and an effect "0.63 (0.4 to 0.9)" as 0.63.
// Wanted: a line that is not three plain numbers is not used AND is named with its line number; the number of
// studies used is shown; the result equals the result with those lines deleted.
// Data: first 14 studies of the lane-B simulated set (seed 20261224), written out below.
// Run from hub/shared/tests/:  npx playwright test rbug-msem-b-gosh-metareg-skipped.spec.mjs --reporter=list
import { test, expect } from '@playwright/test';

const ROWS = [[1.1777, 0.128, 9.6], [-0.4737, 0.153, 1.7], [-0.7023, 0.125, null], [0.7828, 0.108, 4.9], [0.4744, 0.079, 3.8], [1.655, 0.122, null], [0.9098, 0.117, 9.5],
  [0.545, 0.087, 4.1], [0.6333, 0.111, 6], [1.7586, 0.063, null], [0.2529, 0.063, 1.2], [0.9199, 0.146, 7.8], [0.5635, 0.153, 7.4], [2.2789, 0.091, null]];
const line = (r, i, x) => `${r[0]}, ${r[1]}, ${x}, S${String(i + 1).padStart(2, '0')}`;
const complete = ROWS.map((r, i) => (r[2] === null ? null : line(r, i, r[2]))).filter(Boolean).join('\n');
async function run(page, text) {
  await page.fill('#src', text);
  await page.click('#btn-run');
  await expect(page.locator('#btn-run')).toBeEnabled({ timeout: 20000 });
  return page.evaluate(() => window.__almLastMetaregGosh());
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/gosh-metareg/index.html');
  await expect.poll(() => page.evaluate(() => window.__almLastMetaregGosh())).not.toBeNull();
});

test('lines with a blank, NA or text moderator are named and counted, and the result equals the result with those lines deleted', async ({ page }) => {
  const want = await run(page, complete);
  expect(want.k).toBe(10);
  await expect(page.locator('#m-k')).toHaveText('10');
  await expect(page.locator('#m-skip')).toBeHidden();
  for (const blank of ['', 'NA', 'abc']) {
    const got = await run(page, ROWS.map((r, i) => line(r, i, r[2] === null ? blank : r[2])).join('\n'));
    expect(got.k).toBe(10);
    expect(got.slope_median).toBe(want.slope_median);
    expect(got.n_subsets_fitted).toBe(want.n_subsets_fitted);
    await expect(page.locator('#m-k')).toHaveText('10');
    const note = page.locator('#m-skip');
    await expect(note).toBeVisible();
    await expect(note).toContainText('4 of 14 lines were not used');
    for (const n of [3, 6, 10, 14]) await expect(note).toContainText('line ' + n);
    await expect(note).toContainText('moderator');
  }
});

test('a number followed by text ("6 mg", "6x9", "0.63 (0.4 to 0.9)") is not read as its leading digits', async ({ page }) => {
  const rows = complete.split('\n');
  const want = await run(page, rows.filter((_, i) => i !== 2).join('\n'));          // third complete study deleted
  expect(want.k).toBe(9);
  for (const [col, bad] of [[2, '6 mg'], [2, '6x9'], [0, '0.63 (0.4 to 0.9)'], [1, '0.1?']]) {
    const edited = rows.map((l, i) => { if (i !== 2) return l; const f = l.split(', '); f[col] = bad; return f.join(', '); }).join('\n');
    const got = await run(page, edited);
    expect(got.k, bad).toBe(9);
    expect(got.slope_median, bad).toBe(want.slope_median);
    await expect(page.locator('#m-skip')).toContainText('1 of 10 lines was not used: line 3');
    await expect(page.locator('#m-skip')).toContainText(bad);
  }
});

test('a header line is not reported as a study; a negative or zero SE is', async ({ page }) => {
  const got = await run(page, 'effect, SE, moderator, label\n' + complete);
  expect(got.k).toBe(10);
  await expect(page.locator('#m-skip')).toBeHidden();
  const rows = complete.split('\n');
  rows[1] = rows[1].replace(', 0.153,', ', -0.153,');
  const neg = await run(page, rows.join('\n'));
  expect(neg.k).toBe(9);
  await expect(page.locator('#m-skip')).toContainText('1 of 10 lines was not used: line 2 (SE must be greater than 0)');
});
