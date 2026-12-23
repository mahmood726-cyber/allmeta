// powerma: an empty or out-of-range I² / D² field must refuse, not print "NaN%" rows.
import { test, expect } from '@playwright/test';

for (const id of ['i2', 'd2']) {
  for (const v of ['', '100', '250']) {
    test(`${id} = "${v}" is refused with a message and no NaN`, async ({ page }) => {
      await page.goto('/powerma/index.html');
      await page.locator('#' + id).fill(v);
      await page.getByRole('button', { name: /^Compute/ }).first().click();
      const text = await page.evaluate(() => document.body.innerText);
      expect(text).not.toMatch(/NaN/);
      expect(text).toMatch(/Not computed: [ID]²/);
    });
  }
}
