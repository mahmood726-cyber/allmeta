// [B3] pubbias-tests, "At a glance": the downloaded R script must compare each page value with the R fit it was
// computed like. thompsonSharp() and trimFill() stop REML where metafor does by default (threshold 1e-5); the script
// ran regtest() and trimfill() on a fit with threshold 1e-10 and called the page's Thompson-Sharp p on
// dat.hackshaw1998 (0.0352471984, as rma() + regtest() give) a mismatch: 0.0352489221, 1.7e-6 away, MISMATCH 9/10.
// With RSCRIPT=<path to Rscript, with metafor> the downloaded script is also run, for the page's value and for a
// planted error.
import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const TS = JSON.parse(readFileSync(new URL('./fixtures/features/pubbias-tests/thompson-sharp-reference.json', import.meta.url), 'utf8'));
const hack = TS.configs.find(c => c.id === 'dat.hackshaw1998');

async function script(page) {
  await page.goto('/pubbias-tests/index.html');
  await page.locator('#src').fill(hack.yi.map((y, i) => `${y}, ${Math.sqrt(hack.vi[i])}`).join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('#glance-headline')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#glance-rcheck-dl').click()]);
  return readFileSync(await dl.path(), 'utf8');
}
// the control settings of the rma() fit that `call(<fit>, ...)` is given in the script ('' = metafor's defaults)
function controlOf(code, call) {
  const fit = new RegExp(`<- ${call}\\((\\w+)`).exec(code)[1];
  const def = new RegExp(`^${fit} <- rma\\(yi, sei = sei, method = "REML"(.*?)\\)(?:\\s*#.*)?$`, 'm').exec(code);
  expect(def, `definition of ${fit}`).not.toBeNull();
  return def[1];
}

test('the page value is metafor\'s default one, and the script asks R for that one', async ({ page }) => {
  const code = await script(page);
  const p = Number(/chk\("Thompson-Sharp p", unname\(ts\$pval\), ([\d.e-]+), 1e-6\)/.exec(code)[1]);
  expect(Math.abs(p - hack.ref.rma_reml.pval)).toBeLessThan(1e-10);
  expect(/ts <- regtest\(\w+, model = "rma", predictor = "sei"\)/.test(code)).toBe(true);
  expect(controlOf(code, 'regtest(?=\\(\\w+, model = "rma")')).toBe('');
  expect(controlOf(code, 'trimfill')).toBe('');
  // the unadjusted estimate comes from shared/ma-core.js, which solves REML to full precision
  expect(code).toMatch(/^res <- rma\(yi, sei = sei, method = "REML", control = list\(threshold = 1e-10, maxiter = 1000\)\)$/m);
});

test('real R: MATCH 10/10 on dat.hackshaw1998, and a Thompson-Sharp p wrong by 2e-6 is a MISMATCH', async ({ page }, info) => {
  test.skip(!process.env.RSCRIPT, 'set RSCRIPT=<path to Rscript, with metafor>');
  test.setTimeout(300000);
  const run = (name, code) => {
    const f = info.outputPath(name); writeFileSync(f, code);
    const r = spawnSync(process.env.RSCRIPT, ['--vanilla', f], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout;
  };
  const code = await script(page);
  expect(run('check.R', code)).toMatch(/^MATCH 10\/10$/m);
  const bad = code.replace(/(chk\("Thompson-Sharp p", unname\(ts\$pval\), )([\d.e-]+)/, (m, a, b) => a + (Number(b) + 2e-6));
  expect(bad).not.toBe(code);
  expect(run('planted.R', bad)).toMatch(/^MISMATCH 9\/10 agree$/m);
});
