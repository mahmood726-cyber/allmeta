// NMA Pro, Validation tab: the "R validation" compared the page with ranges typed by hand, failed 4 of 12 checks on a
// correct result and passed an OR of 0.71 against an expected "0.85-1.05". It must compare with R's numbers.
import { test, expect } from '@playwright/test';

test('the validation tab compares with netmeta values and passes', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForFunction(() => typeof AutoValidator !== 'undefined' && document.getElementById('runValidationBtn'));
  await page.evaluate(() => document.getElementById('runValidationBtn').click());
  await expect(page.locator('#validationResults')).toContainText('Validated at');
  const rows = await page.locator('#validationResults tbody tr').evaluateAll(trs => trs.map(tr => [...tr.cells].map(c => c.textContent)));
  const by = Object.fromEntries(rows.map(r => [r[0], r]));
  // R 4.5.1, netmeta 3.4-0, method.tau = "REML", reference tPA
  expect(by['tau²'].slice(1, 4)).toEqual(['0.0713', '0.071294', 'PASS']);
  expect(by['Q statistic'].slice(1, 4)).toEqual(['19.0738', '19.0738', 'PASS']);
  expect(by['TNK vs tPA (log OR)'].slice(1, 4)).toEqual(['-0.3427', '-0.3427', 'PASS']);
  expect(by['TNK P-score'].slice(2, 4)).toEqual(['0.8713', 'PASS']);
  expect(rows.filter(r => r[3] !== 'PASS')).toEqual([]);
  // a wrong engine must fail
  const broken = await page.evaluate(async () => {
    const f = FrequentistNMA.analyze;
    FrequentistNMA.analyze = function (...a) { const r = f.apply(this, a); r.effects.effects.TNK.estimate += 0.05; return r; };
    try { return (await AutoValidator.runFull()).passed; } finally { FrequentistNMA.analyze = f; }
  });
  expect(broken).toBe(false);
});
