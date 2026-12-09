/**
 * proportion-ma retrofit sanity spec — Cycle 2.6 Task 3 do-no-harm gate.
 *
 * Run from hub/shared/tests/ (mirror copied to proportion-ma-sanity.spec.mjs there so
 * playwright.config.mjs picks it up and starts the webserver at port 8088):
 *
 *   cd C:\Projects\allmeta\hub\shared\tests
 *   copy ..\..\proportion-ma\tests\sanity.spec.mjs .\proportion-ma-sanity.spec.mjs
 *   npx playwright test proportion-ma-sanity.spec.mjs --reporter=list
 *
 * NOTE: Do NOT use waitForLoadState('networkidle') — python http.server keeps
 * connections alive and networkidle never fires. Use waitForFunction instead.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

const APP_URL = ALM_BASE_URL + '/proportion-ma/';

/**
 * Wait until all 7 alm modules have registered on window.alm
 */
async function waitForAlm(page) {
  await page.waitForFunction(() =>
    window.alm &&
    typeof window.alm.csvUpload      === 'function' &&
    typeof window.alm.plotExport  === 'function' &&
    typeof window.alm.axisControls   === 'function' &&
    typeof window.alm.resultsExport  === 'function' &&
    typeof window.alm.urlState       === 'function' &&
    typeof window.alm.resetUndo      === 'function' &&
    typeof window.alm.tooltips       === 'function',
    { timeout: 10_000 }
  );
}

/** Wait until the forest SVG has been rendered with content */
async function waitForForest(page) {
  await page.waitForFunction(() => {
    const svg = document.getElementById('forest');
    return svg && svg.innerHTML.trim().length > 0;
  }, { timeout: 10_000 });
}

test.describe('proportion-ma retrofit sanity', () => {

  // T1 — page loads without throwing console errors
  test('page loads with no console errors', async ({ page }) => {
    const errors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Filter known-benign browser informational messages:
        //   - CSP frame-ancestors in <meta>: browser info, not a JS error
        if (text.includes('frame-ancestors') && text.includes('Content Security Policy')) return;
        if (text.includes('ERR_CONNECTION_REFUSED')) return; // benign: optional loopback service (e.g. local LLM) absent
        errors.push(text);
      }
    });
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(APP_URL);
    await waitForAlm(page);
    await waitForForest(page);
    expect(errors, 'Unexpected console errors: ' + errors.join('; ')).toEqual([]);
  });

  // T2 — all 7 wired alm.* modules expose their init function
  test('all 7 wired alm.* modules expose their init function', async ({ page }) => {
    await page.goto(APP_URL);
    await waitForAlm(page);
    const present = await page.evaluate(() => ({
      csvUpload:     typeof window.alm.csvUpload,
      plotExport: typeof window.alm.plotExport,
      axisControls:  typeof window.alm.axisControls,
      resultsExport: typeof window.alm.resultsExport,
      urlState:      typeof window.alm.urlState,
      resetUndo:     typeof window.alm.resetUndo,
      tooltips:      typeof window.alm.tooltips,
    }));
    expect(present.csvUpload,     'alm.csvUpload not a function')     .toBe('function');
    expect(present.plotExport, 'alm.plotExport not a function') .toBe('function');
    expect(present.axisControls,  'alm.axisControls not a function')  .toBe('function');
    expect(present.resultsExport, 'alm.resultsExport not a function') .toBe('function');
    expect(present.urlState,      'alm.urlState not a function')      .toBe('function');
    expect(present.resetUndo,     'alm.resetUndo not a function')     .toBe('function');
    expect(present.tooltips,      'alm.tooltips not a function')      .toBe('function');
  });

  // T3 — mount points are initialised
  test('key mount points have been initialised', async ({ page }) => {
    await page.goto(APP_URL);
    await waitForAlm(page);
    // csv-upload widget
    await expect(page.locator('#alm-csv-mount .alm-csv')).toBeVisible();
    // results-export widget
    await expect(page.locator('#alm-export-mount .alm-export')).toBeVisible();
    // reset-undo widget
    await expect(page.locator('#alm-undo-mount .alm-undo')).toBeVisible();
    // chart-download widget
    await expect(page.locator('#alm-plot-mount fieldset')).toBeVisible();
  });

  // T4 — forest SVG renders with content for default data
  test('forest SVG renders with content for default data', async ({ page }) => {
    await page.goto(APP_URL);
    await waitForForest(page);
    // SVG should have polygon elements (pooled diamond)
    const polyCount = await page.locator('#forest polygon').count();
    expect(polyCount, 'Expected at least one polygon in #forest (pooled diamond)').toBeGreaterThan(0);
    // SVG should have line elements (CI whiskers)
    const lineCount = await page.locator('#forest line').count();
    expect(lineCount, 'Expected at least one line in #forest (CI or axis line)').toBeGreaterThan(0);
  });

  // T5 — results-export JSON download contains real pooled values
  test('results-export JSON download contains propma schema', async ({ page }) => {
    await page.goto(APP_URL);
    await waitForAlm(page);
    await waitForForest(page);
    await page.waitForFunction(() =>
      window._almLastPropMA && window._almLastPropMA() !== null,
      { timeout: 5_000 }
    );

    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 10_000 }),
      page.locator('#alm-export-mount [data-action="json"]').click(),
    ]);
    const path = await download.path();
    const { readFileSync } = await import('node:fs');
    const text = readFileSync(path, 'utf-8');
    const obj = JSON.parse(text);

    // Must have the results schema marker
    expect(obj._schema, 'Missing _schema field').toBe('propma-results-v1');
    // Must contain pooled estimate
    expect(obj.poolP,  'poolP (pooled proportion) missing').toBeDefined();
    expect(obj.poolLo, 'poolLo missing').toBeDefined();
    expect(obj.poolHi, 'poolHi missing').toBeDefined();
    // Must contain heterogeneity stats
    expect(obj.tau2, 'tau2 missing').toBeDefined();
    expect(obj.Q,    'Q missing').toBeDefined();
    expect(obj.i2,   'i2 missing').toBeDefined();
  });

  // Cycle 7.9: real JS-engine R-parity vs R logit pool (prop-tiny).
  test('JS engine R-parity vs R logit pool (prop-tiny)', async ({ page }) => {
    const fixture = [
      { study: 'Study A', events: 12, total: 150 },
      { study: 'Study B', events:  8, total:  90 },
      { study: 'Study C', events: 20, total: 220 },
      { study: 'Study D', events:  5, total:  60 },
      { study: 'Study E', events: 15, total: 180 },
    ];
    const expected = {
      mu_re:   -2.365861008193144,
      seRE:     0.1350315581077194,
      tau2:     0, i2: 0,
      poolP:    0.08581328456303973,
      poolLo:   0.0671999729960778,
      poolHi:   0.1089798521337489,
      k:        5,
    };
    const TOL = 1e-6;

    await page.goto(APP_URL);
    await waitForAlm(page);
    // The R script uses the logit transform; pin the JS UI to match
    // (default in the UI is Freeman-Tukey double arcsine).
    await page.evaluate(() => {
      const sel = document.getElementById('trans');
      if (sel) { sel.value = 'logit'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    await page.evaluate((rows) => window.__almLoad(rows), fixture);
    await page.waitForFunction(
      () => window._almLastPropMA && window._almLastPropMA() !== null,
      { timeout: 5_000 }
    );
    const r = await page.evaluate(() => window._almLastPropMA());

    expect(r.k, 'k mismatch').toBe(expected.k);
    expect(Math.abs(r.mu_re  - expected.mu_re),
      `mu_re: ${r.mu_re} vs R=${expected.mu_re}`).toBeLessThan(TOL);
    expect(Math.abs(r.seRE   - expected.seRE),
      `seRE: ${r.seRE} vs R=${expected.seRE}`).toBeLessThan(TOL);
    expect(Math.abs(r.tau2   - expected.tau2),
      `tau2: ${r.tau2} vs R=${expected.tau2}`).toBeLessThan(TOL);
    expect(Math.abs(r.i2     - expected.i2),
      `i2: ${r.i2} vs R=${expected.i2}`).toBeLessThan(TOL);
    expect(Math.abs(r.poolP  - expected.poolP),
      `poolP: ${r.poolP} vs R=${expected.poolP}`).toBeLessThan(TOL);
    expect(Math.abs(r.poolLo - expected.poolLo),
      `poolLo: ${r.poolLo} vs R=${expected.poolLo}`).toBeLessThan(TOL);
    expect(Math.abs(r.poolHi - expected.poolHi),
      `poolHi: ${r.poolHi} vs R=${expected.poolHi}`).toBeLessThan(TOL);
  });

});

// CI selection marker for the B1 three-browser check; not for merging.
