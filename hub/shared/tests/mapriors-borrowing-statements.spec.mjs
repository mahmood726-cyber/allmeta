// mapriors: the sentences about borrowing must agree with the ESS printed beside them, and must not state what a
// regulator accepts. On main tau = 2 was always "nearly vague", also at 1936 effective patients (outcome SD 88).
import { test, expect } from '@playwright/test';

async function load(page, sd, scale) {
  await page.goto('/mapriors/index.html');
  await page.selectOption('#endpointType', 'continuous');
  const rows = [[-52, 74], [-46, 20], [-38, 600], [-60, 25]].map(([m, n], i) => `S${i},${m * scale},${sd},${n}`);
  await page.setInputFiles('#csvFileInput', { name: 'c.csv', mimeType: 'text/csv', buffer: Buffer.from('study,mean,sd,n\n' + rows.join('\n') + '\n') });
  await page.selectOption('#engineMode', 'quick');
  await page.click('#runBtn');
  await expect(page.locator('#results')).toBeVisible();
}
const setTau = (page, v) => page.locator('#tauCommSlider').evaluate((e, x) => { e.value = x; e.dispatchEvent(new Event('input')); }, v);

test('commensurate prior: the same prior is described the same way in any unit', async ({ page }) => {
  await load(page, 88, 1);
  await setTau(page, 200);                     // tau 2 against SD 88
  const big = page.locator('#commPriorContent');
  await expect(big).toContainText('1936.0 effective patients');
  await expect(big).not.toContainText('nearly vague');
  await expect(big).toContainText('Very tight borrowing');
  await load(page, 0.88, 0.01);                // the same outcome in a unit 100 times larger
  await setTau(page, 2);                       // tau 0.02 against SD 0.88
  await expect(big).toContainText('1936.0 effective patients');
  await expect(big).toContainText('Very tight borrowing');
  await setTau(page, 88);                      // tau = SD: worth one patient
  await expect(big).toContainText('1.0 effective patients');
  await expect(big).toContainText('nearly vague');
});
test('the ESS text does not claim what regulators accept', async ({ page }) => {
  await load(page, 88, 1);
  await page.click('#essTabDetail');
  await expect(page.locator('#essDetailContent')).toContainText('substantial ESS of 108.');
  await expect(page.locator('#essDetailContent')).not.toContainText(/FDA typically accepts|generally view this favorably/);
});
