// Five effects of 0.2 with different SEs: every test statistic that should be 0 is floating-point residue
// (-1.5e-15) and printed as "-0.000" in the table, the at-a-glance change column and the methods text.
import { test, expect } from '@playwright/test';
const SIGNED_ZERO = /(^|[^\d.eE])-0\.0+(?!\d)/;

test('pubbias-tests: numerical residue prints without a minus sign', async ({ page }) => {
  await page.goto('/pubbias-tests/index.html');
  await page.locator('#src').fill('0.2, 0.1\n0.2, 0.2\n0.2, 0.3\n0.2, 0.15\n0.2, 0.25');
  await page.locator('#btn-run').click();
  await expect(page.locator('#alm-glance')).toContainText('Trim-and-fill');
  const screen = await page.locator('body').innerText();
  const bad = screen.split('\n').filter(l => SIGNED_ZERO.test(l));
  expect(bad, 'signed zero lines: ' + bad.join(' | ')).toEqual([]);
  expect(screen).toMatch(/Thompson-Sharp\t0\.000\t/);
});

test('pubbias-tests: a real but tiny value is not printed as zero', async ({ page }) => {
  await page.goto('/pubbias-tests/index.html');
  // small-unit effects with a real asymmetry: statistic is genuine, never "0.000"/"-0.000"
  await page.locator('#src').fill('0.00001, 0.0000001\n0.00002, 0.0000002\n0.00004, 0.0000003\n0.00007, 0.0000004\n0.0001, 0.0000005\n0.00015, 0.0000006');
  await page.locator('#btn-run').click();
  await page.waitForTimeout(800);
  const screen = await page.locator('body').innerText();
  expect(screen.split('\n').filter(l => SIGNED_ZERO.test(l))).toEqual([]);
});
