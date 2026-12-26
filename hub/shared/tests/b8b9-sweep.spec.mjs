// Browser-sweep regressions (lane b8b9): sideways scroll at 390 px on four pages, and stale "Saved" status on revman-importer.
import { test, expect } from '@playwright/test';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test.use({ viewport: { width: 390, height: 844 } });

const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('effect-size-converter: no sideways scroll at 390 px after Convert', async ({ page }) => {
  await page.goto('/effect-size-converter/index.html');
  await page.locator('#btn-convert').click();
  await expect(page.locator('#results-body tr').first()).toBeVisible();
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});

test('citation-dedup: no sideways scroll at 390 px after demo run', async ({ page }) => {
  await page.goto('/citation-dedup/index.html');
  await page.locator('#btn-demo').click();
  await page.locator('#btn-run').click();
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});

test('rob: no sideways scroll at 390 px after loading the demo study', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.goto('/rob/index.html');
  await page.locator('#btn-demo').click();
  await page.waitForTimeout(300);
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});

test('evalue: no sideways scroll at 390 px after the selection-bias calculation', async ({ page }) => {
  await page.goto('/evalue/index.html');
  await page.locator('#selection-panel > summary').click();
  await page.locator('#selection-run').click();
  await expect(page.locator('#selection-output')).not.toBeEmpty();
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});

test('revman-importer: a failed parse clears the earlier "Saved" push status', async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), 'rm-'));
  const good = join(dir, 'a.rm5'), bad = join(dir, 'b.rm5');
  writeFileSync(good, '<?xml version="1.0"?><COCHRANE_REVIEW TITLE="T"><ANALYSES_AND_DATA><COMPARISON><NAME>C</NAME><DICH_OUTCOME><NAME>M</NAME><DICH_DATA STUDY_ID="S1" EVENTS_1="5" TOTAL_1="50" EVENTS_2="10" TOTAL_2="52"/></DICH_OUTCOME></COMPARISON></ANALYSES_AND_DATA></COCHRANE_REVIEW>');
  writeFileSync(bad, 'not xml');
  await page.goto('/revman-importer/index.html');
  await page.setInputFiles('#picker', good);
  await expect(page.locator('#btn-push')).toBeEnabled();
  await page.locator('#btn-push').click();
  await expect(page.locator('#push-status')).toContainText('Saved');
  await page.setInputFiles('#picker', bad);
  await expect(page.locator('#status')).toContainText('Parse failed');
  await expect(page.locator('#push-status')).toBeHidden();
  await expect(page.locator('#meta')).toContainText('Drop a file');
});
