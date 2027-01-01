// Codex bug hunt: on PairwisePro, Data > Clear All emptied the study table but left the pooled estimate, CI,
// study contributions, forest plot and the "suggests treatment benefit" verdict from the previous run on screen.
import { test, expect } from '@playwright/test';
const PAGE = '/Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
test('Clear All also clears the results of the previous run', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Skip Tutorial' }).click();
  await expect(page.locator('#quickStartModal.active')).toHaveCount(0);
  await page.locator('#loadDemoBtn').click();
  await page.locator('#demoPickerModal button', { hasText: /Pre-calculated Effects \(Generic\)/ }).click();
  await page.locator('#runAnalysisBtn').click();
  await page.locator('[data-tab="analysis"]').first().click();
  await expect(page.locator('#panel-analysis')).toContainText('-0.4085');
  await page.locator('[data-tab="data"]').first().click();
  await page.locator('#clearAllBtn').click();
  expect(await page.evaluate(() => [...document.querySelectorAll('#studyTableBody input')].filter(i => i.value !== '').length)).toBe(0);
  expect(await page.evaluate(() => AppState.results === null)).toBe(true);
  await page.locator('[data-tab="analysis"]').first().click();
  await expect(page.locator('#panel-analysis')).not.toContainText('-0.4085');
  await expect(page.locator('#panel-analysis')).not.toContainText('-0.5474');
  await page.locator('[data-tab="verdict"]').first().click();
  const body = await page.locator('body').innerText();
  expect(body).not.toMatch(/suggests treatment benefit/i);
});
