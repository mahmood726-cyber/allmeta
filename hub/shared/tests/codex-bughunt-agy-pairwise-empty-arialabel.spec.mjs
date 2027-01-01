// agy bug hunt F17: Study Data subgroup inputs carried aria-label="" (the column's placeholder), so they had no accessible name.
import { test, expect } from '@playwright/test';
const PAGE = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
test('every study table input has a non-empty accessible label', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  await page.goto(PAGE);
  const r = await page.evaluate(() => {
    const inputs = [...document.querySelectorAll('#studyTableBody input')];
    return { n: inputs.length, empty: inputs.filter(i => !(i.getAttribute('aria-label') || '').trim()).map(i => i.dataset.key),
             subgroup: [...document.querySelectorAll('#studyTableBody input[data-key="subgroup"]')].map(i => i.getAttribute('aria-label')) };
  });
  expect(r.n).toBeGreaterThan(0);
  expect(r.empty).toEqual([]);
  expect(r.subgroup.length).toBeGreaterThan(0);
  expect(r.subgroup.every(a => /subgroup/i.test(a))).toBe(true);
});
