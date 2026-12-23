// Real R (WebR, base R only): the engine's e-value, confidence-sequence half-width and rho agree with integrate()/optimize(). ALM_WEBR=1 only.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test('base R integrate() and optimize() agree with the anytime-valid engine (set ALM_WEBR=1; slow)', async ({ page }) => {
  test.skip(!process.env.ALM_WEBR, 'needs WebR; run with ALM_WEBR=1');
  test.setTimeout(300000);
  await page.goto('/sequential-ma/index.html');
  const cases = await page.evaluate(() => {
    const A = window.AlmAnytime, V0 = 750, rho0 = A.rhoFor(V0, 0.05);
    return [[0.12, 750, rho0], [-0.3, 120, A.rhoFor(100, 0.05)], [0.05, 30, 7], [0.6, 400, 250]].map(([est, V, rho]) =>
      ({ est, V, rho, e: Math.exp(A.logE(est, V, rho, 0)), hw: A.halfWidth(V, rho, 0.05), rhoOpt: rho0, V0 }));
  });
  const lit = cases.map(c => `list(est=${c.est}, V=${c.V}, rho=${c.rho}, e=${c.e}, hw=${c.hw}, rhoOpt=${c.rhoOpt}, V0=${c.V0})`).join(', ');
  const script = fs.readFileSync(new URL('../../../benchmark/beyond-r/anytime-valid/r-check.R', import.meta.url), 'utf8').replace('CASES', `list(${lit})`);
  const r = await page.evaluate(async s => window.AlmWebR.runR({ script: s, packages: [] }), script);
  expect(r.ok, r.error).toBe(true);
  console.log(r.stdout);
  expect(r.stdout.trim().split(/\r?\n/).pop()).toBe('MATCH all');
});
