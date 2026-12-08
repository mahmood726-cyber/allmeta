// [B4] nma, KNOWN_BUGS A1. Run in three browsers: npx playwright test -c b4.config.mjs b4-nma-pairwise
// (1) netmeta pairwise() output pasted into the page gives netmeta's estimates, with a visible note;
// (2) a non-estimable I^2 interval is not shown as "0.0% to 0.0%".
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const fx = (p) => readFileSync(new URL('../fixtures/' + p, import.meta.url), 'utf8');
const ref = JSON.parse(fx('b4-nma-pairwise-reference.json'));
const pasted = fx('b4-nma-pairwise-input.csv');
const BENIGN = /frame-ancestors' is ignored when delivered via/;

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/nma/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__almNmaCompute === 'function', null, { timeout: 15000 });
  return errors;
}
async function paste(page, text) {
  await page.locator('#f-data').fill(text);
  await page.locator('#f-data').dispatchEvent('input');
  await page.locator('#f-data').dispatchEvent('change');
}

test('pasted netmeta pairwise() output: estimates match netmeta, with a visible direction note', async ({ page }) => {
  const errors = await open(page);
  await paste(page, pasted);
  await expect(page.locator('#warn-banner')).toContainText(/pairwise\(\)/, { timeout: 10000 });
  await expect(page.locator('#warn-banner')).toContainText(/treat1 minus treat2/);
  const R = ref.smoking;
  const got = await page.evaluate((text) => {
    const r = window.__almNmaCompute(text, 'A');
    return r.error ? { error: r.error } : { fe: r.fe.est, re: r.re.est };
  }, pasted);
  expect(got.error, 'no error').toBeUndefined();
  const iA = R.treatments.indexOf('A');
  for (const t of R.treatments) {
    if (t === 'A') continue;
    const i = R.treatments.indexOf(t);
    expect(Math.abs(got.fe[t].d - R.TE_common[i][iA]) / Math.max(1, Math.abs(R.TE_common[i][iA])), `${t} vs A (common)`).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(got.re[t].d - R.TE_random[i][iA]) / Math.max(1, Math.abs(R.TE_random[i][iA])), `${t} vs A (random)`).toBeLessThanOrEqual(1e-9);
  }
  expect(errors).toEqual([]);
});

test('page header input keeps the page convention, with no conversion note', async ({ page }) => {
  const errors = await open(page);
  await paste(page, 'study,treatment1,treatment2,estimate,se\ns1,A,B,0.5,0.1\ns2,B,C,0.2,0.1\ns3,A,C,0.6,0.1');
  await expect(page.locator('#warn-banner')).not.toContainText(/pairwise\(\)/);
  const d = await page.evaluate(() => window.__almNmaCompute(document.getElementById('f-data').value, 'A').fe.est.B.d);
  expect(d).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('non-estimable I² interval is reported as not estimable, never 0.0% to 0.0%', async ({ page }) => {
  const errors = await open(page);
  // Page convention: estimate is treatment2 minus treatment1, so netmeta's treat1/treat2 are swapped.
  const rows = ref.triangle.rows.map((r) => [r.studlab, r.treat2, r.treat1, r.TE, r.seTE].join(','));
  await paste(page, rows.join('\n'));
  const row = page.locator('table.het tr', { hasText: 'I² (95% CI)' }).first();
  await expect(row).toBeVisible({ timeout: 10000 });
  await expect(row).not.toContainText('0.0% to 0.0%');
  await expect(row).toContainText(/CI not estimable/);
  expect(errors).toEqual([]);
});
