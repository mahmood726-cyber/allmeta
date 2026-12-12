/**
 * R-parity for the rare-events binomial-normal GLMMs on the app's built-in example, against
 * metafor::rma.glmm(measure="OR", model=M) on R 4.6.0 / metafor 5.2-1 / lme4 2.0-6 (tight convergence controls):
 *
 *   ai=c(0,2,0,1,3,0,2,1), n1i=c(250,500,180,320,600,95,450,210), ci=c(1,5,3,4,7,2,6,3), n2i=c(248,510,182,325,605,98,445,215)
 *   UM.FS  theta=-1.2360147564  se=0.3797337239  tau2=0
 *   UM.RS  theta=-1.2363774940  se=0.3796570074  tau2=0  sigma2=0   (not displayed: the page offers UM.RS as an R script)
 *   CM.AL  theta=-1.2270275015  se=0.3786465139  tau2=0
 *
 * The corpus-wide comparison (52 inputs x 4 models) is in the paper-30 validation archive
 * (rare-events-glmm-reproducible).
 */
import { test, expect } from '@playwright/test';
// Relative to the running config's use.baseURL, so the page is always the one that config's webServer serves
// (an absolute URL here would bypass baseURL and could test an unrelated server on another port).
const URL = '/rare-events-glmm/index.html';
// The page's meta CSP carries frame-ancestors, which every engine ignores in a meta element and reports as a console
// error in its own words. Chromium: "...'frame-ancestors' is ignored when delivered via a <meta> element."
// WebKit: "...'frame-ancestors' is ignored when delivered via an HTML meta element." Only that warning is filtered.
const BENIGN = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;

const META = {
  'UM.FS': { theta: -1.2360147564, se: 0.3797337239 },
  'CM.AL': { theta: -1.2270275015, se: 0.3786465139 },
};

for (const [model, gt] of Object.entries(META)) {
  test(`rare-events GLMM ${model} matches metafor::rma.glmm(model="${model}") on the built-in example`, async ({ page }) => {
    const errors = [];
    page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', e => errors.push('PAGE: ' + e.message));
    await page.goto(URL, { waitUntil: 'load' });
    await page.selectOption('#f-model', model);
    await page.click('#btn-run');
    await page.waitForFunction(() => !!window.__almLastRareEventsGLMM && !!window.__almLastRareEventsGLMM().glmm.ok, { timeout: 8000 });
    const out = await page.evaluate(() => window.__almLastRareEventsGLMM().glmm);
    expect(out.model).toBe(model);
    expect(out.theta).toBeCloseTo(gt.theta, 6);
    expect(out.se_theta).toBeCloseTo(gt.se, 5);
    expect(out.tau2).toBeLessThan(1e-8);
    expect(out.k).toBe(8);
    expect(errors, 'no console errors').toEqual([]);
  });
}

test('rare-events GLMM default model is UM.FS', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  expect(await page.inputValue('#f-model')).toBe('UM.FS');
});

// The page does not fit UM.RS (R-only by design, as on the validated commit 8d78a49): it shows no UM.RS number and
// hands over the populated metafor script instead (lane p30take: the p30z rewrite assumed an in-browser UM.RS fit).
test('UM.RS is offered as the populated metafor R script, with no in-browser number', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  await page.selectOption('#f-model', 'UM.RS');
  await page.click('#btn-run');
  await page.waitForFunction(() => window.__almLastRareEventsGLMM && window.__almLastRareEventsGLMM().rcode, { timeout: 8000 });
  const out = await page.evaluate(() => window.__almLastRareEventsGLMM());
  expect(out.model).toBe('UM.RS');
  expect(out.deepLink).toBe(true);
  expect(out.glmm).toBeUndefined();
  expect(out.rcode).toMatch(/rma\.glmm\(measure="OR", ai=ai, bi=bi, ci=ci, di=di, model="UM\.RS"\)/);
  expect(out.rcode).toMatch(/ai <- c\(0, 2, 0, 1, 3, 0, 2, 1\)/);
  expect(await page.locator('#umrs-code').count()).toBe(1);
  expect(await page.locator('#umrs-dl').count()).toBe(1);
});

// CM.EL (conditional exact) vs metafor::rma.glmm(model="CM.EL") on a moderate-count heterogeneous set where
// metafor's own optimiser converges (it does not on the built-in example; see
// rare-events-glmm/tests/cmel-beats-default-r.test.cjs): theta=-0.35503800 se=0.15242661 OR=0.70114680 tau2=0.03201682.
// Restored by lane p30take: lane p30z's rewrite of this spec had dropped it.
const CMEL_ROWS = [
  { events_T: 12, n_T: 120, events_C: 20, n_C: 118 }, { events_T: 8, n_T: 100, events_C: 15, n_C: 102 },
  { events_T: 25, n_T: 200, events_C: 22, n_C: 198 }, { events_T: 5, n_T: 80, events_C: 12, n_C: 82 },
  { events_T: 18, n_T: 150, events_C: 28, n_C: 148 }, { events_T: 30, n_T: 250, events_C: 26, n_C: 248 },
  { events_T: 9, n_T: 90, events_C: 18, n_C: 92 }, { events_T: 14, n_T: 140, events_C: 20, n_C: 138 },
];
test('rare-events GLMM CM.EL (exact) matches metafor::rma.glmm(model="CM.EL")', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmRareEventsGLMM, { timeout: 10000 });
  const r = await page.evaluate((rows) => window.AlmRareEventsGLMM.fitConditionalExact(rows), CMEL_ROWS);
  expect(r.theta).toBeCloseTo(-0.35503800, 4);
  expect(r.OR).toBeCloseTo(0.70114680, 4);
  expect(r.tau2).toBeCloseTo(0.03201682, 4);
  expect(r.se_theta).toBeCloseTo(0.15242661, 4);
});

test('complete separation is refused, not shown as a fit', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  await page.fill('#src', 'A, 0, 200, 5, 200\nB, 0, 150, 3, 148\nC, 0, 300, 8, 305');
  await page.click('#btn-run');
  // a refused fit leaves no result object (nothing to export or check) and names the problem on screen
  await expect(page.locator('#summary')).toContainText('separation', { timeout: 8000 });
  expect(await page.evaluate(() => window.__almLastRareEventsGLMM)).toBeNull();
  await expect(page.locator('#summary')).not.toContainText('OR (GLMM)');
});
