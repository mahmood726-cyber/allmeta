// [B4] nma-dose-response-app: the Hill (sigmoid Emax) fit does not depend on the dose unit.
// Run in three browsers: npx playwright test -c b4.config.mjs b4-dose-response-hill-scale
// fitHill() had absolute dose constants (ED50 search start floor 0.001, random-walk floor 1e-4, Nelder-Mead step
// 0.1 * (|log ED50| + 1)), so the same network with doses x1e-5 / x1e-8 stopped at a worse fit than x1.
// R reference: tests/fixtures/b4-dose-response-hill-scale-reference.{R,json}.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-dose-response-hill-scale-reference.json', import.meta.url), 'utf8'));
test.describe.configure({ timeout: 180_000 });
const BENIGN = /frame-ancestors' is ignored when delivered via/;
// one study per dose of treatment A against placebo; the network fit's A curve is the weighted Hill fit
const csv = (set, s) => ['study,treatment,dose,effect,se'].concat(set.dose.flatMap((d, i) => [
  `S${i + 1},Placebo,0,0,0.1`, `S${i + 1},A,${d * s},${set.effect[i]},${(1 / Math.sqrt(set.weight[i])).toPrecision(17)}`])).join('\n');

async function fit(page, text, fb) {
  return page.evaluate(([text, fb]) => {
    const set = (id, prop, v) => { const e = document.getElementById(id); e[prop] = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
    set('csvInput', 'value', text);
    set('modelSelect', 'value', 'hill');
    set('baselineToggle', 'checked', fb);
    set('randomEffectsToggle', 'checked', false);
    set('multiArmToggle', 'checked', false);
    document.getElementById('parseCsv').click();
    const f = window._nmaState.fits.A;
    return f ? { sse: f.sse, ed50: f.ed50, hill: f.hill, emax: f.emax } : null;
  }, [text, fb]);
}

test('Hill network: doses x1e-5 and x1e-8 give the same SSE and ED50 x unit as x1', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/nma-dose-response-app/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window._nmaState && window._nmaState.wasm, null, { timeout: 30000 });
  for (const name of ['sigm', 'plateau']) for (const fb of [false, true]) {
    const one = await fit(page, csv(ref.sets[name], 1), fb);
    expect(one, `${name} fb=${fb}: A fitted at x1`).not.toBeNull();
    for (const s of [1e-5, 1e-8]) {
      const far = await fit(page, csv(ref.sets[name], s), fb);
      expect(far, `${name} fb=${fb}: A fitted at x${s}`).not.toBeNull();
      // 1e-6: the network fit's own convergence noise between units is ~1e-9 (SSE) / ~1e-5 (ED50); the unit bug was
      // +120% on 'plateau'. ED50 is compared only on 'sigm': 'plateau' has a step-function optimum (ED50 not identified).
      expect(Math.abs(far.sse - one.sse) / one.sse, `${name} fb=${fb} x${s}: SSE ${far.sse} vs ${one.sse}`).toBeLessThanOrEqual(1e-6);
      if (name === 'sigm') expect(Math.abs(far.ed50 / s - one.ed50) / one.ed50, `${name} fb=${fb} x${s}: ED50 / unit ${far.ed50 / s} vs ${one.ed50}`).toBeLessThanOrEqual(1e-4);
    }
  }
  expect(errors).toEqual([]);
});
