// [B4] multiplicative-nma pivot + unit-relative R self-check tolerances. Run in three browsers:
//   npx playwright test -c b4.config.mjs b4-multiplicative-nma-pivot
// (1) shared/multiplicative-nma.js inverse() refused a pivot below an ABSOLUTE 1e-14, so with effects and SEs x1e8
//     the multiplicative-NMA page said "Could not fit: singular network design" and the transported-NMA page refused
//     too. Both now fit at x1e8 and agree with R at x1 (tests/fixtures/b4-multiplicative-nma-pivot-reference.R,
//     netmeta; b4-transported-nma-pm-reference.R, metafor) under the unit transformation.
// (2) A disconnected network, which the absolute pivot fitted at x1, is refused on the multiplicative-NMA page.
// (3) The R scripts the transportability and transported-NMA pages generate check in each quantity's own units
//     (tol_in), not with an absolute 1e-6 that is vacuous at x1e-8.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-multiplicative-nma-pivot-reference.json', import.meta.url), 'utf8'));
const tref = JSON.parse(readFileSync(new URL('../fixtures/b4-transported-nma-pm-reference.json', import.meta.url), 'utf8'));
const BENIGN = /frame-ancestors' is ignored when delivered via/;
test.describe.configure({ timeout: 120_000 });

function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  return errors;
}

async function fitMultiplicative(page, lines) {
  await page.locator('#data').fill(lines.join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('#out tr').first()).toBeVisible();
  return page.locator('#out tr').evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim())));
}

test('multiplicative-NMA page fits the network at x1e8 and matches netmeta at x1', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/multiplicative-nma/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmMultiplicativeNMA, null, { timeout: 15000 });
  const R = ref.cases.find(c => c.network_name === 'four' && c.scale === 1);
  for (const s of [1, 1e8]) {
    const rows = await fitMultiplicative(page, ref.networks.four.map(r => [r.A, r.B, r.te * s, r.se * s].join(', ')));
    expect(rows.flat().join(' '), `x${s}`).not.toContain('Could not fit');
    R.treatments.forEach((t, i) => {
      if (i === 0) return;
      const row = rows.find(r => r[0] === t);
      const est = Number(row[1].split(/\s+/)[0]);
      // the table shows 3 decimals of the estimate: at x1 that is 5e-4 absolute, at x1e8 far finer than 1e-6 relative
      expect(Math.abs(est / s - R.estimate[i]), `x${s} ${t} estimate / s = ${est / s}, netmeta ${R.estimate[i]}`)
        .toBeLessThanOrEqual(s === 1 ? 5e-4 : 1e-6);
    });
  }
  expect(errors).toEqual([]);
});

// Follow-up to #827: a chain whose two edges differ by 1e7 in SE, with heterogeneity far above both (tau2 0.5), was
// refused as "singular network design" through the conditioning gate; origin/main before #827 fits it (B 0.5, C 1).
test('multiplicative-NMA page fits a chain with SEs 1e-8 and 1e-15 (B 0.5, C 1) at x1 and x1e8', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/multiplicative-nma/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmMultiplicativeNMA, null, { timeout: 15000 });
  for (const s of [1, 1e8]) {
    const rows = await fitMultiplicative(page, [['A', 'B', 0, 1e-8], ['A', 'B', 1, 1e-8], ['B', 'C', 0, 1e-15], ['B', 'C', 1, 1e-15]]
      .map(([a, b, y, se]) => [a, b, y * s, se * s].join(', ')));
    expect(rows.flat().join(' '), `x${s}`).not.toContain('Could not fit');
    for (const [t, want] of [['B', 0.5], ['C', 1]]) {
      const est = Number(rows.find(r => r[0] === t)[1].split(/\s+/)[0]);
      expect(Math.abs(est / s - want), `x${s} ${t} estimate / s = ${est / s}`).toBeLessThanOrEqual(s === 1 ? 5e-4 : 1e-6);
    }
  }
  expect(errors).toEqual([]);
});

test('multiplicative-NMA page refuses a disconnected network the absolute pivot fitted at x1', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/multiplicative-nma/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmMultiplicativeNMA, null, { timeout: 15000 });
  const rows = await fitMultiplicative(page, [
    'A, B, 0.852044086368775, 0.14148788000060614', 'C, D, 0.45599723395705094, 0.3336533348465586',
    'D, E, 0.20532922037193982, 0.34046203735771685', 'C, E, 0.6515395704896839, 0.17766836603529207',
    'E, F, 0.4074265171808314, 0.2352422774700645', 'C, F, 0.889858131245644, 0.3036835536610724']);
  expect(rows.flat().join(' ')).toContain('Could not fit: singular network design');
  expect(errors).toEqual([]);
});

test('transported-NMA page fits at x1e8 with the x1 ranking and R tau2; its R script checks in effect units', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/transported-nma/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmTransportedNMA && window.__almTransportedNMA, null, { timeout: 15000 });
  const covariates = ['study, age'].concat(tref.rows.map(r => r.study + ', ' + r.age)).join('\n');
  async function analyse(s) {
    await page.locator('#f-contrasts').fill(tref.rows.map(r => [r.study, r.trtA, r.trtB, r.yi * s, r.sei * s].join(', ')).join('\n'));
    await page.locator('#f-cov').fill(covariates);
    await page.locator('#f-target').fill('age=' + tref.target.age);
    await page.locator('#btn-run').click();
    await expect(page.locator('#ranks tbody tr').first()).toBeVisible();
    return {
      rows: await page.locator('#ranks tbody tr').evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim()))),
      r: await page.evaluate(() => window.__lastTNMA && { src: window.__lastTNMA.source.tau2, tgt: window.__lastTNMA.transported.tau2 }),
    };
  }
  const one = await analyse(1), far = await analyse(1e8);
  expect(far.r, 'x1e8 analysed (not refused)').toBeTruthy();
  expect(far.rows, 'x1e8 ranking table').toEqual(one.rows);
  for (const k of ['src', 'tgt']) {
    const Rt = (k === 'src' ? tref.source : tref.transported).tau2;
    expect(Math.abs(far.r[k] / 1e16 - Rt) / Rt, `x1e8 ${k} tau2 / s^2`).toBeLessThanOrEqual(1e-6);
  }
  await analyse(1e-8);
  const script = await page.evaluate(() => window.AlmTransportedNMAR.buildScript({ input: window.__lastTNMAInput, result: window.__lastTNMA }));
  expect(script).toContain('S_EFF <- max(abs(con$yi), con$sei)');
  expect(script).toMatch(/transported effect vs .*tol_in\(S_EFF\)\)/);
  expect(script).toMatch(/tau\^2 source \(PM\)", page_tau2_src, src\$tau2, tol_in\(S_EFF\^2\)\)/);
  expect(errors).toEqual([]);
});

test('transportability page: the R script it generates checks effect-scale values in effect units', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/transportability/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmTransportR, null, { timeout: 15000 });
  await page.locator('#btn-example').click();
  await page.waitForFunction(() => window.__lastTransport && window.__lastTransportInput, null, { timeout: 15000 });
  const script = await page.evaluate(() => window.AlmTransportR.buildScript({ input: window.__lastTransportInput, result: window.__lastTransport }));
  expect(script).toContain('S_EFF <- max(abs(dat$yi), dat$sei)');
  expect(script).toContain('chk("transported effect", page$trans_est, tr[["est"]], TE)');
  expect(script).toContain('chk("residual tau^2 (Paule-Mandel)", page$tau2, tau2, tol_in(S_EFF^2))');
  expect(script).not.toMatch(/^TOL <- 1e-6 +# absolute/m);
  expect(errors).toEqual([]);
});
