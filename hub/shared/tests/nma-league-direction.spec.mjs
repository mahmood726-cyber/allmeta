/**
 * nma-league-direction.spec.mjs — nma/ league table colours follow "which direction is better".
 * Green means the row treatment is better than the column treatment, so switching the direction
 * must flip every coloured cell (colours only; the numbers do not change).
 */
import { test, expect } from '@playwright/test';
test('league table colours flip with the ranking direction and numbers stay put', async ({ page }) => {
  await page.goto('/nma/index.html', { waitUntil: 'domcontentloaded' });
  await page.locator('#btn-example').click();
  await page.waitForSelector('table.league td:not(.diag)');
  const read = () => page.evaluate(() => [...document.querySelectorAll('table.league td:not(.diag)')].map(td => [td.className, td.textContent]));
  const a = await read();
  await page.selectOption('#f-dir', 'undesirable');
  await page.waitForFunction(n => document.querySelectorAll('table.league td:not(.diag)').length === n, a.length);
  const b = await read();
  expect(b.length).toBe(a.length);
  let coloured = 0;
  a.forEach(([ca, ta], i) => {
    expect(b[i][1]).toBe(ta); // numbers unchanged
    if (ca) { coloured++; expect(b[i][0]).toBe(ca === 'pos' ? 'neg' : 'pos'); }
  });
  expect(coloured).toBeGreaterThan(0);
  // default: smaller is better, so a negative effect is green
  const neg = await page.evaluate(() => [...document.querySelectorAll('table.league td.pos')].every(td => /^\s*-|^\s*−|^\s*0\./.test(td.textContent)));
  expect(neg).toBe(true);
});
