import { test, expect } from '@playwright/test';
// The single-rate CSV must match the "show rates per" scale on screen and say which unit it uses.
async function csvText(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sa-csv')]);
  const fs = await import('node:fs');
  return fs.readFileSync(await dl.path(), 'utf8');
}
test('single-rate CSV natural columns follow the chosen scale and name the unit', async ({ page }) => {
  await page.goto('/proportion-ma/index.html');
  await page.click('#sa-example'); await page.click('#sa-run');
  const csv1 = await csvText(page);
  const h1 = csv1.split('\n')[0].split(',');
  expect(h1[h1.length - 1]).toBe('unit');
  const c1 = csv1.split('\n').find(l => l.startsWith('common,')).split(',');
  expect(c1[c1.length - 1]).toBe('events per unit of person-time');
  const base = Number(c1[h1.indexOf('estimate.natural')]);

  await page.selectOption('#sa-scale', '1000'); await page.click('#sa-run');
  const screen = Number(await page.locator('#sa-body tr').nth(0).locator('td').first().innerText());
  const csv2 = await csvText(page);
  const c2 = csv2.split('\n').find(l => l.startsWith('common,')).split(',');
  const est = Number(c2[h1.indexOf('estimate.natural')]);
  expect(c2[c2.length - 1]).toBe('events per 1000 units of person-time');
  expect(Math.abs(est - 1000 * base)).toBeLessThan(1e-9);
  expect(est.toPrecision(4)).toBe(String(screen));
  const lo = Number(c2[h1.indexOf('lower.natural')]), hi = Number(c2[h1.indexOf('upper.natural')]);
  expect(lo).toBeLessThan(est); expect(hi).toBeGreaterThan(est);
});
