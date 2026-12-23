// powerma: an I² / D² above 100% must refuse. 100% and blank stay accepted (unit/powerma-stale-result.test.mjs).
import { test, expect } from '@playwright/test';

for (const id of ['i2', 'd2']) {
  for (const v of ['250']) {
    test(`${id} = "${v}" is refused with a message and no NaN`, async ({ page }) => {
      await page.goto('/powerma/index.html');
      await page.locator('#' + id).fill(v);
      await page.getByRole('button', { name: /^Compute/ }).first().click();
      const text = await page.evaluate(() => document.body.innerText);
      expect(text).not.toMatch(/NaN/);
      expect(text).toMatch(/at most 100/);
    });
  }
}
