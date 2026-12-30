/**
 * B1 "eleven of eleven": proportion-ma and gosh write a self-checking R script, like the other nine B1 pages.
 *
 * Each exported script is executed for real (native Rscript if installed, else the repo's bundled webR with metafor) and must
 * end with "ALLMETA-CHECK PASS n/n": the metafor refit reproduces every number the page showed. Plant-the-defect tests
 * edit one page value inside the script and require FAIL, so a script that compares nothing cannot pass.
 * Honest scope (tested): gosh writes a script only for full enumeration (k <= 15); a sampled preview (k > 15) is refused with a reason.
 */
import { test, expect } from '@playwright/test';
import { runRScript } from './_run_r_script.mjs';

const PM = '/proportion-ma/index.html';
const GOSH = '/gosh/index.html';

async function propRun(page, text, trans, tau) {
  await page.goto(PM);
  await page.locator('#src').fill(text);
  await page.selectOption('#trans', trans);
  await page.selectOption('#tau-est', tau);
  await page.getByRole('button', { name: 'Run analysis', exact: true }).click();
}
const verdict = out => { const m = /ALLMETA-CHECK (PASS|FAIL): (\d+)\/(\d+)/.exec(out); return m ? { v: m[1], pass: +m[2], total: +m[3] } : null; };

test.describe('proportion-ma R script export', () => {
  test('button downloads a .R file that holds the data, the model and the page values', async ({ page }) => {
    await page.goto(PM);
    await page.getByRole('button', { name: 'Run analysis', exact: true }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export self-checking R script', exact: true }).click()]);
    expect(dl.suggestedFilename()).toBe('proportion-ma-check-logit.R');
    const text = await page.evaluate(() => window.__propMaRScript());
    expect(text).toContain('xi = c(12, 8, 20, 5, 15, 3, 25)');
    expect(text).toContain('ni = c(150, 90, 220, 60, 180, 40, 300)');
    expect(text).toContain('tau_method <- "PM"');
    expect(text).toContain('escalc(measure = measure');
    expect(text).toContain('rma(yi, vi');
    const r = await page.evaluate(() => window._almLastPropMA());
    expect(text).toContain('`mu_re` = ' + r.mu_re.toPrecision(17));
    expect(text).toContain('ALLMETA-CHECK');
  });
  test('refused with a message when fewer than two valid studies', async ({ page }) => {
    await propRun(page, '5, 50, A', 'logit', 'PM');
    expect(await page.evaluate(() => window.__propMaRScript())).toBeNull();
    await page.getByRole('button', { name: 'Export self-checking R script', exact: true }).click();
    await expect(page.locator('#r-script-hint')).toContainText('No R script was exported');
  });
  const CASES = [
    ['logit', 'PM', '12, 150, A\n8, 90, B\n20, 220, C\n5, 60, D\n15, 180, E\n3, 40, F\n25, 300, G'],
    ['ft', 'DL', '2, 50, A\n30, 60, B\n0, 25, C\n45, 80, D\n10, 400, E\n7, 7, F\n18, 90, G'],
    ['logit', 'REML', '2, 50, A\n30, 60, B\n0, 25, C\n45, 80, D\n10, 400, E\n7, 7, F\n18, 90, G'],
    ['raw', 'ML', '1, 30, A\n9, 40, B\n20, 35, C'],
    ['logit', 'FE', '5, 40, A\n20, 45, B'],
  ];
  for (const [trans, tau, data] of CASES) {
    test(`script run in R reproduces the page: ${trans} + ${tau}`, async ({ page }) => {
      test.setTimeout(300_000);
      await propRun(page, data, trans, tau);
      const text = await page.evaluate(() => window.__propMaRScript());
      const out = runRScript(text);
      test.skip(!!out.skip, out.skip);
      const v = verdict(out.stdout);
      expect(v, out.stdout.slice(-800)).not.toBeNull();
      expect(v.v, out.stdout.slice(-1500)).toBe('PASS');
      expect(v.pass).toBe(v.total);
    });
  }
  test('plant-the-defect: a changed page value makes the script FAIL', async ({ page }) => {
    test.setTimeout(300_000);
    await propRun(page, CASES[0][2], 'logit', 'PM');
    const text = (await page.evaluate(() => window.__propMaRScript())).replace(/`seRE` = [0-9.e+-]+/, '`seRE` = 0.5');
    const out = runRScript(text);
    test.skip(!!out.skip, out.skip);
    expect(verdict(out.stdout).v).toBe('FAIL');
  });
});

test.describe('gosh R script export', () => {
  const six = '0.1,0.1,A\n0.5,0.2,B\n0.3,0.15,C\n-0.2,0.2,D\n0.9,0.3,E\n0.25,0.1,F';
  async function goshRun(page, text, model) {
    await page.goto(GOSH);
    await page.locator('#src').fill(text);
    await page.selectOption('#model', model);
    await page.getByRole('button', { name: 'Run analysis', exact: true }).click();
  }
  test('button downloads a .R file holding the data, the model and the page summary', async ({ page }) => {
    await goshRun(page, six, 'DL');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export self-checking R script', exact: true }).click()]);
    expect(dl.suggestedFilename()).toBe('gosh-check-DL.R');
    const text = await page.evaluate(() => window.__goshRScript());
    expect(text).toContain('model <- "DL"');
    expect(text).toContain('sei = c(0.10000000000000001, 0.20000000000000001');
    expect(text).toContain('n_subsets = 63');
    expect(text).toContain('rma(yi = dat$yi[keep]');
  });
  test('more than 15 studies: refused with the reason (sampled preview is not repeatable in R)', async ({ page }) => {
    await goshRun(page, Array.from({ length: 17 }, (_, i) => `${0.1 + 0.03 * i},0.1,S${i}`).join('\n'), 'FE');
    expect(await page.evaluate(() => window.__goshRScript())).toBeNull();
    await page.getByRole('button', { name: 'Export self-checking R script', exact: true }).click();
    await expect(page.locator('#r-script-hint')).toContainText('up to 15 studies');
  });
  for (const model of ['FE', 'DL']) {
    test(`script run in R reproduces the page: ${model}`, async ({ page }) => {
      test.setTimeout(300_000);
      await goshRun(page, six, model);
      const out = runRScript(await page.evaluate(() => window.__goshRScript()));
      test.skip(!!out.skip, out.skip);
      const v = verdict(out.stdout);
      expect(v, out.stdout.slice(-800)).not.toBeNull();
      expect(v.v, out.stdout.slice(-1500)).toBe('PASS');
      expect(v.total).toBe(7);
    });
  }
  test('plant-the-defect: a changed page value makes the script FAIL', async ({ page }) => {
    test.setTimeout(300_000);
    await goshRun(page, six, 'FE');
    const text = (await page.evaluate(() => window.__goshRScript())).replace(/median_est = [0-9.e+-]+/, 'median_est = 0.5');
    const out = runRScript(text);
    test.skip(!!out.skip, out.skip);
    expect(verdict(out.stdout).v).toBe('FAIL');
  });
});
