// [B4] nma-dose-response-app: the Emax ED50 does not depend on the dose unit.
// Run in three browsers: npx playwright test -c b4.config.mjs b4-dose-response-emax-ed50
// fitEmax() reported ed50: Math.max(0.0001, optimum), an absolute floor in dose units, so the same network with
// doses written x1e-6 gave ED50 = 1e-4 (100 in the original unit) beside the Emax of the true optimum (ED50 30.19).
// R reference: tests/fixtures/b4-dose-response-emax-ed50-reference.{R,json} (nls port; ED50 / unit 30.1946).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-dose-response-emax-ed50-reference.json', import.meta.url), 'utf8'));
test.describe.configure({ timeout: 120_000 });
const BENIGN = /frame-ancestors' is ignored when delivered via/;
// one study per dose of treatment A against placebo; the network fit's A curve is the weighted Emax fit
const csv = (s) => ['study,treatment,dose,effect,se'].concat(ref.dose.flatMap((d, i) => [
  `S${i + 1},Placebo,0,0,0.1`, `S${i + 1},A,${d * s},${ref.effect[i]},${(1 / Math.sqrt(ref.weight[i])).toPrecision(17)}`])).join('\n');

async function fit(page, text) {
  return page.evaluate((text) => {
    const set = (id, prop, v) => { const e = document.getElementById(id); e[prop] = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
    set('csvInput', 'value', text);
    set('modelSelect', 'value', 'emax');
    set('baselineToggle', 'checked', false);
    set('randomEffectsToggle', 'checked', false);
    set('multiArmToggle', 'checked', false);
    document.getElementById('parseCsv').click();
    const f = window._nmaState.fits.A;
    return f ? { emax: f.emax, ed50: f.ed50 } : null;
  }, text);
}

test('Emax network: doses x1e-6 and x1e-7 give ED50 x unit and the same Emax as x1', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/nma-dose-response-app/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window._nmaState && window._nmaState.wasm, null, { timeout: 30000 });
  const one = await fit(page, csv(1));
  expect(one, 'A fitted at x1').not.toBeNull();
  for (const s of [1e-6, 1e-7]) {
    const far = await fit(page, csv(s));
    expect(far, `A fitted at x${s}`).not.toBeNull();
    expect(Math.abs(far.ed50 / s - one.ed50) / one.ed50, `x${s}: ED50 / unit ${far.ed50 / s} vs ${one.ed50}`).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(far.emax - one.emax) / Math.abs(one.emax), `x${s}: Emax ${far.emax} vs ${one.emax}`).toBeLessThanOrEqual(1e-6);
  }
  expect(errors).toEqual([]);
});
