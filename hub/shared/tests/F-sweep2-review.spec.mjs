/**
 * F-sweep2-review.spec.mjs — review-project's Screening stage reads the decisions made in the Screen app
 * (its own project, screen-v1), which it said did not exist ("no output") after screening in Screen.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('Screening stage shows decisions made in Screen', async ({ page }) => {
  await page.goto(BASE + '/screen/index.html');
  await page.click('#btn-example');
  await page.waitForTimeout(700);
  // decide the first three undecided records with the keyboard, as a reviewer does
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  for (let i = 0; i < 3; i++) { await page.keyboard.press('i'); await page.waitForTimeout(200); await page.keyboard.press('n'); await page.waitForTimeout(100); }
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('screen-v1')).records.filter(r => r.r1 && r.r1.d === 'include').length);
  expect(saved).toBeGreaterThanOrEqual(1);
  await page.goto(BASE + '/review-project/index.html');
  await page.waitForTimeout(800);
  await page.click('#tab-btn-screening');
  await page.waitForTimeout(400);
  const t = await page.innerText('body');
  expect(t).toMatch(/screened of 7/);
  expect(t).not.toMatch(/3\s*\n?\s*Screening\s*\n?\s*no output/);
});

test('with no Screen decisions the stage still reads no output', async ({ page }) => {
  await page.goto(BASE + '/review-project/index.html');
  await page.click('#tab-btn-screening');
  await page.waitForTimeout(300);
  expect(await page.innerText('body')).toMatch(/no output/);
});
