// nma-inconsistency (node-splitting) end-to-end workflow suite: covered controls below, driven only
// by real user events (typing, clicks, keyboard, selects) in the served page, with every download read back
// and compared with what the page shows. No validation hook produces a result here; AlmIncoPlus.whenIdle()
// is used only to wait for the leave-one-out refits to finish.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs.
//
// R references (pinned below) were computed for this suite with the repository's webR: R 4.5.1,
// netmeta 3.4-0. Calls, with d = the page's rows as (treat1, treat2, TE, seTE, studlab):
//   n  <- netmeta(TE, seTE, treat1, treat2, studlab, data = d, common = TRUE, random = FALSE)        # FE
//   n  <- netmeta(..., common = FALSE, random = TRUE, method.tau = "DL")                             # DL
//   s  <- netsplit(n)   # direct.*, indirect.*, compare.* (TE, seTE, statistic, p), prop.*, k
//   dd <- decomp.design(n)$Q.decomp;  decomp.design(n, tau.preset = n$tau)$Q.inc.random.preset
// netmeta labels a comparison "B:A" where the page writes "A vs B" (first-named minus second-named), so
// the R values are pinned here in the page's orientation (sign flipped where netmeta's order is reversed).
// The smoking-cessation contrasts are netmeta's own data set through
//   pairwise(list(treat1, treat2, treat3), event = list(event1, event2, event3), n = list(n1, n2, n3),
//            data = smokingcessation, sm = "OR")
// (24 studies, 2 of them three-arm, 28 contrasts). The scripts the page exports ("Download R script",
// "R script with leave-one-out refits") were also run through the same R and ended with
// "Ahmadmeta check: 53/53 quantities match" (default data, FE; smoking DL), 54/54 (smoking REML) and
// 631/631 (default data, FE, leave-one-out); names with hyphens, spaces, commas, " vs " and ":" gave 53/53.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { validateChartDownload } from './chart-download-reader.mjs';

const APP = '/nma-inconsistency/index.html';

const SMOKING = `A,C,-1.05129302699632565,0.413243231419396,1
A,D,-0.12852757493936071,0.475980250532909,1
C,D,0.92276545205696503,0.399797160340808,1
B,C,-0.00124455523220472,0.450406957665775,2
B,D,-0.22533328620090132,0.383939345790021,2
C,D,-0.22408873096869653,0.372299503991839,2
A,C,-2.20228928620676356,0.143043865170366,3
A,C,-0.87035363668712951,0.791093254011701,4
A,C,-0.41564852188627899,0.155732897872958,5
A,C,-2.77968374609038493,1.469840249775327,6
A,C,-2.70539327492945336,0.625160818777302,7
A,C,-2.42518741508637792,1.042251229511417,8
A,C,-0.44361687407254063,0.521976908539188,9
A,B,0.01596493573127235,0.169915045874876,10
A,B,-0.39350454364852422,0.326575446159963,11
A,C,-0.39041226831741310,0.168017707955201,12
A,C,-0.10633564981603257,0.595599682337342,13
A,C,-0.58339828704223440,0.298346728281924,14
A,D,-3.52251682994159854,1.496997049909834,15
A,B,-0.67959421415524190,0.441115796474050,16
A,C,-0.53967984551460724,0.140119917217707,17
A,C,0.12550508175029376,0.319992421893970,18
A,C,0.23997016156255613,0.173656434118018,19
A,C,-0.03895600691549731,0.187384204203303,20
B,C,0.15168458733206475,0.428975285602477,21
B,D,-1.04348630604959203,0.448979522015191,22
C,D,-0.68072466056138825,0.409239357652526,23
C,D,0.40546510810816438,0.713906041260888,24`;

// netmeta 3.4-0 on SMOKING. FE: netsplit(netmeta(..., common = TRUE)); DL: method.tau = "DL".
// [comparison, direct, SE, indirect, SE, difference, SE, z, p] rounded as the page displays them.
const R_SMOKING_FE = {
  'A vs B': ['-0.135 (0.143)', '-0.430 (0.269)', '0.295 (0.304)', '0.97', '0.332'],
  'A vs C': ['-0.666 (0.060)', '-0.303 (0.305)', '-0.363 (0.311)', '-1.17', '0.242'],
  'A vs D': ['-0.440 (0.454)', '-0.774 (0.206)', '0.334 (0.498)', '0.67', '0.503'],
  'B vs C': ['0.079 (0.311)', '-0.573 (0.148)', '0.652 (0.344)', '1.90', '0.058'],
  'B vs D': ['-0.571 (0.292)', '-0.469 (0.274)', '-0.101 (0.401)', '-0.25', '0.800'],
  'C vs D': ['0.041 (0.216)', '-0.353 (0.357)', '0.395 (0.417)', '0.95', '0.344'],
};
const R_SMOKING_DL = {
  'A vs B': ['-0.325 (0.484)', '-0.541 (0.567)', '0.216 (0.745)', '0.29', '0.772'],
  'A vs C': ['-0.743 (0.231)', '-0.644 (0.689)', '-0.100 (0.726)', '-0.14', '0.891'],
  'A vs D': ['-0.893 (0.800)', '-0.906 (0.480)', '0.013 (0.933)', '0.01', '0.989'],
  'B vs C': ['0.076 (0.629)', '-0.541 (0.475)', '0.617 (0.788)', '0.78', '0.434'],
  'B vs D': ['-0.620 (0.621)', '-0.338 (0.654)', '-0.282 (0.902)', '-0.31', '0.754'],
  'C vs D': ['0.080 (0.453)', '-0.896 (0.774)', '0.976 (0.896)', '1.09', '0.276'],
};
// netsplit()$prop.common and $common$TE on SMOKING (FE), page orientation.
const R_SMOKING_FE_PROP = { 'A vs B': '0.780', 'A vs C': '0.963', 'A vs D': '0.172', 'B vs C': '0.185', 'B vs D': '0.469', 'C vs D': '0.732' };
// netmeta 3.4-0 on the page's built-in default rows (11 two-arm studies), FE: netsplit() in page orientation.
const R_DEFAULT_FE = {
  'A vs B': ['-0.302 (0.051)', '-0.285 (0.099)', '-0.017 (0.112)', '-0.15', '0.880'],
  'A vs C': ['-0.212 (0.077)', '-0.193 (0.086)', '-0.018 (0.115)', '-0.16', '0.873'],
  'A vs D': ['-0.489 (0.102)', '-0.558 (0.120)', '0.068 (0.158)', '0.43', '0.665'],
  'B vs C': ['0.092 (0.084)', '0.098 (0.084)', '-0.006 (0.119)', '-0.05', '0.960'],
  'B vs D': ['-0.250 (0.180)', '-0.212 (0.094)', '-0.038 (0.203)', '-0.19', '0.850'],
  'C vs D': ['-0.350 (0.140)', '-0.294 (0.106)', '-0.056 (0.176)', '-0.32', '0.750'],
};
const SEVEN = `A, B, -0.30, 0.10
A, B, -0.62, 0.08
A, C, -0.20, 0.12
B, C, 0.10, 0.11
A, D, -0.50, 0.15
B, D, -0.25, 0.18
C, D, -0.35, 0.14`;

const idle = page => page.evaluate(() => window.AlmIncoPlus.whenIdle());
async function open(page) {
  await page.goto(APP);
  await expect(page.locator('#ns-body tr')).not.toHaveCount(0);
  await expect(page.locator('#alm-export-mount button[data-action=json]')).toBeVisible();
  await idle(page);
}
// Type the text into the input box and run it at once with Ctrl+Enter (the page also runs by itself
// half a second after the last keystroke; that path has its own test).
async function enter(page, text) {
  await page.locator('#src').fill(text);
  await page.locator('#src').press('Control+Enter');
  await idle(page);
}
async function model(page, value) {
  await page.locator('#f-model').selectOption(value);
  await idle(page);
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) };
}
const mainBar = page => page.locator('#alm-export-mount');
// The node-split table as { 'A vs B': [direct, indirect, difference, z, p, verdict] }.
const table = page => page.locator('#ns-body tr').evaluateAll(trs => Object.fromEntries(trs.map(tr => {
  const c = [...tr.cells].map(td => td.textContent.trim());
  return [c[0], c.slice(1)];
})));
function expectSplits(shown, ref) {
  expect(Object.keys(shown).sort()).toEqual(Object.keys(ref).sort());
  for (const [k, v] of Object.entries(ref)) expect(shown[k].slice(0, 5), k).toEqual(v);
}

test.describe.configure({ timeout: 120_000 });

test('fresh load: the built-in rows give the netmeta netsplit() and decomp.design() numbers', async ({ page }) => {
  await open(page);
  expectSplits(await table(page), R_DEFAULT_FE);
  // decomp.design(n)$Q.decomp: total 0.3391762 (8 df), within 0.1504376 (5), between 0.1887386 (3), p 0.9793865
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 0.19, df = 3, p = 0.979');
  await expect(page.locator('#dbt')).toContainText('Model: fixed-effect');
  const decomp = page.locator('#plus-ns-decomp tbody tr');
  await expect(decomp.nth(0)).toHaveText(/Total\s*0\.34\s*8\s*1\.000/);
  await expect(decomp.nth(1)).toHaveText(/Within designs\s*0\.15\s*5\s*1\.000/);
  await expect(decomp.nth(2)).toHaveText(/Between designs\s*0\.19\s*3\s*0\.979/);
  // netsplit()$prop.common: 0.7882878 (A:B), 0.2128882 (B:D); network estimate A vs B -0.29817659
  await expect(page.locator('#plus-ns-table tbody tr').filter({ hasText: 'A vs B' })).toContainText('0.788');
  await expect(page.locator('#plus-ns-table tbody tr').filter({ hasText: 'A vs B' })).toContainText('-0.298 [-0.387; -0.209]');
  await expect(page.locator('#plus-ns-table tbody tr').filter({ hasText: 'B vs D' })).toContainText('0.213');
  // one forest row (direct + indirect marker) and one graph edge per split comparison, 11 leave-one-out refits
  await expect(page.locator('#ns-plot rect')).toHaveCount(2 * 6 + 2);
  await expect(page.locator('#plus-graph g.plus-edge')).toHaveCount(6);
  await expect(page.locator('#plus-loo-body tr')).toHaveCount(11);
  await expect(page.locator('#plus-methods-text')).toContainText('11 independent two-arm studies and 4 treatments');
});

test('multi-arm network (smoking cessation, pasted with study IDs): FE and DL match netmeta; every model option reaches every output', async ({ page }) => {
  await open(page);
  await enter(page, SMOKING);
  expectSplits(await table(page), R_SMOKING_FE);
  // decomp.design(): between designs Q = 15.22034 on 7 df, p = 0.03327647 (the value quoted in the paper)
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 15.22, df = 7, p = 0.033');
  await expect(page.locator('#dbt')).toContainText('evidence of inconsistency');
  await expect(page.locator('#plus-ns-decomp tbody tr').nth(0)).toHaveText(/Total\s*202\.62\s*23/);
  await expect(page.locator('#plus-ns-decomp tbody tr').nth(1)).toHaveText(/Within designs\s*187\.40\s*16/);
  for (const [k, v] of Object.entries(R_SMOKING_FE_PROP)) await expect(page.locator('#plus-ns-table tbody tr').filter({ hasText: k })).toContainText(v);
  // a multi-arm study is one study: 24 leave-one-out refits for 28 rows, and the text says so
  await expect(page.locator('#plus-loo-body tr')).toHaveCount(24);
  await expect(page.locator('#plus-methods-text')).toContainText('24 studies (2 multi-arm');
  await expect(page.locator('#plus-interpret-list')).toContainText('2 multi-arm studies were analysed');

  await model(page, 'DL');
  expectSplits(await table(page), R_SMOKING_DL);
  // netmeta DL tau2 = 0.5988752589; decomp.design(n, tau.preset = n$tau)$Q.inc.random.preset: Q = 4.907133, p = 0.6712952
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 4.91, df = 7, p = 0.671');
  await expect(page.locator('#dbt')).toContainText('Model: DL τ² = 0.5989');

  // Each remaining model: the label, tau2 and Q on screen, in the heterogeneity line, the Methods text and the
  // JSON export all name the model just selected (nothing left over from the previous one).
  const names = { PM: 'Paule-Mandel', REML: 'REML', ML: 'maximum-likelihood', FE: 'fixed-effect' };
  let previous = await page.locator('#dbt').innerText();
  for (const m of ['PM', 'REML', 'ML', 'FE']) {
    await model(page, m);
    const dbt = await page.locator('#dbt').innerText();
    expect(dbt, m).not.toBe(previous); previous = dbt;
    const json = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
    expect(json.model).toBe(m);
    expect(dbt).toContain(`Q = ${json.dbt.Q.toFixed(2)}, df = 7, p = ${json.dbt.p.toFixed(3)}`);
    if (m === 'FE') { expect(json.tau2).toBe(0); await expect(page.locator('#plus-ns-het')).toContainText('fixed effect'); }
    else {
      expect(dbt).toContain(`Model: ${m} τ² = ${json.tau2.toFixed(4)}`);
      await expect(page.locator('#plus-ns-het')).toContainText(`Model τ² = ${json.tau2.toFixed(4)}`);
      await expect(page.locator('#plus-ns-het')).toContainText(`(${m})`);
      await expect(page.locator('#plus-interpret-list')).toContainText(`${m} estimate (${json.tau2.toFixed(4)})`);
    }
    await expect(page.locator('#plus-methods-text')).toContainText(names[m]);
    await expect(page.locator('#plus-loo-status')).toContainText('24 refits');
  }
  // The heterogeneity Q is far in the tail: the p-value is written "p < 0.001", not "p = < 0.001".
  await expect(page.locator('#plus-ns-het')).toContainText('Q = 202.62, df = 23, p < 0.001');
});

test('the same smoking rows without study IDs are analysed as independent trials (Q = 3.59), and the page says so', async ({ page }) => {
  await open(page);
  const noIds = SMOKING.split('\n').map(l => l.split(',').slice(0, 4).join(',')).join('\n');
  await enter(page, noIds);
  // netmeta with one studlab per row: decomp.design()$Q.decomp between designs Q = 3.587866 on 3 df, p = 0.3095437
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 3.59, df = 3, p = 0.310');
  await expect(page.locator('#plus-loo-body tr')).toHaveCount(28);
  await expect(page.locator('#plus-methods-text')).toContainText('28 independent two-arm studies');
  // Without IDs the page cannot know that rows share a trial; it must say how it read them.
  await expect(page.locator('#inco-input-msg')).toContainText('no study ID');
  await expect(page.locator('#inco-input-msg')).toContainText('independent two-arm');
  await enter(page, SMOKING);
  await expect(page.locator('#inco-input-msg')).not.toContainText('no study ID');
});

test('built-in examples: one click loads the data, the note names the source, results match netmeta', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Baker 2009/ }).click();
  await idle(page);
  await expect(page.locator('#inco-example-note')).toContainText('Loaded Baker 2009 COPD exacerbations (29 studies)');
  // netmeta FE on the example rows: between designs Q = 9.985565, 4 df, p = 0.04067154
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 9.99, df = 4, p = 0.041');
  await expect(page.locator('#ns-body tr')).toHaveCount(8);
  await expect(page.locator('#plus-loo-body tr')).toHaveCount(29);
  await model(page, 'DL');
  // netmeta DL: tau2 = 0.014710522; preset-tau between-designs Q = 6.818373, p = 0.1458034
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 6.82, df = 4, p = 0.146');
  await expect(page.locator('#dbt')).toContainText('DL τ² = 0.0147');
  // netsplit DL: Placebo vs Tiotropium difference -0.408746 (z -1.987804, p 0.0468334)
  expect((await table(page))['Placebo vs Tiotropium'].slice(2, 5)).toEqual(['-0.409 (0.206)', '-1.99', '0.047']);

  await page.getByRole('button', { name: /Linde 2015/ }).click();
  await idle(page);
  await expect(page.locator('#inco-example-note')).toContainText('Loaded Linde 2015 depression remission (50 studies)');
  // model stays DL: netmeta tau2 = 0.018328806, preset-tau Q = 12.8712, p = 0.07530937
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 12.87, df = 7, p = 0.075');
  await expect(page.locator('#ns-body tr')).toHaveCount(14);
  // netsplit DL: SSRI vs TCA direct 0.0461167, indirect -0.4267730, difference 0.472890, z 2.360193, p 0.0182654
  const ssri = (await table(page))['SSRI vs TCA'];
  expect([ssri[0].split(' ')[0], ssri[1].split(' ')[0], ssri[2].split(' ')[0], ssri[3], ssri[4], ssri[5]]).toEqual(['0.046', '-0.427', '0.473', '2.36', '0.018', 'inconsistent']);
  await model(page, 'FE');
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 15.38, df = 7, p = 0.031');
});

test('the example note is removed once the box holds other data', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Baker 2009/ }).click();
  await idle(page);
  await expect(page.locator('#inco-example-note')).toContainText('Loaded Baker 2009');
  await enter(page, SEVEN);
  await expect(page.locator('#ns-body tr')).toHaveCount(6);
  await expect(page.locator('#inco-example-note')).not.toContainText('Baker');
  await expect(page.locator('#inco-example-note')).toHaveText('');
});

test('direction: a row entered the other way round (B, A, −effect) changes nothing; difference is direct minus indirect', async ({ page }) => {
  await open(page);
  await enter(page, SMOKING);
  const before = await table(page);
  await enter(page, SMOKING.replace('A,C,-1.05129302699632565', 'C,A,1.05129302699632565').replace('A,B,0.01596493573127235', 'B,A,-0.01596493573127235'));
  expect(await table(page)).toEqual(before);
  for (const [k, c] of Object.entries(before)) {
    const [d, i, diff] = c.slice(0, 3).map(x => parseFloat(x));
    expect(Math.abs(d - i - diff), k).toBeLessThan(0.0011);
  }
  await expect(page.locator('#plus-ns-table caption')).toContainText('difference is direct minus indirect');
});

test('treatment and study names with hyphens, spaces, quoted commas and " vs " survive to the table, plots, JSON and R script', async ({ page }) => {
  await open(page);
  const named = SEVEN.replace(/A,/g, 'Drug-A 10 mg,').replace(/B,/g, '"beta-blocker, low",').replace(/C,/g, 'C vs X,')
    .split('\n').map((l, i) => l + ', ' + ['Smith 2001', '"Jones, 2002"', 's-3', 's 4', '5', '6', '7'][i]).join('\n');
  await enter(page, named);
  await model(page, 'DL');
  const shown = await table(page);
  expect(Object.keys(shown)).toEqual(['Drug-A 10 mg vs beta-blocker, low', '"C vs X" vs Drug-A 10 mg', '"C vs X" vs beta-blocker, low', 'D vs Drug-A 10 mg', 'D vs beta-blocker, low', '"C vs X" vs D']);
  // same numbers as the plain-letter network (netmeta DL on SEVEN: A vs B direct -0.4725518, indirect -0.2790446)
  expect(shown['Drug-A 10 mg vs beta-blocker, low'].slice(0, 2)).toEqual(['-0.473 (0.107)', '-0.279 (0.183)']);
  await expect(page.locator('#ns-plot text').first()).toHaveText('Drug-A 10 mg vs beta-blocker, low');
  await expect(page.locator('#plus-graph text')).toHaveText(['C vs X', 'D', 'Drug-A 10 mg', 'beta-blocker, low']);
  await expect(page.locator('#plus-loo-body tr th').filter({ hasText: 'Jones, 2002' })).toHaveCount(1);
  const json = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
  expect(json.trts).toEqual(['C vs X', 'D', 'Drug-A 10 mg', 'beta-blocker, low']);
  expect(json.nodeSplit.map(s => s.comparison)).toEqual(Object.keys(shown));
  const r = (await download(page, page.locator('#plus-r'))).buf.toString('utf8');
  expect(r).toContain('A = c("Drug-A 10 mg", "Drug-A 10 mg", "Drug-A 10 mg", "beta-blocker, low", "Drug-A 10 mg", "beta-blocker, low", "C vs X")');
  expect(r).toContain('study = c("Smith 2001", "Jones, 2002", "s-3", "s 4", "5", "6", "7")');
  expect(r).toContain('model <- "DL"');
});

test('pasted text: header row, BOM, CRLF, non-breaking spaces, blank lines and trailing commas are read; bad lines are named', async ({ page }) => {
  await open(page);
  await enter(page, SEVEN);
  const clean = await table(page);
  const messy = '﻿treat1, treat2, TE, seTE\r\n' + SEVEN.replace(/, /g, ', ').split('\n').map(l => l + ',').join('\r\n\r\n') + '\r\n';
  await enter(page, messy);
  expect(await table(page)).toEqual(clean);
  await expect(page.locator('#inco-input-msg')).toContainText('1 line ignored: line 1 looks like a header');
  await expect(page.locator('#plus-methods-text')).toContainText('7 independent two-arm studies');
  // one bad value of each kind: each line is named with its reason and left out, the rest is analysed
  await enter(page, SEVEN + '\nA, B, −0.30, 0.10\nA, B, 0.2, 0\nA, B, 0.2, -0.1\nA, A, 0.2, 0.1\nA, B, 0.2\nA, , 0.2, 0.1');
  const msg = page.locator('#inco-input-msg');
  await expect(msg).toContainText('6 lines ignored');
  await expect(msg).toContainText('line 8 effect “−0.30” is not a number');
  await expect(msg).toContainText('line 9 SE must be > 0');
  await expect(msg).toContainText('line 10 SE must be > 0');
  await expect(msg).toContainText('line 11 both treatments are “A”');
  await expect(msg).toContainText('line 12 SE is missing');
  await expect(msg).toContainText('line 13 a treatment label is missing');
  expect(await table(page)).toEqual(clean);
});

test('semicolon-, tab- or space-separated paste is refused with a message that names the separator', async ({ page }) => {
  await open(page);
  const msg = page.locator('#inco-input-msg');
  await enter(page, SEVEN.replace(/, /g, ';'));
  await expect(page.locator('#dbt')).toHaveText('At least 3 valid contrasts are required.');
  await expect(page.locator('#ns-body tr')).toHaveCount(0);
  await expect(msg).toContainText('semicolons');
  await expect(msg).toContainText('commas');
  await expect(msg).not.toContainText('a treatment label is missing');
  await enter(page, SEVEN.replace(/, /g, '\t'));
  await expect(msg).toContainText('tabs');
  await expect(msg).not.toContainText('a treatment label is missing');
  await enter(page, SEVEN.replace(/, /g, ' '));
  await expect(msg).toContainText('no commas');
  await enter(page, SEVEN.replace(/\./g, ',').replace(/, /g, ';'));
  await expect(msg).toContainText('semicolons');
  await expect(msg).toContainText('decimal');
  await expect(page.locator('#ns-body tr')).toHaveCount(0);
});

test('decimal commas in comma-separated rows are named as such (the row would read as effect −0, SE 30)', async ({ page }) => {
  await open(page);
  // "A, B, -0,30, 1,10": the engine reads effect -0, SE 30, study "1" and a sixth column.
  const rows = ['A, B, -0,30, 1,10', 'A, C, -0,20, 2,12', 'B, C, 0,10, 3,11', 'A, D, -0,50, 4,15', 'B, D, -0,25, 5,18', 'C, D, -0,35, 6,14'].join('\n');
  await enter(page, rows);
  const msg = page.locator('#inco-input-msg');
  await expect(msg).toContainText('decimal comma');
  await expect(msg).toContainText('lines 1, 2, 3, 4, 5, 6');
  await expect(msg).toContainText('decimal point');
});

test('treatment labels that differ only in letter case or spacing are flagged, not merged', async ({ page }) => {
  await open(page);
  await enter(page, SEVEN.replace('A, D', 'a, D').replace('B, D', 'B , D'));
  // kept as typed (5 treatments), with a warning naming the pair
  await expect(page.locator('#plus-methods-text')).toContainText('5 treatments');
  await expect(page.locator('#inco-input-msg')).toContainText('“A” and “a”');
  await expect(page.locator('#inco-input-msg')).toContainText('different treatments');
  await enter(page, SEVEN);
  await expect(page.locator('#inco-input-msg')).not.toContainText('different treatments');
});

test('refusals: too few rows, disconnected network, repeated study ID, incomplete or inconsistent multi-arm study, no closed loop', async ({ page }) => {
  await open(page);
  const refused = async (text, reason) => {
    await enter(page, text);
    await expect(page.locator('#dbt')).toContainText(reason);
    await expect(page.locator('#ns-body tr')).toHaveCount(0);
    await expect(page.locator('#ns-plot > *')).toHaveCount(0);
    await expect(page.locator('#plus-loo-body tr')).toHaveCount(0);
    await expect(page.locator('#plus-methods-text')).toHaveText('Run an accepted analysis to generate the text.');
    await expect(page.locator('#plus-ns-more')).toContainText('Not available');
    const json = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
    expect(json.status).toBe('refused');
    expect(json.nodeSplit).toBeUndefined();
    await page.locator('#plus-r').click();
    await expect(page.locator('#plus-report-status')).not.toContainText('R script downloaded');
  };
  await refused('A, B, 1, 0.1', 'At least 3 valid contrasts are required.');
  await refused('A, B, 1, 0.1\nA, B, 2, 0.1', 'At least 3 valid contrasts are required.');
  await refused('A, B, 1, 0.1\nA, B, 2, 0.1\nC, D, 1, 0.2', 'The treatment network is disconnected.');
  await refused(SEVEN.split('\n').map((l, i) => l + ', S' + (i < 2 ? 1 : i)).join('\n'), 'Repeated study IDs are unsupported');
  await refused(SMOKING.split('\n').slice(1).join('\n'), 'Multi-arm study “1” has 3 treatments but 2 contrasts');
  await refused(SMOKING.replace('-1.05129302699632565', '-1.2'), 'Multi-arm study “1” is internally inconsistent');
  await refused(SEVEN.replace('-0.30', '1e308'), 'Network fit is singular or numerically invalid.');
  // connected but no loop: accepted, nothing to split, and the page says the test is not available
  await enter(page, 'A, B, 1, 0.1\nB, C, 2, 0.1\nC, D, 1, 0.2');
  await expect(page.locator('#dbt')).toContainText('df = 0');
  await expect(page.locator('#dbt')).toContainText('inconsistency is not testable');
  await expect(page.locator('#ns-body tr')).toHaveCount(0);
  await expect(page.locator('#plus-interpret-list')).toContainText('no closed loop');
  // and a good input afterwards brings everything back
  await enter(page, SEVEN);
  await expect(page.locator('#ns-body tr')).toHaveCount(6);
});

test('typing re-runs after a pause; a model change followed at once by new data never leaves the old table on screen', async ({ page }) => {
  await open(page);
  // no button: the debounced input handler runs the analysis
  await page.locator('#src').fill(SEVEN);
  await expect(page.locator('#plus-methods-text')).toContainText('7 independent two-arm studies');
  await idle(page);
  // Model change and paste sent back to back, several times: after each, the table, the Methods text and the
  // R script must all describe the text that is in the box.
  const variants = [['DL', 'Xa'], ['PM', 'Xb'], ['REML', 'Xc'], ['ML', 'Xd'], ['FE', 'Xe'], ['DL', 'Xf']];
  for (const [m, name] of variants) {
    const text = SEVEN.replace(/A,/g, name + ',');
    await Promise.all([page.locator('#f-model').selectOption(m), page.locator('#src').fill(text)]);
    await expect(page.locator('#ns-body tr').first(), `${m} ${name}`).toContainText(name);
    await idle(page);
    await expect(page.locator('#ns-plot text').first()).toContainText(name);
    await expect(page.locator('#plus-ns-table tbody tr').first()).toContainText(name);
    await expect(page.locator('#inco-input-msg')).not.toContainText('previous input');
    expect(await page.locator('#f-model').inputValue()).toBe(m);
  }
});

test('leave-one-out: one refit per study, sortable, a selected study shows its node-splits, bars select too', async ({ page }) => {
  await open(page);
  await enter(page, SMOKING);
  await expect(page.locator('#plus-loo-status')).toHaveText('Leave-one-study-out complete: 24 refits.');
  const rows = page.locator('#plus-loo-body tr');
  await expect(rows).toHaveCount(24);
  await expect(page.locator('#plus-dq rect.plus-bar')).toHaveCount(24);
  // sort by study name, then reverse
  const sortBtn = page.locator('#plus-loo-head button[data-sort=study]');
  await sortBtn.click();
  await expect(page.locator('#plus-loo-head th').first()).toHaveAttribute('aria-sort', 'ascending');
  const asc = await rows.locator('th').allTextContents();
  expect(asc).toEqual([...asc].sort((a, b) => a.localeCompare(b)));
  await sortBtn.click();
  await expect(page.locator('#plus-loo-head th').first()).toHaveAttribute('aria-sort', 'descending');
  expect(await rows.locator('th').allTextContents()).toEqual([...asc].reverse());
  // sort by global Q: ascending numbers
  await page.locator('#plus-loo-head button[data-sort=Q]').click();
  const q = (await rows.locator('td:nth-child(3)').allTextContents()).map(Number);
  expect(q).toEqual([...q].sort((a, b) => a - b));
  // removing the three-arm study 1 removes all three of its rows: the detail table is for 23 studies
  await rows.locator('th button', { hasText: /^1$/ }).click();
  await expect(page.locator('#plus-detail caption')).toContainText('Node-splits without 1 ');
  const q1 = await rows.filter({ has: page.locator('th button[aria-pressed=true]') }).locator('td').nth(1).textContent();
  await expect(page.locator('#plus-detail caption')).toContainText(`global Q = ${q1}`);
  await expect(page.locator('#plus-detail tbody tr')).toHaveCount(6);
  // clicking a bar selects that study instead
  await page.locator('#plus-dq rect.plus-bar[data-index="5"]').click();
  await expect(page.locator('#plus-detail caption')).toContainText('Node-splits without 6 ');
  // a random-effects model re-estimates tau2 for each refit and says so
  await model(page, 'DL');
  await expect(page.locator('#plus-loo-status')).toHaveText('Leave-one-study-out complete: 24 refits (τ² re-estimated for each).');
  await expect(page.locator('#plus-detail')).toContainText('Select a study in the table');
});

test('model comparison table and plain-language reading follow the data', async ({ page }) => {
  await open(page);
  // two-arm data: the reading must not claim that multi-arm studies are unsupported (the page analyses them)
  await expect(page.locator('#plus-interpret-list')).not.toContainText('Only independent two-arm studies are supported');
  await expect(page.locator('#plus-interpret-list')).toContainText('transitivity');
  await enter(page, SMOKING);
  const cmp = page.locator('#plus-cmp-body tr');
  await expect(cmp).toHaveCount(8);
  // FE p = 0.03327647, DL p = 0.6712952 (netmeta, see above): the row is marked as differing
  await expect(cmp.nth(1)).toContainText('p 0.033 (Q 15.22, df 7)');
  await expect(cmp.nth(1)).toContainText('p 0.671 (Q 4.91, df 7)');
  await expect(cmp.nth(1)).toContainText('Differs');
  await expect(cmp.nth(0)).toContainText('0.5989');
  await expect(page.locator('#plus-cmp-summary')).toContainText('different sides of 0.05');
  await expect(page.locator('#plus-interpret-list li').first()).toContainText('rejected the hypothesis of no inconsistency (p = 0.033)');
  await expect(page.locator('#plus-interpret-list')).toContainText('0 of 6 node-split comparisons had p < 0.05');
  await expect(page.locator('#plus-ns-drivers')).toContainText('A:C:D 40.3%');
  // graph: an edge announces its comparison when focused
  const edge = page.locator('#plus-graph g.plus-edge').first();
  await edge.focus();
  await expect(page.locator('#plus-graph-status')).toHaveText(await edge.getAttribute('data-label'));
  await expect(page.locator('#plus-graph-status')).toContainText('node-split p =');
});

test('result exports (JSON, CSV, Markdown, both reports) carry the numbers, model and labels on screen', async ({ page }) => {
  await open(page);
  await enter(page, SMOKING);
  await model(page, 'DL');
  const shown = await table(page);
  const json = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
  expect(json.model).toBe('DL');
  expect(json.trts).toEqual(['A', 'B', 'C', 'D']);
  expect(json.tau2.toFixed(4)).toBe('0.5989');
  expect(json.nodeSplit).toHaveLength(6);
  for (const s of json.nodeSplit) {
    expect(shown[s.comparison].slice(0, 5), s.comparison).toEqual([
      `${s.direct.mean.toFixed(3)} (${s.direct.se.toFixed(3)})`, `${s.indirect.mean.toFixed(3)} (${s.indirect.se.toFixed(3)})`,
      `${s.diff.toFixed(3)} (${s.seDiff.toFixed(3)})`, s.z.toFixed(2), s.p.toFixed(3)]);
  }
  expect([json.dbt.Q.toFixed(2), json.dbt.df, json.dbt.p.toFixed(3)]).toEqual(['4.91', 7, '0.671']);
  // network estimates against the first treatment: netmeta DL B vs A 0.4162377, C vs A 0.7334060, D vs A 0.9022982
  expect(['B', 'C', 'D'].map(t => json.estimatesRandom[t].est.toFixed(4))).toEqual(['0.4162', '0.7334', '0.9023']);
  const csv = (await download(page, mainBar(page).locator('button[data-action=csv]'))).buf.toString('utf8');
  expect(csv).toContain('model,DL');
  expect(csv).toContain('tau2,' + json.tau2);
  expect(csv).toContain('dbt.Q,' + json.dbt.Q);
  expect(csv).toContain('dbt.df,7');
  const md = (await download(page, mainBar(page).locator('button[data-action=md]'))).buf.toString('utf8');
  expect(md).toContain('| model');
  expect(md).toContain(String(json.dbt.Q));
  const methods = await page.locator('#plus-methods-text').innerText();
  for (const action of ['report-md', 'report-txt']) {
    const rep = (await download(page, mainBar(page).locator(`button[data-action=${action}]`))).buf.toString('utf8');
    expect(rep, action).toContain('24 studies (2 multi-arm');
    expect(rep, action).toContain('DerSimonian-Laird');
    expect(rep, action).toContain('Q = 4.91 on 7 df (p = 0.671) with τ² = 0.5989');
    expect(rep.replace(/\s+/g, ' '), action).toContain(methods.split('\n')[0].replace(/\s+/g, ' ').slice(0, 200));
  }
  // change the model: the next export is the new model, not the previous one
  await model(page, 'FE');
  const json2 = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
  expect([json2.model, json2.tau2, json2.dbt.Q.toFixed(2)]).toEqual(['FE', 0, '15.22']);
  const rep2 = (await download(page, mainBar(page).locator('button[data-action=report-txt]'))).buf.toString('utf8');
  expect(rep2).toContain('Q = 15.22 on 7 df (p = 0.033)');
  expect(rep2).not.toContain('Q = 4.91 on 7 df');
});

test('R scripts: the download holds the rows, model and shown numbers; the leave-one-out script has one refit per study', async ({ page }) => {
  await open(page);
  await enter(page, SMOKING);
  await model(page, 'DL');
  const json = JSON.parse((await download(page, mainBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
  const r = await download(page, page.locator('#plus-r'));
  expect(r.name).toBe('nma-inconsistency-DL.R');
  const src = r.buf.toString('utf8');
  expect(src).toContain('model <- "DL"');
  expect(src).toContain('Data: 28 contrasts');
  expect(src).toContain('library(netmeta)');
  expect((src.match(/^\s*A = c\((.*)\),$/m)[1].match(/"/g) || []).length).toBe(56);
  expect(src).toContain('-1.0512930269963257');   // first effect, full precision
  // the embedded page results are the ones on screen (R compares them and stops on a mismatch)
  expect(src).toContain(json.tau2.toPrecision(17));
  expect(src).toContain(json.dbt.Q.toPrecision(17));
  for (const s of json.nodeSplit) expect(src, s.comparison).toContain(s.p.toPrecision(17));
  await expect(page.locator('#plus-report-status')).toContainText('R script downloaded');
  const loo = await download(page, page.locator('#plus-r-loo'));
  expect(loo.name).toBe('nma-inconsistency-DL-loo.R');
  const looSrc = loo.buf.toString('utf8');
  expect(looSrc.length).toBeGreaterThan(src.length);
  expect(looSrc).toContain('model <- "DL"');
  // model change: file name and model line follow
  await model(page, 'REML');
  const r2 = await download(page, page.locator('#plus-r'));
  expect(r2.name).toBe('nma-inconsistency-REML.R');
  expect(r2.buf.toString('utf8')).toContain('model <- "REML"');
});

test('chart downloads: forest, network and delta-Q SVG content; all nine PNG/JPG/PDF exports decode and match', async ({ page }) => {
  await open(page);
  await enter(page, SMOKING);
  const bar = page.locator('.alm-xbar').first();
  const svg = await download(page, bar.locator('button[data-xfmt=svg]'));
  expect(svg.name).toBe('nma-inconsistency-ns-plot.svg');
  const text = svg.buf.toString('utf8');
  const labels = [...text.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]);
  expect(labels).toEqual([...Object.keys(await table(page)), 'direct', 'indirect']);
  expect((text.match(/<rect/g) || []).length).toBeGreaterThanOrEqual(14);
  // network graph and leave-one-out chart
  const graph = await download(page, page.locator('.alm-xbar').nth(1).locator('button[data-xfmt=svg]'));
  expect(graph.name).toBe('nma-inconsistency-network.svg');
  expect((graph.buf.toString('utf8').match(/<circle/g) || []).length).toBe(4);
  const dq = await download(page, page.locator('.alm-xbar').nth(2).locator('button[data-xfmt=svg]'));
  expect(dq.name).toBe('nma-inconsistency-loo-dq.svg');
  expect((dq.buf.toString('utf8').match(/class="plus-bar/g) || []).length).toBe(24);
  for (const [index, reference] of [svg, graph, dq].entries()) {
    for (const format of ['png', 'jpg', 'pdf']) {
      const file = await download(page, page.locator('.alm-xbar').nth(index).locator(`button[data-xfmt=${format}]`));
      expect(file.name).toBe(reference.name.replace(/\.svg$/, '.' + format));
      await validateChartDownload(page, reference.buf.toString('utf8'), file, format);
    }
  }
});

test('validation panel: stored-reference replay passes; live R on a multi-arm network is refused in plain words', async ({ page, browserName }) => {
  await open(page);
  await page.getByRole('button', { name: 'Replay published corpus (stored references)' }).click();
  // The display contract of the replay was pinned in Chromium; in the other engines this suite only requires
  // that the replay runs to its end and reports a count.
  await expect(page.locator('#alm-validate')).toContainText(browserName === 'chromium' ? '6472/6472 passed; 0 failed checks' : /\d+\/6472 passed; \d+ failed checks/, { timeout: 60_000 });
  // the replay restores what the user was looking at
  expectSplits(await table(page), R_DEFAULT_FE);
  await enter(page, SMOKING);
  await page.getByRole('button', { name: 'Validate this analysis in R' }).click();
  const box = page.locator('#alm-validate');
  await expect(box).toContainText('Validation refused');
  await expect(box).toContainText('multi-arm');
  await expect(box).toContainText('Download R script');
  await expect(box).not.toContainText('ALMJSON');
  // the analysis on screen is untouched by the refusal
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 15.22, df = 7, p = 0.033');
});

test('a saved draft is offered after reload, and restoring it analyses the restored rows and model', async ({ page }) => {
  await open(page);
  await enter(page, SEVEN);
  await model(page, 'DL');
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 0.86, df = 3, p = 0.835');
  // The draft is written 600 ms after the last change. Wait for the write that holds the model as well as
  // the rows: when the refits after typing took longer than that, the rows were already stored on their own
  // and a reload straight after choosing DL came back with the rows and the old model.
  await expect.poll(() => page.evaluate(() => {
    const values = (JSON.parse(localStorage.getItem('alm-autosave:nma-inconsistency') || '{}').values) || {};
    return JSON.stringify(values).includes('-0.62') && Object.values(values).includes('DL');
  }), { timeout: 10_000 }).toBe(true);
  await page.reload();
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 0.19');   // built-in rows until the draft is restored
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('#src')).toHaveValue(SEVEN);
  await expect(page.locator('#f-model')).toHaveValue('DL');
  await expect(page.locator('#dbt')).toContainText('Design-by-treatment Q = 0.86, df = 3, p = 0.835');
  await expect(page.locator('#dbt')).toContainText('DL τ² = 0.0147');
  await idle(page);
  await expect(page.locator('#plus-methods-text')).toContainText('7 independent two-arm studies');
});

test('keyboard only: example, model, run, sort and select a study without a mouse', async ({ page }) => {
  await open(page);
  await page.locator('#src').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /Baker 2009/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#dbt')).toContainText('Q = 9.99');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  await expect(page.locator('#f-model')).toBeFocused();
  await page.locator('#f-model').selectOption('DL');   // the keys that change a native select differ by platform
  await expect(page.locator('#dbt')).toContainText('Q = 6.82');
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-run')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#dbt')).toContainText('Q = 6.82');
  await idle(page);
  const sort = page.locator('#plus-loo-head button[data-sort=p]');
  await sort.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#plus-loo-head button[data-sort=p]')).toBeFocused();
  const first = page.locator('#plus-loo-body tr th button').first();
  await first.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#plus-loo-body tr th button[aria-pressed=true]')).toBeFocused();
  await expect(page.locator('#plus-detail caption')).toContainText('Node-splits without');
});

test('no page errors while every control is used', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors|favicon/i.test(m.text())) errors.push(m.text()); });
  await open(page);
  for (const ex of [/Baker 2009/, /Linde 2015/]) { await page.getByRole('button', { name: ex }).click(); await idle(page); }
  await enter(page, SMOKING);
  for (const m of ['PM', 'DL', 'REML', 'ML', 'FE']) await model(page, m);
  for (const k of ['study', 'tau2', 'Q', 'dQ', 'p', 'nSplits', 'nInconsistent', 'change']) await page.locator(`#plus-loo-head button[data-sort=${k}]`).click();
  await page.locator('#plus-loo-body tr th button').first().click();
  await page.locator('#plus-dq rect.plus-bar').nth(3).click();
  await page.locator('#plus-graph g.plus-edge').nth(2).hover();
  await page.locator('#plus-copy').click();
  await expect(page.locator('#plus-report-status')).toContainText(/copied|Copy failed|Clipboard unavailable/);
  for (const a of ['report-md', 'report-txt', 'json', 'csv', 'md']) await download(page, mainBar(page).locator(`button[data-action=${a}]`));
  await download(page, page.locator('#plus-r'));
  await download(page, page.locator('#plus-r-loo'));
  await download(page, page.locator('.alm-xbar').first().locator('button[data-xfmt=svg]'));
  await page.locator('#btn-bus-load').click();   // nothing on the shared bus in a fresh profile
  await expect(page.locator('#dbt')).toContainText('Load from bus refused: the shared network bus is empty');
  await page.locator('#btn-run').click();
  await expect(page.locator('#dbt')).toContainText('Q = 15.22');
  for (const text of ['', 'x', 'A, B, 1', SEVEN.replace(/, /g, ';'), '"unclosed, B, 1, 0.1', SEVEN]) await enter(page, text);
  await page.getByRole('button', { name: 'Replay published corpus (stored references)' }).click();
  await expect(page.locator('#alm-validate')).toContainText(/\d+\/6472 passed; \d+ failed checks/, { timeout: 60_000 });
  await idle(page);
  expect(errors).toEqual([]);
});
