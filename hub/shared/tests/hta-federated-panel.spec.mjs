// HTA Pro, federated meta-analysis panel.
import { test, expect } from '@playwright/test';
async function open(page) {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  await page.evaluate(() => { app.loadDemoModel(); app.navigateToSection('federated'); });
}
const DATA = 'site,n,mean,variance\nA,150,2.3,1.2\nB,200,2.5,0.9\nC,80,2.1,1.5';

test('the privacy noise is not the same on every page load, and its assumption is stated', async ({ page }) => {
  const seen = new Set();
  for (let i = 0; i < 2; i++) {
    await open(page);
    await page.fill('#federated-data-input', DATA);
    await page.selectOption('#federated-method', 'differential-privacy');
    await page.click('#btn-run-federated');
    await expect(page.locator('#fed-privacy')).toContainText('differential privacy');
    seen.add(await page.textContent('#fed-estimate'));
  }
  expect(seen.size).toBe(2);
  await expect(page.locator('#fed-notes')).toContainText('only if one person can change a site mean by at most 1');
  // the scale is sensitivity / epsilon: with a tiny sensitivity the estimate is the fixed-effect mean
  await page.fill('#federated-sensitivity', '0.000001');
  await page.fill('#federated-epsilon', '0.05');             // was silently raised to 0.1
  await page.click('#btn-run-federated');
  await expect(page.locator('#fed-privacy')).toContainText('(0.05, 0)');
  const w = [150 / 1.2, 200 / 0.9, 80 / 1.5], fe = (2.3 * w[0] + 2.5 * w[1] + 2.1 * w[2]) / (w[0] + w[1] + w[2]);
  expect(Math.abs(parseFloat(await page.textContent('#fed-estimate')) - fe)).toBeLessThan(0.001);
});

test('sites that cannot be used are named, and a refused run leaves no earlier result', async ({ page }) => {
  await open(page);
  await page.fill('#federated-data-input', DATA + '\nD,90,x,1.1\nA,50,2.2,1');
  await page.click('#btn-run-federated');
  await expect(page.locator('#fed-notes')).toContainText('missing or not positive: D.');
  await expect(page.locator('#fed-notes')).toContainText('its own site: A.');
  await page.fill('#federated-data-input', 'site,n,mean,variance\nA,150,2.3,1.2\nB,200,2.5,0');
  await page.click('#btn-run-federated');
  await expect(page.locator('#fed-estimate')).toHaveText('-');
  await expect(page.locator('#fed-notes')).toContainText('B.');
});
