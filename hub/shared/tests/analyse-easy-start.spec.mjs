// Easier first minute: the empty Analyse page offers examples, and a file chosen on the hub's front door opens in Analyse with its data loaded.
import { test, expect } from '@playwright/test';

test('the empty Analyse page offers the worked example and other examples with one click', async ({ page }) => {
  await page.goto('/analyse-my-data/');
  await expect(page.locator('#empty-examples button')).toHaveCount(3);
  await page.getByRole('button', { name: 'Try a continuous-outcome example' }).click();
  await expect(page.locator('#out')).toContainText('Continuous outcome');
  await page.locator('#clear').click();
  await expect(page.locator('#empty-examples')).toBeVisible();
  await page.getByRole('button', { name: /See the worked example/ }).click();
  await expect(page.locator('#tour')).toBeVisible();
  await expect(page.locator('#forest-figure svg')).toBeVisible();
});

test('a csv chosen on the hub front door opens in Analyse with its rows loaded', async ({ page }) => {
  await page.goto('/index.html');
  const csv = 'study,events_treatment,n_treatment,events_control,n_control\nA,4,123,11,139\nB,6,306,29,303\nC,3,231,11,220\n';
  await page.locator('#hub-file').setInputFiles({ name: 'mine.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.waitForURL(/analyse-my-data\/\?handoff=1/);
  await expect(page.locator('#data')).toHaveValue(/A,4,123,11,139/);
  await expect(page.locator('#out')).toContainText('Binary outcome in two groups');
  expect(await page.evaluate(() => sessionStorage.getItem('alm-handoff'))).toBeNull();
});

test('a handoff with nothing stored says so instead of showing an empty page', async ({ page }) => {
  await page.goto('/analyse-my-data/?handoff=1');
  await expect(page.locator('#out')).toContainText('did not arrive');
});
