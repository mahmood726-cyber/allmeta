// With t inference selected the R export must not append a z-based meta comparison
// (it printed 0.3560 [0.2342; 0.5412], z, p < 0.0001 against the page's t-based 0.0014).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const script = async (page, test_) => {
  await page.goto('/rate-glmm/index.html');
  await page.locator('#f-example').selectOption('hart');
  await page.locator('#f-level').selectOption('0.99');
  await page.locator('#f-test').selectOption(test_);
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('Incidence rate ratio');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-r')]);
  return readFileSync(await dl.path(), 'utf8');
};

test('t inference: R export keeps rma.glmm(test = "t") and drops the z-based meta comparison', async ({ page }) => {
  const s = await script(page, 't');
  expect(s).toContain('test = "t"');
  expect(s).not.toMatch(/metainc\(|library\(meta\)/);
});

test('z inference: R export still carries the meta comparison', async ({ page }) => {
  const s = await script(page, 'z');
  expect(s).toMatch(/metainc\(/);
});
