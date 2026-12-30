// rare-events-glmm end-to-end workflow suite: every control of the page, driven only by real user events
// (typing, clicks, keyboard, selects) in the served page, with every download read back and compared with
// what the page shows. No validation hook (__alm...) is used to produce or to read a result.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs.
//
// Reference numbers. "R:" constants were produced for this suite with the repository's bundled webR
// (R 4.5.1, metafor 4.8-0, lme4 2.0-1); the call is given beside each. CM.EL needs the R package BiasedUrn,
// which that bundle does not have: its constants are the metafor 5.2-1 values already pinned in
// rare-events-cmel-parity.spec.mjs (DS_B). All are rounded as the page displays them.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const URL = '/rare-events-glmm/index.html';
// Each engine reports the page's meta CSP frame-ancestors directive in its own words; only that is filtered.
const BENIGN = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;

// The page's built-in example (8 trials).
const BUILTIN = ['Trial 1, 0, 250, 1, 248', 'Trial 2, 2, 500, 5, 510', 'Trial 3, 0, 180, 3, 182', 'Trial 4, 1, 320, 4, 325',
  'Trial 5, 3, 600, 7, 605', 'Trial 6, 0, 95, 2, 98', 'Trial 7, 2, 450, 6, 445', 'Trial 8, 1, 210, 3, 215'].join('\n');
// R: rma.glmm(measure="OR", ai=c(0,2,0,1,3,0,2,1), n1i=c(250,500,180,320,600,95,450,210), ci=c(1,5,3,4,7,2,6,3),
//             n2i=c(248,510,182,325,605,98,445,215), model=M)
//    UM.FS b=-1.236015 se=0.379734 OR=0.2905 [0.1380, 0.6116] tau2=0
//    CM.AL b=-1.227027 se=0.378647 OR=0.2932 [0.1396, 0.6158] tau2=0
//    UM.RS b=-1.236377 se=0.379657 OR=0.2904 [0.1380, 0.6112] tau2=0 sigma2=0 QE.Wld=0.1913 QE.LRT=4.2610 ll=-22.0403
// R: rma(measure="OR", ..., method="DL", add=1/2, to="only0", drop00=FALSE): OR=0.3325 [0.1645, 0.6720] tau2=0
// R: exp(b + c(-1,1) * qt(.975, k-1) * sqrt(tau2 + se^2)) for UM.FS: 0.1184, 0.7131
const R_BUILTIN = {
  'UM.FS': { or: '0.291', ci: '0.138, 0.612', theta: '-1.2360', tau2: '0.0000', pi: '0.118, 0.713' },
  'CM.AL': { or: '0.293', ci: '0.140, 0.616', theta: '-1.2270', tau2: '0.0000' },
};
const R_BUILTIN_IV = { or: '0.332', ci: '0.165, 0.672', tau2: '0.0000' };

// Heterogeneous data. R (same calls): UM.FS OR=0.5753 [0.2281, 1.4508] tau2=0.787710;
// CM.AL OR=0.6622 [0.3427, 1.2796] tau2=0.379308; DL comparison OR=0.5750 [0.2032, 1.6266] tau2=1.020878.
const HET = 'A, 30, 100, 40, 100\nB, 25, 100, 45, 100\nC, 50, 100, 30, 100\nD, 10, 100, 40, 100';
// DS_B of rare-events-cmel-parity.spec.mjs. metafor 5.2-1 rma.glmm(model="CM.EL"): theta=-0.12551893 tau2=0.37342950.
const DS_B = [[3, 120, 7, 118], [8, 200, 5, 205], [1, 90, 4, 92], [12, 300, 6, 295], [0, 60, 3, 62], [5, 150, 11, 148], [2, 110, 1, 108], [9, 250, 4, 255]]
  .map((r, i) => `S${i + 1}, ${r.join(', ')}`).join('\n');

test.describe.configure({ timeout: 180_000 });

async function open(page) {
  await page.goto(URL);
  await expect(page.locator('#summary .card').first()).toBeVisible();
  await expect(page.locator('#umrs-panel')).toBeAttached();
}
const card = (page, name) => page.locator('#summary .card').filter({ has: page.locator('.k', { hasText: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).locator('.v');
const section = (page, label) => page.locator(`section[aria-label="${label}"]`);
async function fit(page, text, model) {
  await page.locator('#src').fill(text);
  await expect(page.locator('#summary')).toContainText('Inputs changed');
  if (model) await page.locator('#f-model').selectOption(model);
  await page.locator('#btn-run').click();
}
// Headless Chromium sometimes ignores a download that starts within a few milliseconds of the previous one (seen at
// automation speed on the fragility page, never with 250 ms between clicks). One retry, then the test fails.
async function download(page, locator) {
  for (let attempt = 1; ; attempt++) {
    try {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), locator.click()]);
      return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
    } catch (e) { if (attempt === 2) throw e; }
  }
}
// numbers of a named R vector / list in a downloaded script: "page <- list(OR = 0.29, ...)" -> { OR: 0.29, ... }
function rList(script, name) {
  const m = new RegExp('^' + name + ' <- (?:list|c)\\(([^\\n]*)\\)\\s*$', 'm').exec(script);
  if (!m) throw new Error('no ' + name + ' in script');
  return Object.fromEntries(m[1].split(',').map((kv) => kv.split('=').map((s) => s.trim())).map(([k, v]) => [k, Number(v)]));
}
function rVec(script, name) {
  const m = new RegExp('(?:^|[;\\n])\\s*' + name + ' <- c\\(([^)]*)\\)', 'm').exec(script);
  if (!m) throw new Error('no ' + name + ' in script');
  return m[1].split(',').map((s) => Number(s.trim()));
}

// metafor's results for the benchmark dataset (metadat dat.nissen2007), rounded as the page displays them.
function nissenRef() {
  const out = readFileSync(new globalThis.URL('./fixtures/hero-nissen2007-reference.out', import.meta.url), 'utf8');
  const ref = {};
  for (const m of out.matchAll(/^(UM\.FS|CM\.AL) drop00=TRUE (.*)$/gm)) {
    const v = Object.fromEntries(m[2].trim().split(/\s+/).map((kv) => kv.split('=')).map(([k, x]) => [k, Number(x)]));
    const lim = (sign) => Math.exp(v.theta + sign * 1.959963984540054 * v.se).toFixed(3);
    ref[m[1]] = { k: v.k, or: Math.exp(v.theta).toFixed(3), ci: lim(-1) + ', ' + lim(1), theta: v.theta.toFixed(4), tau2: v.tau2.toFixed(4) };
  }
  return ref;
}

test('models: UM.FS, CM.AL and CM.EL give the metafor numbers; the comparison row follows the selected model', async ({ page }) => {
  await open(page);
  for (const [model, r] of Object.entries(R_BUILTIN)) {
    await page.locator('#f-model').selectOption(model);
    await expect(card(page, 'OR (GLMM)')).toHaveText(r.or);
    await expect(card(page, '95% CI')).toHaveText(r.ci);
    await expect(card(page, 'log-OR θ̂')).toHaveText(r.theta);
    await expect(card(page, 'τ²')).toHaveText(r.tau2);
    await expect(card(page, 'k studies')).toHaveText('8');
    await expect(card(page, '0-event studies')).toHaveText('3');
    if (r.pi) await expect(card(page, '95% PI (OR; t, k−1 df)')).toHaveText(r.pi);
    const rows = page.locator('#compare tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).locator('td')).toHaveText(['GLMM ' + model, r.or, r.ci, r.tau2]);
    await expect(rows.nth(1).locator('td')).toHaveText(['IV pool + 0.5 CC', R_BUILTIN_IV.or, R_BUILTIN_IV.ci, R_BUILTIN_IV.tau2]);
  }
  await fit(page, DS_B, 'CM.EL');
  await expect(card(page, 'log-OR θ̂')).toHaveText('-0.1255');
  await expect(card(page, 'τ²')).toHaveText('0.3734');
  await expect(card(page, 'OR (GLMM)')).toHaveText('0.882'); // exp(-0.12551893)
  await expect(page.locator('#compare tbody tr').nth(0).locator('td').first()).toHaveText('GLMM CM.EL');
});

test('heterogeneous data: between-study variance of each model and of the DL comparison equal R', async ({ page }) => {
  await open(page);
  await fit(page, HET, 'UM.FS');
  await expect(card(page, 'OR (GLMM)')).toHaveText('0.575');
  await expect(card(page, '95% CI')).toHaveText('0.228, 1.451');
  await expect(card(page, 'τ²')).toHaveText('0.7877');
  await expect(page.locator('#compare tbody tr').nth(1).locator('td')).toHaveText(['IV pool + 0.5 CC', '0.575', '0.203, 1.627', '1.0209']);
  await page.locator('#f-model').selectOption('CM.AL');
  await expect(card(page, 'OR (GLMM)')).toHaveText('0.662');
  await expect(card(page, '95% CI')).toHaveText('0.343, 1.280');
  await expect(card(page, 'τ²')).toHaveText('0.3793');
  await expect(page.locator('#compare tbody tr').nth(0).locator('td')).toHaveText(['GLMM CM.AL', '0.662', '0.343, 1.280', '0.3793']);
});

test('benchmark dataset: picking Nissen 2007 fills the box and fits at once with the selected model', async ({ page }) => {
  await open(page);
  await page.locator('#f-model').selectOption('CM.AL');
  await page.locator('#alm-hero-mount select').selectOption('nissen2007');
  await expect(page.locator('#src')).toHaveValue(/^49653\/011, 2, 357, 0, 176\n/);
  expect((await page.locator('#src').inputValue()).trim().split('\n')).toHaveLength(42);
  // Stored R values: fixtures/hero-nissen2007-reference.out (R 4.6.0, metafor 5.2.1; drop00=TRUE, k=38), read here so
  // that the page is compared with R and never with a copy of its own output. OR and CI are exp(theta) and
  // exp(theta -/+ qnorm(.975) * se), metafor's default (test = "z"): CM.AL 1.421 [1.027, 1.964], UM.FS 1.427 [1.030, 1.977].
  const ref = nissenRef();
  expect(ref['CM.AL']).toMatchObject({ k: 38, or: '1.421', ci: '1.027, 1.964' });
  expect(ref['UM.FS']).toMatchObject({ k: 38, or: '1.427', ci: '1.030, 1.977' });
  for (const model of ['CM.AL', 'UM.FS']) {
    await page.locator('#f-model').selectOption(model);
    await expect(card(page, 'OR (GLMM)')).toHaveText(ref[model].or);
    await expect(card(page, '95% CI')).toHaveText(ref[model].ci);
    await expect(card(page, 'log-OR θ̂')).toHaveText(ref[model].theta);
    await expect(card(page, 'τ²')).toHaveText(ref[model].tau2);
    await expect(card(page, 'k studies')).toHaveText('38'); // metafor drops the 4 studies with no events in either arm
  }
});

test('editing the studies clears every result until Fit GLMM is pressed; keyboard reaches the main controls', async ({ page }) => {
  await open(page);
  await expect(page.locator('#compare tbody tr')).toHaveCount(2);
  await page.locator('#src').focus();
  await page.keyboard.press('End');
  await page.keyboard.type(' ');
  await expect(page.locator('#summary')).toHaveText('Inputs changed: press Fit GLMM to analyse them.');
  await expect(page.locator('#compare tbody tr')).toHaveCount(0);
  await page.locator('#rcheck-dl').click();
  await expect(page.locator('#rcheck-status')).toContainText('Nothing to check');
  // keyboard only: textarea -> benchmark select -> cite -> model -> Fit GLMM
  await page.locator('#src').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#alm-hero-mount select')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#alm-cite-btn')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-model')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card(page, 'OR (GLMM)')).toHaveText(R_BUILTIN['UM.FS'].or);
  await expect(page.locator('#rcheck-status')).toHaveText('');
});

test('studies with no events (or only events) in both arms are removed from the GLMM and named, as in metafor', async ({ page }) => {
  await open(page);
  await fit(page, 'A, 0, 250, 0, 248\nB, 2, 500, 5, 510\nC, 0, 180, 3, 182\nD, 20, 20, 30, 30');
  // R: rma.glmm(ai=c(0,2,0,20), n1i=c(250,500,180,20), ci=c(0,5,3,30), n2i=c(248,510,182,30), model="UM.FS"):
  //    k=2 OR=0.2521 [0.0533, 1.1916]; rma(DL, add 1/2, drop00=FALSE): OR=0.3871 [0.1078, 1.3901]
  await expect(card(page, 'k studies')).toHaveText('2');
  await expect(card(page, 'Removed (both arms 0 or all events)')).toHaveText('2');
  await expect(page.locator('#drop00-note')).toContainText(': A, D.');
  await expect(card(page, 'OR (GLMM)')).toHaveText('0.252');
  await expect(card(page, '95% CI')).toHaveText('0.053, 1.192');
  await expect(page.locator('#compare tbody tr').nth(1).locator('td')).toHaveText(['IV pool + 0.5 CC', '0.387', '0.108, 1.390', '0.0000']);
});

test('rows the page cannot read are refused by line, never dropped or rounded; no number is shown', async ({ page }) => {
  await open(page);
  const good = 'B, 2, 500, 5, 510\nC, 0, 180, 3, 182';
  const cases = [
    ['A, 1,5, 250, 1, 248', /line 1: expected 5 comma-separated fields.*found 6/],        // decimal comma
    ['A, 1, 1,250, 1, 248', /line 1: expected 5 comma-separated fields.*found 6/],        // thousands separator
    ['A; 1; 250; 1; 248', /line 1: expected 5 comma-separated fields.*found 1/],          // semicolons
    ['A\t1\t250\t1\t248', /line 1: expected 5 comma-separated fields.*found 1/],           // tabs (spreadsheet paste)
    ['A, 1.5, 250, 1, 248', /line 1: counts must be whole non-negative numbers/],
    ['A, −1, 250, 1, 248', /line 1: counts must be whole non-negative numbers/],     // U+2212 minus
    ['A, 1e1, 250, 1, 248', /line 1: counts must be whole non-negative numbers/],
    ['A, 300, 250, 1, 248', /line 1: each arm needs a total above 0 and no more events than its total/],
    ['A, 1, 250, 1, 248,', /line 1: expected 5 comma-separated fields.*found 6/],         // trailing separator
    ['1, 250, 1, 248', /line 1: expected 5 comma-separated fields.*found 4/],             // label missing
  ];
  for (const [bad, message] of cases) {
    await fit(page, bad + '\n' + good);
    await expect(page.locator('#summary')).toContainText('Not fitted: correct these rows first (nothing was skipped or rounded).');
    await expect(page.locator('#summary')).toContainText(message);
    await expect(page.locator('#summary .v')).toHaveCount(0);
    await expect(page.locator('#compare tbody tr')).toHaveCount(0);
  }
  await fit(page, 'A, 1, 250, 3, 248');
  await expect(page.locator('#summary')).toHaveText('Need ≥ 2 studies.');
  await fit(page, 'P, 0, 50, 3, 50\nQ, 4, 40, 40, 40\nR, 0, 60, 5, 58');
  await expect(page.locator('#summary')).toContainText('GLMM fit failed: Complete separation');
  await expect(page.locator('#summary')).toContainText('P, Q, R');
  await expect(page.locator('#compare tbody tr')).toHaveCount(0);
  await fit(page, '<img src=x onerror=alert(1)>, 0, 50, 0, 50\nS, 2, 50, 5, 50\nT, 1, 60, 4, 61');
  await expect(page.locator('#drop00-note')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#summary img')).toHaveCount(0);
});

test('line endings, BOM, non-breaking spaces, comments, blank lines and a header row do not change the fit', async ({ page }) => {
  await open(page);
  const three = 'A, 0, 250, 1, 248\nB, 2, 500, 5, 510\nC, 0, 180, 3, 182';
  // R: rma.glmm(ai=c(0,2,0), n1i=c(250,500,180), ci=c(1,5,3), n2i=c(248,510,182), model="UM.FS"): OR=0.2236 [0.0482, 1.0381]
  const variants = [three, '﻿' + three, three.replace(/\n/g, '\r\n') + '\r\n', three.replace(/, /g, ', '),
    '# my data\n\n' + three.replace(/\n/g, '\n\n') + '\n\n', 'label, events_T, n_T, events_C, n_C\n' + three];
  for (const v of variants) {
    await fit(page, v);
    await expect(card(page, 'k studies')).toHaveText('3');
    await expect(card(page, 'OR (GLMM)')).toHaveText('0.224');
    await expect(card(page, '95% CI')).toHaveText('0.048, 1.038');
  }
});

test('a first row without numbers is read as column names, and the page says so', async ({ page }) => {
  await open(page);
  const rest = 'B, 2, 500, 5, 510\nC, 0, 180, 3, 182\nD, 1, 320, 4, 325';
  // the same row in second place is refused by line ...
  await fit(page, 'B, 2, 500, 5, 510\nTrial 1, NA, NA, NA, NA\nC, 0, 180, 3, 182');
  await expect(page.locator('#summary')).toContainText('line 2: counts must be whole non-negative numbers');
  // ... in first place it is taken for a header: the fit uses the other three studies and names the line it skipped
  await fit(page, 'Trial 1, NA, NA, NA, NA\n' + rest);
  await expect(card(page, 'k studies')).toHaveText('3');
  await expect(page.locator('#header-note')).toContainText('Line 1');
  await expect(page.locator('#header-note')).toContainText('Trial 1, NA, NA, NA, NA');
  await expect(page.locator('#header-note')).toContainText('not a study');
  // a real header gets the same note; data without a header gets none
  await fit(page, 'label, events_T, n_T, events_C, n_C\n' + rest);
  await expect(page.locator('#header-note')).toContainText('label, events_T, n_T, events_C, n_C');
  await fit(page, rest);
  await expect(card(page, 'k studies')).toHaveText('3');
  await expect(page.locator('#header-note')).toHaveCount(0);
  // the UM.RS panel reads its own box the same way and says so too
  await page.locator('#umrs-panel summary').click();
  // The panel copies the Studies box into its own box on first opening, in the details 'toggle' event, which runs
  // after the click returns. fill() selects the box and then inserts the text as two steps; when the copy landed
  // between them (a busy CI runner) the box held the old rows followed by the new text, the fit was refused
  // ("Not fitted: Line 3: expected label, ...") and no table appeared. Wait for the copy first.
  await expect(page.locator('#umrs-src')).toHaveValue(rest);
  await page.locator('#umrs-src').fill('Trial 1, NA, NA, NA, NA\n' + rest);
  await page.locator('#umrs-run').click();
  await expect(page.locator('#umrs-out caption')).toHaveText('UM.RS (k = 3)');
  await expect(page.locator('#umrs-out')).toContainText('Line 1 (“Trial 1, NA, NA, NA, NA”) was read as a row of column names');
});

test('R script download carries the inputs, the model and the numbers on screen, and follows the model', async ({ page }) => {
  await open(page);
  for (const model of ['UM.FS', 'CM.AL', 'CM.EL']) {
    await page.locator('#f-model').selectOption(model);
    await expect(page.locator('#compare tbody tr').nth(0).locator('td').first()).toHaveText('GLMM ' + model);
    const d = await download(page, page.locator('#rcheck-dl'));
    expect(d.name).toBe('rare-events-glmm-r-check.R');
    await expect(page.locator('#rcheck-status')).toContainText('R script downloaded');
    expect(d.text).toContain(`model <- "${model}"`);
    expect(rVec(d.text, 'ai')).toEqual([0, 2, 0, 1, 3, 0, 2, 1]);
    expect(rVec(d.text, 'n1i')).toEqual([250, 500, 180, 320, 600, 95, 450, 210]);
    expect(rVec(d.text, 'ci')).toEqual([1, 5, 3, 4, 7, 2, 6, 3]);
    expect(rVec(d.text, 'n2i')).toEqual([248, 510, 182, 325, 605, 98, 445, 215]);
    expect(d.text).toContain('label <- c("Trial 1", "Trial 2"');
    const p = rList(d.text, 'page'), iv = rList(d.text, 'page_iv');
    await expect(card(page, 'OR (GLMM)')).toHaveText(p.OR.toFixed(3));
    await expect(card(page, '95% CI')).toHaveText(p.OR_lo.toFixed(3) + ', ' + p.OR_hi.toFixed(3));
    await expect(card(page, 'log-OR θ̂')).toHaveText(p.theta.toFixed(4));
    await expect(card(page, 'τ²')).toHaveText(p.tau2.toFixed(4));
    await expect(card(page, 'k studies')).toHaveText(String(p.k));
    await expect(card(page, '0-event studies')).toHaveText(String(p.zero));
    await expect(page.locator('#compare tbody tr').nth(1).locator('td'))
      .toHaveText(['IV pool + 0.5 CC', iv.OR.toFixed(3), iv.OR_lo.toFixed(3) + ', ' + iv.OR_hi.toFixed(3), iv.tau2.toFixed(4)]);
  }
  // CM.EL needs the R package BiasedUrn: where R lacks it the script's verdict is PARTIAL (nothing disagreed), not MISMATCH
  expect((await download(page, page.locator('#rcheck-dl'))).text).toContain('PARTIAL %d/%d agree');
  // a refused fit still gives a script, which says it compares nothing
  await fit(page, 'P, 0, 50, 3, 50\nQ, 4, 40, 40, 40\nR, 0, 60, 5, 58');
  const refused = await download(page, page.locator('#rcheck-dl'));
  expect(refused.text).toContain('NOT A CHECK: the page refused this fit');
  expect(refused.text).not.toMatch(/^page <- /m);
});

test('UM.RS in the model list: no number, the metafor script on screen equals the download and holds the counts', async ({ page }) => {
  await open(page);
  await page.locator('#f-model').selectOption('UM.RS');
  await expect(page.locator('#summary')).toContainText('This table shows no UM.RS number');
  await expect(page.locator('#summary .v')).toHaveCount(0);
  await expect(page.locator('#compare tbody tr')).toHaveCount(1);
  await expect(page.locator('#compare tbody tr td').first()).toHaveText('UM.RS');
  const shown = await page.locator('#umrs-code').inputValue();
  const d = await download(page, page.locator('#umrs-dl'));
  expect(d.name).toBe('rare-events-UM-RS.R');
  expect(d.text).toBe(shown);
  expect(rVec(d.text, 'ai')).toEqual([0, 2, 0, 1, 3, 0, 2, 1]);
  expect(rVec(d.text, 'bi')).toEqual([250, 498, 180, 319, 597, 95, 448, 209]);   // n_T - events_T
  expect(rVec(d.text, 'ci')).toEqual([1, 5, 3, 4, 7, 2, 6, 3]);
  expect(rVec(d.text, 'di')).toEqual([247, 505, 179, 321, 598, 96, 439, 212]);   // n_C - events_C
  expect(d.text).toContain('rma.glmm(measure="OR", ai=ai, bi=bi, ci=ci, di=di, model="UM.RS")');
  await page.locator('#umrs-copy').click();
  // the clipboard may be refused (no permission in automation): either outcome must be reported truthfully
  await expect(page.locator('#umrs-copy')).toHaveText(/^(Copied ✓|Not copied: press Ctrl\+C \(selected\) or Download \.R)$/);
  const check = await download(page, page.locator('#rcheck-dl'));
  expect(check.text).toContain('NO PAGE VALUES: UM.RS is R-only on this page');
  // editing the data removes the script of the earlier data
  await page.locator('#src').fill('A, 1, 50, 3, 50\nB, 2, 60, 5, 61');
  await expect(page.locator('#umrs-code')).toHaveCount(0);
  await page.locator('#btn-run').click();
  expect(rVec(await page.locator('#umrs-code').inputValue(), 'ai')).toEqual([1, 2]);
});

test('UM.RS panel: fitted numbers equal metafor, the level relabels the interval, JSON equals the table', async ({ page }) => {
  await open(page);
  const mainBefore = await page.locator('#summary').innerText();
  await page.locator('#umrs-panel summary').click();
  await expect(page.locator('#umrs-src')).toHaveValue(BUILTIN);
  await page.locator('#umrs-run').click();
  const cell = (name) => page.locator('#umrs-out tr').filter({ has: page.locator('th', { hasText: name }) }).locator('td');
  await expect(page.locator('#umrs-out caption')).toHaveText('UM.RS (k = 8)');
  await expect(cell('log OR (estimate)')).toHaveText('-1.2364');
  await expect(cell(/^SE$/)).toHaveText('0.3797');
  await expect(cell('95% CI (log OR)')).toHaveText('-1.9805 to -0.4923');
  await expect(cell('OR (95% CI)')).toHaveText('0.2904 (0.1380 to 0.6112)');
  await expect(cell('tau² (treatment effect)')).toHaveText('0.0000');
  await expect(cell('sigma² (study intercepts)')).toHaveText('0.0000');
  await expect(cell('Wald-type test for heterogeneity')).toContainText('QE = 0.1913, df = 7');
  await expect(cell('Likelihood-ratio test for heterogeneity')).toHaveText('QE = 4.2610, df = 7, p = 0.7493');
  await expect(cell('logLik / deviance')).toHaveText('-22.0403 / 4.2610');
  expect(await page.locator('#summary').innerText()).toBe(mainBefore);
  const json = await download(page, page.getByRole('button', { name: 'Download results (JSON)' }));
  expect(json.name).toBe('rare-events-UM-RS.json');
  const j = JSON.parse(json.text);
  expect(j).toMatchObject({ model: 'UM.RS', k: 8, level: 95, dropped: [] });
  await expect(cell('log OR (estimate)')).toHaveText(j.beta.toFixed(4));
  await expect(cell(/^SE$/)).toHaveText(j.se.toFixed(4));
  await expect(cell('OR (95% CI)')).toHaveText(`${j.OR.toFixed(4)} (${j.OR_lb.toFixed(4)} to ${j.OR_ub.toFixed(4)})`);
  await expect(cell('logLik / deviance')).toHaveText(`${j.ll.toFixed(4)} / ${j.dev.toFixed(4)}`);
  const code = await page.locator('#umrs-rcode').textContent();
  expect(code).toContain('level = 95, model = "UM.RS"');
  expect(rList(code, 'page').beta).toBeCloseTo(j.beta, 12);
  // level: typing clears the result; 90 relabels and narrows; a proportion is refused
  await page.locator('#umrs-level').fill('90');
  await expect(page.locator('#umrs-out')).toHaveText('Inputs changed: press Fit UM.RS.');
  await page.locator('#umrs-run').click();
  await expect(cell('90% CI (log OR)')).toHaveText('-1.8609 to -0.6119');   // b -/+ qnorm(.95) * se
  await expect(cell('OR (90% CI)')).toHaveText('0.2904 (0.1555 to 0.5423)');
  await expect(page.locator('#umrs-rcode')).toContainText('level = 90, model = "UM.RS"');
  await page.locator('#umrs-level').fill('0.95');
  await page.locator('#umrs-run').click();
  await expect(page.locator('#umrs-out')).toContainText('Not fitted: Type the confidence level in per cent');
  // the main Studies box changing makes the panel result out of date
  await page.locator('#umrs-level').fill('95');
  await page.locator('#umrs-run').click();
  await expect(page.locator('#umrs-out table')).toBeVisible();
  await page.locator('#src').fill('A, 1, 50, 3, 50\nB, 2, 60, 5, 61');
  await expect(page.locator('#umrs-out')).toHaveText('The Studies box changed: press Copy current Studies, then Fit UM.RS.');
});

test('UM.RS panel on the benchmark data: the studies are copied and fitted', async ({ page }) => {
  await open(page);
  await page.locator('#alm-hero-mount select').selectOption('nissen2007');
  await page.locator('#umrs-panel summary').click();
  await page.locator('#umrs-copy-src').click();
  await page.locator('#umrs-run').click();
  // k = 38 as in the stored R reference. NEEDS R: metafor's UM.RS estimates for dat.nissen2007 are not stored in this
  // repository, so no estimate is pinned here. The R-pinned UM.RS numbers are in the next test.
  await expect(page.locator('#umrs-out caption')).toHaveText('UM.RS (k = 38)');
  const logOR = page.locator('#umrs-out tr').filter({ has: page.locator('th', { hasText: 'log OR (estimate)' }) }).locator('td');
  await expect(logOR).toHaveText(/^-?\d+\.\d{4}$/);
});

// Counts only, typed in as a numerical case (fixtures/rare-events-umrs-reference.json, id app_eltrombopag). These were the
// page's former benchmark rows, withdrawn because no source was found: they are not trial data.
const UMRS_SIGMA = [[0, 38, 4, 35], [0, 35, 4, 31], [2, 73, 8, 36], [4, 135, 19, 62], [2, 100, 9, 50], [0, 65, 4, 32], [1, 84, 3, 42]]
  .map((r, i) => `S${i + 1}, ${r.join(', ')}`).join('\n');

test('UM.RS panel, a case with sigma² > 0: the estimates and the tests equal metafor with a tight glmer control', async ({ page }) => {
  await open(page);
  await page.locator('#src').fill(UMRS_SIGMA);
  await page.locator('#umrs-panel summary').click();
  await page.locator('#umrs-copy-src').click();
  await page.locator('#umrs-level').fill('90');
  await page.locator('#umrs-run').click();
  const cell = (name) => page.locator('#umrs-out tr').filter({ has: page.locator('th', { hasText: name }) }).locator('td');
  // R: rma.glmm(measure="OR", ai=c(0,0,2,4,2,0,1), n1i=c(38,35,73,135,100,65,84), ci=c(4,4,8,19,9,4,3), n2i=c(35,31,36,62,50,32,42),
  //      model="UM.RS", level=90, control=list(glmerCtrl=list(optimizer="bobyqa", tolPwrss=1e-12, optCtrl=list(rhoend=1e-10, maxfun=1e5))))
  //    b=-2.594970 se=0.375394 ci=[-3.212439, -1.977502] tau2=0 sigma2=0.185811 QE.Wld=0.1061 QE.LRT=4.0632 ll=-24.8832
  await expect(page.locator('#umrs-out caption')).toHaveText('UM.RS (k = 7)');
  await expect(cell('log OR (estimate)')).toHaveText('-2.5950');
  await expect(cell(/^SE$/)).toHaveText('0.3754');
  await expect(cell('90% CI (log OR)')).toHaveText('-3.2124 to -1.9775');
  await expect(cell('sigma² (study intercepts)')).toHaveText('0.1858');
  await expect(cell('tau² (treatment effect)')).toHaveText(/^(0\.0000|\d\.\d\de-\d+)$/);
  await expect(cell('Wald-type test for heterogeneity')).toContainText('QE = 0.1061, df = 6');
  await expect(cell('Likelihood-ratio test for heterogeneity')).toContainText('QE = 4.0632, df = 6');
  await expect(cell('logLik / deviance')).toContainText('-24.8832 /');
});

test('optional inference panel: level, t inference, prediction interval, subset and study effects equal R', async ({ page }) => {
  await open(page);
  const p = section(page, 'Optional GLMM parity tools');
  await p.locator('summary').click();
  await expect(p.getByLabel('Optional study data')).toHaveValue(BUILTIN);
  const run = p.getByRole('button', { name: 'Run optional analysis' });
  const out = async () => JSON.parse(await p.locator('pre').textContent());
  await run.click();
  let o = await out();
  // R (UM.FS, built-in data): b=-1.23601476 se=0.37973372 z=-3.254951 p=0.00113412; 95% CI b -/+ qnorm(.975) se
  expect(o).toMatchObject({ model: 'UM.FS', selectedRows: 8, fittedRows: 8, removedLabels: [] });
  expect(o.logOR).toBeCloseTo(-1.23601476, 6);
  expect(o.standardErrorLogOR).toBeCloseTo(0.37973372, 6);
  expect(o.coefficientZ.statistic).toBeCloseTo(-3.254951, 5);
  expect(o.coefficientZ.p).toBeCloseTo(0.00113412, 7);
  expect(o.confidence).toMatchObject({ level: 95, scale: 'log OR' });
  // changing any option clears the output until Run is pressed again
  await p.getByLabel('Confidence level (%)').fill('90');
  await expect(p.locator('pre')).toHaveText('Options changed. Run optional analysis to refresh.');
  await p.getByLabel('Additional coefficient inference').selectOption('t');
  await p.getByLabel('Prediction interval').selectOption('yes');
  await p.getByLabel('Study effect table').selectOption('yes');
  await run.click();
  o = await out();
  // R: rma.glmm(..., model="UM.FS", level=90): ci = [-1.860621, -0.611408]; b -/+ qt(.95, 7) se = [-1.95545, -0.5165794];
  //    2 * pt(-|z|, 7) = 0.01396142; the PI (t, k-1 df, tau2 = 0) equals the t interval
  expect(o.confidence.level).toBe(90);
  expect(o.confidence.lo).toBeCloseTo(-1.860621, 5);
  expect(o.confidence.hi).toBeCloseTo(-0.611408, 5);
  expect(o.coefficientT).toMatchObject({ df: 7, level: 90 });
  expect(o.coefficientT.lo).toBeCloseTo(-1.95545, 5);
  expect(o.coefficientT.hi).toBeCloseTo(-0.5165794, 5);
  expect(o.coefficientT.p).toBeCloseTo(0.01396142, 6);
  expect(o.prediction.lo).toBeCloseTo(-1.95545, 5);
  expect(o.prediction.hi).toBeCloseTo(-0.5165794, 5);
  // R: escalc(measure="OR", ..., add=1/2, to="only0"): yi[1]=-1.1106606272 vi[1]=2.6746990867 yi[2]=-0.9023323796 vi[2]=0.7039882301
  const rows = p.locator('table tbody tr');
  await expect(rows).toHaveCount(8);
  const first = await rows.nth(0).locator('td').allTextContents();
  expect(first[0]).toBe('Trial 1');
  expect(Number(first[1])).toBeCloseTo(-1.1106606272, 9);
  expect(Number(first[2])).toBeCloseTo(2.6746990867, 9);
  expect(first[3]).toBe('yes');
  // subset of rows 2, 5, 7. R: rma.glmm(ai=ai[s], ..., model="UM.FS", level=90): b=-0.94637265 se=0.44691244
  await p.getByLabel('Include row numbers').fill('2, 5, 7');
  await run.click();
  o = await out();
  expect(o).toMatchObject({ selectedRows: 3, fittedRows: 3 });
  expect(o.logOR).toBeCloseTo(-0.94637265, 6);
  expect(o.standardErrorLogOR).toBeCloseTo(0.44691244, 6);
  await expect(rows).toHaveCount(3);
  await expect(rows.locator('td:first-child')).toHaveText(['Trial 2', 'Trial 5', 'Trial 7']);
  for (const [bad, message] of [['9', 'Subset row 9 is outside 1..8'], ['1-3', 'outside 1..8'], ['0', 'Subset row 0 is outside 1..8']]) {
    await p.getByLabel('Include row numbers').fill(bad);
    await run.click();
    await expect(p.locator('pre')).toContainText(message);
    await expect(rows).toHaveCount(0);
  }
  await p.getByLabel('Include row numbers').fill('');
  for (const bad of ['95%', '99,9', '', '100', '0']) {
    await p.getByLabel('Confidence level (%)').fill(bad);
    await run.click();
    await expect(p.locator('pre')).toContainText('Confidence level must be between 0 and 100');
  }
  // the other models of the panel
  await p.getByLabel('Confidence level (%)').fill('95');
  for (const [model, theta] of [['CM.AL', -1.227027], ['UM.FS', -1.236015]]) {
    await p.getByLabel('Optional model').selectOption(model);
    await run.click();
    expect((await out()).logOR).toBeCloseTo(theta, 5);
  }
  await p.getByLabel('Optional model').selectOption('CM.EL');
  await run.click();
  expect((await out()).model).toBe('CM.EL');
});

test('a confidence level typed as a proportion (0.95) is refused, not read as 0.95 per cent', async ({ page }) => {
  await open(page);
  const p = section(page, 'Optional GLMM parity tools');
  await p.locator('summary').click();
  await p.getByLabel('Confidence level (%)').fill('0.95');
  await p.getByRole('button', { name: 'Run optional analysis' }).click();
  // metafor reads level = 0.95 as 95%; the UM.RS panel of this page refuses it. A 0.95% interval must not be shown.
  await expect(p.locator('pre')).toContainText('in per cent');
  await expect(p.locator('pre')).not.toContainText('"confidence"');
  const plots = section(page, 'Optional GLMM plots');
  await plots.locator('summary').click();
  await plots.getByRole('button', { name: 'Copy current Studies' }).click();
  await plots.getByLabel('Fitted log OR', { exact: true }).fill('-1.236');
  await plots.getByLabel('Fitted log OR SE').fill('0.3797');
  await plots.getByLabel('Fitted tau²').fill('0');
  await plots.getByLabel('Confidence level (%)').fill('0.95');
  await plots.getByRole('button', { name: 'Draw optional plot' }).click();
  await expect(plots.locator('p[role=status]')).toContainText('in per cent');
  await expect(plots.locator('svg')).toHaveCount(0);
});

test('study corrections panel: log odds ratios equal escalc, policies and residuals follow the controls', async ({ page }) => {
  await open(page);
  const p = section(page, 'Optional study correction tools');
  await p.locator('summary').click();
  const calc = p.getByRole('button', { name: 'Calculate study effects' });
  await calc.click();
  await expect(p.locator('p[role=status]').first()).toHaveText('No study rows supplied');
  await p.getByRole('button', { name: 'Copy current Studies' }).click();
  await calc.click();
  const rows = p.locator('table tbody tr');
  await expect(rows).toHaveCount(8);
  const cells = async (i) => rows.nth(i).locator('td').allTextContents();
  let r = await cells(0);
  expect(r.slice(0, 2)).toEqual(['1', 'Trial 1']);
  expect(Number(r[2])).toBeCloseTo(-1.1106606272, 9);   // R escalc, as above
  expect(Number(r[3])).toBeCloseTo(2.6746990867, 9);
  expect(r.slice(4)).toEqual(['0.5', 'available']);
  r = await cells(1);
  expect(Number(r[2])).toBeCloseTo(-0.9023323796, 9);
  expect(r.slice(4)).toEqual(['0', 'available']);
  await p.getByLabel('Correction policy').selectOption('all');
  await expect(rows).toHaveCount(0);
  await expect(p.locator('p[role=status]').first()).toHaveText('Inputs changed. Calculate study effects to refresh.');
  await calc.click();
  expect((await cells(1))[4]).toBe('0.5');
  await p.getByLabel('Correction policy').selectOption('none');
  await calc.click();
  expect((await cells(0)).slice(2)).toEqual(['NA', 'NA', '0', 'undefined effect/variance after correction']);
  await p.getByLabel('Correction policy').selectOption('only0');
  for (const bad of ['0,5', 'abc', '']) {
    await p.getByLabel('Correction amount').fill(bad);
    await calc.click();
    await expect(p.locator('p[role=status]').first()).toContainText('Correction amount: invalid');
    await expect(rows).toHaveCount(0);
  }
  await p.getByLabel('Correction amount').fill('0.5');
  // residuals from the inference panel's fit of the same studies
  const residBtn = p.getByRole('button', { name: 'Use matching batch-1 fit for residuals' });
  await residBtn.click();
  await expect(p.locator('p[role=status]').last()).toHaveText('Run a successful batch-1 optional analysis first.');
  const p1 = section(page, 'Optional GLMM parity tools');
  await p1.locator('summary').click();
  await p1.getByRole('button', { name: 'Run optional analysis' }).click();
  await residBtn.click();
  await expect(p.locator('p[role=status]').last()).toHaveText('Copied matching batch-1 log OR. Click Calculate study effects.');
  await calc.click();
  await expect(p.locator('table thead th').last()).toHaveText('Response residual');
  r = await cells(0);
  expect(Number(r[6])).toBeCloseTo(-1.1106606272 - -1.23601476, 6);
});

test('plots: every type draws one symbol per study and lists its coordinates; the pooled diamond is the fit', async ({ page }) => {
  await open(page);
  const p1 = section(page, 'Optional GLMM parity tools'), p = section(page, 'Optional GLMM plots');
  await p.locator('summary').click();
  const draw = p.getByRole('button', { name: 'Draw optional plot' });
  await draw.click();
  await expect(p.locator('p[role=status]')).toHaveText('theta: blank value');
  await p.getByRole('button', { name: 'Use batch-1 fit and studies' }).click();
  await expect(p.locator('p[role=status]')).toHaveText('Run a successful batch-1 optional analysis first.');
  await p1.locator('summary').click();
  await p1.getByRole('button', { name: 'Run optional analysis' }).click();
  await p.getByRole('button', { name: 'Use batch-1 fit and studies' }).click();
  expect(Number(await p.getByLabel('Fitted log OR', { exact: true }).inputValue())).toBeCloseTo(-1.23601476, 6);
  expect(Number(await p.getByLabel('Fitted log OR SE').inputValue())).toBeCloseTo(0.37973372, 6);
  for (const kind of ['forest', 'funnel', 'labbe', 'radial']) {
    await p.locator('select').nth(0).selectOption(kind);
    await expect(p.locator('svg')).toHaveCount(0);
    await draw.click();
    await expect(p.locator('p[role=status]')).toHaveText('8 studies plotted; 0 omitted.');
    await expect(p.locator('svg circle')).toHaveCount(8);
    await expect(p.locator('svg > title')).toHaveText(`${kind} plot, 95% limits`);
    await expect(p.locator('table tbody tr')).toHaveCount(8);
    await expect(p.locator('table tbody tr td:nth-child(2)')).toHaveText(['Trial 1', 'Trial 2', 'Trial 3', 'Trial 4', 'Trial 5', 'Trial 6', 'Trial 7', 'Trial 8']);
  }
  // forest: study interval = yi -/+ qnorm(.975) sqrt(vi) of escalc; diamond = the fitted OR and interval (R UM.FS, above)
  await p.locator('select').nth(0).selectOption('forest');
  await draw.click();
  const row = await p.locator('table tbody tr').first().locator('td').allTextContents();
  expect(Number(row[2])).toBeCloseTo(-1.1106606272, 9);
  expect(Number(row[4])).toBeCloseTo(-1.1106606272 - 1.959963985 * Math.sqrt(2.6746990867), 6);
  expect(Number(row[5])).toBeCloseTo(-1.1106606272 + 1.959963985 * Math.sqrt(2.6746990867), 6);
  const diamond = /Pooled OR ([\d.e-]+) \(([\d.e-]+), ([\d.e-]+)\)/.exec(await p.locator('svg polygon title').textContent());
  expect(Number(diamond[1])).toBeCloseTo(0.2905, 4);
  expect(Number(diamond[2])).toBeCloseTo(0.1380, 4);
  expect(Number(diamond[3])).toBeCloseTo(0.6116, 4);
  await expect(p.locator('svg text').filter({ hasText: 'Pooled GLMM' })).toHaveCount(1);
  // the level changes the limits and the title; funnel axis and radial centring redraw on request only
  await p.getByLabel('Confidence level (%)').fill('99');
  await expect(p.locator('svg')).toHaveCount(0);
  await draw.click();
  await expect(p.locator('svg > title')).toHaveText('forest plot, 99% limits');
  expect(Number((await p.locator('table tbody tr').first().locator('td').allTextContents())[4]))
    .toBeCloseTo(-1.1106606272 - 2.5758293035 * Math.sqrt(2.6746990867), 6);
  await p.getByLabel('Confidence level (%)').fill('95');
  await p.locator('select').nth(0).selectOption('funnel');
  await p.getByLabel('Funnel vertical axis').selectOption('vi');
  await draw.click();
  expect(Number((await p.locator('table tbody tr').first().locator('td').allTextContents())[3])).toBeCloseTo(2.6746990867, 9);
  await expect(p.locator('svg text').last()).toHaveText('Sampling variance');
  await p.locator('select').nth(0).selectOption('radial');
  await p.getByLabel('Radial centering').selectOption('yes');
  await draw.click();
  // centred radial: y = (yi - theta) / sqrt(vi + tau2)
  expect(Number((await p.locator('table tbody tr').first().locator('td').allTextContents())[3]))
    .toBeCloseTo((-1.1106606272 + 1.23601476) / Math.sqrt(2.6746990867), 6);
  // a double-zero study is listed as omitted, never plotted
  await p.getByLabel('Plot data').fill(BUILTIN + '\nDZ, 0, 100, 0, 100');
  await p.locator('select').nth(0).selectOption('forest');
  await draw.click();
  await expect(p.locator('p[role=status]')).toHaveText('8 studies plotted; 1 omitted.');
  await expect(p.getByText('Row 9 (DZ): excluded: double-zero or double-full (drop00 = TRUE)')).toBeVisible();
});

test('forest plot: a label too long for the margin is marked as cut and kept in full in its tooltip', async ({ page }) => {
  await open(page);
  const p = section(page, 'Optional GLMM plots');
  await p.locator('summary').click();
  const long = ['Smith and Jones collaborative group 2010', 'Smith and Jones collaborative group 2014', 'Short 2019'];
  await p.getByLabel('Plot data').fill(long.map((l, i) => `${l}, ${i + 1}, 100, ${i + 4}, 100`).join('\n'));
  await p.getByLabel('Fitted log OR', { exact: true }).fill('-0.9');
  await p.getByLabel('Fitted log OR SE').fill('0.4');
  await p.getByLabel('Fitted tau²').fill('0');
  await p.getByRole('button', { name: 'Draw optional plot' }).click();
  const labels = p.locator('svg text[x="5"]').filter({ hasNotText: 'Pooled GLMM' });   // the study labels of the left margin
  await expect(labels).toHaveCount(3);
  // before the fix both long labels were printed as the same 22 characters with no sign that anything was cut
  for (let i = 0; i < 2; i++) {
    const shown = await labels.nth(i).evaluate((t) => t.childNodes[0].textContent);
    expect(shown.endsWith('…')).toBe(true);
    expect(shown.length).toBeLessThanOrEqual(22);
    await expect(labels.nth(i).locator('title')).toHaveText(long[i]);
  }
  expect(await labels.nth(2).evaluate((t) => t.childNodes[0].textContent)).toBe('Short 2019');
  await expect(p.locator('table tbody tr td:nth-child(2)')).toHaveText(long);
});

test('funnel and radial plots: the standard-error, variance and precision axes start at 0, with no negative tick', async ({ page }) => {
  await open(page);
  const p = section(page, 'Optional GLMM plots');
  await p.locator('summary').click();
  await p.getByRole('button', { name: 'Copy current Studies' }).click();
  await p.getByLabel('Fitted log OR', { exact: true }).fill('-1.236');
  await p.getByLabel('Fitted log OR SE').fill('0.3797');
  await p.getByLabel('Fitted tau²').fill('0');
  // tick labels: the vertical axis is printed at x = 115, the horizontal axis at y = 405 (plot height 340 + 65)
  const ticks = async (axis) => (await p.locator(axis === 'y' ? 'svg text[x="115"]' : 'svg text[y="405"]').allTextContents()).map(Number);
  for (const axis of ['sei', 'vi']) {
    await p.locator('select').nth(0).selectOption('funnel');
    await p.getByLabel('Funnel vertical axis').selectOption(axis);
    await p.getByRole('button', { name: 'Draw optional plot' }).click();
    const y = await ticks('y');
    expect(y).toHaveLength(5);
    expect(y[0]).toBe(0);                       // a standard error or a variance cannot be below 0
    expect(Math.min(...y)).toBe(0);
  }
  await p.locator('select').nth(0).selectOption('radial');
  await p.getByRole('button', { name: 'Draw optional plot' }).click();
  const x = await ticks('x');
  expect(x).toHaveLength(5);
  expect(Math.min(...x)).toBe(0);               // precision 1 / sqrt(vi + tau2)
});

test('rank-correlation test equals metafor::ranktest; diagnostics describe the last optional fit', async ({ page }) => {
  await open(page);
  const p = section(page, 'Optional GLMM batch 4 tools');
  await p.locator('summary').first().click();
  await p.getByRole('button', { name: 'Copy current Studies' }).click();
  const run = p.getByRole('button', { name: 'Run rank-correlation test' });
  await run.click();
  // R: es <- escalc(measure="OR", ..., add=1/2, to="only0"); ranktest(es$yi, es$vi): tau=-0.4285714 p=0.178869047619
  let o = JSON.parse(await p.locator('pre').first().textContent());
  expect(o).toMatchObject({ k: 8, method: 'exact', omitted: [] });
  expect(o.tau).toBeCloseTo(-0.4285714, 6);
  expect(o.p).toBeCloseTo(0.178869047619, 9);
  await p.getByLabel('Rank-test inference').selectOption('asymptotic');
  await expect(p.locator('pre').first()).toHaveText('Inputs changed. Run rank-correlation test to refresh.');
  await run.click();
  // R: ranktest(es$yi, es$vi, exact=FALSE): p=0.137645845518
  o = JSON.parse(await p.locator('pre').first().textContent());
  expect(o.method).toBe('asymptotic');
  expect(o.p).toBeCloseTo(0.137645845518, 7);
  // diagnostics
  await p.locator('summary').nth(1).click();
  const show = p.getByRole('button', { name: 'Show latest batch-1 diagnostics' });
  await show.click();
  await expect(p.locator('pre').nth(1)).toHaveText('Run a successful batch-1 optional analysis first.');
  const p1 = section(page, 'Optional GLMM parity tools');
  await p1.locator('summary').click();
  await p1.getByRole('button', { name: 'Run optional analysis' }).click();
  await show.click();
  const d = JSON.parse(await p.locator('pre').nth(1).textContent());
  expect(d).toMatchObject({ k: 8, gradientCertified: false });
  expect(d.theta).toBeCloseTo(-1.23601476, 6);
  // changing the optional analysis makes the diagnostics out of date
  await p1.getByLabel('Optional model').selectOption('CM.AL');
  await expect(p.locator('pre').nth(1)).toContainText('Batch-1 inputs or analysis changed');
});

test('saved draft: after a reload, Restore brings back the studies and the model and refits them', async ({ page }) => {
  await open(page);
  await fit(page, 'A, 1, 50, 3, 50\nB, 2, 60, 5, 61\nC, 0, 40, 4, 44', 'CM.AL');
  const shown = await card(page, 'OR (GLMM)').textContent();
  const shownCi = await card(page, '95% CI').textContent();
  await expect.poll(() => page.evaluate(() => (localStorage.getItem('alm-autosave:rare-events-glmm') || '').includes('CM.AL'))).toBe(true);
  await page.reload();
  await expect(card(page, 'k studies')).toHaveText('8');           // the built-in example again
  await expect(page.getByText(/Draft from .* ago found\. Restore\?/)).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.locator('#src')).toHaveValue('A, 1, 50, 3, 50\nB, 2, 60, 5, 61\nC, 0, 40, 4, 44');
  await expect(page.locator('#f-model')).toHaveValue('CM.AL');
  await expect(card(page, 'k studies')).toHaveText('3');
  await expect(card(page, 'OR (GLMM)')).toHaveText(shown);
  await expect(card(page, '95% CI')).toHaveText(shownCi);
  await expect(page.locator('#compare tbody tr').nth(0).locator('td').first()).toHaveText('GLMM CM.AL');
});

test('Check in R in the browser (WebR): the verdict is for the analysis on screen and is cleared when it changes', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'WebR start-up is slow; one engine is enough for the in-page R run');
  test.setTimeout(420_000);
  await open(page);
  await page.locator('#rcheck-webr').click();
  await expect(page.locator('#rcheck-status')).toContainText(/MATCH 11\/11$/, { timeout: 360_000 });
  await expect(page.locator('#rcheck-status')).toContainText('metafor');
  await expect(page.locator('#rcheck-out')).toContainText('OR (GLMM)');
  await expect(page.locator('#rcheck-out')).toContainText('IV tau^2');
  await page.locator('#f-model').selectOption('CM.AL');
  await expect(page.locator('#rcheck-status')).toHaveText('');
  await expect(page.locator('#rcheck-out')).toBeHidden();
});

test('Check in R (WebR) with CM.EL: R lacks the package, so the verdict says NOT CHECKED, not MISMATCH', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'WebR start-up is slow; one engine is enough for the in-page R run');
  test.setTimeout(420_000);
  await open(page);
  await page.locator('#f-model').selectOption('CM.EL');
  await page.locator('#rcheck-webr').click();
  const status = page.locator('#rcheck-status');
  await expect(status).toContainText(/agree/, { timeout: 360_000 });
  // rma.glmm(model = "CM.EL") needs BiasedUrn, which the WebR bundle does not have: nothing disagreed, the six
  // GLMM values were not compared. The status line must say that, not "MISMATCH 5/11 agree".
  await expect(status).not.toContainText('MISMATCH');
  await expect(status).toContainText('PARTIAL 5/5 agree');
  await expect(status).toContainText('NOT CHECKED');
  await expect(page.locator('#rcheck-out')).toContainText("PACKAGE NOT AVAILABLE: 'BiasedUrn'");
  await expect(page.locator('#rcheck-out')).not.toContainText('DIFFERS');
  await expect(page.locator('#rcheck-out')).toContainText('IV tau^2');
});

test('no page errors while every control is used', async ({ page }) => {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  await open(page);
  for (const m of ['CM.EL', 'CM.AL', 'UM.RS', 'UM.FS']) await page.locator('#f-model').selectOption(m);
  await page.locator('#alm-hero-mount select').selectOption('nissen2007');
  await page.locator('#alm-cite-btn').click();
  await expect(page.locator('#alm-cite-overlay')).toContainText('Stijnen T, Hamza TH, Ozdemir P');
  await page.locator('#alm-cite-close').click();
  await expect(page.locator('#alm-cite-overlay')).toHaveCount(0);
  for (const text of ['', 'x', 'A, 1, 2', 'A, 0, 10, 0, 10\nB, 0, 10, 0, 10', 'A, 9007199254740993, 9007199254740993, 1, 2\nB, 1, 2, 1, 2', HET, DS_B]) {
    await page.locator('#src').fill(text);
    for (const m of ['UM.FS', 'CM.EL', 'CM.AL', 'UM.RS']) { await page.locator('#f-model').selectOption(m); await page.locator('#btn-run').click(); }
  }
  await page.locator('#f-model').selectOption('UM.RS');
  await page.locator('#umrs-copy').click();
  await download(page, page.locator('#umrs-dl'));
  await page.locator('#f-model').selectOption('UM.FS');
  await download(page, page.locator('#rcheck-dl'));
  const p1 = section(page, 'Optional GLMM parity tools'), p2 = section(page, 'Optional study correction tools'),
    p3 = section(page, 'Optional GLMM plots'), p4 = section(page, 'Optional GLMM batch 4 tools');
  for (const s of [p1, p2, p3]) await s.locator('summary').click();
  await p4.locator('summary').first().click();
  await p4.locator('summary').nth(1).click();
  await page.locator('#umrs-panel summary').click();
  for (const s of [p1, p2, p3, p4]) await s.getByRole('button', { name: 'Copy current Studies' }).click();
  for (const model of ['UM.FS', 'CM.AL', 'CM.EL']) {
    await p1.getByLabel('Optional model').selectOption(model);
    for (const inf of ['z', 't']) for (const pi of ['no', 'yes']) for (const eff of ['no', 'yes']) {
      await p1.getByLabel('Additional coefficient inference').selectOption(inf);
      await p1.getByLabel('Prediction interval').selectOption(pi);
      await p1.getByLabel('Study effect table').selectOption(eff);
      await p1.getByRole('button', { name: 'Run optional analysis' }).click();
    }
  }
  for (const policy of ['only0', 'all', 'if0all', 'none']) {
    await p2.getByLabel('Correction policy').selectOption(policy);
    await p2.getByRole('button', { name: 'Calculate study effects' }).click();
  }
  await p2.getByRole('button', { name: 'Use matching batch-1 fit for residuals' }).click();
  await p2.getByRole('button', { name: 'Calculate study effects' }).click();
  await p3.getByRole('button', { name: 'Use batch-1 fit and studies' }).click();
  for (const kind of ['forest', 'funnel', 'labbe', 'radial']) for (const axis of ['sei', 'vi']) for (const centre of ['no', 'yes']) {
    await p3.locator('select').nth(0).selectOption(kind);
    await p3.getByLabel('Funnel vertical axis').selectOption(axis);
    await p3.getByLabel('Radial centering').selectOption(centre);
    await p3.getByRole('button', { name: 'Draw optional plot' }).click();
    await expect(p3.locator('svg circle')).toHaveCount(8);
  }
  for (const mode of ['exact', 'asymptotic']) {
    await p4.getByLabel('Rank-test inference').selectOption(mode);
    await p4.getByRole('button', { name: 'Run rank-correlation test' }).click();
  }
  await p4.getByRole('button', { name: 'Show latest batch-1 diagnostics' }).click();
  await page.locator('#umrs-copy-src').click();
  for (const level of ['95', '90', '0.95', 'abc']) {
    await page.locator('#umrs-level').fill(level);
    await page.locator('#umrs-run').click();
  }
  await page.locator('#umrs-level').fill('95');
  await page.locator('#umrs-run').click();
  await download(page, page.getByRole('button', { name: 'Download results (JSON)' }));
  expect(errors).toEqual([]);
});
