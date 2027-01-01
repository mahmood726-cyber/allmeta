// The exported R script must reach the same optimum as the page. lme4's default inner (PIRLS) tolerance
// tolPwrss = 1e-7 makes glmer stop at a slightly lower Laplace log-likelihood (-122.79243 vs -122.79198 on AUDIT-C),
// which moves the summary sensitivity lower limit from 83.29% to 83.35%.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const RSCRIPT = process.env.RSCRIPT || 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe';

test('exported R script tightens the inner tolerance so glmer reaches the page optimum', async ({ page }) => {
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  const fit = await page.evaluate(() => window.__almDtaGlmm.fit);
  const script = await page.evaluate(() => window.__almDtaGlmmExports.rScript());
  expect(script).toMatch(/glmerControl\([^)]*tolPwrss\s*=\s*1e-10/);
  expect(script).not.toContain('glmer stops a little before the optimum that the page reaches');
});

test('running the exported script in R reproduces the page logit sensitivity and log-likelihood', async ({ page }) => {
  test.skip(!existsSync(RSCRIPT), 'Rscript not available');
  test.setTimeout(120000);
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  const fit = await page.evaluate(() => window.__almDtaGlmm.fit);
  const script = await page.evaluate(() => window.__almDtaGlmmExports.rScript());
  const dir = mkdtempSync(join(tmpdir(), 'dtaglmm-'));
  const file = join(dir, 'export.R');
  writeFileSync(file, script + '\ncat("\\nRESULT", format(fixef(fit)[1], digits = 12), format(as.numeric(logLik(fit)), digits = 12), plogis(confint(fit, parm = "beta_", method = "Wald")[1, 1]), "\\n")\n');
  const r = spawnSync(RSCRIPT, ['--vanilla', file], { encoding: 'utf8', timeout: 90000 });
  expect(r.status, r.stderr).toBe(0);
  const [, sens, ll, lower] = r.stdout.match(/RESULT (\S+) (\S+) (\S+)/);
  expect(Math.abs(Number(sens) - fit.logitSens.estimate)).toBeLessThan(5e-6);
  expect(Math.abs(Number(ll) - fit.logLik)).toBeLessThan(1e-6);
  expect(Math.abs(Number(lower) - 0.8328672)).toBeLessThan(5e-6);
});
