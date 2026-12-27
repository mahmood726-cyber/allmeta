/**
 * nma-inconsistency-direction-hint.spec.mjs: the input hint states how the effect of a row is read (A minus B), and
 * that is how the page reads it. The network page (/nma/) reads treatment2 minus treatment1, so rows copied from it
 * without swapping the treatments gave every estimate the opposite sign.
 */
import { test, expect } from '@playwright/test';

test('the hint says effect = A minus B, and the page computes that way', async ({ page }) => {
  await page.goto('/nma-inconsistency/index.html');
  const hint = page.locator('#src-hint');
  await expect(hint).toContainText('The effect is A minus B');
  await expect(hint).toContainText('swap A and B');
  // Arm means A 5, B 4, C 3: the page's own import of arm data must write A minus B = +1, in the direction of the hint.
  await page.waitForFunction(() => window.MaComparisons && window.AlmIncoPlus);
  await page.evaluate(() => {
    const arm = (treatment, mean) => ({ treatment, mean, sd: 2, n: 50 });
    const A = arm('A', 5), B = arm('B', 4), C = arm('C', 3);
    window.MaComparisons.write({ _schema: 'ma-comparisons-v1', effectMeasure: 'MD', studies: [
      { id: 'ab', arms: [A, B] }, { id: 'bc', arms: [B, C] }, { id: 'ac', arms: [A, C] }] });
  });
  await page.locator('#btn-bus-load').click();
  await expect(page.locator('#src')).toHaveValue(/"ab"/);
  const line = (await page.locator('#src').inputValue()).split('\n').find((l) => l.includes('"ab"')).split(',').map((x) => x.replace(/"/g, '').trim());
  expect(line.slice(0, 2)).toEqual(['A', 'B']);
  expect(Number(line[2])).toBe(1);
});

test('the network page still reads the opposite direction, as the hint says', async ({ page }) => {
  await page.goto('/nma/index.html');
  await expect(page.locator('.hint', { hasText: 'Each row is one pairwise contrast' })).toContainText('Effect is treatment2 − treatment1');
});
