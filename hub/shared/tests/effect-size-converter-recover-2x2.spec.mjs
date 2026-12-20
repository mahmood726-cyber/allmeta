import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Recover the 2x2 table" panel of effect-size-converter: what a user sees equals metafor::conv.2x2 and
// estimraw::estim_raw (effect-size-converter/validate/recover-2x2-reference.json), the list of fitting tables equals
// the enumeration in base R, results clear when an input changes, and the converter above is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'effect-size-converter', 'validate', 'recover-2x2-reference.json'), 'utf8'));
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/effect-size-converter/index.html');
  await expect(page.locator('#r22-run1')).toBeVisible();
});
const cells = async (scope) => Promise.all(['a', 'b', 'c', 'd'].map(async (k) => Number(await scope.locator(`td[data-cell="${k}"]`).first().textContent())));

test('keyboard user recovers a table from its margins and odds ratio; the check, the fitting tables and R code are shown', async ({ page }) => {
  await expect(page.locator('#r22-status1')).toHaveText('Not calculated.');
  await expect(page.locator('#r22-csv')).toBeDisabled();
  const before = await page.locator('section[aria-label="Results"]').innerHTML();
  await page.locator('#r22-run1').focus(); await page.keyboard.press('Enter');
  // the example of ?conv.2x2: 36, 86, 20, 98 from an odds ratio printed as 2.05
  await expect(page.locator('#r22-status1')).toHaveText('Recovered: a = 36, b = 86, c = 20, d = 98.');
  expect(await cells(page.locator('#r22-out1'))).toEqual([36, 86, 20, 98]);
  expect(Math.abs(Number(await page.locator('#r22-check1').getAttribute('data-or')) - 36 * 98 / (86 * 20))).toBeLessThan(1e-12);
  await expect(page.locator('#r22-all1')).toHaveAttribute('data-count', '1');
  await expect(page.locator('#r22-all1')).toContainText('Exactly one whole-number table with these margins prints as 2.05');
  await expect(page.locator('#r22-r')).toContainText('conv.2x2(ori = 2.05, ni = 240, n1i = 122, n2i = 56)');
  expect(await page.locator('section[aria-label="Results"]').innerHTML()).toBe(before);
  // every conv.2x2 call of the reference for one table, through the page
  for (const c of ref.conv.filter((x) => x.id === 5)) {
    await page.fill('#r22-n', String(c.ni)); await page.fill('#r22-n1', String(c.n1i)); await page.fill('#r22-n2', String(c.n2i));
    const stat = c.ori !== undefined ? 'or' : c.ri !== undefined ? 'phi' : 'chisq', v = c.ori !== undefined ? c.ori : c.ri !== undefined ? c.ri : c.x2i;
    await page.selectOption('#r22-stat', stat); await page.fill('#r22-value', String(Math.abs(v) === v || stat !== 'chisq' ? v : -v));
    await page.selectOption('#r22-direction', stat === 'chisq' && v < 0 ? '-1' : '1');
    await page.locator('#r22-correct').setChecked(c.correct !== false);
    await expect(page.locator('#r22-status1')).toHaveText('Not calculated.');
    await page.click('#r22-run1');
    expect(await cells(page.locator('#r22-out1')), c.note).toEqual([c.ai, c.bi, c.ci, c.di]);
  }
  // an odds ratio of exactly 1: R returns NaN, the page gives the table of independence and says so
  await page.fill('#r22-n', '200'); await page.fill('#r22-n1', '80'); await page.fill('#r22-n2', '50'); await page.selectOption('#r22-stat', 'or'); await page.fill('#r22-value', '1');
  await page.click('#r22-run1');
  expect(await cells(page.locator('#r22-out1'))).toEqual([20, 60, 30, 90]);
  await expect(page.locator('#r22-notes1')).toContainText('conv.2x2() returns NaN');
  // margins that cannot hold the statistic (?conv.2x2: phi 0.54 with a guessed margin of 50)
  await page.fill('#r22-n', '400'); await page.fill('#r22-n1', '200'); await page.fill('#r22-n2', '50'); await page.selectOption('#r22-stat', 'phi'); await page.fill('#r22-value', '0.54');
  await page.click('#r22-run1');
  await expect(page.locator('#r22-status1')).toHaveText('No table: the statistic is not compatible with the margins.');
  await expect(page.locator('#r22-all1')).toHaveAttribute('data-count', '0');
});

test('estimate with its interval: the estim_raw ranges and tables equal R; the fitting tables equal the enumeration; CSV', async ({ page }) => {
  // example 1 of ?estim_raw (risk ratio 0.6, 0.4 to 0.9): a between 22 and 47, c between 38 and 87
  await page.click('#r22-run2');
  const doc1 = ref.raw.find((r) => r.id === 'doc1'), en1 = ref.enumerated.find((e) => e.id === 'doc1');
  expect(await cells(page.locator('#r22-sol1 tr[data-row="point"]'))).toEqual([doc1.a[0], doc1.b[0], doc1.c[0], doc1.d[0]]);
  expect(await cells(page.locator('#r22-sol1 tr[data-row="min"]'))).toEqual([22, doc1.b[1], 38, doc1.d[1]]);
  expect(await cells(page.locator('#r22-sol1 tr[data-row="max"]'))).toEqual([47, doc1.b[2], 87, doc1.d[2]]);
  await expect(page.locator('#r22-all2')).toHaveAttribute('data-count', String(en1.n));
  await expect(page.locator('#r22-status2')).toContainText('read to 1 decimal');
  await expect(page.locator('#r22-r')).toContainText('estim_raw(es = 0.6, lb = 0.4, ub = 0.9, m1 = 352, m2 = 376, dec = 1, measure = "rr")');
  // example 3: odds ratio 0.6 (0.3 to 1.1), 47 events: R lists 17/30 and 18/29; only 18/29 fits what was reported
  await page.selectOption('#r22-measure', 'or'); await page.fill('#r22-lb', '0.3'); await page.fill('#r22-ub', '1.1'); await page.fill('#r22-m1', '355'); await page.fill('#r22-m2', '366'); await page.fill('#r22-e1', '47');
  await expect(page.locator('#r22-status2')).toHaveText('Not calculated.');
  await page.click('#r22-run2');
  const rows = page.locator('#r22-tables tr[data-row="solution"]');
  await expect(rows).toHaveCount(2);
  expect(await cells(rows.nth(0))).toEqual([17, 338, 30, 336]); expect(await cells(rows.nth(1))).toEqual([18, 337, 29, 337]);
  await expect(rows.nth(0).locator('td[data-key="fits"]')).toHaveText('no'); await expect(rows.nth(1).locator('td[data-key="fits"]')).toHaveText('yes');
  const en3 = ref.enumerated.find((e) => e.id === 'doc3');
  await expect(page.locator('#r22-all2')).toHaveAttribute('data-count', String(en3.n));
  expect((await cells(page.locator('#r22-fit tbody tr').first())).slice(0, 1)).toEqual([en3.a[0]]);
  // example 2 with 4 decimals: two roots of the quadratic, and the enumeration is unique
  await page.fill('#r22-es', '0.6207'); await page.fill('#r22-lb', '0.3382'); await page.fill('#r22-ub', '1.1391'); await page.fill('#r22-e1', '');
  await page.click('#r22-run2');
  expect((await cells(page.locator('#r22-sol1 tr[data-row="point"]'))).filter((_, i) => i % 2 === 0)).toEqual([18, 29]);
  expect((await cells(page.locator('#r22-sol2 tr[data-row="point"]'))).filter((_, i) => i % 2 === 0)).toEqual([327, 348]);
  await expect(page.locator('#r22-all2')).toHaveAttribute('data-count', '1');
  expect(await cells(page.locator('#r22-fit tbody tr').first())).toEqual([18, 337, 29, 337]);
  await expect(page.locator('#r22-status2')).toContainText('read to 4 decimals');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#r22-csv').click()]);
  expect(download.suggestedFilename()).toBe('recovered-2x2.csv');
  const lines = (await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'))).trim().split(/\r?\n/);
  expect(lines[0]).toBe('route,row,a,b,c,d,note');
  expect(lines.some((l) => l.startsWith('all tables that fit,,18,337,29,337,'))).toBe(true);
  expect(lines[lines.length - 1]).toContain('estim_raw(es = 0.6207');
});

test('bad input is refused with the reason; nothing is read from a decimal comma', async ({ page }) => {
  const refused = async (id, value, run, status, re) => { const old = await page.inputValue(id); await page.fill(id, value); await page.click(run); await expect(page.locator(status)).toHaveText(re); await expect(page.locator(status)).toHaveClass(/r22-refused/); await page.fill(id, old); };
  await refused('#r22-value', '2,05', '#r22-run1', '#r22-status1', /Refused: The statistic must be a plain number with a decimal point \(not a comma\)\./);
  await refused('#r22-n1', '500', '#r22-run1', '#r22-status1', /Refused: a marginal count is larger than the total\./);
  await refused('#r22-n', '24.5', '#r22-run1', '#r22-status1', /Refused: The total must be a whole number\./);
  await refused('#r22-lb', '0.95', '#r22-run2', '#r22-status2', /Refused: the lower limit must be below the upper limit\./);
  await refused('#r22-es', '0,6', '#r22-run2', '#r22-status2', /Refused: The estimate must be a plain number/);
  await refused('#r22-m1', '0', '#r22-run2', '#r22-status2', /Refused: the group sizes must be whole numbers of at least 1\./);
  await page.selectOption('#r22-measure', 'rd'); await page.fill('#r22-es', '-7.8'); await page.fill('#r22-lb', '-13.9'); await page.fill('#r22-ub', '-1.8');
  await page.click('#r22-run2');
  await expect(page.locator('#r22-status2')).toHaveText(/Refused: a risk difference and its limits lie between -1 and 1 \(enter proportions, not percentages\)\./);
  await expect(page.locator('#r22-csv')).toBeDisabled();
});

test('changing route 1 after both routes ran removes the old route-1 R code, and the page says how a phi of exactly 0.05 is listed', async ({ page }) => {
  await page.locator('#r22-run1').click();
  await page.locator('#r22-run2').click();
  await expect(page.locator('#r22-r')).toContainText('ori = 2.05');
  await expect(page.locator('#r22-r')).toContainText('estim_raw');
  await page.locator('#r22-value').fill('2.06');
  await expect(page.locator('#r22-status1')).toHaveText('Not calculated.');
  await expect(page.locator('#r22-r')).not.toContainText('ori = 2.05');
  await expect(page.locator('#r22-r')).toContainText('estim_raw');
  await expect(page.locator('#r22-hint')).toContainText('exactly 0.05 is listed for both 0.0 and 0.1');
});
