/**
 * grade-sof: a decimal comma in the assumed risk must not be read as a thousands separator.
 *
 * Break-test B9 (2026-12-23). parseAssumedRisk() stripped EVERY comma, so "4,5%" became 45% and "1,5 per 1000"
 * became 15 per 1000: a ten-fold error filled silently into the Summary-of-findings table ("360 per 1,000" for an
 * RR of 0.8 on a 4.5% risk). Thousands groups ("1,000 per 10,000", "10 per 1,000") must keep working.
 *
 * Rule under test: one to three digits then groups of exactly three digits is a thousands separator; a comma
 * between digits with 1-2 digits after it (or after a leading 0, "0,045") is a decimal comma; anything still
 * ambiguous ("1,234,5") gives no corresponding risk at all.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/grade-sof/index.html';
const BENIGN = /frame-ancestors' is ignored when delivered via a <meta>/;

async function open(page) {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGE: ' + e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__almSofAbs === 'function', { timeout: 10000 });
  return errors;
}
const abs = (page, assumed, extra = {}) => page.evaluate(
  ([a, x]) => window.__almSofAbs({ assumed: a, effectType: 'RR', effect: '0.8', ciLo: '0.6', ciHi: '1.1', ...x }),
  [assumed, extra]);

test('grade-sof: a decimal comma in the assumed risk is a decimal, not a thousands separator', async ({ page }) => {
  const errors = await open(page);
  // hand: p = .045; .045*.8 = .036; .045*.6 = .027; .045*1.1 = .0495
  const hand = '36 per 1,000 (27 to 50)';
  expect(await abs(page, '4.5%'), 'dot control').toBe(hand);
  const got = {};
  for (const a of ['4,5%', '0,045', '45,0 per 1000', '4,5 %', '4,50%']) got[a] = await abs(page, a);
  console.log('  decimal comma: ' + JSON.stringify(got));
  for (const a of Object.keys(got)) expect(got[a], JSON.stringify(a) + ' reads as 4.5%').toBe(hand);

  // "1,5 per 1000" is 1.5 per 1,000 (not 15)
  const one5 = await abs(page, '1.5 per 1000');
  const one5c = await abs(page, '1,5 per 1000');
  console.log('  1,5 per 1000 -> ' + one5c + ' (dot: ' + one5 + ')');
  expect(one5c).toBe(one5);
  expect(one5c, 'not the 15-per-1,000 answer').not.toBe(await abs(page, '15 per 1000'));

  expect(await abs(page, '12,5 per 100')).toBe(await abs(page, '12.5 per 100'));
  expect(errors, 'no console errors').toEqual([]);
});

test('grade-sof: thousands groups keep working; ambiguous commas give no risk', async ({ page }) => {
  const errors = await open(page);
  expect(await abs(page, '1,000 per 10,000'), '1,000 per 10,000 = 10%').toBe(await abs(page, '10%'));
  expect(await abs(page, '10 per 1,000'), '10 per 1,000 = 1%').toBe(await abs(page, '1%'));
  expect(await abs(page, '72 per 1,000'), 'the placeholder example').toBe(await abs(page, '7.2%'));
  expect(await abs(page, '118 per 1,000')).toBe(await abs(page, '11.8%'));
  expect(await abs(page, '1,000 per 1,000,000')).toBe(await abs(page, '0.1%'));
  expect(await abs(page, '1,000 per 10,000')).not.toBeNull();

  for (const a of ['1,234,5', '1,2,3 per 100', '1,0000%', '1234,567 per 10000', '0,045,1']) {
    expect(await abs(page, a), JSON.stringify(a) + ' is ambiguous -> no corresponding risk').toBeNull();
  }
  // unchanged readings
  expect(await abs(page, '5%')).toBe('40 per 1,000 (30 to 55)');
  expect(await abs(page, '0.05')).toBe('40 per 1,000 (30 to 55)');
  expect(await abs(page, '7,2')).toBeNull();     // 7.2 is neither a proportion nor a percentage
  expect(errors, 'no console errors').toEqual([]);
});

test('grade-sof: "Compute from effect" fills the same corresponding risk for "4,5%" as for "4.5%"', async ({ page }) => {
  const errors = await open(page);
  const run = async (assumed) => {
    await page.locator('[data-field="assumed"]').first().fill(assumed);
    await page.locator('[data-action="compute-abs"]').first().click();
    return page.locator('[data-field="corresponding"]').first().inputValue();
  };
  const dot = await run('4.5%');
  const comma = await run('4,5%');
  console.log('  UI: 4.5% -> ' + dot + ' | 4,5% -> ' + comma);
  expect(dot).toMatch(/per 1,000/);
  expect(comma, 'a decimal comma gives the same SoF cell as the dot').toBe(dot);
  expect(errors, 'no console errors').toEqual([]);
});

test('grade-sof: a decimal comma with a dot or space in the denominator ("0,5 per 1.000") is per 1,000, not per 1', async ({ page }) => {
  await open(page);
  const large = { effect: '20', ciLo: '10', ciHi: '40' };
  // 0.0005 * 20 = 0.01; 0.00005 * 20 = 0.001. A risk below 1 per 1,000 is shown per the typed denominator when that is above 1,000, else per 10,000.
  const per10k = '100 per 10,000 (50 to 200)', per100k = '100 per 100,000 (50 to 200)';
  for (const [a, hand] of [['0.5 per 1,000', per10k], ['0,5 per 1000', per10k], ['0,5 per 1.000', per10k], ['0,5 per 1 000', per10k],
    ['0,5 per 1\u00a0000', per10k], ['5 per 10.000', per10k], ['5 per 100 000', per100k]]) {
    expect(await abs(page, a, large), JSON.stringify(a)).toBe(hand);
  }
  expect(await abs(page, '1.234,5 per 10.000')).toBeNull(); // read as 1.2345 before
  expect(await abs(page, '4,5 per 100')).toBe('36 per 1,000 (27 to 50)');
  expect(await abs(page, '10 per 100. 200 patients')).toBe(await abs(page, '10%'));
});
