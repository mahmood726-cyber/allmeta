// [B4] nma-dose-response-app: residual heterogeneity does not depend on the unit of the outcome.
// Run in three browsers: npx playwright test -c b4.config.mjs b4-dose-response-tau2-scale
// residualTau2() bisected REML / PM / EB to an ABSOLUTE width (hi - lo <= 1e-16 * max(1, hi)), so the same
// network with every effect and SE multiplied by 1e-6 gave tau2 / 1e-12 off by 5e-5 (x1e-8: by a factor ~50),
// which changes the random-effects weights and so every curve. Effects x c must give tau2 x c^2 and curves x c.
// Values R checks: tests/fixtures/b4-dose-response-tau2-scale-reference.{R,json} (node test b4_tau2_scale.test.cjs).
import { test, expect } from '@playwright/test';

test.describe.configure({ timeout: 120_000 });
const BENIGN = /frame-ancestors' is ignored when delivered via/;
const CSV = `study,treatment,dose,effect,se
S1,Placebo,0,0,0.10
S1,A,5,0.28,0.12
S1,D,5,0.15,0.12
S2,Placebo,0,0.02,0.11
S2,A,10,0.49,0.13
S3,Placebo,0,-0.03,0.10
S3,D,10,0.30,0.14
S3,A,40,1.30,0.15
S4,Placebo,0,0.01,0.09
S4,A,20,0.66,0.12
S4,D,20,0.41,0.13
S5,Placebo,0,0.04,0.10
S5,A,30,0.35,0.14
S5,D,40,0.52,0.12`;
const scaled = (c) => CSV.split('\n').map((l, i) => {
  if (!i) return l; const f = l.split(','); f[3] = String(Number(f[3]) * c); f[4] = String(Number(f[4]) * c); return f.join(',');
}).join('\n');

async function fit(page, csv, method) {
  return page.evaluate(({ csv, method }) => {
    const set = (id, prop, v) => { const e = document.getElementById(id); e[prop] = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
    set('csvInput', 'value', csv);
    set('modelSelect', 'value', 'log_linear');
    set('baselineToggle', 'checked', true);
    set('randomEffectsToggle', 'checked', true);
    set('tau2Method', 'value', method);
    set('multiArmToggle', 'checked', false);
    document.getElementById('parseCsv').click();
    const s = window._nmaState;
    return { tau2: { ...s.tau2ByTreatment }, global: s.globalTau2, method: s.tau2Method || null,
      curve: Object.fromEntries(Object.entries(s.fits).map(([t, f]) => [t, { e0: f.e0, slope: f.slope }])) };
  }, { csv, method });
}

for (const method of ['reml', 'pm']) {
  test(`log-linear network, ${method}: effects x1e-6 and x1e-8 give tau2 x c^2 and curves x c`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
    await page.goto('/nma-dose-response-app/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => window._nmaState && window._nmaState.wasm, null, { timeout: 30000 });
    const one = await fit(page, CSV, method);
    expect(one.tau2.A, 'unscaled tau2 of A').toBeGreaterThan(0);
    for (const c of [1e-6, 1e-8]) {
      const far = await fit(page, scaled(c), method);
      for (const t of Object.keys(one.tau2)) {
        if (one.tau2[t] === 0) { expect(far.tau2[t], `${t} x${c}`).toBe(0); continue; }
        const rel = Math.abs(far.tau2[t] / (c * c) - one.tau2[t]) / one.tau2[t];
        expect(rel, `${t} x${c}: tau2 / c^2 = ${far.tau2[t] / (c * c)} vs ${one.tau2[t]}`).toBeLessThanOrEqual(1e-9);
      }
      for (const t of ['A', 'D']) for (const k of ['e0', 'slope']) {
        const a = one.curve[t][k], b = far.curve[t][k] / c;
        expect(Math.abs(b - a), `${t}.${k} x${c}: ${b} vs ${a}`).toBeLessThanOrEqual(1e-9 * Math.max(Math.abs(a), 1e-3));
      }
    }
    expect(errors).toEqual([]);
  });
}
