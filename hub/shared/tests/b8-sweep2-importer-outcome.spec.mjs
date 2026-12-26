// B8 sweep 2 (25 Dec): the importer pushes ONE outcome per comparison; the status must name it and name the outcomes left out.
import { test, expect } from '@playwright/test';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const FIX = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'tests', 'fixtures', 'revman', 'tiny.rm5');

test('revman-importer: push status names the outcome sent and the outcome left out', async ({ page }) => {
  await page.goto('/revman-importer/index.html');
  await page.locator('#picker').setInputFiles(FIX);
  await expect(page.locator('#status')).toContainText('Parsed: 2 comparisons');
  await page.locator('#btn-push').click();
  const st = page.locator('#push-status');
  await expect(st).toContainText('3 studies pushed');
  await expect(st).toContainText('Outcome sent: 30-day mortality');
  await expect(st).toContainText('Not sent');
  await expect(st).toContainText('Bleeding score');
});

test('revman-importer: a comparison with one outcome has no "not sent" note', async ({ page }) => {
  await page.goto('/revman-importer/index.html');
  await page.locator('#picker').setInputFiles(FIX);
  await expect(page.locator('#status')).toContainText('Parsed');
  await page.locator('#comparison-pick').selectOption({ index: 1 });
  await page.locator('#btn-push').click();
  await expect(page.locator('#push-status')).toContainText('1 studies pushed');
  await expect(page.locator('#push-status')).not.toContainText('Not sent');
});
