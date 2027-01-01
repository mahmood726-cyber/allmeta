import {expect} from '@playwright/test';
// Compare formatted estimates and interval endpoints from the visible results, not from the adapter.
export async function tableNumbers(page, selectors) {
  for (const selector of selectors) {
    const cell=(await page.locator(selector).textContent()).replace(/95% CI/g,'');
    const numbers=cell.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?%?/g)||[];
    expect(numbers.length).toBeGreaterThan(0);
    for(const n of numbers) await expect(page.locator('#alm-mp-results')).toContainText(n);
  }
}
