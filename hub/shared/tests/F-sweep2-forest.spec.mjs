/**
 * F-sweep2-forest.spec.mjs — faults found by the second browser sweep of the F (platform) pages.
 *  - forest-plot "R live" checks the studies on screen, not the saved shared bus
 *    (it said "No studies on the shared bus" with the example on screen, and would check an earlier
 *    session's studies for a returning user)
 *  - forest-plot "↓ Shared" takes the measure the studies were saved with (HR from extract) instead of
 *    leaving the example's OR and "Example meta-analysis (logOR)" over hazard-ratio rows
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const url = p => BASE + '/' + p + '/index.html';

const HF = {
  _schema: 'ma-studies-v1', _savedAt: '2026-12-25T00:00:00.000Z',
  studies: [
    { label: 'DAPA-HF', est: -0.3011050927839216, se: 0.06843594798443019, moderator: null, group: null, year: 2019, measure: 'HR' },
    { label: 'EMPEROR-Preserved', est: -0.23572233352106983, se: 0.06778266535223057, moderator: null, group: null, year: 2021, measure: 'HR' },
    { label: 'CANVAS', est: -0.15082288973458366, se: 0.06561928356745671, moderator: null, group: null, year: 2017, measure: 'HR' },
  ],
};

test.describe('forest-plot R live uses the studies on screen', () => {
  test('example on screen, empty bus: no "No studies on the shared bus" error', async ({ page }) => {
    await page.goto(url('forest-plot'));
    await page.click('#btn-example');
    await page.click('#btn-verify-live');
    await page.waitForSelector('#alm-webr-overlay');
    await page.waitForTimeout(1500);
    const out = await page.innerText('#alm-webr-overlay');
    expect(out).not.toMatch(/No studies on the shared bus/i);
  });

  test('bus holds other studies: R is run on the ones on screen', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'live WebR run, Chromium only');
    test.setTimeout(240_000);
    await page.goto(url('forest-plot'));
    await page.evaluate(b => localStorage.setItem('ma-studies-v1', JSON.stringify(b)), HF);
    await page.fill('#f-data', 'A, -0.2, 0.1\nB, -0.4, 0.2\nC, 0.1, 0.15');
    await page.click('#btn-verify-live');
    await expect(page.locator('#alm-webr-status')).toHaveText(/R ran successfully|Error/, { timeout: 200_000 });
    const out = await page.innerText('#alm-webr-output');
    expect(out).toMatch(/Concordant with metafor/);
    // the script on offer carries the on-screen estimates, not the bus's
    const href = await page.getAttribute('#alm-webr-output a[download]', 'href');
    expect(decodeURIComponent(href)).toContain('-0.4');
    expect(decodeURIComponent(href)).not.toContain('-0.3011050927839216');
  });
});

test.describe('forest-plot shared-bus load names the measure', () => {
  test('HR studies from the bus: measure HR, example title gone, GRADE push says HR', async ({ page }) => {
    await page.goto(url('forest-plot'));
    await page.evaluate(b => localStorage.setItem('ma-studies-v1', JSON.stringify(b)), HF);
    await page.reload();
    await page.click('#btn-bus-load');
    await page.waitForTimeout(500);
    expect(await page.inputValue('#f-measure')).toBe('HR');
    expect(await page.inputValue('#f-title')).not.toMatch(/Example meta-analysis \(logOR\)/);
    await page.click('#btn-push-grade');
    const pooled = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-pooled-v1')));
    expect(pooled.results[0].measure).toBe('HR');
  });

  test('untagged studies from the bus: the example OR is not kept', async ({ page }) => {
    await page.goto(url('forest-plot'));
    const b = JSON.parse(JSON.stringify(HF)); b.studies.forEach(s => delete s.measure);
    await page.evaluate(x => localStorage.setItem('ma-studies-v1', JSON.stringify(x)), b);
    await page.reload();
    await page.click('#btn-bus-load');
    await page.waitForTimeout(500);
    expect(await page.inputValue('#f-measure')).toBe('');
  });

  test('some rows untagged: no measure is claimed and GRADE gets the linear values', async ({ page }) => {
    await page.goto(url('forest-plot'));
    const b = JSON.parse(JSON.stringify(HF)); delete b.studies[1].measure;
    await page.evaluate(x => localStorage.setItem('ma-studies-v1', JSON.stringify(x)), b);
    await page.reload();
    await page.click('#btn-bus-load');
    expect(await page.inputValue('#f-measure')).toBe('');
    await page.click('#btn-push-grade');
    const r = (await page.evaluate(() => JSON.parse(localStorage.getItem('ma-pooled-v1')))).results[0];
    expect(r.scale).toBe('linear');
    expect(r.measure).toBeUndefined();
    expect(r.pointEstimate).toBeLessThan(0); // the pooled log value, not exp() of it
  });

  test('a benchmark title does not stay over the loaded studies', async ({ page }) => {
    await page.goto(url('forest-plot'));
    await page.evaluate(x => localStorage.setItem('ma-studies-v1', JSON.stringify(x)), HF);
    await page.evaluate(() => window.__almForestHeroLoaded({ name: 'BCG vaccine', measure: 'RR' }));
    expect(await page.inputValue('#f-title')).toBe('BCG vaccine (log RR)');
    await page.click('#btn-bus-load');
    expect(await page.inputValue('#f-measure')).toBe('HR');
    expect(await page.inputValue('#f-title')).toBe('Studies from the shared bus (log HR)');
  });
});
