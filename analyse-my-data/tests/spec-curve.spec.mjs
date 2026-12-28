// "Analyse my data" in the browser: every example is recognised, the checks speak, the numbers shown equal the engine,
// pasted messy data is caught, and the page does not scroll sideways on a phone.
import { test, expect } from '@playwright/test';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/analyse-my-data/index.html');
  await expect(page.locator('#example')).toBeVisible();
  return errors;
}

test('multiverse panel: BCG is analysed many ways, same direction everywhere, with a spec curve and a not-independent warning', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  const panel = page.locator('#out .panel', { hasText: 'How much do the analysis choices matter?' });
  await expect(panel).toContainText('analysed 207 ways');
  await expect(panel).toContainText('100% of the analyses point the same way');
  await expect(panel).toContainText('not independent');
  await expect(panel.locator('svg[role="img"]')).toBeVisible();
  expect(await panel.locator('svg line').count()).toBe(208); // 207 analyses + the no-effect line
  expect(await panel.locator('svg circle').count()).toBe(207);
  await expect(panel.locator('tbody tr')).toHaveCount(18);   // 15 option rows + OR/RR/RD
  expect(errors).toEqual([]);
});

test('multiverse panel: factors sorted by effect, bias adjustments, measure comparison without pooling, selection model disclosed', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#example').selectOption('binary-bcg');
  const panel = page.locator('#out .panel', { hasText: 'How much do the analysis choices matter?' });
  await expect(panel).toContainText('The largest difference between option medians is for: Bias adjustment');
  for (const t of ['Trim-and-fill', 'PET regression', 'PEESE regression', 'never pooled into one number', 'selection model']) await expect(panel).toContainText(t);
  await expect(panel).toContainText('206 of 207');
  for (const m of ['OR', 'RR', 'RD']) await expect(panel.locator('tbody tr td:first-child', { hasText: new RegExp('^' + m + '$') })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('multiverse panel: a risk-of-bias column and an n column add inclusion rules, and the size threshold can be changed', async ({ page }) => {
  const errors = await open(page);
  const rows = ['study,yi,sei,rob,n'];
  const d = [[-0.62, 0.20, 'low', 400], [-0.55, 0.18, 'low', 520], [-0.48, 0.15, 'high', 800], [-0.70, 0.25, 'low', 150], [-0.20, 0.12, 'high', 1500], [-0.41, 0.14, 'low', 900], [-0.33, 0.10, 'low', 2400]];
  d.forEach((r, i) => rows.push('S' + (i + 1) + ',' + r.join(',')));
  await page.locator('#data').fill(rows.join('\n'));
  await page.locator('#go').click();
  const panel = page.locator('#out .panel', { hasText: 'How much do the analysis choices matter?' });
  await expect(panel.locator('tbody tr td', { hasText: 'high risk of bias removed' })).toHaveCount(1);
  await expect(panel.locator('tbody tr td', { hasText: /^n at least/ })).toHaveCount(1);
  await expect(panel).not.toContainText('no risk-of-bias column was found');
  await panel.locator('#mvmin').fill('500'); await panel.locator('#mvmin').dispatchEvent('change');
  await expect(page.locator('#out .panel', { hasText: 'How much do the analysis choices matter?' }).locator('tbody tr td', { hasText: 'n at least 500' })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('multiverse panel is not shown for fewer than 3 usable studies', async ({ page }) => {
  await open(page);
  await page.locator('#data').fill('study,yi,sei\nA,-0.4,0.2\nB,-0.2,0.15');
  await page.locator('#go').click();
  await expect(page.locator('#out')).toContainText('Pooled');
  await expect(page.locator('#out')).not.toContainText('How much do the analysis choices matter?');
});

test('multiverse panel: single-group proportions get no direction, significance or no-effect claim', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#data').fill('study,events,total\nA,3,100\nB,4,90\nC,8,110\nD,95,120\nE,100,110');
  await page.locator('#go').click();
  const panel = page.locator('#out .panel', { hasText: 'How much do the analysis choices matter?' });
  await expect(panel).toContainText("no 'no effect' value");
  for (const t of ['Janus', 'point the same way', 'excludes no effect', 'Dashed line']) await expect(panel).not.toContainText(t);
  expect(errors).toEqual([]);
});
