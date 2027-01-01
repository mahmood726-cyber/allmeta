// Bughunt: the visible label above the contrasts textarea stopped mid-sentence ("... so that the page can tell").
import { test, expect } from '@playwright/test';
test('input label is a complete sentence that says multi-arm rows are refused', async ({ page }) => {
  await page.goto(new URL('/nma-global-inconsistency/', test.info().project.use.baseURL).href);
  const label = (await page.locator('label:has(code)').first().innerText()).trim();
  expect(label).toMatch(/[.)]$/);
  expect(label).not.toMatch(/can tell$/);
  expect(label).toMatch(/multi-arm/i);
  expect(label).toMatch(/refus/i);
});
