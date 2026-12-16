// [B4] nma-dose-response-app: the default "Auto" fit (and random effects) must report the least-squares fit,
// not the state after a fixed number of backfitting sweeps.
// Run in three browsers: npx playwright test -c b4.config.mjs b4-dose-response-auto-joint
// fitNetwork() alternated study offsets and curves for 3 sweeps and replaced the result by the exact joint
// solution only for an explicitly chosen Log-linear / Fractional polynomial fixed-effect model. On the built-in
// sample Auto selects the same FP(-2) / FP(1) structure but showed target effects at dose 10 of
// 0.484 / 0.413 / 0.439 and Q 0.376. Weighted least squares in R gives 0.419 / 0.366 / 0.394 and Q 0.256:
//   X = study indicators + (dose + shift) per drug + Placebo indicator, lm.wfit(X, effect, 1 / se^2)
//   (R 4.6.0; shifts 2.5 / 5 / 7.5 = half the drug's lowest positive dose; script in the PR description).
// Random effects with an estimated tau2 of 0 must give the fixed-effect least-squares fit (log-linear slopes
// 0.224959 / 0.219162 / 0.234546 from the same lm.wfit with log(dose + shift)).
import { test, expect } from '@playwright/test';

test.describe.configure({ timeout: 120_000 });
const BENIGN = /frame-ancestors' is ignored when delivered via/;
const DRUGS = ['DrugA', 'DrugB', 'DrugC'];
const FP_TARGET10 = { DrugA: 0.419309, DrugB: 0.366268, DrugC: 0.394315 };
const FP_Q = 0.2562823;
const LOGLIN_SLOPE = { DrugA: 0.2249593, DrugB: 0.2191617, DrugC: 0.2345462 };
const fmt = (v) => Math.abs(v) >= 1000 ? v.toFixed(1) : Math.abs(v) >= 10 ? v.toFixed(2) : v.toFixed(3);
const COL = { detail: 2, slope: 5, target: 20 };

async function open(page, errors) {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('nma_wizard_completed', 'true');
      localStorage.setItem('nma_tutorial_completed', 'true');
      localStorage.setItem('nma-quickstart-dismissed', 'true');
    } catch (_) { /* ignore */ }
  });
  await page.goto('/nma-dose-response-app/index.html');
  await expect(page.locator('#status')).toHaveText('Sample loaded.', { timeout: 60_000 });
  await expect(page.locator('#summaryBody tr')).toHaveCount(4);
}
const tab = (page, name) => page.locator(`.main-nav-tab[data-main-tab="${name}"]`).click();
const cells = (page, t) => page.locator('#summaryBody tr')
  .filter({ has: page.locator('td:first-child', { hasText: new RegExp('^' + t + '$') }) }).locator('td');

test('Auto (the default) reports the weighted least-squares fit of the structure it selects', async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await tab(page, 'model');
  await expect(page.locator('#modelSelect')).toHaveValue('auto');
  await tab(page, 'advanced');
  for (const t of DRUGS) {
    await expect(cells(page, t).nth(COL.detail)).toHaveText('FP(1)');
    await expect(cells(page, t).nth(COL.target)).toHaveText(fmt(FP_TARGET10[t]));
  }
  await expect(page.locator('#diagQ')).toHaveText(fmt(FP_Q));
  expect(errors).toEqual([]);
});

test('Auto and the explicitly chosen Fractional polynomial give the same numbers', async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await tab(page, 'advanced');
  const auto = await Promise.all(DRUGS.map(t => cells(page, t).nth(COL.target).textContent()));
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('fp');
  await tab(page, 'advanced');
  for (const [i, t] of DRUGS.entries()) await expect(cells(page, t).nth(COL.target)).toHaveText(auto[i]);
  expect(errors).toEqual([]);
});

test('random effects with an estimated tau2 of 0 give the fixed-effect least-squares slopes', async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await tab(page, 'model');
  await page.locator('#modelSelect').selectOption('log_linear');
  await page.locator('#randomEffectsToggle').check();
  await tab(page, 'advanced');
  await expect(page.locator('#diagTau2')).toHaveText('0.000');
  for (const t of DRUGS) await expect(cells(page, t).nth(COL.slope)).toHaveText(fmt(LOGLIN_SLOPE[t]));
  expect(errors).toEqual([]);
});

// "Export charts PNG" started four downloads in one task; WebKit delivered only the last (bias.png).
test('Export charts PNG delivers all four images in every browser', async ({ page }) => {
  const errors = [];
  await open(page, errors);
  await tab(page, 'advanced');
  const names = [];
  page.on('download', d => names.push(d.suggestedFilename()));
  await page.locator('#exportCharts').click();
  await expect.poll(() => names.filter(n => n.endsWith('.png')).sort(), { timeout: 15_000 })
    .toEqual(['bias.png', 'dose-response.png', 'network.png', 'ranking.png']);
  expect(errors).toEqual([]);
});
