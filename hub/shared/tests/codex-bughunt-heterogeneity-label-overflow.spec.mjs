// A long unbroken study label must scroll inside the leave-one-out table, not widen the whole page.
import { test, expect } from '@playwright/test';

for (const [tag, label] of [
  ['111-char unbroken id', 'International_Multicenter_Cardiovascular_Outcomes_Trial_NCT01234567_Secondary_Analysis_Cohort_Substudy_Arm_2025'],
  ['85 wide characters', 'W'.repeat(85)],
]) {
  test(`no page overflow with ${tag}`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto('/heterogeneity/index.html');
    await page.fill('#f-data', [`${label}, -0.35, 0.12`, 'Short 2, -0.15, 0.14', 'Short 3, 0.05, 0.11', 'Short 4, -0.22, 0.13'].join('\n'));
    await page.waitForTimeout(400);
    const m = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ox: getComputedStyle(document.getElementById('loo-table')).overflowX,
    }));
    expect(m.over).toBeLessThanOrEqual(0);
    expect(m.ox).toBe('auto');
  });
}
