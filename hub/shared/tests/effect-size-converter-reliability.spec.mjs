import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Reliability coefficients (Cronbach's alpha)" panel of effect-size-converter: what a user sees equals metafor
// (effect-size-converter/validate/reliability-reference.json), results clear when the input changes, and the
// converter above and its autosave are untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'effect-size-converter', 'validate', 'reliability-reference.json'), 'utf8'));
const fit = (set, measure, method, test = 'z', level = 0.95) => ref.fit.find((f) => f.set === set && f.measure === measure && f.method === method && f.test === test && f.level === level);
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/effect-size-converter/index.html');
  await expect(page.locator('#rel-run')).toBeVisible();
});
const value = async (page, row, key) => Number(await page.locator(`#rel-pooled tr[data-row="${row}"] td[data-key="${key}"]`).getAttribute('data-value'));
const load = async (page, set) => { const d = ref.data[set]; await page.fill('#rel-data', d.ai.map((a, i) => `S${i + 1}, ${a}, ${d.mi[i]}, ${d.ni[i]}`).join('\n')); };

test('keyboard user pools the Bonett example: pooled alpha, interval, heterogeneity, forest plot and R code equal metafor', async ({ page }) => {
  await expect(page.locator('#rel-status')).toHaveText('Not calculated.');
  await expect(page.locator('#rel-csv')).toBeDisabled();
  const converterBefore = await page.locator('section[aria-label="Results"]').innerHTML();
  await page.locator('#rel-run').focus(); await page.keyboard.press('Enter');
  const f = fit('bonett2010', 'ABT', 'REML');
  expect(Math.abs(await value(page, 'alpha', 'est') - f.alpha)).toBeLessThan(1e-8);
  expect(Math.abs(await value(page, 'alpha', 'lower') - f.alphalb)).toBeLessThan(1e-8);
  expect(Math.abs(await value(page, 'alpha', 'upper') - f.alphaub)).toBeLessThan(1e-8);
  expect(Math.abs(await value(page, 'mu', 'est') - f.mu)).toBeLessThan(1e-8);
  expect(Math.abs(await value(page, 'pi', 'lower') - f.pitlb)).toBeLessThan(1e-8);
  await expect(page.locator('#rel-status')).toHaveText(`Pooled alpha from 9 studies: ${f.alpha.toFixed(4)} (95% interval ${f.alphalb.toFixed(4)} to ${f.alphaub.toFixed(4)}).`);
  await expect(page.locator('#rel-het')).toContainText(`Q = ${f.Q.toFixed(3)} on 8 degrees of freedom`);
  await expect(page.locator('#rel-het')).toContainText(`I² = ${f.I2.toFixed(1)}%`);
  await expect(page.locator('#rel-studies tbody tr')).toHaveCount(9);
  await expect(page.locator('#rel-forest .rel-pt')).toHaveCount(9);
  await expect(page.locator('#rel-forest .rel-diamond')).toHaveCount(1);
  await expect(page.locator('#rel-r')).toContainText('dat <- escalc(measure = "ABT", ai = ai, mi = mi, ni = ni, data = dat)');
  await expect(page.locator('#rel-r')).toContainText('predict(res, transf = transf.iabt)');
  expect(await page.locator('section[aria-label="Results"]').innerHTML()).toBe(converterBefore);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#rel-csv').click()]);
  expect(download.suggestedFilename()).toBe('reliability-coefficients.csv');
  const lines = (await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'))).trim().split(/\r?\n/);
  expect(lines).toHaveLength(11);
  expect(Math.abs(Number(lines[10].split(',')[2]) - f.alpha)).toBeLessThan(1e-8);
});

test('every scale and method on another data set; options clear stale results', async ({ page }) => {
  await load(page, 'sim9');
  for (const [measure, method, knha, level] of [['AHW', 'DL', false, '0.95'], ['ARAW', 'PM', true, '0.95'], ['ABT', 'REML', false, '0.9'], ['AHW', 'ML', true, '0.95'], ['ABT', 'EE', false, '0.95']]) {
    await page.selectOption('#rel-measure', measure); await page.selectOption('#rel-method', method);
    await page.locator('#rel-knha').setChecked(knha); await page.fill('#rel-level', level);
    await expect(page.locator('#rel-out')).toBeEmpty();
    await page.locator('#rel-run').click();
    const f = fit('sim9', measure, method, knha ? 'knha' : 'z', Number(level));
    expect(Math.abs(await value(page, 'alpha', 'est') - f.alpha)).toBeLessThan(1e-7);
    expect(Math.abs(await value(page, 'alpha', 'lower') - f.alphalb)).toBeLessThan(1e-7);
    expect(Math.abs(await value(page, 'alpha', 'upper') - Math.min(1, f.alphaub))).toBeLessThan(1e-7);
    await expect(page.locator('#rel-pooled tbody tr')).toHaveCount((method === 'EE' ? 1 : 2) + (measure === 'ARAW' ? 0 : 1));
    await expect(page.locator('#rel-r')).toContainText(`method = "${method}"` + (knha ? ', test = "knha"' : ''));
  }
});

test('negative coefficients keep their sign; one study gives its interval without pooling', async ({ page }) => {
  await load(page, 'negative');
  await page.locator('#rel-run').click();
  const f = fit('negative', 'ABT', 'REML');
  expect(f.alphalb).toBe(0);                                              // metafor prints 0
  expect(await value(page, 'alpha', 'lower')).toBeLessThan(-0.05);       // the inverse of the same limit
  expect(Math.abs(await value(page, 'mu', 'lower') - f.cilb)).toBeLessThan(1e-8);
  await page.fill('#rel-data', 'Only study, 0.8, 10, 50');
  await page.locator('#rel-run').click();
  await expect(page.locator('#rel-status')).toContainText('One study: alpha 0.8000');
  await expect(page.locator('#rel-pooled')).toHaveCount(0);
  await expect(page.locator('#rel-notes')).toContainText('pooling needs at least 2 studies');
});

test('refusals name the study and the reason; the example button restores the data', async ({ page }) => {
  for (const [text, message] of [
    ['A, 0.8, 10, 2\nB, 0.7, 5, 40', 'Not calculated: A: the number of participants must be a whole number of at least 3 (the variance of alpha divides by n - 2).'],
    ['A, 1, 10, 50\nB, 0.7, 5, 40', 'Not calculated: A: alpha is exactly 1'],
    ['A, 0.8, 10, 50\nB, 1.3, 5, 40', 'Not calculated: B: alpha is 1.3, above 1.'],
    ['A, 0.8, 1, 50', 'Not calculated: A: the number of items must be a whole number of at least 2.'],
    ['A, 0.8, 10', 'Not calculated: Line 1 needs four fields'],
    ['A, 0.8, x, 50', 'Not calculated: Line 1: the number of items ("x") is not a number'],
    ['', 'Not calculated: Enter at least one study'],
  ]) {
    await page.fill('#rel-data', text);
    await page.locator('#rel-run').click();
    await expect(page.locator('#rel-status')).toContainText(message);
    await expect(page.locator('#rel-out')).toBeEmpty();
    await expect(page.locator('#rel-csv')).toBeDisabled();
  }
  await page.locator('#rel-example').click();
  await expect(page.locator('#rel-status')).toHaveText('Not calculated for the current input.');
  await page.fill('#rel-level', '95');
  await page.locator('#rel-run').click();
  await expect(page.locator('#rel-status')).toContainText('The confidence level must be from 0.5 to below 1');
  await page.fill('#rel-level', '0.95');
  await page.locator('#rel-run').click();
  await expect(page.locator('#rel-pooled')).toHaveCount(1);
});

test('the panel is kept out of the converter\'s autosave', async ({ page }) => {
  await page.fill('#rel-data', 'A, 0.8, 10, 50\nB, 0.7, 5, 40'); await page.selectOption('#rel-measure', 'AHW');
  const first = page.locator('section[aria-label="Inputs"] input[type=number]').first();
  await first.fill('0.5');
  await expect.poll(() => page.evaluate(() => Object.keys((JSON.parse(localStorage.getItem('alm-autosave:effect-size-converter') || '{}').values) || {}).length), { timeout: 10000 }).toBeGreaterThan(0);
  const keys = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('alm-autosave:effect-size-converter')).values));
  expect(keys.filter((k) => k.startsWith('rel-'))).toEqual([]);
  expect(await page.evaluate(() => document.querySelectorAll('#alm-reliability [data-autosave-index]').length)).toBe(0);
});
