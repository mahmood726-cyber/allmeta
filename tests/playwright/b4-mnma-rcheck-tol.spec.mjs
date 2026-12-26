// [B4] multiplicative-nma: the R script behind "Download R script" / "Verify in R" is unit-free.
// Run in three browsers: npx playwright test -c b4.config.mjs b4-mnma-rcheck-tol
// The script compared page and R with absolute tolerances (1e-9 for effects, 1e-6 for tau^2) and solved
// Paule-Mandel tau^2 with uniroot(c(0, max(0.01, ...)), tol = 1e-14), so with effects in small units no wrong
// page value could fail, and netmeta was fitted in the data's raw units (singular at x1e-8).
// In the browser: the script the page builds for the same network at x1 and x1e-8 fits netmeta on the data
// divided by its own unit, checks effects, SEs and CI bounds relative to the effect unit (k = 1) and tau^2
// relative to its square (k = 2), solves tau^2 on log(tau^2), and keeps every displayed row.
// That R then reports MATCH at x1e-8, x1 and x1e8, and catches a 1e-3 relative error, is tested in R by
// hub/shared/tests/unit/b4-mnma-rcheck-tol.test.mjs (RSCRIPT=<path to Rscript>).
import { test, expect } from '@playwright/test';

const BENIGN = /frame-ancestors' is ignored when delivered via/;
const ROWS = [['A', 'B', 0.50, 0.20], ['A', 'C', 0.80, 0.25], ['B', 'C', 0.40, 0.30], ['A', 'B', 0.65, 0.28],
  ['A', 'C', 0.70, 0.22], ['A', 'B', 0.10, 0.15], ['B', 'C', -0.2, 0.20]];
const data = (s) => ROWS.map(([a, b, y, se]) => [a, b, String(y * s), String(se * s)].join(', ')).join('\n');

async function scriptFor(page, s) {
  return page.evaluate((d) => {
    document.getElementById('data').value = d;
    document.getElementById('btn-run').click();
    const st = window.AlmRCheck._state();
    return { rows: st ? st.rows.length : 0, tau2: st ? st.page.additive.tau2 : null,
      script: window.AlmRCheck.script(), disabled: document.getElementById('btn-rscript').disabled };
  }, data(s));
}

test('the R script for x1 and x1e-8 is unit-free and checks every row relatively', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/multiplicative-nma/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmRCheck && window.AlmMultiplicativeNMA);
  const one = await scriptFor(page, 1);
  expect(one.rows, 'x1 contrasts fitted').toBe(7);
  expect(one.tau2, 'x1 network is heterogeneous').toBeGreaterThan(0);
  for (const s of [1, 1e-8]) {
    const r = await scriptFor(page, s);
    expect(r.rows, `x${s}: contrasts fitted`).toBe(7);
    expect(r.disabled, `x${s}: Download R script enabled`).toBe(false);
    expect(Math.abs(r.tau2 / (s * s) - one.tau2) / one.tau2, `x${s}: page tau2 / s^2`).toBeLessThanOrEqual(1e-9);
    const t = r.script;
    expect(t, `x${s}: absolute uniroot tolerance`).not.toMatch(/tol\s*=\s*1e-14/);
    expect(t, `x${s}: bracket floor in effect units squared`).not.toMatch(/max\(0\.01/);
    expect(t, `x${s}: data unit`).toContain('.u <- local({ m <- max(d$sei); 2^round(log2(m) + 0.5 * log2(mean((d$sei / m)^2))) })');
    expect(t, `x${s}: netmeta on the data in its own unit`).toContain('netmeta(TE = dn$yi, seTE = dn$sei');
    expect(t, `x${s}: tau^2 solved on log scale`).toContain('fpm <- function(lt) Qat(exp(lt)) - dfpm');
    expect(t, `x${s}: uniroot on the checked log end points`).toContain('uniroot(fpm, c(llo, lhi), tol = 1e-13');
    for (const tr of ['B', 'C']) for (const q of [`${tr} vs A estimate`, `${tr} SE (fixed)`, `${tr} SE (mult.)`, `${tr} CI lower`, `${tr} CI upper`])
      expect(t, `x${s}: ${q} checked relative to the effect unit`).toMatch(new RegExp(`chk\\("${q.replace(/[().^]/g, '\\$&')}", [^,]+, \\w+, 1e-9, 1\\)`));
    expect(t, `x${s}: tau^2 checked relative to its square unit`).toMatch(/chk\("additive PM tau\^2", [^,]+, tau2, 1e-6, 2\)/);
  }
  expect(errors).toEqual([]);
});
