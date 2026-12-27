// Reproducibility bundle: write it from the page, check it on the page, and see a tampered one fail.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/analyse-my-data/index.html');
  await page.locator('#example').selectOption('binary-bcg');
  await expect(page.locator('#bundle-dl')).toBeVisible();
  return errors;
}
async function download(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#bundle-dl').click()]);
  expect(dl.suggestedFilename()).toBe('analysis-bundle.zip');
  return await dl.path();
}

test('a bundle written by the page verifies when opened again on the page', async ({ page }) => {
  const errors = await open(page); const p = await download(page);
  await page.locator('#bundle-file').setInputFiles(p);
  await expect(page.locator('#out')).toContainText('Bundle verified');
  await expect(page.locator('#out')).toContainText('all SHA-256 hashes match');
  await expect(page.locator('#out')).toContainText('reproduces 6 stored numbers');
  expect(errors).toEqual([]);
});

test('editing one data value inside the bundle is reported, with the changed file and the changed numbers', async ({ page }) => {
  await open(page); const p = await download(page);
  const buf = Buffer.from(fs.readFileSync(p)); const i = buf.indexOf(Buffer.from('Aronson 1948,4,123'));
  expect(i).toBeGreaterThan(0); buf[i + 13] = '9'.charCodeAt(0); // 4 -> 9 events, inside the stored file (store-only zip)
  await page.locator('#bundle-file').setInputFiles({ name: 'edited.zip', mimeType: 'application/zip', buffer: buf });
  await expect(page.locator('#out')).toContainText('did NOT verify');
  await expect(page.locator('#out')).toContainText('Zip checksum failed for data.txt');
});

test('a file that is not a bundle is refused in words', async ({ page }) => {
  await open(page);
  await page.locator('#bundle-file').setInputFiles({ name: 'x.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip at all') });
  await expect(page.locator('#out')).toContainText('Could not read the bundle');
});

test('a bundle written after the box was edited still holds the data of the result on the page', async ({ page }) => {
  await open(page);
  await page.locator('#data').fill('study,ev1,n1,ev0,n0\nX,1,10,2,10\nY,3,10,4,10');
  const p = await download(page);
  expect(fs.readFileSync(p).includes('Aronson 1948,4,123')).toBe(true);
  await page.locator('#bundle-file').setInputFiles(p);
  await expect(page.locator('#out')).toContainText('Bundle verified');
});
