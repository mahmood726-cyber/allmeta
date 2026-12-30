/**
 * nma-global-inconsistency-small-p.spec.mjs: a small p-value is printed as "p < 0.001", never as "p = 0.000".
 * A ΔQ of 22.38 on 5 df (Senn 2013, common effect) has p = 0.000442 and was shown as 0.000.
 */
import { test, expect } from '@playwright/test';

const APP = '/nma-global-inconsistency/index.html';
// Three designs, one row each: consistency Q = d^2 / (3 * 0.01) on 1 df, with d = AB + BC - AC.
const network = (d) => `A, B, 0, 0.1\nB, C, 0, 0.1\nA, C, ${-d}, 0.1`;

async function run(page, d) {
  await page.goto(APP);
  await page.locator('#src').fill(network(d));
  await page.locator('#btn-run').click();
  return { p: await page.evaluate(() => window._almLastNgi().p), text: await page.locator('#lr-result').innerText() };
}

test('p below 0.001 is printed as "< 0.001"', async ({ page }) => {
  const r = await run(page, 0.61);
  expect(r.p).toBeCloseTo(0.000429, 5);   // pchisq(0.61^2 / 0.03, 1, lower.tail = FALSE)
  expect(r.text).toContain('p < 0.001.');
  expect(r.text).not.toContain('0.000');
  expect(r.text).toContain('evidence of inconsistency');
});

test('p of 0.001 or more keeps three decimals', async ({ page }) => {
  const r = await run(page, 0.4);
  expect(r.p).toBeCloseTo(0.020921, 5);   // pchisq(0.4^2 / 0.03, 1, lower.tail = FALSE)
  expect(r.text).toContain('p = 0.021.');
});
