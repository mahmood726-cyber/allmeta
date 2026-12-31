// Five identical perfect studies: HSROC Theta and beta are floating-point residue (-2.7e-15, -1.1e-15)
// and were printed as "-0.0000".
import { test, expect } from '@playwright/test';
const SIGNED_ZERO = /(^|[^\d.eE])-0\.0+(?!\d)/;

test('dta-sroc: residue prints without a minus sign', async ({ page }) => {
  await page.goto('/dta-sroc/index.html');
  await page.locator('#f-data').fill(['A', 'B', 'C', 'D', 'E'].map(s => `Study ${s}, 100, 0, 0, 100`).join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('body')).toContainText('Θ (threshold)');
  const screen = await page.locator('body').innerText();
  const bad = screen.split('\n').filter(l => SIGNED_ZERO.test(l));
  expect(bad, 'signed zero lines: ' + bad.join(' | ')).toEqual([]);
  expect(screen).toMatch(/Θ \(threshold\)\s+0\.0000/);
  expect(screen).toMatch(/β \(shape\)\s+0\.0000/);
});
