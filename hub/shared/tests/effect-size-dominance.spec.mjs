import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Effect sizes from raw values" panel of effect-size-converter: what a user sees equals effsize::cliff.delta
// (return.dm = TRUE), VD.A and cohen.d (effect-size-converter/validate/dominance-reference.json); when effsize's default
// call would print another variance, the page says so and quotes it; results clear when an input changes; the
// converter above is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'effect-size-converter', 'validate', 'dominance-reference.json'), 'utf8'));
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/effect-size-converter/index.html');
  await expect(page.locator('#dom-run')).toBeVisible();
});
const val = async (page, key) => Number(await page.locator(`#dom-body td[data-key="${key}"]`).getAttribute('data-value'));
const near = (a, b, tol = 1e-11) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const fillSet = async (page, name) => { const s = ref.sets[name]; await page.fill('#dom-x', s.x.join(' ')); await page.fill('#dom-y', s.y.join('\n')); };

test('keyboard user gets delta, A and d for the example; values equal effsize; R code is shown; converter untouched', async ({ page }) => {
  await expect(page.locator('#dom-status')).toHaveText('Not calculated.');
  await expect(page.locator('#dom-csv')).toBeDisabled();
  const before = await page.locator('section[aria-label="Results"]').innerHTML();
  await page.locator('#dom-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#dom-status')).toHaveText('Calculated: 10 and 10 values, 95% intervals.');
  const c = ref.cliff.find((q) => q.set === 'example' && q.conf === 0.95 && q.unbiased && !q.normal);
  expect(near(await val(page, 'delta.estimate'), c.matrix.estimate)).toBe(true);
  expect(near(await val(page, 'delta.lower'), c.matrix.lower)).toBe(true);
  expect(near(await val(page, 'delta.upper'), c.matrix.upper)).toBe(true);
  expect(near(await val(page, 'delta.variance'), c.matrix.var)).toBe(true);
  await expect(page.locator('#dom-body td[data-key="delta.magnitude"]')).toHaveText(c.matrix.magnitude);
  expect(await val(page, 'A.estimate')).toBe(ref.vda.find((q) => q.set === 'example').estimate);
  const d = ref.cohen.find((q) => q.set === 'example' && q.conf === 0.95 && q.kind === 'd');
  expect(near(await val(page, 'd.estimate'), d.estimate)).toBe(true);
  expect(near(await val(page, 'd.lower'), d.lower)).toBe(true);
  expect(near(await val(page, 'd.upper'), d.upper)).toBe(true);
  await expect(page.locator('#dom-warn')).toContainText('Of the 100 pairs, group 1 is larger in 67, smaller in 22 and equal in 11.');
  await expect(page.locator('#dom-rdefault')).toBeHidden();
  await page.locator('#dom-r summary').click();
  await expect(page.locator('#dom-rcode')).toContainText('cliff.delta(x, y, return.dm = TRUE)');
  await expect(page.locator('#dom-rcode')).toContainText('x <- c(5, 6, 7, 7, 8, 9, 9, 10, 12, 13)');
  expect(await page.locator('section[aria-label="Results"]').innerHTML()).toBe(before);
});

test('every option through the page equals R for six data sets (variance estimate, distribution, level, d kind)', async ({ page }) => {
  // 66 runs through the page (48 Cliff's delta settings, 18 Cohen's d kinds): WebKit on the CI runner
  // needs more than the default 120 s for them.
  test.setTimeout(360000);
  for (const name of ['normal1', 'likert4', 'tiny2', 'skew3', 'disjoint.high2', 'unbalanced']) {
    await fillSet(page, name);
    for (const c of ref.cliff.filter((q) => q.set === name)) {
      await page.selectOption('#dom-level', String(c.conf)); await page.selectOption('#dom-var', c.unbiased ? 'unbiased' : 'consistent'); await page.selectOption('#dom-dist', c.normal ? 'normal' : 't');
      await page.click('#dom-run');
      await expect(page.locator('#dom-status')).toContainText('Calculated');
      for (const [k, r] of [['estimate', 'estimate'], ['lower', 'lower'], ['upper', 'upper'], ['variance', 'var']]) expect(near(await val(page, `delta.${k}`), c.matrix[r]), `${name} ${k}`).toBe(true);
    }
    for (const c of ref.cohen.filter((q) => q.set === name && q.conf === 0.95)) {
      await page.selectOption('#dom-level', '0.95'); await page.selectOption('#dom-d', c.kind); await page.click('#dom-run');
      for (const k of ['estimate', 'lower', 'upper']) expect(near(await val(page, `d.${k}`), c[k]), `${name} ${c.kind} ${k}`).toBe(true);
      expect(near(await val(page, 'd.variance'), c.var), `${name} ${c.kind} var`).toBe(true);
    }
  }
  await fillSet(page, 'disjoint.high2'); await page.click('#dom-run');
  await expect(page.locator('#dom-warn')).toContainText('do not overlap');
  expect(await val(page, 'delta.estimate')).toBe(1); expect(await val(page, 'delta.upper')).toBe(1);
});

test('where effsize\'s default call prints another variance and interval, the page shows the formula\'s values and quotes R\'s', async ({ page }) => {
  await fillSet(page, 'interleaved'); await page.click('#dom-run');
  const c = ref.cliff.find((q) => q.set === 'interleaved' && q.conf === 0.95 && q.unbiased && !q.normal);
  expect(near(await val(page, 'delta.variance'), c.own.var)).toBe(true);
  expect(near(await val(page, 'delta.lower'), c.own.lower)).toBe(true);
  const note = page.locator('#dom-rdefault');
  await expect(note).toBeVisible();
  await expect(note).toContainText('effsize’s default call cliff.delta(x, y) prints variance');
  await expect(note).toContainText('return.dm = TRUE');
  expect(near(Number(await note.getAttribute('data-r-variance')), c.partition.var)).toBe(true);
  expect(near(Number(await note.getAttribute('data-r-lower')), c.partition.lower)).toBe(true);
  expect(near(Number(await note.getAttribute('data-r-upper')), c.partition.upper)).toBe(true);
  expect(Math.abs(c.partition.var / c.matrix.var - 1)).toBeGreaterThan(0.1);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#dom-csv')]);
  const text = readFileSync(await download.path(), 'utf8');
  expect(text.split('\r\n')[0]).toBe('effect_size,estimate,ci_lower,ci_upper,variance,size_label');
  expect(text).toMatch(/^cliff_delta,-0\.1,/m); expect(text).toMatch(/^cliff_delta_as_printed_by_effsize_default,/m); expect(text).toMatch(/^vargha_delaney_A,0\.45,/m); expect(text).toMatch(/^cohen_d,/m);
  const row = text.split('\r\n').find((l) => l.startsWith('cliff_delta_as_printed')).split(',');
  expect(near(Number(row[4]), c.partition.var)).toBe(true);
});

test('results clear when an input changes; bad input is refused with a reason; no-spread groups still give delta and A', async ({ page }) => {
  await page.click('#dom-run');
  await expect(page.locator('#dom-body tr')).toHaveCount(3);
  await page.fill('#dom-x', '5 6 7 7 8 9 9 10 12 14');
  await expect(page.locator('#dom-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#dom-body tr')).toHaveCount(0);
  await expect(page.locator('#dom-csv')).toBeDisabled();
  await page.click('#dom-run'); await expect(page.locator('#dom-body tr')).toHaveCount(3);
  await page.selectOption('#dom-level', '0.99');
  await expect(page.locator('#dom-body tr')).toHaveCount(0);
  await page.fill('#dom-x', '1,5 2,5 3,5'); await page.click('#dom-run');
  await expect(page.locator('#dom-status')).toContainText('Not calculated: Group 1, value 1 ("1,5"): separate values with spaces and write decimals with a point.');
  await page.fill('#dom-x', '1 2 x'); await page.click('#dom-run');
  await expect(page.locator('#dom-status')).toContainText('is not a number');
  await page.fill('#dom-x', '4'); await page.click('#dom-run');
  await expect(page.locator('#dom-status')).toContainText('Not calculated');
  await expect(page.locator('#dom-body tr')).toHaveCount(0);
  await page.fill('#dom-x', '3 3 3 3'); await page.fill('#dom-y', '3 3 3'); await page.click('#dom-run');
  await expect(page.locator('#dom-status')).toContainText('Calculated');
  await expect(page.locator('#dom-body tr')).toHaveCount(2);
  await expect(page.locator('#dom-warn')).toContainText('Standardised difference not given: Both groups have no spread');
  expect(await val(page, 'delta.estimate')).toBe(0); expect(await val(page, 'A.estimate')).toBe(0.5);
});

test('the panel\'s inputs are not saved by the page autosave and the page loads without script errors', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.fill('#dom-x', '1 2 3 4'); await page.selectOption('#dom-var', 'consistent');
  await page.locator('#dom-x').dispatchEvent('change');
  await page.waitForTimeout(700);
  const stored = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  expect(stored).not.toContain('dom-');
  await page.reload();
  await expect(page.locator('#dom-x')).toHaveValue('5 6 7 7 8 9 9 10 12 13');
  await expect(page.locator('#dom-var')).toHaveValue('unbiased');
  expect(errors).toEqual([]);
});
