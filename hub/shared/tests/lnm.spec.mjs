// lnM panel on the effect-size converter page (Nakagawa et al. 2026).
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE + '/effect-size-converter/'); await expect(page.locator('#lnm-compute')).toBeVisible();
  return errors;
}
const value = (page, q, row = 0) => page.locator(`#lnm-out tr[data-row="${row}"] td[data-q="${q}"]`).getAttribute('data-value').then(Number);

test('one comparison: values, stale results cleared, refusals', async ({ page }) => {
  const errors = await open(page);
  await page.click('#lnm-compute'); await expect(page.locator('#lnm-msg')).toContainText('Refused'); await expect(page.locator('#lnm-out table')).toHaveCount(0);
  await page.click('#lnm-example'); await page.click('#lnm-compute');
  await expect(page.locator('#lnm-out tbody tr')).toHaveCount(1);
  expect(await value(page, 'plugin')).toBeCloseTo(-0.208535327, 8); expect(await value(page, 'vdelta')).toBeCloseTo(0.0639365967, 8);
  expect(Math.abs(await value(page, 'yi') + 0.187015533)).toBeLessThan(0.013); expect(Math.abs(await value(page, 'vi') - 0.076419053)).toBeLessThan(0.008);
  const yi = await value(page, 'yi'); await page.click('#lnm-compute'); expect(await value(page, 'yi')).toBe(yi);
  await page.fill('#lnm-n1', '31'); await expect(page.locator('#lnm-out table')).toHaveCount(0); await expect(page.locator('#lnm-msg')).toContainText('Inputs changed');
  await page.fill('#lnm-n1', '1'); await page.click('#lnm-compute'); await expect(page.locator('#lnm-msg')).toContainText('whole number'); await expect(page.locator('#lnm-out')).toBeEmpty();
  await page.selectOption('#lnm-design', 'paired'); await page.click('#lnm-example'); await page.fill('#lnm-seed', ''); await page.click('#lnm-compute'); await expect(page.locator('#lnm-msg')).toContainText('seed');
  await page.fill('#lnm-seed', '5'); await page.click('#lnm-compute'); await expect(page.locator('#lnm-out tbody tr')).toHaveCount(1); await expect(page.locator('#lnm-notes')).toContainText('Seed 5');
  expect(errors).toEqual([]);
});

test('several studies: undefined study gets a value, bad rows a reason, text is not markup, copied text pools elsewhere', async ({ page }) => {
  const errors = await open(page);
  await page.selectOption('#lnm-mode', 'many');
  await page.fill('#lnm-rows', '<img src=x onerror=alert(1)>, 10, 2, 30, 7, 3, 30\n=SUM(A1), 5, 1, 40, 5, 1, 40\nC, 1, 0, 10, 2, 1, 10\nD, 0, 1, 10, 0.46, 1, 10');
  await page.click('#lnm-compute');
  await expect(page.locator('#lnm-out tbody tr')).toHaveCount(4);
  await expect(page.locator('#lnm-out img')).toHaveCount(0);
  await expect(page.locator('#lnm-out tr[data-row="1"]')).toContainText('undefined'); await expect(page.locator('#lnm-out tr[data-row="1"]')).toContainText('eq 13');
  await expect(page.locator('#lnm-out tr[data-row="2"]')).toContainText('greater than 0'); await expect(page.locator('#lnm-msg')).toContainText('3 of 4');
  await expect(page.locator('#lnm-out tr[data-row="3"] td[data-q="yi"]')).toContainText('*');
  const text = await page.inputValue('#lnm-copy'), lines = text.split('\n');
  expect(lines.length).toBe(3); expect(lines[1].startsWith("'=SUM")).toBe(true); expect(text).not.toMatch(/NaN|undefined|null/);
  await page.selectOption('#lnm-format', 'infl');
  const infl = await page.inputValue('#lnm-copy'); expect(Number(infl.split(',')[0])).toBeCloseTo(await value(page, 'yi'), 6);
  await page.selectOption('#lnm-point', 'mean'); await expect(page.locator('#lnm-out table')).toHaveCount(0);
  await page.click('#lnm-compute'); await expect(page.locator('#lnm-out tbody tr')).toHaveCount(4); expect(await value(page, 'yi', 3)).toBe(await value(page, 'mean', 3));
  expect(errors).toEqual([]);
});

test('no sideways overflow at 390 px, and 60 studies in reasonable time', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); await open(page);
  await page.selectOption('#lnm-mode', 'many');
  await page.fill('#lnm-rows', Array.from({ length: 60 }, (_, i) => `Study ${i + 1}, ${1 + i / 40}, 1, ${10 + i}, 1, 1.2, ${12 + i}`).join('\n'));
  await page.click('#lnm-compute'); await expect(page.locator('#lnm-out tbody tr')).toHaveCount(60, { timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
test('advice on pooling the signed SMD says how to get its size when effects vary', async ({ page }) => {
  // N(0, 0.5^2): the mean size is 0.40; |pooled signed g| averages about 0.1, the folded-normal mean about 0.39.
  await page.goto('/effect-size-converter/index.html');
  await expect(page.locator('#lnm-panel .note').last()).toContainText('the absolute value of the pooled mean alone is too small');
});
