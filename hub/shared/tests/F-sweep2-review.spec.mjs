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

test('a Search import newer than the Screen project is not shown with the old decisions', async ({ page }) => {
  const open = async (screenAt, importAt) => {
    await page.goto(BASE + '/review-project/index.html');
    await page.evaluate(([a, b]) => {
      localStorage.setItem('screen-v1', JSON.stringify({ _savedAt: a, records: [{ id: 'o1', title: 'old 1', r1: { d: 'include' } }, { id: 'o2', title: 'old 2', r1: { d: 'exclude' } }] }));
      localStorage.setItem('sr-records-v1', JSON.stringify({ _schema: 'sr-records-v1', _savedAt: b, records: Array.from({ length: 5 }, (_, i) => ({ id: 'n' + i, title: 'new ' + i })) }));
    }, [screenAt, importAt]);
    await page.reload();
    return (await page.locator('#funnel').textContent()).replace(/\s+/g, ' ');
  };
  expect(await open('2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z')).toMatch(/Screened\s*of 5\s*0/);
  expect(await open('2026-02-01T00:00:00Z', '2026-01-01T00:00:00Z')).toMatch(/Screened\s*of 2\s*2/);
});
