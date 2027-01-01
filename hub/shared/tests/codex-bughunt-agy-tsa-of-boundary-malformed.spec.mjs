// At 0.1% information the O'Brien-Fleming boundary is infinite (no alpha spent in double precision);
// the card printed the malformed "±--".
import { test, expect } from '@playwright/test';

test('tsa: an unreachable boundary is not printed as "±--"', async ({ page }) => {
  await page.goto('/tsa/index.html');
  await page.waitForFunction(() => typeof window.__almTsaCompute === 'function' && document.querySelector('#svg-host svg'));
  await page.locator('#f-data').fill('T1, -1.2, 0.1\nT2, -1.2, 0.1\nT3, -1.2, 0.1');
  await page.locator('#f-ris-mode').selectOption('manual');
  await page.locator('#f-ris-manual').fill('300000');
  const card = page.locator('#stats-wrap .stat', { hasText: 'OF boundary' });
  await expect(card).toBeVisible();
  const txt = await card.innerText();
  expect(txt).not.toMatch(/±\s*--/);
  expect(txt).toMatch(/not reached/i);
  // A finite boundary is still shown as ±value.
  await page.locator('#f-ris-manual').fill('500');
  await expect(card).toContainText(/±\d/);
});
