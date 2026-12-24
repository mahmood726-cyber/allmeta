// multi-outcome-ma: an SE typed beside a MISSING effect must not change what the page shows
// (metaSEM 2.0 register class M1, rows 7 and 8: the sampling variance of a missing effect
// still entering a reported quantity).
//
// The fit itself ignores such an SE. The page then decides whether to show the
// between-study correlation: it hides it when a between-study SD is below 0.001 x the
// outcome's median SE. That median was taken over every row with an SE, including rows whose
// effect is NA - so seven rows "NA, 50" raise the median SE of outcome 1 to 50 and the page
// reports "not identified (tau = 0)" and exports rho_between = null for a fit whose tau_1 is
// 0.038.
//
// Reference (independent dense REML, unstructured between-study covariance, within-study
// correlation 0.5, studies contribute the outcomes they report): tau_1 = 0.0382,
// tau_2 = 0.0969, rho_between = -1 (boundary). The numbers must be the same whether the
// seven rows give NA, 0.2 or 50 as the SE of the missing effect.
import { test, expect } from '@playwright/test';

// label, y1, se1, y2, se2
const H = [['a', 0.30, 0.2, -0.20, 0.22], ['b', 0.33, 0.22, -0.21, 0.2], ['c', 0.29, 0.17, -0.5, 0.24], ['d', 0.30, 0.24, 0.2, 0.22], ['e', 0.305, 0.2, -0.6, 0.22], ['f', 0.31, 0.21, 0.1, 0.2]];
const extra = (se) => ['g', 'h', 'i', 'j', 'k', 'l', 'm'].map((l, i) => [l, 'NA', se, [0.0, -0.3, -0.1, -0.2, -0.15, -0.25, -0.22][i], 0.2]);
const text = (se) => H.concat(extra(se)).map((r) => r.join(', ')).join('\n');

test('multi-outcome-ma: rho_between shown and exported does not depend on an SE beside a missing effect', async ({ page }) => {
  await page.goto('/multi-outcome-ma/index.html');
  await page.waitForFunction(() => window.AlmMultiOutcome && window.__almLastMultiOutcome);
  const run = (src) => page.evaluate((src) => {
    document.getElementById('src').value = src; document.getElementById('f-rho-within').value = '0.5';
    document.getElementById('btn-run').click();
    const b = window.__almLastMultiOutcome().bivariate;
    return { tau: b.tau, rho: b.rho_between, note: b.rho_between_note || null, card: document.getElementById('bivariate-summary').innerText.replace(/\s+/g, ' ') };
  }, src);
  const ref = await run(text('NA'));
  expect(Math.abs(ref.tau[0] - 0.0382)).toBeLessThan(5e-4);
  expect(Math.abs(ref.tau[1] - 0.0969)).toBeLessThan(5e-4);
  expect(ref.rho).toBeCloseTo(-1, 6);
  expect(ref.card).not.toContain('not identified');
  for (const se of [0.2, 50, 1000]) {
    const o = await run(text(se));
    expect(o.tau, `tau with SE ${se}`).toEqual(ref.tau);
    expect(o.card, `summary cards with SE ${se}`).toBe(ref.card);
    expect(o.rho, `exported rho_between with SE ${se}`).toBe(ref.rho);
    expect(o.note, `export note with SE ${se}`).toBeNull();
  }
});
