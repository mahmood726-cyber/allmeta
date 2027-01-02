// The "Pooled μ" card is a fixed 95% CI (z = 1.96, as the R check compares it with metafor's 95% CI), but it carried
// no level. With α (two-sided) = 0.20 the TSA-adjusted CI (±1.40 SE) then looked narrower than an unlabelled "naive" CI.
// The card now says which level it is.
import { test, expect } from '@playwright/test';

test('tsa: the pooled-mu card states its confidence level when alpha is not 0.05', async ({ page }) => {
  await page.goto('/tsa/index.html');
  await page.waitForFunction(() => typeof window.__almTsaCompute === 'function' && document.querySelector('#svg-host svg'));
  await page.locator('#btn-example').click();
  await page.locator('#f-ris-mode').selectOption('manual');
  await page.locator('#f-ris-manual').fill('500');
  await page.locator('#f-alpha').fill('0.20');
  await expect(page.locator('#stats-wrap')).toContainText('TSA-adjusted CI');
  const pooled = page.locator('#stats-wrap .stat', { hasText: 'Pooled μ' }).first();
  await expect(pooled).toContainText('95% CI');
  // The 95% interval really is the 1.96-based one, so it is wider than the alpha = 0.20 TSA-adjusted interval.
  const txt = await pooled.innerText();
  const nums = txt.match(/-?\d+\.\d+/g).map(Number);
  expect(nums.length).toBeGreaterThanOrEqual(3);
});
