/**
 * Guards the parity dashboard (/parity) and its generated ledger.
 * (1) The committed parity/parity-ledger.js must be in sync with the actual spec files
 *     (regenerate the counts in-process and compare) — the dashboard cannot drift ahead
 *     of the evidence, which is the whole point of the "provability" claim.
 * (2) The dashboard renders the headline counts and one row per spec, no console errors.
 */
import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

const URL = ALM_BASE_URL + '/parity/index.html';
// favicon.ico 404 / "Failed to load resource" is fetched only by a full browser
// (not the CI headless shell) and is unrelated to the dashboard.
const BENIGN = /frame-ancestors|ERR_CONNECTION|favicon|Failed to load resource/;
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const testsDir = join(repoRoot, 'hub', 'shared', 'tests');

function liveCounts() {
  // Playwright parity specs (in this dir).
  const specFiles = readdirSync(testsDir).filter(f => /parity/i.test(f) && f.endsWith('.spec.mjs') && f !== 'parity-ledger.spec.mjs');
  let asserts = 0;
  for (const f of specFiles) {
    const src = readFileSync(join(testsDir, f), 'utf8');
    asserts += (src.match(/toBeCloseTo\([^,]+,\s*\d+\s*\)/g) || []).length;
  }
  // Per-app Python R-parity tests (<app>/tests/test_against_<pkg>.py at repo root).
  const pyFiles = [];
  for (const d of readdirSync(repoRoot, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name === 'node_modules' || d.name.startsWith('.')) continue;
    let entries;
    try { entries = readdirSync(join(repoRoot, d.name, 'tests')); } catch (_) { continue; }
    for (const fn of entries) {
      if (/^test_against_[a-z0-9]+\.py$/i.test(fn)) pyFiles.push(d.name + '/tests/' + fn);
    }
  }
  return { specCount: specFiles.length, assertionCount: asserts, pyCount: pyFiles.length };
}

test('committed ledger is in sync with the spec files', async () => {
  const ledgerSrc = readFileSync(join(repoRoot, 'parity', 'parity-ledger.js'), 'utf8');
  const json = JSON.parse(ledgerSrc.replace(/^[\s\S]*?window\.ALM_PARITY_LEDGER\s*=\s*/, '').replace(/;\s*$/, ''));
  const live = liveCounts();
  expect(json.specCount, 'specCount drift — re-run scripts/build-parity-ledger.mjs').toBe(live.specCount);
  expect(json.pyCount, 'pyCount drift — re-run scripts/build-parity-ledger.mjs').toBe(live.pyCount);
  expect(json.assertionCount, 'assertionCount drift — re-run scripts/build-parity-ledger.mjs').toBe(live.assertionCount);
  expect(json.rows, 'rows = specs + python tests').toHaveLength(live.specCount + live.pyCount);
  // every listed test actually exists: spec rows in testsDir, py rows at repo root.
  const present = new Set(readdirSync(testsDir));
  for (const r of json.rows) {
    if (r.kind === 'py') {
      expect(existsSync(join(repoRoot, r.spec)), `${r.spec} missing`).toBe(true);
    } else {
      expect(present.has(r.spec), `${r.spec} missing`).toBe(true);
    }
  }
});

test('unit R-validation suites are read by the ledger, and no page with one is listed as uncovered', async () => {
  const ledgerSrc = readFileSync(join(repoRoot, 'parity', 'parity-ledger.js'), 'utf8');
  const json = JSON.parse(ledgerSrc.replace(/^[\s\S]*?window\.ALM_PARITY_LEDGER\s*=\s*/, '').replace(/;\s*$/, ''));
  const unitDir = join(testsDir, 'unit');
  const liveStems = new Set(readdirSync(unitDir).filter(f => /-r-validation\.test\.mjs$/.test(f)).map(f => f.replace(/-r-validation\.test\.mjs$/, '')));
  expect(json.unitRows.map(r => r.stem).sort(), 'unitRows drift — re-run scripts/build-parity-ledger.mjs').toEqual([...liveStems].sort());
  for (const r of json.unitRows) expect(existsSync(join(testsDir, r.spec)), `${r.spec} missing`).toBe(true);
  expect(json.unitCount).toBe(json.unitRows.filter(r => r.covered).length);
  const coveredStems = new Set(json.unitRows.filter(r => r.covered).map(r => r.stem));
  for (const u of json.uncovered) expect(coveredStems.has(u.app), `${u.app} has a unit R-validation suite but is listed as uncovered`).toBe(false);
});

test('parity dashboard renders headline cards + one row per parity test', async ({ page }) => {
  const errs = [];
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errs.push(m.text()); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.ALM_PARITY_LEDGER && document.querySelectorAll('#rows tr').length > 0, { timeout: 10000 });
  // The table renders every row — Playwright specs + Python R-parity tests.
  const n = await page.evaluate(() => window.ALM_PARITY_LEDGER.parityTestCount || window.ALM_PARITY_LEDGER.specCount);
  expect(await page.locator('#rows tr').count()).toBe(n);
  expect(await page.locator('#cards .card').count()).toBe(5);
  // filtering narrows the table
  await page.fill('#q', 'metafor');
  const filtered = await page.locator('#rows tr').count();
  expect(filtered).toBeGreaterThan(0);
  expect(filtered).toBeLessThanOrEqual(n);
  expect(errs, 'no console errors').toEqual([]);
});
