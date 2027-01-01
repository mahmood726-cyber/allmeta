// At information fraction < 5% the notes banner said the boundary "is plotted from t=0.05 onward only",
// yet the chart draws the boundary at every look (t = 0.01, 0.02, 0.03 here) and nothing from 0.05 onward.
import { test, expect } from '@playwright/test';

test('tsa: small-information note does not contradict the plotted boundary', async ({ page }) => {
  await page.goto('/tsa/index.html');
  await page.waitForFunction(() => typeof window.__almTsaCompute === 'function' && document.querySelector('#svg-host svg'));
  await page.locator('#f-data').fill('T1, -1.2, 0.1\nT2, -1.2, 0.1\nT3, -1.2, 0.1');
  await page.locator('#f-ris-mode').selectOption('manual');
  await page.locator('#f-ris-manual').fill('10000');
  const banner = page.locator('#warn-banner');
  await expect(banner).toContainText('Information fraction < 5%');
  // The boundary really is drawn at looks below t = 0.05.
  const pts = await page.locator('#svg-host svg polyline[stroke="#b05a1c"]').first().getAttribute('points');
  expect(pts.trim().split(/\s+/).length).toBeGreaterThanOrEqual(3);
  const txt = await banner.innerText();
  expect(txt).not.toMatch(/from t=0\.05 onward only/);
});
