// [B4] nma, KNOWN_BUGS B9. Run in three browsers: npx playwright test b4-nma-extraction -c b4.config.mjs
// Extract writes arm-level data to the extraction bus (ma-comparisons-v1); the user opens nma/ and clicks
// "Load from extraction" (or opens the page with the bus already filled). The analysis must use exactly the bus
// contrasts: (a) small effects and SEs are not rounded; (b) no study is dropped, merged or refused because its ID
// contains a comma, tab, quote or leading #. Compared with netmeta (tests/fixtures/b4-nma-extraction-reference.R).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-nma-extraction-reference.json', import.meta.url), 'utf8'));
const BENIGN = /frame-ancestors' is ignored when delivered via/;
// Same tolerances as hub/shared/tests/unit/b4-nma-extraction.test.mjs (see the note there on netmeta at SE ~1e-4).
const TOL = { precision: 1e-7, separators: 1e-9, silent: 1e-9 };
const envelope = (sc) => ({ _schema: 'ma-comparisons-v1', _savedAt: '2026-12-04T00:00:00Z', effectMeasure: sc.effectMeasure, studies: sc.studies });

function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on('dialog', (d) => { errors.push('DIALOG: ' + d.message()); d.dismiss(); });
  return errors;
}
async function ready(page) {
  await page.waitForFunction(() => typeof window.__almNmaCompute === 'function' && !!window.MaComparisons, null, { timeout: 15000 });
}
const stat = (page, label) => page.locator('.stat', { has: page.locator('.k', { hasText: new RegExp('^' + label + '$') }) }).locator('.v');

async function checkImported(page, name) {
  const R = ref[name];
  await expect(page.locator('#bus-import-error')).toBeHidden();
  await expect(stat(page, 'Studies'), 'studies shown').toHaveText(String(R.k), { timeout: 10000 });
  await expect(stat(page, 'Contrasts'), 'contrasts shown').toHaveText(String(R.m));
  const got = await page.evaluate(() => {
    const r = window.__almNmaCompute(document.getElementById('f-data').value, 'A');
    return r.error ? { error: r.error } : { fe: r.fe.est, re: r.re.est, k: r.analysis.k, tau2: r.analysis.tau2 };
  });
  expect(got.error, 'analysis of the imported text runs').toBeUndefined();
  expect(got.k, 'studies in the analysis').toBe(R.k);
  const iA = R.treatments.indexOf('A');
  for (const t of R.treatments) {
    if (t === 'A') continue;
    const i = R.treatments.indexOf(t);
    for (const [model, key, f] of [['fe', 'TE_common', 'd'], ['fe', 'seTE_common', 'se'], ['re', 'TE_random', 'd'], ['re', 'seTE_random', 'se']]) {
      const page_ = got[model][t][f], net = R[key][i][iA];
      expect(Math.abs(page_ - net) / Math.abs(net), `${key} ${t} vs A: page ${page_}, netmeta ${net}`).toBeLessThanOrEqual(TOL[name]);
    }
  }
}

for (const name of ['precision', 'separators', 'silent']) {
  test(`"Load from extraction" (${name}): analysis equals netmeta on the bus data`, async ({ page }) => {
    const errors = watch(page);
    await page.goto('/nma/index.html', { waitUntil: 'load' });
    await ready(page);
    const written = await page.evaluate((env) => window.MaComparisons.write(env), envelope(ref[name]));
    expect(written, 'Extract writes the bus').toBe(true);
    await page.locator('#btn-bus').click();
    await checkImported(page, name);
    expect(errors).toEqual([]);
  });
}

test('opening nma/ with the bus already filled imports every study (silent-loss IDs)', async ({ page }) => {
  const errors = watch(page);
  await page.addInitScript((raw) => { try { localStorage.setItem('ma-comparisons-v1', raw); } catch (_) {} },
    JSON.stringify(envelope(ref.silent)));
  await page.goto('/nma/index.html', { waitUntil: 'load' });
  await ready(page);
  await expect(page.locator('#f-title')).toHaveValue(/NMA from extraction/);
  await checkImported(page, 'silent');
  expect(errors).toEqual([]);
});
