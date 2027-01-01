import { test, expect } from '@playwright/test';
// An undefined PET p-value (zero effects, SE of the intercept 0) must not be turned into a definite PET choice.
test('undefined PET test gives no conditional choice; a defined one still does', async ({ page }) => {
  await page.goto('/pet-peese/index.html');
  await page.locator('#src').fill('0,0.1,A\n0,0.2,B\n0,0.15,C\n0,0.25,D');
  await page.locator('#btn-run').click();
  const text = await page.locator('body').innerText();
  expect(text).toContain('Conditional estimator');
  expect(text).toContain('the PET intercept test is undefined');
  expect(text).not.toContain('PET (PET intercept one-sided p');
  expect(text).not.toContain('PEESE (PET intercept one-sided p');
  await page.locator('#src').fill('0.5,0.1,A\n0.4,0.2,B\n0.7,0.15,C\n0.2,0.25,D\n0.6,0.3,E');
  await page.locator('#btn-run').click();
  await expect(page.locator('body')).toContainText(/(PET|PEESE) \(PET intercept one-sided p/);
});
