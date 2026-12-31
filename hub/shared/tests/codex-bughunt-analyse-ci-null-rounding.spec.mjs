/** Codex bug hunt a4/F4: a CI limit strictly on one side of the null must not be printed AS the null. */
import { test, expect } from '@playwright/test';

test('ratio CI whose lower limit is 1.00003 is not shown as 1.00 beside "excludes 1"', async ({ page }) => {
  await page.goto('/analyse-my-data/index.html');
  const a = Math.sqrt(0.004), mean = 0.1242;
  await page.locator('#data').fill('study,logOR,se\n' + [-2, -1, 0, 1, 2].map((x, i) => `S${i + 1},${mean + x * a},0.1`).join('\n'));
  await page.locator('#go').click();
  const big = page.locator('#out .big', { hasText: 'Pooled' }).first();
  await expect(big).toContainText('Pooled');
  const t = await big.innerText();
  const m = t.match(/\(95% CI ([\d.]+) to ([\d.]+)\)/);
  expect(m, t).not.toBeNull();
  expect(Number(m[1]), t).toBeGreaterThan(1);
  const out = await page.locator('#out').innerText();
  expect(out).toContain('The interval excludes 1');
  const pi = out.match(/prediction interval[^.]*?is ([\d.]+) to ([\d.]+), which stays on one side of 1/);
  expect(pi, 'prediction interval sentence').not.toBeNull();
  expect(Number(pi[1])).toBeGreaterThan(1);
  const methods = (await page.locator('#methods').innerText()).match(/95% CI ([\d.]+) to ([\d.]+)\)/);
  expect(methods, 'methods sentence').not.toBeNull();
  expect(Number(methods[1])).toBeGreaterThan(1);
});

test('an ordinary interval keeps the usual two decimals', async ({ page }) => {
  await page.goto('/analyse-my-data/index.html');
  await page.locator('#data').fill('study,logOR,se\nA,0.5,0.1\nB,0.6,0.1\nC,0.4,0.1\n');
  await page.locator('#go').click();
  await expect(page.locator('#out .big', { hasText: 'Pooled' }).first()).toContainText('Pooled ratio: 1.65 (95% CI 1.29 to 2.11)');
});
