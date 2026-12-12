// [B4] nma-inconsistency: the exported R script's Paule-Mandel tau2 must be unit-free.
// Run in three browsers: npx playwright test -c b4.config.mjs b4-nma-inconsistency-pm-rscript
// The page's "Download R script (self-verifying)" button wrote a script whose Paule-Mandel solver bracketed from
// upper <- max(1, var(te)) and ran uniroot with an absolute tolerance of ~1.8e-12 effect units squared, and whose
// self-check compared |app - R| / max(1, |R|) (an absolute test below 1). With effects and SEs multiplied by 1e-8
// (tau2 ~ 1.5e-18) its R tau2 was tolerance, and no check on tau2, estimates or SEs could fail.
// Here: PM at x1e-8, two-arm network and a network with a three-arm study, the downloaded file carries no absolute
// PM bracket or tolerance, refuses an unbracketable root by name, has a relative self-check, and embeds the page's
// tau2, whose tau2 / s^2 matches the R reference (tests/fixtures/b4-nma-inconsistency-pm-reference.json).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-nma-inconsistency-pm-reference.json', import.meta.url), 'utf8'));
const BENIGN = /frame-ancestors' is ignored when delivered via/;
test.describe.configure({ timeout: 120_000 });
const S = 1e-8;
const text = (net, s) => ref.networks[net].map(r => [r.A, r.B, r.te * s, r.se * s, r.study].join(',')).join('\n');

for (const net of ['two', 'multi']) {
  test(`${net} PM x1e-8: the downloaded R script is unit-free and embeds tau2 / s^2 = R reference`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
    await page.goto('/nma-inconsistency/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window._almLastInco === 'function' && window._almLastInco() && window.AlmIncoPlus, null, { timeout: 15000 });
    await page.locator('#f-model').selectOption('PM');
    await page.locator('#src').fill(text(net, S));
    await page.locator('#btn-run').click();
    await expect(page.locator('#ns-body tr').first()).toBeVisible();
    // The plus panel has refitted this analysis (not the previous one) and is idle.
    await page.waitForFunction(() => { const s = window.AlmIncoPlus.state(), r = window._almLastInco();
      return s && s.base && s.base.status === 'ok' && s.base.model === 'PM' && s.base.tau2 === r.tau2 && !s.busy; }, null, { timeout: 60000 });
    await page.evaluate(() => window.AlmIncoPlus.whenIdle());
    const [download] = await Promise.all([page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download R script (self-verifying)' }).click()]);
    expect(download.suggestedFilename()).toBe('nma-inconsistency-PM.R');
    const s = readFileSync(await download.path(), 'utf8');
    expect(s.length, 'script is not empty').toBeGreaterThan(1000);
    expect(s).toContain('model <- "PM"');
    // No absolute bracket floor or absolute uniroot tolerance on tau2.
    expect(s).not.toMatch(/max\(\s*1\s*,\s*var\(/);
    expect(s).not.toMatch(/uniroot\([^\n]*c\(\s*0\s*,\s*upper\s*\)[^\n]*tol\s*=\s*\.Machine\$double\.eps\^0\.75/);
    // An unbracketable root is refused by name.
    expect(s).toMatch(/stop\([^\n]*"Paule-Mandel tau2 could not be bracketed/);
    // The self-check is relative: no max(1, |R|) floor.
    const i = s.indexOf('check <- function('), ck = s.slice(i, s.indexOf('\n}\n', i));
    expect(i, 'check() present').toBeGreaterThan(0);
    expect(ck).not.toMatch(/max\(\s*1\s*,\s*abs\(r\)\s*\)/);
    // The embedded app tau2 is the unit-free root.
    const line = s.split('\n').find(l => l.startsWith('check("tau2", "rel", '));
    expect(line, 'tau2 check line').toBeTruthy();
    const tau2 = Number(line.split(', ')[2]);
    const R = ref.cases.find(c => c.network_name === net).tau2;
    const rel = Math.abs(tau2 / (S * S) - R) / R;
    expect(rel, `tau2 / s^2 = ${tau2 / (S * S)}, R x1 ${R}`).toBeLessThanOrEqual(1e-6);
    expect(errors).toEqual([]);
  });
}
