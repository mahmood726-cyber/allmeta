/**
 * Verifies bayesian-mcmc ACTS on its convergence diagnostics (P1):
 *  - single chain -> "needs >=2 chains" notice (Rhat uncomputable)
 *  - multi-chain -> "Not converged" banner appears IFF Rhat>1.01 or ESS<400
 *    (consistency with the displayed diagnostic cells; no convergence assumption).
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/bayesian-mcmc/index.html';
const BENIGN = /frame-ancestors' is ignored when delivered via (?:a <meta>|an HTML meta) element/;

async function run(page, chains, iter) {
  await page.fill('#chains', String(chains));
  await page.fill('#iter', String(iter));
  await page.click('#btn-run');
  await page.waitForFunction(() => /Done\./.test(document.getElementById('status')?.textContent || ''), { timeout: 30000 });
  return page.evaluate(() => {
    const status = document.getElementById('status').textContent.trim();
    const rows = Array.from(document.querySelectorAll('#body tr'));
    const cells = rows.map(r => Array.from(r.querySelectorAll('td')).map(td => td.textContent.trim()));
    // rows: μ, τ, predictive. Columns: param, mean, sd, CrI, Rhat, ESS
    const parse = (i) => ({ rhat: parseFloat(cells[i]?.[4]), ess: parseFloat(cells[i]?.[5]) });
    // Unrounded values from the page's results hook: the table shows R-hat to 3 digits and the
    // page seeds its chains from the clock, so a true 1.0104 prints as 1.010 and fails a '> 1.01' test on text.
    const L = window.__almLastMCMC && window.__almLastMCMC();
    return { status, mu: parse(0), tau: parse(1), raw: L ? { rhatMu: L.rhat_mu, rhatTau: L.rhat_tau, essMu: L.ess_mu, essTau: L.ess_tau } : null };
  });
}

test('bayesian-mcmc flags non-convergence consistently with diagnostics', async ({ page }) => {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGE: ' + e.message));

  await page.goto(URL, { waitUntil: 'load' });

  const single = await run(page, 1, 2000);
  console.log('  single-chain:', single.status);
  expect(single.status, 'single chain advises >=2 chains').toMatch(/2 chains/i);

  const multi = await run(page, 2, 10000);
  console.log('  2-chain 10k:', JSON.stringify(multi));
  expect(multi.raw, 'page exposes its unrounded diagnostics').not.toBeNull();
  const bad = (Number.isFinite(multi.raw.rhatMu) && multi.raw.rhatMu > 1.01) ||
              (Number.isFinite(multi.raw.rhatTau) && multi.raw.rhatTau > 1.01) ||
              multi.raw.essMu < 400 || multi.raw.essTau < 400;
  // The hook rounds ESS to an integer (the page decides on the unrounded value), so an ESS of 399.5 to 400.5 cannot tell
  // which side of 400 the page saw: the banner is then not asserted either way (CI failure 22 Dec: banner shown, hook said 400).
  const essAmbiguous = [multi.raw.essMu, multi.raw.essTau].some(e => e >= 399.5 && e <= 400.5);
  // The banner must appear exactly when the displayed diagnostics are bad.
  if (essAmbiguous) console.log('  ESS within rounding of 400: banner consistency not asserted');
  else if (bad) expect(multi.status, 'warns when Rhat>1.01 or ESS<400').toMatch(/Not converged/i);
  else expect(multi.status, 'no warning when converged').not.toMatch(/Not converged/i);

  expect(errors, 'no console/page errors').toEqual([]);
});
