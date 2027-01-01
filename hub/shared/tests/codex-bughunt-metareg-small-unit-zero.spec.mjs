// Small-unit data (effects ~1e-5): the screen and the methods text printed
// "-0.0000" / "-0.000" for values that are genuinely non-zero.
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const y = [-.2, -.35, .05, -.5, .12, -.28, -.1, -.45], s = [.1, .12, .18, .15, .11, .09, .14, .2];
const rows = y.map((v, i) => 'Trial ' + String.fromCharCode(65 + i) + ', ' + v / 10000 + ', ' + s[i] / 10000 + ', ' + (i + 1)).join('\n');
const SIGNED_ZERO = /(^|[^\d.eE])-0\.0+(?![\d])/;

test('meta-regression: small-unit data never prints a signed or false zero', async ({ page }) => {
  await page.goto(BASE + '/meta-regression/index.html');
  await page.locator('#f-data').fill(rows);
  await page.locator('#btn-run').click();
  await page.waitForTimeout(600);
  const screen = await page.locator('body').innerText();
  const bad = screen.split('\n').filter(l => SIGNED_ZERO.test(l) || /\b0\.0000 \(95% CI/.test(l));
  expect(bad, 'lines with a false zero: ' + bad.join(' | ')).toEqual([]);
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#alm-mp-txt').click()]);
  const fs = await import('node:fs');
  const methods = fs.readFileSync(await d.path(), 'utf8');
  expect(methods).not.toMatch(SIGNED_ZERO);
  expect(methods).not.toMatch(/95% CI 0\.0000 to 0\.0000/);
  expect(methods).toMatch(/slope per one-unit increase in the moderator was -?\d(\.\d+)?e-\d+/);
});

test('meta-regression: numerical residue prints as unsigned zero', async ({ page }) => {
  await page.goto(BASE + '/meta-regression/index.html');
  // identical effects: slope is residue (|x| ~ 1e-17), must not show a minus sign
  await page.locator('#f-data').fill('A, 0.3, 0.1, 1\nB, 0.3, 0.2, 2\nC, 0.3, 0.15, 3\nD, 0.3, 0.12, 4\nE, 0.3, 0.18, 5');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(600);
  const screen = await page.locator('body').innerText();
  const bad = screen.split('\n').filter(l => SIGNED_ZERO.test(l));
  expect(bad, bad.join(' | ')).toEqual([]);
});
