// The "Test type" control does not change the p-uniform effect-size estimate (always z family);
// it only changes the 33%-power flatness test / expected curve. The label said "(for effect size)".
import { test, expect } from '@playwright/test';

test('p-curve: test-type label matches what the control affects', async ({ page }) => {
  await page.goto('/p-curve/index.html');
  await expect(page.locator('#pu-body')).toContainText('p-uniform effect estimate');
  const puBefore = await page.locator('#pu-body').innerText();
  const flatBefore = await page.locator('#tests-body').innerText();

  await page.selectOption('#test', 't');
  await page.fill('#df', '10');
  await page.click('#btn-run');
  await expect(page.locator('#tests-body')).toContainText('non-central t');

  // Effect-size table is unaffected by the control; the flatness test is affected.
  expect(await page.locator('#pu-body').innerText()).toBe(puBefore);
  expect(await page.locator('#tests-body').innerText()).not.toBe(flatBefore);

  const label = (await page.locator('label:has(#test) > span').innerText()).trim();
  expect(label).not.toMatch(/effect size/i);
  expect(label).toMatch(/33%/);
});
