// [B4] regression guards for two fixes already on main. Run in three browsers:
//   npx playwright test b4-regression -c b4.config.mjs
// (1) KNOWN_BUGS A7, nma-dose-response-app: the "PI 95%" column was target +/- 1.959964 * sqrt(residual var + tau2),
//     with no estimation term. Since 2e200dc5 (30 Nov 2026) the interval is withheld; the cell must not show
//     two numbers. (Engine-level guard: nma-dose-response-app/tests/limitations-F20.test.cjs.)
// (2) KNOWN_BUGS row B4, transportability: a Paule-Mandel tau^2 above 2^30, entered through the page's
//     textarea, is shown as metafor's PM value (tests/fixtures/b4-tau2-extreme-reference.json), not a ceiling.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-tau2-extreme-reference.json', import.meta.url), 'utf8'));
const BENIGN = /frame-ancestors' is ignored when delivered via/;
// The dose-response page is large (WASM engine, bootstrap on the sample) and a cold WebKit can take more than
// b4.config.mjs's 45 s (shared byte for byte by every [B4] PR) just to open a page; the file-level timeout
// also covers fixture set-up, which test.setTimeout does not.
test.describe.configure({ timeout: 180_000 });

// Fail-first hook: B4_DOSE_APP / B4_TRANSPORT_ENGINE name a local file served in place of the page's
// nma-dose-response-app/app.js / shared/transportability-v1.js (e.g. the pre-fix app.js from 2e200dc5^).
async function substitute(page, urlGlob, envName) {
  const file = process.env[envName];
  if (!file) return;
  const body = readFileSync(file, 'utf8');
  await page.route(urlGlob, (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body }));
}

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  return errors;
}

test('dose-response sample: the PI 95% column shows no interval (A7)', async ({ page }) => {
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    localStorage.setItem('nma-quickstart-dismissed', 'true');
    localStorage.setItem('nma_wizard_dismissed', 'true');
  });
  await substitute(page, '**/nma-dose-response-app/app.js*', 'B4_DOSE_APP');
  await page.goto('/nma-dose-response-app/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window._nmaState && window._nmaState.wasm && window._nmaState.rawData.length > 0, null, { timeout: 60_000 });
  await page.waitForFunction(() => document.querySelectorAll('#summaryBody tr').length > 0, null, { timeout: 30_000 });

  const table = await page.evaluate(() => {
    const tbl = document.getElementById('summaryBody').closest('table');
    const heads = [...tbl.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    const col = heads.indexOf('PI 95%');
    const rows = [...document.querySelectorAll('#summaryBody tr')].map((tr) => {
      const cells = [...tr.children].map((td) => td.textContent.trim());
      return { treatment: cells[0], pi: cells[col], target: cells[heads.indexOf('Target')], n: cells.length };
    });
    return { heads: heads.length, col, rows };
  });
  expect(table.col, 'the summary table has a PI 95% column').toBeGreaterThanOrEqual(0);
  expect(table.rows.length, 'the built-in sample gives per-treatment rows').toBeGreaterThan(1);
  for (const r of table.rows) {
    expect(r.n, `${r.treatment}: row has one cell per header`).toBe(table.heads);
    expect(r.pi, `${r.treatment}: PI 95% shows no interval`).toBe('-');
    expect(r.pi).not.toMatch(/\d.*\bto\b.*\d/);
  }
  // The per-treatment targets are still shown, so the withheld cell is not an empty table.
  expect(table.rows.some((r) => /\d/.test(r.target)), 'targets are still reported').toBe(true);
  expect(errors).toEqual([]);
});

test('transportability: tau^2 above 2^30 entered through the page equals metafor PM (KNOWN_BUGS B4)', async ({ page }) => {
  const errors = collectErrors(page);
  const d = ref.extreme;
  await substitute(page, '**/shared/transportability-v1.js*', 'B4_TRANSPORT_ENGINE');
  await page.goto('/transportability/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__almTransport && window.AlmTransport && window.AlmMaCore, null, { timeout: 60_000 });
  const csv = d.yi.map((y, i) => `S${i + 1}, ${y}, ${Math.sqrt(d.vi[i])}, ${d.x[i]}`).join('\n');
  await page.locator('#f-data').fill(csv);
  await page.locator('#f-target').fill('4.5');
  await page.locator('#btn-run').click();

  const shown = d.tau2_PM.toFixed(4);   // the page prints tau^2 with toFixed(4)
  expect(shown).toBe('5874704285.7143');
  await expect(page.locator('#result')).toContainText(shown, { timeout: 10_000 });
  await expect(page.locator('#result')).not.toContainText('1073741824');
  const r = await page.evaluate(() => {
    const t = window.__lastTransport;
    return t ? { ok: t.ok, tau2: t.tau2, k: t.k } : null;
  });
  expect(r, 'the page exposes its last result').not.toBeNull();
  expect(r.ok).toBe(true);
  expect(r.k).toBe(8);
  expect(r.tau2).toBeGreaterThan(ref.two_pow_30);
  expect(Math.abs(r.tau2 - d.tau2_PM) / d.tau2_PM, `tau2 ${r.tau2} vs metafor PM ${d.tau2_PM}`).toBeLessThanOrEqual(1e-9);
  expect(errors).toEqual([]);
});
