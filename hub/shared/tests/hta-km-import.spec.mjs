// HTA Pro, Survival Curve Fitting: importing Kaplan-Meier points.
import { test, expect } from '@playwright/test';

async function open(page) {
  await page.addInitScript(() => {
    localStorage.setItem('hta_tutorial_seen', 'true');
    localStorage.setItem('hta-tutorial-completed', 'true');
  });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => window.app && window.advancedUI);
  await page.evaluate(() => { app.loadDemoModel(); app.navigateToSection('survival'); });
}
const load = (page, text, name = 'km.csv') =>
  page.setInputFiles('#km-file-input', { name, mimeType: 'text/plain', buffer: Buffer.from(text) });
const summary = page => page.locator('#km-data-summary');
const points = page => page.evaluate(() => advancedUI.kmData && advancedUI.kmData.points.map(p => [p.time, +p.survival.toFixed(6)]));

test('percentages, semicolons, decimal commas and a byte-order mark are read, and the page says what it did', async ({ page }) => {
  await open(page);
  await load(page, 'time,survival\n0,100\n6,90\n12,75\n24,50\n');
  await expect(summary(page)).toBeVisible();
  await expect(summary(page)).toContainText('read as a percentage');
  await expect(summary(page)).toContainText('100 are assumed');
  await expect(summary(page)).toContainText('Total Events: 50');
  expect(await points(page)).toEqual([[0, 1], [6, 0.9], [12, 0.75], [24, 0.5]]);

  await load(page, '\uFEFFTime;Survival;At risk\r\n0;1,00;250\r\n6;0,90;250\r\n12;0,72;200\r\n');
  await expect(summary(page)).toContainText('Total Patients: 250');
  await expect(summary(page)).toContainText('Total Events: 65');      // 250 x 0.1 + 200 x 0.2
  await expect(summary(page)).not.toContainText('assumed');

  await load(page, 'time,survival,atRisk\n0,1,100\n6,0.8,80\n12,0.65,65\n18,0.5,50\n');   // a figure's risk table
  await expect(summary(page)).toContainText('Total Events: 50');
  await expect(summary(page)).toContainText('published risk table');

  // nobody lost in the first interval: was read as patient-level rows, 40 events, without a note
  await load(page, 'time,survival,atRisk\n0,1,100\n6,1,100\n12,0.8,80\n18,0.65,65\n24,0.5,50\n');
  await expect(summary(page)).toContainText('Total Events: 50');
  await expect(summary(page)).toContainText('published risk table');
  await load(page, 'time,survival,atRisk\n12,0.8,80\n18,0.65,65\n24,0.5,50\n');
  await expect(page.locator('.toast.error').last()).toContainText('Add a row for time 0');
});

test('unreadable rows, rising survival and impossible values are reported, and a failed import keeps no old curve', async ({ page }) => {
  await open(page);
  await load(page, 'time,survival\n0,1\n3,0.9\n6,0.8x\n9,0.95\n12,0.7\n');
  await expect(summary(page)).toContainText('1 row without a readable time and survival left out');
  await expect(summary(page)).toContainText('Survival rises at 1 point');
  await page.click('#btn-fit-survival');
  await expect(page.locator('#survival-fit-results')).toBeVisible();

  for (const [text, message] of [
    ['time,survival\n0,1\n5,250\n', '0 to 100'], ['time,survival\n0,1\n5,-0.4\n', 'negative'],
    ['time,survival\n-3,1\n5,0.4\n', '0 or more'], ['month,alive\n0,1\n5,0.4\n', 'time and survival columns']]) {
    await load(page, text);
    await expect(page.locator('.toast.error').last()).toContainText(message);
    expect(await points(page)).toBeNull();
    await expect(summary(page)).toBeHidden();
    await expect(page.locator('#survival-fit-results')).toBeHidden();
  }
  await page.click('#btn-fit-survival');
  await expect(page.locator('.toast.warning').last()).toContainText('Import Kaplan-Meier data first');
});
