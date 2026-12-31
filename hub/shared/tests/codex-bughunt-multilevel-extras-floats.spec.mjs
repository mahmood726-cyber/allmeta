// The extras table must show bounded numbers, not 17-digit floats; the JSON export keeps full precision.
import {test, expect} from '@playwright/test';

test('multilevel-ma extras table shows bounded digits, export keeps full precision', async ({page}) => {
  await page.goto('/multilevel-ma/index.html');
  await page.getByRole('button', {name: 'Calculate extras', exact: true}).click();
  await expect(page.locator('#alm-plus-status')).toHaveText('Extras calculated.');
  const cells = await page.locator('#alm-plus-output td[data-quantity]').evaluateAll(tds => tds.map(td => [td.dataset.quantity, td.textContent]));
  expect(cells.length).toBeGreaterThan(5);
  for (const [key, text] of cells) {
    const m = /^[+-]?\d*\.?(\d*)(?:e[+-]?\d+)?$/i.exec(text);
    if (m) expect(text.replace(/^[+-]?\d*\.?0*|e.*$/gi, '').length, key + ' = ' + text).toBeLessThanOrEqual(10);
  }
  const est = Number(await page.locator('[data-quantity="robust.estimate"]').textContent());
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', {name: 'Export extras (JSON)', exact: true}).click()]);
  const exported = JSON.parse(await (await import('node:fs/promises')).readFile(await download.path(), 'utf8'));
  const full = JSON.stringify(exported);
  expect(full).toMatch(/0\.29636\d{9,}/);
  expect(Math.abs(est - 0.2963619730827)).toBeLessThan(1e-7);
});
