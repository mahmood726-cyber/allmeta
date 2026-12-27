// The title of the built-in example (or of a hero dataset) stayed over the user's own pasted, typed or uploaded
// studies, on the page and in the exported plot. A title the user typed must never be touched.
import { test, expect } from '@playwright/test';

const OWN = 'S1, 0.10, 0.05\nS2, 0.20, 0.07\nS3, 0.15, 0.06';
const EXAMPLE_TITLE = 'Example meta-analysis (logOR)';
const title = page => page.locator('#f-title');
const plot = page => page.locator('#svg-host svg');
const upload = page => page.locator('#alm-csv-mount input[type=file]').setInputFiles({
  name: 'own.csv', mimeType: 'text/csv', buffer: Buffer.from('study,yi,vi\nMine 1,0.1,0.01\nMine 2,0.2,0.02\n') });

test.beforeEach(async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await expect(title(page)).toHaveValue(EXAMPLE_TITLE);
  await expect(plot(page)).toContainText(EXAMPLE_TITLE);
});

test('pasted studies do not keep the example title', async ({ page }) => {
  await page.locator('#f-data').fill(OWN);
  await expect(title(page)).toHaveValue('');
  await expect(plot(page)).toContainText('S2');
  await expect(plot(page)).not.toContainText('Example');
});

test('pasted studies do not keep the example title after a reload of the page', async ({ page }) => {
  await page.reload();
  await expect(title(page)).toHaveValue(EXAMPLE_TITLE);
  await page.locator('#f-data').fill(OWN);
  await expect(title(page)).toHaveValue('');
  await expect(plot(page)).not.toContainText('Example');
});

test('an uploaded CSV does not keep the example title', async ({ page }) => {
  await upload(page);
  await expect(page.locator('#f-data')).toHaveValue(/Mine 2/);
  await expect(title(page)).toHaveValue('');
  await expect(plot(page)).not.toContainText('Example');
});

test('pasted studies do not keep the title of a benchmark dataset', async ({ page }) => {
  await page.locator('[data-alm-hero]').selectOption('bcg');
  await expect(title(page)).toHaveValue(/BCG/);
  await page.locator('#f-effect').fill('Effect');
  await expect(title(page)).toHaveValue(/BCG/);
  await page.locator('#f-data').fill(OWN);
  await expect(title(page)).toHaveValue('');
  await expect(plot(page)).not.toContainText('BCG');
});

test('a title the user typed stays over pasted and uploaded studies', async ({ page }) => {
  await title(page).fill('My review');
  await page.locator('#f-data').fill(OWN);
  await expect(title(page)).toHaveValue('My review');
  await upload(page);
  await expect(page.locator('#f-data')).toHaveValue(/Mine 2/);
  await expect(title(page)).toHaveValue('My review');
  await expect(plot(page)).toContainText('My review');
});

test('the example keeps its title when only a setting changes, and gets it back with the Example button', async ({ page }) => {
  await page.locator('#f-scale').selectOption('exp');
  await page.locator('#f-data').dispatchEvent('input');
  await expect(title(page)).toHaveValue(EXAMPLE_TITLE);
  await page.locator('#f-data').fill(OWN);
  await expect(title(page)).toHaveValue('');
  await page.locator('#btn-example').click();
  await expect(title(page)).toHaveValue(EXAMPLE_TITLE);
  await expect(plot(page)).toContainText(EXAMPLE_TITLE);
});

test('work saved earlier with the example title over other studies loses it on opening; a typed title stays', async ({ page }) => {
  for (const [saved, shown] of [[EXAMPLE_TITLE, ''], ['My review', 'My review']]) {
    await page.goto('/hub/shared/tests/playwright.config.mjs');   // same origin, page closed: nothing rewrites the saved work
    await page.evaluate(([data, t]) => localStorage.setItem('forest-plot-v1',
      JSON.stringify({ data, scale: 'linear', nullVal: '0', title: t, effect: 'Effect', measure: '' })), [OWN, saved]);
    await page.goto('/forest-plot/index.html');
    await expect(plot(page)).toContainText('S2');
    await expect(title(page)).toHaveValue(shown);
    await expect(plot(page)).not.toContainText('Example');
  }
});

test('the title of a benchmark dataset goes with its rows also after a reload and in an uploaded file', async ({ page }) => {
  await page.locator('[data-alm-hero]').selectOption('bcg');
  await expect(title(page)).toHaveValue(/BCG/);
  const name = await title(page).inputValue();
  await page.reload();
  await expect(title(page)).toHaveValue(name);
  await page.locator('#f-data').fill(OWN);
  await expect(title(page)).toHaveValue('');
  await expect(plot(page)).not.toContainText('BCG');
  // an export made before this rule: other studies under the example's or the dataset's title
  for (const t of [name, EXAMPLE_TITLE]) {
    await page.locator('#file-import').setInputFiles({ name: 'old.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ data: OWN, scale: 'linear', nullVal: '0', title: t, effect: 'Effect' })) });
    await expect(page.locator('#f-effect')).toHaveValue('Effect');
    await expect(title(page)).toHaveValue('');
    await page.locator('#f-effect').fill('x');
  }
});
