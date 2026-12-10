// [B4] transported-nma: unit-free entropy-balancing convergence. Run in three browsers: npx playwright test -c b4.config.mjs b4-transported-nma-balance
// AlmTransportedNMA.weights() stopped Newton at an ABSOLUTE gradient of 1e-10 covariate units, so the same trials with the
// covariate and target multiplied by 1e-8 were "converged" with the weighted mean 4e-3 % off the target (ESS 3.59210 instead
// of 3.59051, a different transported NMA), and multiplied by 1e8 were refused ("Entropy balancing did not converge").
// (1) At covariate x1e-8 and x1e8 the page shows the x1 ranking table, and its ESS and weights match the R reference
//     (tests/fixtures/b4-transported-nma-pm-reference.R) to 1e-9 relative.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-transported-nma-pm-reference.json', import.meta.url), 'utf8'));
const BENIGN = /frame-ancestors' is ignored when delivered via/;
test.describe.configure({ timeout: 120_000 });
const contrasts = ref.rows.map(r => [r.study, r.trtA, r.trtB, r.yi, r.sei].join(', ')).join('\n');
const covariates = c => ['study, age'].concat(ref.rows.map(r => r.study + ', ' + r.age * c)).join('\n');

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/transported-nma/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmTransportedNMA && window.__almTransportedNMA, null, { timeout: 15000 });
  return errors;
}
async function analyse(page, c) {
  await page.locator('#f-contrasts').fill(contrasts);
  await page.locator('#f-cov').fill(covariates(c));
  await page.locator('#f-target').fill('age=' + ref.target.age * c);
  await page.locator('#btn-run').click();
  const result = (await page.locator('#result').textContent()).replace(/\s+/g, ' ').trim();
  const t = await page.evaluate(() => window.__lastTNMA && { ess: window.__lastTNMA.transport.ess, w: Array.from(window.__lastTNMA.transport.weights), achieved: window.__lastTNMA.transport.achieved.age });
  const rows = t ? await page.locator('#ranks tbody tr').evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim()))) : null;
  return { result, t, rows };
}
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

test('covariate x1e-8 and x1e8 give the x1 transport, which matches the R reference', async ({ page }) => {
  const errors = await open(page);
  const one = await analyse(page, 1);
  expect(one.t, one.result).not.toBeNull();
  for (const c of [1e-8, 1e8]) {
    const far = await analyse(page, c);
    expect(far.t, `covariate x${c} refused: ${far.result}`).not.toBeNull();
    expect(far.rows, `covariate x${c} ranking table`).toEqual(one.rows);
    expect(rel(far.t.ess, ref.ess), `covariate x${c} ESS ${far.t.ess}, R ${ref.ess}`).toBeLessThanOrEqual(1e-9);
    expect(rel(far.t.achieved / c, ref.target.age), `covariate x${c} achieved / c = ${far.t.achieved / c}`).toBeLessThanOrEqual(1e-9);
    far.t.w.forEach((w, i) => expect(rel(w, ref.weights[i]), `covariate x${c} weight ${i + 1}: ${w}, R ${ref.weights[i]}`).toBeLessThanOrEqual(1e-9));
  }
  expect(errors).toEqual([]);
});
