// A long unbroken string (a URL, a DOI, a pasted bad line, a trial name) typed into a page must not push
// the page wider than a 390 px phone screen.
import { test, expect } from '@playwright/test';

const LONG = 'https://example.org/' + 'Y'.repeat(280);
const fits = async (page) => {
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
};
test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 390, height: 800 }); });

test('prospero-templater: long review title in the preview', async ({ page }) => {
  await page.goto('/prospero-templater/index.html');
  await page.locator('#f1').fill(LONG);
  await page.locator('#btn-update').click();
  await fits(page);
});
test('prisma-flow: a bad search-log line quoted in the message', async ({ page }) => {
  await page.goto('/prisma-flow/index.html');
  await page.locator('#f-search-log').fill(LONG);
  await fits(page);
});
test('prisma-screen: an unreadable line quoted in the warning', async ({ page }) => {
  await page.goto('/prisma-screen/index.html');
  await page.locator('#f-data').fill(LONG);
  await fits(page);
});
test('rob-traffic-light: a bad row quoted in the parse notes', async ({ page }) => {
  await page.goto('/rob-traffic-light/index.html');
  await page.locator('#f-domains').fill(LONG);
  await page.locator('#f-data').fill(LONG);
  await fits(page);
});
test('inspect-sr: a long trial name', async ({ page }) => {
  await page.goto('/inspect-sr/index.html');
  await page.locator('#trial-name').fill(LONG);
  await fits(page);
  // the panels hold wide content by themselves, also when WebKit skips the wrap on the first paint
  await page.addStyleTag({ content: '#trial-sel{max-width:none!important;width:max-content!important} td{overflow-wrap:normal!important}' });
  await fits(page);
});
test('pico: a long unbroken population term', async ({ page }) => {
  await page.goto('/pico/index.html');
  await page.locator('textarea').first().fill(LONG);
  await fits(page);
});
