import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// nma-dose-response-app: outputs that asserted what the app never computed (lane nmaexp, 2026-11-14).
// Each check goes through the page the way a user does (click the control, read the download / the
// card), on the default sample (4 studies, 13 rows, dose-response arms):
//   * GRADE export: printed "Not serious" / "None detected" / "Overall Certainty: Moderate" for
//     judgements the app never makes, and "Participants: 13" (the row count; the data have no n);
//   * LaTeX table: printed literal "[CI]" and "ES" placeholders;
//   * "Use Pooled" read #pooledEffect, which does not exist, and the effect box was read-only;
//   * WebR card: Retry after a failed boot must not hang (it hung before #548; kept as a guard);
//   * WebR card: rows with no positive SE were sent to R with se = 0.1 substituted.

async function open(page) {
  await page.addInitScript(() => {
    localStorage.setItem('nma-quickstart-dismissed', 'true');
    localStorage.setItem('nma_wizard_dismissed', 'true');
  });
  await page.goto('/nma-dose-response-app/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window._nmaState && window._nmaState.wasm && window._nmaState.rawData.length > 0, null, { timeout: 60_000 });
}

async function tabOf(page, id) {
  const cat = await page.evaluate(i => {
    const el = document.getElementById(i);
    return el?.closest('[data-category]')?.getAttribute('data-category') || el?.closest('[data-main-content]')?.getAttribute('data-main-content') || null;
  }, id);
  expect(cat, `${id} sits in a panel under a main tab`).toBeTruthy();
  await page.locator(`.main-nav-tab[data-main-tab="${cat}"]`).click();
}

async function download(page, id) {
  await tabOf(page, id);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15_000 }), page.locator('#' + id).click()]);
  return { name: dl.suggestedFilename(), text: await readFile(await dl.path(), 'utf8') };
}

const NOT_ASSESSED = 'Not assessed — user must judge';

test('GRADE export asserts no judgement the app did not make', async ({ page }) => {
  await open(page);
  for (const id of ['exportGRADE', 'exportGRADEProfile']) {
    const { name, text } = await download(page, id);
    expect(name).toBe('GRADE_SoF_Table.md');
    for (const fabricated of ['Not serious', 'None detected', 'Moderate', '| Participants | 13 |']) {
      expect(text, `${id}: "${fabricated}" is a judgement or count the app never computed`).not.toContain(fabricated);
    }
    const row = d => (text.split('\n').find(l => l.startsWith(`| ${d} |`)) || '').split('|')[2]?.trim();
    expect(row('Studies')).toBe('4');
    for (const d of ['Risk of Bias', 'Inconsistency', 'Indirectness', 'Imprecision', 'Publication Bias']) {
      expect(row(d), `${id}: ${d}`).toBe(NOT_ASSESSED);
    }
    expect(row('Participants')).toMatch(/^Not available — the data have no participant counts \(13 data rows analysed\)$/);
    expect(text).toContain(`## Overall Certainty: ${NOT_ASSESSED}`);
    expect(text).toMatch(/No single pooled effect/);
  }
});

test('LaTeX table has no placeholders; heterogeneity values are the Diagnostics values', async ({ page }) => {
  await open(page);
  const { name, text } = await download(page, 'exportLatexTable');
  expect(name).toBe('meta_analysis_table.tex');
  expect(text).not.toContain('[CI]');
  expect(text).not.toMatch(/&\s*ES\s*&/);
  expect(text).not.toMatch(/&\s*(k|I²|τ²)\s*&/);
  expect(text).toMatch(/^Number of studies & 4 & --- \\\\$/m);
  // the default model is fixed-effect: no residual tau² is estimated, so none is printed
  expect(await page.evaluate(() => window._nmaState.randomEffects)).toBe(false);
  expect(text).toMatch(/^Residual \$\\tau\^2\$ & not estimated \(fixed-effect model\) & --- \\\\$/m);
  expect(text).toMatch(/No single pooled effect/);
  expect(text).not.toMatch(/Pooled Effect &/);
});

test('"Use Pooled" says there is no single pooled effect and leaves the effect box editable', async ({ page }) => {
  await open(page);
  await tabOf(page, 'calcNNTFromPooled');
  await page.locator('#calcNNTFromPooled').click();
  // app.js's showNotification (it replaces the inline one) writes into #notification-container
  await expect(page.locator('#notification-container')).toContainText('No single pooled effect');
  await expect(page.locator('#nntEffect')).toHaveValue('');
  await expect(page.locator('#nntEffect')).toBeEditable();
  await page.locator('#nntEffect').fill('0.8');
  await page.locator('#calcNNT').click();
  await expect(page.locator('#nntResults')).toBeVisible();
});

test('WebR card: Retry after a blocked webR never hangs', async ({ page }) => {
  // on the context, not the page: the site's service worker fetches the R files itself, and page.route does not see those
  await page.context().route(/\/r-shiny\/shinylive\/webr\//, r => r.abort());
  await open(page);
  await page.waitForSelector('#webrRunBtn', { state: 'attached', timeout: 30_000 });
  for (let click = 1; click <= 3; click++) {
    await page.evaluate(() => document.getElementById('webrRunBtn').click());
    await expect(page.locator('#webrRunBtn'), `click ${click} finishes`).toBeEnabled({ timeout: 30_000 });
    await expect(page.locator('#webrRunBtn')).toHaveText('Retry DL comparison');  // P61 F30 (30 Nov): the card is a DL comparison, not a validation
    await expect(page.locator('#webrResults')).toContainText('WebR Error');
  }
});

test('rows without a positive SE are refused, never sent to R with a substituted SE', async ({ page }) => {
  // Requirement: no row reaches R with an invented SE (formerly 0.1). Since P61 F03 (30 Nov) the CSV reader itself
  // refuses such rows (and names the row), so nothing is loaded and nothing is sent; before F03 the rows loaded and the
  // WebR card refused them. The requirement is unchanged; it is now enforced at input.
  await open(page);
  // the runner is stubbed: this check is about what would be SENT to R
  await page.evaluate(() => {
    window.__sent = [];
    window.AlmWebR = { runR: async o => { window.__sent.push(o.script); return { ok: false, error: 'stub runner' }; } };
  });
  await page.locator('.main-nav-tab[data-main-tab="data"]').click();
  await page.locator('#csvInput').fill('study,treatment,dose,effect,se\n' +
    'S1,Placebo,0,0,0.12\nS1,DrugA,5,0.28,\nS2,Placebo,0,0,0.11\nS2,DrugA,10,0.56,0\nS3,Placebo,0,0,0.10\nS3,DrugA,20,0.82,0.16');
  await page.locator('#runAnalysis').click();
  await expect(page.locator('body')).toContainText('positive finite SE required');
  expect(await page.evaluate(() => (window._nmaState.rawData || []).length), 'no rows loaded').toBe(0);
  await page.waitForSelector('#webrRunBtn', { state: 'attached', timeout: 30_000 });
  await page.evaluate(() => document.getElementById('webrRunBtn').click());
  await expect(page.locator('#webrRunBtn')).toBeEnabled({ timeout: 30_000 });
  expect(await page.evaluate(() => window.__sent.length), 'nothing was sent to R').toBe(0);
});

// Re-review lane rrev61 (F1-F3), fixed in lane nmaexp2 (2026-11-14): "Export LaTeX (.tex)" printed I²
// as a fraction ("0.931\%" beside Diagnostics' 93.1%), printed Q as N/A ("the network fit computes no
// global Q") beside Diagnostics' Global Q, and wrote literal "\n" sequences, so the file was one line.
// Heterogeneous data with random effects on (rrev61's probe data), and the default sample (fixed effect).
const HET_CSV = `study,treatment,dose,effect,se
S1,Placebo,0,0,0.02
S1,A,5,0.28,0.02
S1,D,5,0.15,0.02
S2,Placebo,0,0.02,0.02
S2,A,10,0.49,0.02
S3,Placebo,0,-0.03,0.02
S3,D,10,0.30,0.02
S3,A,40,1.30,0.02
S4,Placebo,0,0.01,0.02
S4,A,20,0.66,0.02
S4,D,20,0.41,0.02
S5,Placebo,0,0.04,0.02
S5,A,30,0.35,0.02
S5,D,40,0.52,0.12`;

for (const data of ['heterogeneous, random effects', 'default sample']) {
  test(`LaTeX document export: valid structure; Q, df and I² are the Diagnostics values (${data})`, async ({ page }) => {
    await open(page);
    if (data !== 'default sample') {
      await tabOf(page, 'csvInput');
      await page.locator('#csvInput').fill(HET_CSV);
      await tabOf(page, 'randomEffectsToggle');
      // the user clicks the toggle's label
      if (!(await page.locator('#randomEffectsToggle').isChecked())) await page.locator('label:has(#randomEffectsToggle)').click();
      await expect(page.locator('#randomEffectsToggle')).toBeChecked();
      await tabOf(page, 'runAnalysis');
      await page.locator('#runAnalysis').click();
      await expect.poll(() => page.evaluate(() => [window._nmaState.rawData.length, window._nmaState.randomEffects])).toEqual([14, true]);
    }
    const diag = await page.evaluate(() => Object.fromEntries(['diagQ', 'diagDf', 'diagQp', 'diagI2']
      .map(id => [id, document.getElementById(id).textContent.trim()])));
    for (const v of Object.values(diag)) expect(v, JSON.stringify(diag)).not.toBe('-');
    const { name, text } = await download(page, 'exportLatex');
    expect(name).toBe('nma-analysis.tex');
    expect(text).not.toMatch(/\\n(?![a-zA-Z])/);
    expect(text.split('\n').length).toBeGreaterThan(20);
    const body = text.split('\n').map(l => l.replace(/(?<!\\)%.*$/, '')).join('\n');
    expect(body.trimEnd().endsWith('\\end{document}')).toBe(true);
    const begins = [...body.matchAll(/\\begin\{([^}]*)\}/g)].map(m => m[1]);
    const ends = [...body.matchAll(/\\end\{([^}]*)\}/g)].map(m => m[1]);
    expect(ends.slice().sort()).toEqual(begins.slice().sort());
    const qLine = text.split('\n').find(l => l.includes('Global Q')) || '';
    const m = /: ([0-9.]+) \(df = (\d+), p = ([0-9.]+)\)/.exec(qLine);
    expect(m, qLine).toBeTruthy();
    // same numbers as the panel, to the panel's displayed precision
    const near = (exported, shown) => Math.abs(Number(exported) - Number(shown)) <= 0.5 * 10 ** -((shown.split('.')[1] || '').length) + 1e-12;
    expect(near(m[1], diag.diagQ), `Q ${m[1]} vs Diagnostics ${diag.diagQ}`).toBe(true);
    expect(Number(m[2]), `df vs Diagnostics ${diag.diagDf}`).toBe(Number(diag.diagDf));
    expect(near(m[3], diag.diagQp), `p ${m[3]} vs Diagnostics ${diag.diagQp}`).toBe(true);
    const i2Line = text.split('\n').find(l => l.startsWith('\\item $I^2$')) || '';
    expect(i2Line).toBe(`\\item $I^2$: ${diag.diagI2.replace('%', '\\%')}`);
  });
}

// agy review of #565 (MAJOR): when no treatment has residual df, the panel summed Q = 0 on df = 0 and
// showed "0.000 / 0.000 / 0.0%", and the export printed "Global Q ...: 0.000 (df = 0)", "I^2: 0.0%",
// "tau^2: 0.000" -- numbers for a heterogeneity that was never estimable. Both must now say not computed.
test('no residual df: Diagnostics and the LaTeX export never print heterogeneity numbers', async ({ page }) => {
  // Requirement: heterogeneity that was never estimable is never shown as numbers. Since P61's held fixes (30 Nov) the
  // default (auto) model refuses to fit a treatment with no eligible model, so on these data nothing is fitted:
  // Diagnostics shows '-', the export writes no file and says why (before, it fitted at 0 df and the export said
  // "not computed"). The old refusal text "Run an analysis first" was wrong after a run, so it is pinned as absent.
  await open(page);
  await tabOf(page, 'csvInput');
  await page.locator('#csvInput').fill('study,treatment,dose,effect,se\nS1,Placebo,0,0,0.1\nS1,A,10,0.3,0.1\nS2,Placebo,0,0,0.1\nS2,B,10,0.5,0.1');
  await tabOf(page, 'runAnalysis');
  await page.locator('#runAnalysis').click();
  await expect.poll(() => page.evaluate(() => window._nmaState.rawData.length)).toBe(4);
  for (const id of ['diagQ', 'diagDf', 'diagQp', 'diagI2']) await expect(page.locator('#' + id), id).toHaveText('-');
  // #918 gives the Placebo reference arm its (parameter-free) curve, so it is listed; no dosed treatment is fitted.
  expect(await page.evaluate(() => (window._nmaState.lastStats || []).filter(s => s.treatment !== 'Placebo').length), 'no fitted dosed treatment').toBe(0);
  await tabOf(page, 'exportLatex');
  // #918 gives the Placebo reference arm its parameter-free curve, so the export has one row and no heterogeneity: it
  // writes that file and says heterogeneity was not computed (it used to refuse: "no treatment has an eligible fitted model").
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#exportLatex').click()]);
  const tex = await readFile(await download.path(), 'utf8');
  expect(tex).toContain('Heterogeneity was not computed: no treatment has residual degrees of freedom.');
  expect(tex, 'no invented heterogeneity numbers').not.toMatch(/Global Q|\\tau\^2\s*=|I\^2\s*=/);
  await expect(page.locator('body')).not.toContainText('Run an analysis first');
});
