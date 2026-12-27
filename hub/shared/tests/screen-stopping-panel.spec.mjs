// Screen, "When can I stop screening?": the message said "needs NaN%", and an undone decision still counted as screened.
import { test, expect } from '@playwright/test';

test('the message gives the confidence asked for, and undo leaves the screened count', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.goto('/screen/index.html');
  await page.evaluate(() => window.__almScreenpro.setState({ records: Array.from({ length: 4 }, (_, i) => ({ id: 'r' + i, title: 'Trial of drug number ' + i, abstract: 'text' })) }));
  const out = page.locator('#stop-result'), check = async () => { await page.evaluate(() => document.getElementById('btn-stop-check').click()); };
  const decide = async k => { await page.evaluate(() => document.activeElement && document.activeElement.blur()); await page.keyboard.press(k); };
  await decide('i'); await decide('e');
  await check();
  await expect(out).toContainText('(needs 95%)');
  await expect(out).toContainText('2 of 4 screened');
  await decide('e'); await decide('e');
  await check();
  await expect(out).toContainText('All 4 records screened.');
  await page.evaluate(() => document.getElementById('btn-undo').click());
  await check();
  await expect(out).toContainText('3 of 4 screened');
  // the include undone as well: nothing relevant is left
  for (let i = 0; i < 3; i++) await page.evaluate(() => document.getElementById('btn-undo').click());
  await check();
  await expect(out).toContainText('Screen some records first');
});
