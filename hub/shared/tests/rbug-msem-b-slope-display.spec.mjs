// allmeta vs metaSEM 2.0 register, lane B, class M3 (unit invariance), display side. TEST ONLY: red on main 0426cb1.
// The fits are unit-free (pinned in rbug-msem-b-metareg-engines / -pages on the lane branch), but the slope is
// PRINTED with a fixed number of decimals, so a moderator in large units (population, income, sample size,
// dose in micrograms: x 1e6 here) shows a clearly non-zero slope as "0.0000 [0.0000, 0.0000]" next to
// p < 0.001. Same class as the earlier open decision on workbench / mcid fixed decimals (ALLMETA_VS_METAFOR_NETMETA
// item 7; PR #1409 covers analyse-my-data only). No fix here: the number format of these pages is a design choice.
// Data: the 22 complete studies of the lane-B simulated set (seed 20261224); slope 0.09948 per unit of x (PM),
// i.e. 9.948e-8 per unit of x * 1e6.
import { test, expect } from '@playwright/test';
const CC = [['S01', 1.1777, 0.128, 9.6], ['S02', -0.4737, 0.153, 1.7], ['S04', 0.7828, 0.108, 4.9], ['S05', 0.4744, 0.079, 3.8], ['S07', 0.9098, 0.117, 9.5], ['S08', 0.545, 0.087, 4.1],
  ['S09', 0.6333, 0.111, 6], ['S11', 0.2529, 0.063, 1.2], ['S12', 0.9199, 0.146, 7.8], ['S13', 0.5635, 0.153, 7.4], ['S15', 0.3501, 0.104, 2.9], ['S16', 0.5006, 0.136, 8],
  ['S17', 0.7942, 0.131, 9.8], ['S19', 0.8422, 0.113, 7.2], ['S20', 0.507, 0.065, 3.6], ['S21', 0.6921, 0.159, 7.5], ['S23', 0.5697, 0.082, 6.3], ['S24', 0.3997, 0.148, 2.2],
  ['S25', 0.7154, 0.127, 5.1], ['S27', 0.6343, 0.063, 6.4], ['S28', 1.135, 0.088, 9.7], ['S30', 0.1817, 0.113, 3.8]];
const firstNumber = (s) => Number((s.match(/[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?(?:\s*[×x]\s*10\s*(?:\^|<sup>)?\s*[-−]?\d+)?/) || ['NaN'])[0].replace(/\s*[×x]\s*10\s*(?:\^|<sup>)?\s*/, 'e').replace('−', '-'));
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } }); });

test('meta-regression: with the moderator in units 1e6 times larger the slope card still shows the slope (9.948e-8), not 0.0000', async ({ page }) => {
  await page.goto('/meta-regression/index.html');
  await page.fill('#f-data', CC.map((r) => `${r[0]}, ${r[1]}, ${r[2]}, ${r[3] * 1e6}`).join('\n'));
  await page.click('#btn-run');
  const card = page.locator('#stats-wrap .stat, #stats-wrap > *').filter({ hasText: /β₁ \(slope\)/i }).last();
  const text = (await card.innerText()).replace(/\s+/g, ' ').replace(/^.*?\(slope\)\s*/i, '');
  const exact = await page.evaluate(() => window.__almResults().slope);
  expect(Math.abs(exact - 9.948415e-8) / 9.948415e-8).toBeLessThan(1e-6);            // the fit itself is right
  expect(Math.abs(firstNumber(text) - exact) / exact, 'slope card reads: ' + text).toBeLessThan(0.01);
});

test('rve-meta: with the predictor in units 1e6 times larger the coefficient table still shows the slope, not 0.000', async ({ page }) => {
  await page.goto('/rve-meta/index.html');
  await page.fill('#src', 'cluster,yi,vi,dose\n' + CC.map((r, i) => `St${1 + (i >> 1)},${r[1]},${(r[2] * r[2]).toFixed(6)},${r[3] * 1e6}`).join('\n'));
  await page.click('#btn-run');
  const row = page.locator('table tbody tr').filter({ hasText: /^\s*dose/ }).first();
  await expect(row).toBeVisible({ timeout: 15000 });
  const cells = await row.locator('td').allInnerTexts();
  expect(Math.abs(firstNumber(cells[0])), 'dose row reads: ' + cells.join(' | ')).toBeGreaterThan(0);
});
