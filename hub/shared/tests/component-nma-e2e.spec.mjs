// component-nma end-to-end workflow suite: every control of the component network meta-analysis page (main
// panel and the multi-arm panel), driven only by real user events (typing, selects, clicks, keyboard) in the
// served page, with every download read back and compared with what the page shows. No validation hook
// (__almCnmaLoad, _almLastCnma, AlmCnmaMultiarm.last) is called here.
//
// Reference numbers were made in the repo's webR (R 4.5.1, netmeta 3.4-0) and are pinned at the page's display
// rounding; the R call is given next to each block. For the multi-arm panel the page's full-precision CSV was
// also compared value by value with discomb()/netcomb() output (largest scaled difference 3e-14 over 392
// values on Linde2016, 1e-14 over 488 values on the whole Linde2016 network).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const DEFAULT = `drug+exercise | control | -0.45 | 0.12
drug | control | -0.30 | 0.10
exercise | control | -0.20 | 0.11
drug+education | control | -0.40 | 0.14
drug+exercise+education | control | -0.55 | 0.15
exercise+education | control | -0.30 | 0.13
drug | exercise | -0.12 | 0.10
drug+exercise | drug | -0.18 | 0.11`;
const MULTIARM_HEADER = 'study | treat1 | treat2 | TE | seTE';
const MULTIARM = `Abel 2001 | drug | placebo | -0.32 | 0.212
Abel 2001 | drug+exercise | placebo | -0.50 | 0.224
Abel 2001 | drug+exercise | drug | -0.18 | 0.235
Baker 2004 | exercise | placebo | 0.10 | 0.187
Cruz 2008 | drug | placebo | -0.25 | 0.245
Cruz 2008 | exercise | placebo | -0.22 | 0.255
Cruz 2008 | drug+exercise | placebo | -0.47 | 0.265
Cruz 2008 | exercise | drug | 0.03 | 0.255
Cruz 2008 | drug+exercise | drug | -0.22 | 0.265
Cruz 2008 | drug+exercise | exercise | -0.25 | 0.274
Dahl 2010 | drug+education | drug | -0.12 | 0.212
Evans 2012 | education | placebo | -0.08 | 0.235
Evans 2012 | exercise+education | placebo | -0.31 | 0.235
Evans 2012 | exercise+education | education | -0.23 | 0.245
Ford 2015 | drug+exercise | exercise | -0.35 | 0.200
Gray 2017 | drug+exercise+education | placebo | -0.95 | 0.219
Hale 2019 | drug | placebo | -0.75 | 0.205`;
// netmeta's own component example: data(Linde2016), the 41 studies of the "face" subset used in ?netcomb
// (id, treat1, treat2, lnOR, selnOR; values rounded to 6 decimals). Names carry hyphens, spaces and " + ".
const LINDE = `16 | Face-to-face PST | Face-to-face PST + SSRI | -0.237672 | 0.408287
16 | SSRI | Face-to-face PST | 0.643137 | 0.418367
16 | SSRI | Face-to-face PST + SSRI | 0.405465 | 0.491596
17 | TCA | Placebo | 1.080594 | 0.292270
18 | TCA | Placebo | 0.537101 | 0.348037
20 | TCA | SSRI | -0.008584 | 0.389420
22 | TCA | SSRI | 0.042560 | 0.350104
23 | TCA | SSRI | -0.231221 | 0.219334
24 | Face-to-face PST | Placebo | 1.393842 | 0.549792
24 | TCA | Face-to-face PST | -0.482005 | 0.522214
24 | TCA | Placebo | 0.911836 | 0.536560
26 | SSRI | Placebo | 0.412250 | 0.197766
29 | TCA | SSRI | 0.895013 | 0.410150
30 | NaSSa | rMAO-A | 0.068993 | 0.397588
31 | TCA | Placebo | 0.679519 | 0.323663
33 | TCA | rMAO-A | 0.543770 | 0.224443
34 | TCA | SSRI | -0.230691 | 0.341233
73 | Hypericum | Placebo | 0.295150 | 0.380691
79 | Other face-to-face | UC | 0.273696 | 0.357227
82 | Face-to-face interpsy | Face-to-face interpsy + SSRI | -0.554079 | 0.187087
82 | SSRI | Face-to-face interpsy | 0.622047 | 0.190474
82 | SSRI | Face-to-face interpsy + SSRI | 0.067968 | 0.183500
83 | Low-dose SARI | NaSSa | 0.523444 | 0.390696
83 | TCA | Low-dose SARI | 0.818399 | 0.311601
83 | TCA | NaSSa | 1.341843 | 0.422159
84 | Other face-to-face | UC | 0.704320 | 0.342762
86 | No contact CBT | UC | 0.452028 | 0.348132
88 | Low-dose SARI | NaSSa | 0.946778 | 0.368015
90 | TCA | SSRI | 0.587787 | 0.446029
91 | TCA | rMAO-A | 0.309413 | 0.351971
94 | TCA | SSRI | 0.402325 | 0.322267
95 | TCA | SSRI | 0.359902 | 0.347304
96 | TCA | SSRI | -0.615537 | 0.530694
100 | TCA | SSRI | -0.382035 | 0.262057
103 | Face-to-face CBT | Other face-to-face | -0.039296 | 0.352975
104 | Face-to-face CBT | Other face-to-face | -0.065457 | 0.351214
104 | Face-to-face CBT | UC | 0.553385 | 0.360336
104 | Other face-to-face | UC | 0.618842 | 0.354853
105 | TCA | SSRI | -0.067823 | 0.223459
107 | Face-to-face CBT | UC | 0.723919 | 0.618527
110 | Remote CBT | UC | 0.468593 | 0.204366
112 | SSRI | SNRI | -0.344242 | 0.225376
113 | TCA | Low-dose SARI | -0.070530 | 0.265603
114 | Low-dose SARI | NaSSa | 0.000000 | 0.730297
115 | Remote CBT | UC | 1.018312 | 0.435304
116 | SSRI | NaSSa | 0.806476 | 0.758758
117 | SSRI | Face-to-face CBT + SSRI | -2.890372 | 0.921954
118 | Face-to-face PST | UC | 0.039221 | 0.339447
120 | TCA | SSRI | 0.022431 | 0.259621
121 | Low-dose SARI | NaSSa | 1.034074 | 0.454097
123 | SSRI | NaSSa | -0.470336 | 0.287808`;

async function open(page) {
  await page.goto('/component-nma/index.html');
  await expect(page.locator('#alm-export-mount [data-action="json"]')).toBeVisible();
  await expect(page.locator('#btn-bus-load')).toBeVisible();
  await expect(page.locator('#comp-body tr')).toHaveCount(3);
  await expect(page.locator('#cma-status')).toHaveText('Not calculated.');
}
const fitButton = (page) => page.getByRole('button', { name: 'Fit', exact: true });
const rows = (page, id) => page.locator(`#${id} tr`).evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((c) => c.textContent)));
const head = (page, id) => page.locator(`#${id} th`).allTextContents();
async function enter(page, text) {
  await page.locator('#src').fill(text);
  await fitButton(page).click();
}
async function setNumber(page, id, value) {
  await page.locator('#' + id).fill(value);
  await page.locator('#' + id).press('Tab');
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), buf: readFileSync(await d.path()) };
}
const exportBar = (page) => page.locator('#alm-export-mount');
const status = (page) => page.locator('#fit-status');
const multiFit = (page) => page.getByRole('button', { name: 'Fit with multi-arm studies', exact: true });
const csvRows = (buf) => buf.toString('utf8').trim().split('\n').map((l) => l.split(','));

test.describe.configure({ timeout: 120_000 });

test('built-in example: components, implied interventions, heterogeneity and network as netmeta::discomb', async ({ page }) => {
  await open(page);
  // discomb(TE, seTE, treat1, treat2, studlab = 1:8, inactive = "control"), random effects
  expect(await head(page, 'comp-head')).toEqual(['Component', 'Effect', 'SE', '95% CI']);
  expect(await rows(page, 'comp-body')).toEqual([
    ['drug', '-0.289', '0.058', '[-0.402, -0.175]'],
    ['education', '-0.108', '0.097', '[-0.298, 0.082]'],
    ['exercise', '-0.177', '0.053', '[-0.280, -0.074]']]);
  await expect(page.locator('#intervention-heading')).toHaveText('Implied intervention effects vs control');
  expect(await rows(page, 'int-body')).toEqual([
    ['drug', '-0.289', '[-0.402, -0.175]'],
    ['drug+education', '-0.397', '[-0.572, -0.222]'],
    ['drug+education+exercise', '-0.574', '[-0.742, -0.405]'],
    ['drug+exercise', '-0.466', '[-0.630, -0.302]'],
    ['education+exercise', '-0.285', '[-0.459, -0.111]'],
    ['exercise', '-0.177', '[-0.280, -0.074]']]);
  await expect(page.locator('#het-summary')).toHaveText('Random-effects model. Additive Q = 0.120, df = 5, p = 0.9997; τ² = 0.0000, τ = 0.0000; I² = 0.0% (95% CI 0.0% to 74.6%).');
  await expect(page.locator('#additivity-summary')).toHaveText('Standard NMA: Q = 0.052, df = 2, p = 0.9744. Additivity test (additive vs standard model): Q difference = 0.068, df = 3, p = 0.9954.');
  await expect(page.locator('#network-summary')).toHaveText('Network: k = 8 studies, m = 8 pairwise comparisons, n = 7 treatments, d = 8 designs, c = 3 components, s = 1 subnetwork.');
  await expect(page.locator('#inactive')).toHaveValue('control');
  await expect(page.locator('#inactive option')).toHaveText(['None (all components active)', 'control', 'drug', 'education', 'exercise']);
});

test('model, confidence level, preset tau and z/p columns: each changes the tables as discomb does', async ({ page }) => {
  await open(page);
  await page.locator('#model').selectOption('common');
  await expect(page.locator('#het-summary')).toContainText('Common-effect model.');
  expect((await rows(page, 'comp-body'))[0]).toEqual(['drug', '-0.289', '0.058', '[-0.402, -0.175]']); // tau = 0: same as random
  await page.locator('#model').selectOption('random');
  // discomb(..., inactive = "control", level.ma = 0.9, tau.preset = 0.1)
  await setNumber(page, 'level', '0.9');
  expect(await head(page, 'comp-head')).toEqual(['Component', 'Effect', 'SE', '90% CI']);
  expect(await head(page, 'int-head')).toEqual(['Intervention', 'Effect', '90% CI']);
  expect((await rows(page, 'comp-body'))[0]).toEqual(['drug', '-0.289', '0.058', '[-0.384, -0.194]']);
  await expect(page.locator('#het-summary')).toContainText('I² = 0.0% (90% CI 0.0% to 68.4%)');
  await setNumber(page, 'tau-preset', '0.1');
  await expect(page.locator('#het-summary')).toHaveText('Random-effects model. Additive Q = 0.120, df = 5, p = 0.9997; τ = 0.1000 (preset), τ² = 0.0100; I² = 0.0% (90% CI 0.0% to 68.4%).');
  expect(await rows(page, 'comp-body')).toEqual([
    ['drug', '-0.287', '0.078', '[-0.416, -0.158]'],
    ['education', '-0.109', '0.123', '[-0.310, 0.093]'],
    ['exercise', '-0.177', '0.070', '[-0.293, -0.061]']]);
  await page.locator('#show-tests').check();
  expect(await head(page, 'comp-head')).toEqual(['Component', 'Effect', 'SE', '90% CI', 'z', 'p']);
  expect(await rows(page, 'comp-body')).toEqual([
    ['drug', '-0.287', '0.078', '[-0.416, -0.158]', '-3.66', '0.0003'],
    ['education', '-0.109', '0.123', '[-0.310, 0.093]', '-0.88', '0.3768'],
    ['exercise', '-0.177', '0.070', '[-0.293, -0.061]', '-2.51', '0.0121']]);
  expect((await rows(page, 'int-body'))[2]).toEqual(['drug+education+exercise', '-0.572', '[-0.748, -0.397]', '-5.37', '< 0.0001']);
  // With the preset the common-effect model still uses tau = 0.
  await page.locator('#model').selectOption('common');
  expect((await rows(page, 'comp-body'))[0].slice(0, 4)).toEqual(['drug', '-0.289', '0.058', '[-0.384, -0.194]']);
  // Invalid option values are refused and leave no table behind.
  await page.locator('#model').selectOption('random');
  for (const [id, value, message] of [['level', '95', 'Confidence level must be a number strictly between 0 and 1.'], ['level', '0', 'Confidence level must be a number strictly between 0 and 1.']]) {
    await setNumber(page, id, value);
    await expect(status(page)).toContainText(message);
    await expect(page.locator('#comp-body tr')).toHaveCount(0);
    expect(await head(page, 'comp-head')).toEqual(['Component', 'Effect', 'SE', '95% CI']);
  }
  await setNumber(page, 'level', '0.95');
  await setNumber(page, 'tau-preset', '-0.1');
  await expect(status(page)).toContainText('Preset τ must be blank or a non-negative number.');
  await expect(page.locator('#comp-body tr')).toHaveCount(0);
  await setNumber(page, 'tau-preset', '');
  await expect(status(page)).toBeHidden();
  await expect(page.locator('#comp-body tr')).toHaveCount(3);
});

test('requested combinations and comparisons: as netmeta netcomplex and netcomparison', async ({ page }) => {
  await open(page);
  await setNumber(page, 'level', '0.9');
  await setNumber(page, 'tau-preset', '0.1');
  await page.locator('#show-tests').check();
  await page.locator('#complex-src').fill('drug+exercise+education\nDrug + Education');
  await page.locator('#complex-src').press('Tab');
  await page.locator('#compare-src').fill('drug+exercise | education\ndrug | control');
  await page.locator('#compare-src').press('Tab');
  // netcomplex(x, c("drug+exercise+education", "drug+education")); netcomparison(x, c("drug+exercise", "drug"), c("education", "control"))
  await expect(page.locator('#complex-heading')).toHaveText('Requested combinations vs control');
  expect(await rows(page, 'complex-body')).toEqual([
    ['drug+exercise+education', '-0.572', '0.107', '[-0.748, -0.397]', '-5.37', '< 0.0001'],
    ['drug+education', '-0.396', '0.112', '[-0.580, -0.211]', '-3.53', '0.0004']]);
  expect(await rows(page, 'compare-body')).toEqual([
    ['drug+exercise vs education', '-0.355', '0.209', '[-0.699, -0.012]', '-1.70', '0.0888'],
    ['drug vs control', '-0.287', '0.078', '[-0.416, -0.158]', '-3.66', '0.0003']]);
  const j = JSON.parse((await download(page, exportBar(page).locator('[data-action="json"]'))).buf.toString('utf8'));
  expect(j.complex.map((r) => [r.name, r.est.toFixed(3), r.se.toFixed(3)])).toEqual([['drug+exercise+education', '-0.572', '0.107'], ['drug+education', '-0.396', '0.112']]);
  expect(j.comparisons.map((r) => [r.treat1, r.treat2, r.est.toFixed(3)])).toEqual([['drug+exercise', 'education', '-0.355'], ['drug', 'control', '-0.287']]);
  // Refusals name the request.
  for (const [id, text, message] of [
    ['complex-src', 'drug+yoga', 'Unknown component "yoga" in requested combination "drug+yoga". Components: drug, education, exercise.'],
    ['complex-src', 'control', 'Requested combination "control" has no active component.'],
    ['compare-src', 'drug vs exercise', 'Each comparison needs exactly two sides: combination 1 | combination 2.'],
    ['compare-src', 'drug+exercise | exercise+drug', 'both sides have identical components']]) {
    await page.locator('#complex-src').fill('');
    await page.locator('#compare-src').fill('');
    await page.locator('#' + id).fill(text);
    await fitButton(page).click();
    await expect(status(page), text).toContainText(message);
    await expect(page.locator('#comp-body tr'), text).toHaveCount(0);
    await expect(page.locator('#complex-block'), text).toBeHidden();
  }
});

test('inactive treatment: None, another label, a detected placebo, and a label that is not in the data', async ({ page }) => {
  await open(page);
  // discomb(..., inactive = NULL): control is a fourth component.
  await page.locator('#inactive').selectOption('');
  await expect(page.locator('#intervention-heading')).toHaveText('Implied intervention effects vs no components');
  expect(await rows(page, 'comp-body')).toEqual([
    ['control', '0.028', '0.121', '[-0.209, 0.265]'],
    ['drug', '-0.271', '0.096', '[-0.459, -0.083]'],
    ['education', '-0.100', '0.102', '[-0.301, 0.100]'],
    ['exercise', '-0.163', '0.080', '[-0.320, -0.006]']]);
  await expect(page.locator('#het-summary')).toContainText('Additive Q = 0.066, df = 4');
  await expect(page.locator('#network-summary')).toContainText('c = 4 components');
  await page.locator('#inactive').selectOption('education');
  await expect(page.locator('#intervention-heading')).toHaveText('Implied intervention effects vs education');
  expect((await rows(page, 'comp-body')).map((r) => r[0])).toEqual(['control', 'drug', 'exercise']);
  // The explicit choice survives a data edit that keeps the label.
  await enter(page, DEFAULT + '\ndrug | control | -0.31 | 0.2');
  await expect(page.locator('#inactive')).toHaveValue('education');
  // A placebo-like label without "control" is pre-selected, and the page says so.
  await page.reload();
  await open(page);
  await enter(page, DEFAULT.replace(/control/g, 'Placebo'));
  await expect(page.locator('#inactive')).toHaveValue('placebo');
  await expect(page.locator('#inactive-note')).toContainText('Detected placebo-like label "placebo" without control');
  await expect(page.locator('#intervention-heading')).toHaveText('Implied intervention effects vs placebo');
  expect((await rows(page, 'comp-body'))[0]).toEqual(['drug', '-0.289', '0.058', '[-0.402, -0.175]']);
  // No "control" and no placebo-like label: the selector still reads "control", which is not in the data.
  // netmeta refuses that (Argument 'inactive' must be "drug", "education", "exercise", or "usual care"). The page
  // fits with every component active (the numbers of inactive = NULL above); it must say so and not label the
  // effects "vs control".
  await enter(page, DEFAULT.replace(/control/g, 'usual care'));
  await expect(page.locator('#inactive')).toHaveValue('control');
  expect((await rows(page, 'comp-body')).map((r) => r[0])).toEqual(['drug', 'education', 'exercise', 'usual care']);
  expect((await rows(page, 'comp-body'))[3]).toEqual(['usual care', '0.028', '0.121', '[-0.209, 0.265]']);
  await expect(page.locator('#intervention-heading')).toHaveText('Implied intervention effects vs no components');
  await expect(page.locator('#inactive-note')).toBeVisible();
  await expect(page.locator('#inactive-note')).toContainText('"control" is not in the data');
  const j = JSON.parse((await download(page, exportBar(page).locator('[data-action="json"]'))).buf.toString('utf8'));
  expect(j.inactive).toBe('');
  expect(j.comps).toEqual(['drug', 'education', 'exercise', 'usual care']);
  // A comparison against the absent label is refused, not read as "no components".
  await page.locator('#compare-src').fill('drug | control');
  await fitButton(page).click();
  await expect(status(page)).toContainText('Unknown component "control"');
  await page.locator('#compare-src').fill('');
  // Choosing the real inactive label gives the default numbers under the right heading.
  await page.locator('#inactive').selectOption('usual care');
  await expect(page.locator('#inactive-note')).toBeHidden();
  await expect(page.locator('#intervention-heading')).toHaveText('Implied intervention effects vs usual care');
  expect((await rows(page, 'comp-body'))[0]).toEqual(['drug', '-0.289', '0.058', '[-0.402, -0.175]']);
});

test('component names with hyphens, spaces and spaced plus signs give the same fit under their own names', async ({ page }) => {
  await open(page);
  const named = DEFAULT.replace(/drug/g, 'Drug-A 10 mg').replace(/exercise/g, 'Aerobic exercise').replace(/\+/g, ' + ').replace(/control/g, 'Usual care');
  await enter(page, named);
  await page.locator('#inactive').selectOption('usual care');
  expect(await rows(page, 'comp-body')).toEqual([
    ['aerobic exercise', '-0.177', '0.053', '[-0.280, -0.074]'],
    ['drug-a 10 mg', '-0.289', '0.058', '[-0.402, -0.175]'],
    ['education', '-0.108', '0.097', '[-0.298, 0.082]']]);
  expect((await rows(page, 'int-body')).map((r) => r[0])).toEqual(['aerobic exercise', 'aerobic exercise+drug-a 10 mg', 'aerobic exercise+drug-a 10 mg+education',
    'aerobic exercise+education', 'drug-a 10 mg', 'drug-a 10 mg+education']);
  expect((await rows(page, 'int-body'))[2]).toEqual(['aerobic exercise+drug-a 10 mg+education', '-0.574', '[-0.742, -0.405]']);
  await page.locator('#complex-src').fill('Drug-A 10 mg + Education');
  await fitButton(page).click();
  expect(await rows(page, 'complex-body')).toEqual([['drug-a 10 mg+education', '-0.397', '0.089', '[-0.572, -0.222]']]);
  // Labels differing only in case are one component; markup in a label is shown as text.
  await page.locator('#complex-src').fill('');
  await enter(page, DEFAULT.replace('drug | control', 'Drug | CONTROL').replace(/education/g, '<b>edu</b>'));
  await page.locator('#inactive').selectOption('control');
  expect((await rows(page, 'comp-body')).map((r) => r[0])).toEqual(['<b>edu</b>', 'drug', 'exercise']);
  await expect(page.locator('#comp-body b')).toHaveCount(0);
});

test('exports: JSON, CSV, Markdown and the reports carry the numbers, labels and options on screen', async ({ page }) => {
  await open(page);
  await setNumber(page, 'level', '0.9');
  await setNumber(page, 'tau-preset', '0.1');
  await page.locator('#show-tests').check();
  const comp = await rows(page, 'comp-body'), int = await rows(page, 'int-body');
  const json = await download(page, exportBar(page).locator('[data-action="json"]'));
  expect(json.name).toBe('component-nma.json');
  const j = JSON.parse(json.buf.toString('utf8'));
  expect([j.model, j.level, j.tau_preset, j.inactive]).toEqual(['random', 0.9, 0.1, 'control']);
  expect(j.comps).toEqual(comp.map((r) => r[0]));
  for (const [name, est, se, ci, z, p] of comp) {
    const c = j.components[name], t = j.component_tests[name];
    expect([c.est.toFixed(3), c.se.toFixed(3), `[${t.lo.toFixed(3)}, ${t.hi.toFixed(3)}]`, t.z.toFixed(2), t.p.toFixed(4)]).toEqual([est, se, ci, z, p]);
  }
  expect(Object.keys(j.combinations)).toEqual(int.map((r) => r[0]));
  for (const [name, est, ci] of int) {
    const t = j.combination_tests[name];
    expect([j.combinations[name].est.toFixed(3), `[${t.lo.toFixed(3)}, ${t.hi.toFixed(3)}]`]).toEqual([est, ci]);
  }
  const net = j.network;
  await expect(page.locator('#network-summary')).toHaveText(`Network: k = ${net.k} studies, m = ${net.m} pairwise comparisons, n = ${net.n} treatments, d = ${net.d} designs, c = ${net.c} components, s = ${net.s} subnetwork.`);
  await expect(page.locator('#het-summary')).toContainText(`Additive Q = ${j.Q.toFixed(3)}, df = ${j.df}, p = ${j.pval_Q.toFixed(4)}; τ = ${j.tau.toFixed(4)} (preset), τ² = ${j.tau2.toFixed(4)}`);
  await expect(page.locator('#additivity-summary')).toContainText(`Q difference = ${j.Q_diff.toFixed(3)}, df = ${j.df_Q_diff}, p = ${j.pval_Q_diff.toFixed(4)}`);

  const csv = await download(page, exportBar(page).locator('[data-action="csv"]'));
  expect(csv.name).toBe('component-nma.csv');
  const kv = new Map(csv.buf.toString('utf8').split('\r\n').slice(1).map((l) => { const i = l.indexOf(','); return [l.slice(0, i), l.slice(i + 1)]; }));
  expect([kv.get('model'), kv.get('level'), kv.get('tau_preset'), kv.get('inactive')]).toEqual(['random', '0.9', '0.1', 'control']);
  expect(Number(kv.get('components.drug.est'))).toBe(j.components.drug.est);
  expect(Number(kv.get('combination_tests.drug+education+exercise.hi'))).toBe(j.combination_tests['drug+education+exercise'].hi);
  const md = await download(page, exportBar(page).locator('[data-action="md"]'));
  expect(md.name).toBe('component-nma.md');
  expect(md.buf.toString('utf8')).toMatch(/\| components\.exercise\.se\s+\| 0\.0704/);
  const report = await download(page, exportBar(page).locator('[data-action="report-md"]'));
  expect(report.name).toBe('component-nma-report.md');
  expect(report.buf.toString('utf8')).toContain('# Component NMA');
  expect(report.buf.toString('utf8')).toMatch(/\| level\s+\| 0\.9\s+\|/);
  const txt = await download(page, exportBar(page).locator('[data-action="report-txt"]'));
  expect(txt.name).toBe('component-nma-report.txt');
  expect(txt.buf.toString('utf8')).toContain(`components.drug.est: ${j.components.drug.est}`);

  // After a refused fit there is no result to export (JSON null; the reports say "No results yet"), not the previous run.
  await enter(page, 'drug | control | -0.3 | 0.1');
  await expect(page.locator('#comp-body tr')).toHaveCount(0);
  expect(JSON.parse((await download(page, exportBar(page).locator('[data-action="json"]'))).buf.toString('utf8'))).toBeNull();
  expect((await download(page, exportBar(page).locator('[data-action="report-txt"]'))).buf.toString('utf8')).toContain('No results yet');
});

test('pasted data in other layouts: refused with a lasting message that names the line, or read to the same numbers', async ({ page }) => {
  await open(page);
  const refused = [
    ['decimal commas', DEFAULT.replace(/(\d)\.(\d)/g, '$1,$2'), /line 1: effect '-0,45' is not a number/],
    ['comma separated', DEFAULT.replace(/ \| /g, ', '), /line 1: expected 4 fields separated by \| \(found 1\)/],
    ['tab separated', DEFAULT.replace(/ \| /g, '\t'), /line 1: expected 4 fields/],
    ['semicolons', DEFAULT.replace(/ \| /g, '; '), /line 1: expected 4 fields/],
    ['minus sign U+2212', DEFAULT.replace(/-0/g, '−0'), /line 1: effect '−0\.45' is not a number/],
    ['header row', 'treat1 | treat2 | TE | seTE\n' + DEFAULT, /line 1: effect 'TE' is not a number/],
    ['study column', MULTIARM_HEADER + '\nS1 | drug | control | -0.3 | 0.1\nS2 | exercise | control | -0.2 | 0.1', /line 1: expected 4 fields separated by \| \(found 5\)/],
    ['trailing separator', DEFAULT.replace(/$/gm, ' |'), /line 1: expected 4 fields separated by \| \(found 5\)/],
    ['thousands separator', DEFAULT.replace('-0.45', '1,000.5'), /line 1: effect '1,000\.5' is not a number/],
    ['hexadecimal literal', DEFAULT.replace('0.12', '0x1'), /line 1: SE '0x1' is not a positive number/],
    ['SE zero', DEFAULT.replace('0.10', '0'), /line 2: SE '0' is not a positive number/],
    ['negative SE', DEFAULT.replace('0.10', '-0.10'), /line 2: SE '-0\.10' is not a positive number/],
    ['NA effect', DEFAULT.replace('-0.30', 'NA'), /line 2: effect 'NA' is not a number/],
    ['same arm twice', DEFAULT + '\ndrug+exercise | exercise+drug | 0.1 | 0.1', /line 9: both arms have the same components/],
    ['repeated component', DEFAULT + '\n\ndrug+drug | control | 0.1 | 0.1', /line 10: empty or repeated component in 'drug\+drug'/],
    ['empty component', DEFAULT + '\ndrug+ | control | 0.1 | 0.1', /line 9: empty or repeated component/],
  ];
  for (const [name, text, message] of refused) {
    await enter(page, text);
    await expect(status(page), name).toBeVisible();
    await expect(status(page), name).toContainText('Not calculated: Invalid contrast input');
    await expect(status(page), name).toHaveText(message);
    await expect(page.locator('#comp-body tr'), name).toHaveCount(0);
    await expect(page.locator('#forest > *'), name).toHaveCount(0);
  }
  // The message is still there after the toast has gone.
  await page.waitForTimeout(3200);
  await expect(status(page)).toContainText('Not calculated: Invalid contrast input');
  const same = [
    ['BOM and CRLF', '﻿' + DEFAULT.replace(/\n/g, '\r\n')],
    ['non-breaking spaces', DEFAULT.replace(/ \| /g, ' | ')],
    ['blank lines', '\n' + DEFAULT.split('\n').join('\n\n') + '\n\n'],
    ['no spaces', DEFAULT.replace(/ \| /g, '|')],
    ['exponent notation', DEFAULT.replace('-0.45', '-4.5e-1').replace('0.12', '1.2E-1')],
  ];
  for (const [name, text] of same) {
    await enter(page, text);
    await expect(status(page), name).toBeHidden();
    expect(await rows(page, 'comp-body'), name).toEqual([
      ['drug', '-0.289', '0.058', '[-0.402, -0.175]'],
      ['education', '-0.108', '0.097', '[-0.298, 0.082]'],
      ['exercise', '-0.177', '0.053', '[-0.280, -0.074]']]);
  }
});

test('edge cases: too few rows, saturated and unidentifiable designs, values out of range', async ({ page }) => {
  await open(page);
  const L = DEFAULT.split('\n');
  await enter(page, L[1]);
  await expect(status(page)).toHaveText('Not calculated: At least 2 valid contrasts are required.');
  // Two rows, two components: saturated; heterogeneity is not estimable and the page says so.
  await enter(page, L[1] + '\n' + L[2]);
  expect(await rows(page, 'comp-body')).toEqual([['drug', '-0.300', '0.100', '[-0.496, -0.104]'], ['exercise', '-0.200', '0.110', '[-0.416, 0.016]']]);
  await expect(page.locator('#het-summary')).toHaveText('Random-effects model. Additive Q = 0.000, df = 0: heterogeneity is not estimable (no residual degrees of freedom).');
  // The same row twice is two studies of one comparison.
  await enter(page, L[1] + '\n' + L[1]);
  expect(await rows(page, 'comp-body')).toEqual([['drug', '-0.300', '0.071', '[-0.439, -0.161]']]);
  await expect(page.locator('#network-summary')).toContainText('k = 2 studies, m = 2 pairwise comparisons, n = 2 treatments, d = 1 designs');
  for (const [name, text, message] of [
    ['components always together', 'drug+exercise | control | -0.45 | 0.12\ndrug+exercise | control | -0.40 | 0.10\ndrug+exercise | control | -0.5 | 0.2', 'Components are not identifiable from the contrasts.'],
    ['disconnected', DEFAULT + '\nx | y | 0.1 | 0.1\nx | y | 0.2 | 0.1', 'Components are not identifiable from the contrasts.'],
    ['huge SEs', DEFAULT.replace(/0\.1(\d)/g, '1e15$1'), 'Effects or SEs exceed the supported numerical range.'],
    ['tiny SEs', DEFAULT.replace(/0\.1(\d)/g, '1e-20$1'), 'Effects or SEs exceed the supported numerical range.']]) {
    await enter(page, text);
    await expect(status(page), name).toContainText(message);
    await expect(page.locator('#comp-body tr'), name).toHaveCount(0);
    await expect(page.locator('#het-summary'), name).toHaveText('');
  }
});

test('stale state: typing in the data box withdraws the results; option changes refit at once', async ({ page }) => {
  await open(page);
  await setNumber(page, 'level', '0.9');
  await page.locator('#show-tests').check();
  await page.locator('#complex-src').fill('drug+education');
  await page.locator('#complex-src').press('Tab');
  await expect(page.locator('#complex-block')).toBeVisible();
  await page.locator('#src').fill(DEFAULT + '\ndrug | control | -0.3');   // an unfinished ninth row
  for (const id of ['comp-body', 'int-body', 'complex-body']) await expect(page.locator(`#${id} tr`)).toHaveCount(0);
  await expect(page.locator('#forest > *')).toHaveCount(0);
  await expect(page.locator('#complex-block')).toBeHidden();
  for (const id of ['het-summary', 'additivity-summary', 'network-summary']) await expect(page.locator('#' + id)).toHaveText('');
  expect(await head(page, 'comp-head')).toEqual(['Component', 'Effect', 'SE', '95% CI']);
  await expect(status(page)).toHaveText('Inputs changed: press Fit.');
  expect(JSON.parse((await download(page, exportBar(page).locator('[data-action="json"]'))).buf.toString('utf8'))).toBeNull();
  await page.locator('#src').fill(DEFAULT + '\ndrug | control | -0.3 | 0.2');
  await fitButton(page).click();
  await expect(status(page)).toBeHidden();
  await expect(page.locator('#network-summary')).toContainText('k = 9 studies');
  expect(await head(page, 'comp-head')).toEqual(['Component', 'Effect', 'SE', '90% CI', 'z', 'p']);
  await page.locator('#show-tests').uncheck();
  expect(await head(page, 'comp-head')).toEqual(['Component', 'Effect', 'SE', '90% CI']);
});

test('forest plot: one row per component and intervention, no label cut off, SVG and PNG downloads', async ({ page }) => {
  await open(page);
  const forest = page.locator('#forest');
  await expect(forest.locator('rect')).toHaveCount(9);
  const labels = await forest.locator('text').allTextContents();
  expect(labels.slice(0, 9)).toEqual(['[C] drug', '[C] education', '[C] exercise', 'drug', 'drug+education', 'drug+education+exercise', 'drug+exercise', 'education+exercise', 'exercise']);
  expect(labels.slice(9)).toEqual(['-0.74', '0.00', '0.08']);
  // Long component names: every label must lie inside the picture.
  await enter(page, DEFAULT.replace(/drug/g, 'Cognitive behavioural therapy').replace(/exercise/g, 'SSRI antidepressant'));
  await expect(forest.locator('rect')).toHaveCount(9);
  const box = await forest.evaluate((el) => {
    const [x0, , w] = el.getAttribute('viewBox').split(/\s+/).map(Number);
    return { x0, x1: x0 + w, texts: [...el.querySelectorAll('text')].map((t) => { const b = t.getBBox(); return { s: t.textContent, x0: b.x, x1: b.x + b.width }; }) };
  });
  const longest = box.texts.find((t) => t.s === 'cognitive behavioural therapy+education+ssri antidepressant');
  expect(longest).toBeTruthy();
  for (const t of box.texts) {
    expect(t.x0, `${t.s}: left edge ${t.x0} inside viewBox starting at ${box.x0}`).toBeGreaterThanOrEqual(box.x0);
    expect(t.x1).toBeLessThanOrEqual(box.x1);
  }
  const svg = await download(page, page.locator('.alm-xbar [data-xfmt="svg"]'));
  expect(svg.name).toBe('component-nma-forest.svg');
  const s = svg.buf.toString('utf8');
  expect(s).toContain('cognitive behavioural therapy+education+ssri antidepressant');
  expect((s.match(/<rect/g) || []).length).toBe(9);
  const png = await download(page, page.locator('.alm-xbar [data-xfmt="png"]'));
  expect(png.name).toBe('component-nma-forest.png');
  expect(png.buf.subarray(1, 4).toString('latin1')).toBe('PNG');
});

test('multi-arm panel: the built-in example gives the discomb numbers; the CSV says what the screen says', async ({ page }) => {
  await open(page);
  await expect(page.locator('#cma-csv')).toBeDisabled();
  await multiFit(page).click();
  await expect(page.locator('#cma-status')).toHaveText('Fitted 8 studies (3 multi-arm) with multi-arm reduced weights.');
  await expect(page.locator('#cma-rcall')).toHaveText('netmeta::discomb(TE, seTE, treat1, treat2, studlab, inactive = "placebo")  # same as netcomb(netmeta(...)) for a connected network');
  // discomb(TE, seTE, treat1, treat2, studlab, inactive = "placebo")
  expect(await rows(page, 'cma-comp-body')).toEqual([
    ['drug', '-0.440', '0.092', '[-0.621, -0.260]', '< 0.0001'],
    ['education', '-0.202', '0.131', '[-0.459, 0.055]', '0.1242'],
    ['exercise', '-0.133', '0.097', '[-0.324, 0.058]', '0.1727']]);
  expect((await rows(page, 'cma-comb-body')).map((r) => r[0])).toEqual(['drug', 'drug+education', 'drug+exercise', 'drug+exercise+education', 'education', 'exercise', 'exercise+education']);
  await expect(page.locator('#cma-summary')).toHaveText('Random-effects model. Additive Q = 6.792, df = 9, p = 0.6587; τ² = 0.0000; I² = 0.0%. Standard NMA Q = 5.385, df = 5; additivity test Q diff = 1.407, df = 4, p = 0.8429. Network: k = 8 studies (3 multi-arm), m = 17 contrasts, n = 8 treatments, d = 8 designs, c = 3 components, s = 1.');
  // Options come from the main controls: common effect, 90% level, preset tau 0.2.
  // discomb(..., inactive = "placebo", level.ma = 0.9, tau.preset = 0.2)
  await page.locator('#model').selectOption('common');
  await page.locator('#level').fill('0.9');
  await page.locator('#tau-preset').fill('0.2');
  await expect(page.locator('#cma-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(0);
  await expect(page.locator('#cma-csv')).toBeDisabled();
  await expect(page.locator('#cma-rcall')).toHaveText('');
  await multiFit(page).click();
  await expect(page.locator('#cma-comp-ci')).toHaveText('90% CI');
  await expect(page.locator('#cma-rcall')).toContainText('inactive = "placebo", level.ma = 0.9, tau.preset = 0.2)');
  const comp = await rows(page, 'cma-comp-body'), comb = await rows(page, 'cma-comb-body');
  expect(comp).toEqual([
    ['drug', '-0.440', '0.092', '[-0.592, -0.289]', '< 0.0001'],
    ['education', '-0.202', '0.131', '[-0.418, 0.014]', '0.1242'],
    ['exercise', '-0.133', '0.097', '[-0.293, 0.027]', '0.1727']]);
  await expect(page.locator('#cma-summary')).toContainText('Common-effect model. Additive Q = 6.792, df = 9, p = 0.6587; τ² = 0.0400 (preset)');
  const csv = await download(page, page.locator('#cma-csv'));
  expect(csv.name).toBe('cnma-multiarm.csv');
  const lines = csvRows(csv.buf);
  expect(lines[0]).toEqual(['model', 'type', 'name', 'estimate', 'se', 'lower', 'upper', 'z', 'p']);
  const pick = (model, type) => lines.filter((l) => l[0] === model && l[1] === type);
  expect(pick('common', 'component').map((l) => [l[2], Number(l[3]).toFixed(3), Number(l[4]).toFixed(3), `[${Number(l[5]).toFixed(3)}, ${Number(l[6]).toFixed(3)}]`]))
    .toEqual(comp.map((r) => r.slice(0, 4)));
  expect(pick('common', 'combination').map((l) => [l[2], Number(l[3]).toFixed(3)])).toEqual(comb.map((r) => r.slice(0, 2)));
  // the random-effects rows are the tau = 0.2 fit: drug -0.4301 (SE 0.1246), 90% CI -0.6351 to -0.2250 in R
  const rd = pick('random', 'component')[0];
  expect([rd[2], Number(rd[3]).toFixed(4), Number(rd[4]).toFixed(4), Number(rd[5]).toFixed(4), Number(rd[6]).toFixed(4)]).toEqual(['drug', '-0.4301', '0.1246', '-0.6351', '-0.2250']);
  const stat = new Map(lines.filter((l) => l[1] === 'statistic').map((l) => [l[2], Number(l[3])]));
  expect([stat.get('k'), stat.get('m'), stat.get('n'), stat.get('d'), stat.get('c'), stat.get('s')]).toEqual([8, 17, 8, 8, 3, 1]);
  expect(stat.get('Q_additive').toFixed(3)).toBe('6.792');
  expect(stat.get('tau')).toBe(0.2);
  // The file must say which level its limits are, which component was inactive, and which model the screen showed.
  const setting = new Map(lines.filter((l) => l[1] === 'setting').map((l) => [l[2], l[3]]));
  expect(setting.get('level')).toBe('0.9');
  expect(setting.get('inactive')).toBe('placebo');
  expect(setting.get('tau_preset')).toBe('0.2');
  expect(setting.get('model_shown')).toBe('common');
});

test('multi-arm panel: netmeta\'s Linde2016 component example, names with hyphens, spaces and plus signs', async ({ page }) => {
  await open(page);
  await page.locator('#cma-src').fill(MULTIARM_HEADER + '\n' + LINDE);
  await page.locator('#cma-inactive').fill('Placebo');
  await multiFit(page).click();
  await expect(page.locator('#cma-status')).toHaveText('Fitted 41 studies (5 multi-arm) with multi-arm reduced weights.');
  // net1 <- netmeta(lnOR, selnOR, treat1, treat2, id, data = face); netcomb(net1, inactive = "Placebo")
  // (= discomb(lnOR, selnOR, treat1, treat2, id, inactive = "Placebo")), random effects
  const comp = new Map((await rows(page, 'cma-comp-body')).map((r) => [r[0], r.slice(1)]));
  expect([...comp.keys()]).toEqual(['face-to-face cbt', 'face-to-face interpsy', 'face-to-face pst', 'hypericum', 'low-dose sari', 'nassa', 'no contact cbt',
    'other face-to-face', 'remote cbt', 'rmao-a', 'snri', 'ssri', 'tca', 'uc']);
  expect(comp.get('face-to-face cbt')).toEqual(['1.547', '0.526', '[0.515, 2.578]', '0.0033']);
  expect(comp.get('ssri')).toEqual(['0.582', '0.158', '[0.273, 0.891]', '0.0002']);
  expect(comp.get('uc')).toEqual(['0.864', '0.485', '[-0.086, 1.814]', '0.0747']);
  expect(comp.get('rmao-a')).toEqual(['0.217', '0.286', '[-0.344, 0.778]', '0.4490']);
  const comb = new Map((await rows(page, 'cma-comb-body')).map((r) => [r[0], r.slice(1)]));
  expect(comb.size).toBe(17);
  expect(comb.get('face-to-face cbt+ssri')).toEqual(['2.128', '0.567', '[1.018, 3.239]', '0.0002']);
  expect(comb.get('face-to-face interpsy+ssri')).toEqual(['0.527', '0.361', '[-0.181, 1.235]', '0.1445']);
  expect(comb.get('face-to-face pst+ssri')).toEqual(['1.219', '0.404', '[0.428, 2.011]', '0.0025']);
  await expect(page.locator('#cma-summary')).toHaveText('Random-effects model. Additive Q = 50.929, df = 32, p = 0.0181; τ² = 0.0658; I² = 37.2%. Standard NMA Q = 45.837, df = 29; additivity test Q diff = 5.092, df = 3, p = 0.1652. Network: k = 41 studies (5 multi-arm), m = 51 contrasts, n = 18 treatments, d = 22 designs, c = 14 components, s = 1.');
  const lines = csvRows((await download(page, page.locator('#cma-csv'))).buf);
  expect(lines.filter((l) => l[0] === 'random' && l[1] === 'component')).toHaveLength(14);
  expect(lines.filter((l) => l[0] === 'common' && l[1] === 'combination')).toHaveLength(17);
  // common effect in R: face-to-face cbt 1.4100 (SE 0.4552)
  const cc = lines.find((l) => l[0] === 'common' && l[1] === 'component' && l[2] === 'face-to-face cbt');
  expect([Number(cc[3]).toFixed(4), Number(cc[4]).toFixed(4)]).toEqual(['1.4100', '0.4552']);
  // No inactive component (netcomb(net1), as in the netmeta help page): Placebo becomes a fifteenth component.
  await page.locator('#cma-inactive').fill('');
  await multiFit(page).click();
  await expect(page.locator('#cma-rcall')).toContainText('inactive = NULL');
  const all = new Map((await rows(page, 'cma-comp-body')).map((r) => [r[0], r.slice(1)]));
  expect(all.size).toBe(15);
  expect(all.get('placebo')).toEqual(['-0.175', '0.328', '[-0.818, 0.469]', '0.5941']);
  expect(all.get('face-to-face cbt')).toEqual(['1.486', '0.552', '[0.405, 2.567]', '0.0070']);
  await expect(page.locator('#cma-summary')).toContainText('Additive Q = 50.710, df = 31, p = 0.0142; τ² = 0.0740; I² = 38.9%.');
  await expect(page.locator('#cma-summary')).toContainText('additivity test Q diff = 4.873, df = 2, p = 0.0875');
});

test('multi-arm panel: refusals and warnings name the line or the study', async ({ page }) => {
  await open(page);
  const run = async (text, inactive = 'placebo') => {
    await page.locator('#cma-src').fill(text);
    await page.locator('#cma-inactive').fill(inactive);
    await multiFit(page).click();
  };
  const H = MULTIARM_HEADER + '\n';
  const refused = [
    ['no header', MULTIARM, 'Line 1: five fields but no header line'],
    ['decimal commas', H + MULTIARM.replace(/(\d)\.(\d)/g, '$1,$2'), 'Line 2: effect must be a number and SE a positive number.'],
    ['tabs', (H + MULTIARM).replace(/ \| /g, '\t'), 'Line 1: expected treatment 1 | treatment 2 | effect | SE.'],
    ['minus sign U+2212', H + MULTIARM.replace(/-0/g, '−0'), 'Line 2: effect must be a number and SE a positive number.'],
    ['hexadecimal literal', H + MULTIARM.replace('0.187', '0x1'), 'Line 5: effect must be a number and SE a positive number.'],
    ['SE zero', H + MULTIARM.replace('0.187', '0'), 'Line 5: effect must be a number and SE a positive number.'],
    ['three-arm study with two contrasts', H + MULTIARM.split('\n').filter((_, i) => i !== 2).join('\n'), 'Study "Abel 2001": 3 arms need 3 contrasts (every pair once), found 2.'],
    ['inconsistent three-arm study', H + MULTIARM.replace('Abel 2001 | drug+exercise | drug | -0.18', 'Abel 2001 | drug+exercise | drug | -0.28'), 'Study "Abel 2001": inconsistent multi-arm effects'],
    ['two studies with one label', H + MULTIARM.replace('Hale 2019', 'Baker 2004'), 'Study "Baker 2004": 3 arms need 3 contrasts (every pair once), found 2.'],
    ['one row', H + MULTIARM.split('\n')[3], 'At least 2 contrasts are required.'],
    ['one treatment written two ways', H + MULTIARM + '\nIvy 2020 | education+drug+exercise | placebo | -0.8 | 0.2', 'have the same components; write each treatment one way.'],
  ];
  for (const [name, text, message] of refused) {
    await run(text);
    await expect(page.locator('#cma-status'), name).toContainText('Not calculated: ');
    await expect(page.locator('#cma-status'), name).toContainText(message);
    await expect(page.locator('#cma-comp-body tr'), name).toHaveCount(0);
    await expect(page.locator('#cma-csv'), name).toBeDisabled();
    await expect(page.locator('#cma-summary'), name).toHaveText('');
  }
  await run(H + MULTIARM, 'control');
  await expect(page.locator('#cma-status')).toContainText('Inactive component "control" is not in the network; it must be one of "drug", "education", "exercise", "placebo", or blank for none');
  // Read with a warning: four fields without the header are independent two-arm rows; a swapped header swaps the direction.
  await run(MULTIARM.split('\n').map((l) => l.split(' | ').slice(1).join(' | ')).join('\n'));
  await expect(page.locator('#cma-status')).toContainText('Fitted 17 studies (0 multi-arm)');
  await expect(page.locator('#cma-status')).toContainText('Warning: No header with a study column: each row is read as its own two-arm study');
  await run('study | treat2 | treat1 | TE | seTE\n' + MULTIARM);
  await expect(page.locator('#cma-status')).toContainText('Warning: The header lists treat2 before treat1');
  expect((await rows(page, 'cma-comp-body'))[0]).toEqual(['drug', '0.440', '0.092', '[0.260, 0.621]', '< 0.0001']);
  // BOM, CRLF and an upper-case inactive label read as the plain example.
  await run('﻿' + (H + MULTIARM).replace(/\n/g, '\r\n'), 'PLACEBO');
  await expect(page.locator('#cma-status')).toHaveText('Fitted 8 studies (3 multi-arm) with multi-arm reduced weights.');
  expect((await rows(page, 'cma-comp-body'))[0]).toEqual(['drug', '-0.440', '0.092', '[-0.621, -0.260]', '< 0.0001']);
  // Editing the multi-arm data or its inactive field withdraws the multi-arm fit.
  await page.locator('#cma-inactive').fill('');
  await expect(page.locator('#cma-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(0);
});

test('saved draft: Restore brings the main-panel inputs back and refits them', async ({ page }) => {
  await open(page);
  await page.locator('#model').selectOption('common');
  await setNumber(page, 'level', '0.8');
  await enter(page, DEFAULT.replace(/control/g, 'sham'));
  await page.locator('#inactive').selectOption('sham');
  const comp = await rows(page, 'comp-body');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('alm-autosave:component-nma') || '')).toContain('drug | sham');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('alm-autosave:component-nma') || '')).toContain('0.8');
  // The draft is written on a timer. A draft written between typing the data and choosing sham still
  // holds the automatic "control", so wait for the one that holds the choice before reloading.
  await expect.poll(() => page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem('alm-autosave:component-nma') || 'null');
    return draft && draft.values ? draft.values.inactive : null;
  })).toBe('sham');
  await page.reload();
  await expect(page.locator('#alm-export-mount [data-action="json"]')).toBeVisible();
  await expect(page.locator('#intervention-heading')).toHaveText('Implied intervention effects vs control');
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('#model')).toHaveValue('common');
  await expect(page.locator('#level')).toHaveValue('0.8');
  await expect(page.locator('#src')).toHaveValue(DEFAULT.replace(/control/g, 'sham'));
  await fitButton(page).click();
  expect(await head(page, 'comp-head')).toEqual(['Component', 'Effect', 'SE', '80% CI']);
  await expect(page.locator('#het-summary')).toContainText('Common-effect model.');
  await expect(page.locator('#inactive')).toHaveValue('sham');
  expect(await rows(page, 'comp-body')).toEqual(comp);
  await expect(page.locator('#intervention-heading')).toHaveText('Implied intervention effects vs sham');
});

test('Load from bus: two-arm studies arrive as contrast rows and are fitted; multi-arm and empty buses are refused', async ({ page }) => {
  await open(page);
  await page.locator('#btn-bus-load').click();
  await expect(status(page)).toContainText('Shared network bus is empty.');
  // Another allmeta page would have written this network; here it is put on the bus directly.
  const seed = { _schema: 'ma-comparisons-v1', effectMeasure: 'OR', studies: [
    { id: 'S1', arms: [{ treatment: 'control', events: 20, n: 100 }, { treatment: 'drug+exercise', events: 40, n: 100 }] },
    { id: 'S2', arms: [{ treatment: 'control', events: 20, n: 100 }, { treatment: 'drug', events: 30, n: 100 }] },
    { id: 'S3', arms: [{ treatment: 'control', events: 20, n: 100 }, { treatment: 'exercise', events: 25, n: 100 }] },
    { id: 'S4', arms: [{ treatment: 'drug', events: 28, n: 100 }, { treatment: 'drug+exercise', events: 41, n: 100 }] }] };
  expect(await page.evaluate((s) => window.MaComparisons.write(s), seed)).toBe(true);
  await page.locator('#btn-bus-load').click();
  const text = await page.locator('#src').inputValue();
  const lines = text.split('\n').map((l) => l.split(' | '));
  expect(lines.map((l) => l.slice(0, 2))).toEqual([['control', 'drug+exercise'], ['control', 'drug'], ['control', 'exercise'], ['drug', 'drug+exercise']]);
  // log odds ratio of the first arm versus the second, e.g. log((20/80)/(40/60)) = -0.98083, SE 0.32275
  expect([Number(lines[0][2]).toFixed(5), Number(lines[0][3]).toFixed(5)]).toEqual(['-0.98083', '0.32275']);
  await expect(page.locator('#comp-body tr')).toHaveCount(2);
  const fromBus = await rows(page, 'comp-body');
  expect(fromBus.map((r) => r[0])).toEqual(['drug', 'exercise']);
  expect(Number(fromBus[0][1])).toBeGreaterThan(0);   // more events with drug than with control
  await enter(page, text);                             // the same rows typed give the same table
  expect(await rows(page, 'comp-body')).toEqual(fromBus);
  seed.studies.push({ id: 'S5', arms: [{ treatment: 'control', events: 20, n: 100 }, { treatment: 'drug', events: 30, n: 100 }, { treatment: 'exercise', events: 25, n: 100 }] });
  expect(await page.evaluate((s) => window.MaComparisons.write(s), seed)).toBe(true);
  await page.locator('#btn-bus-load').click();
  await expect(status(page)).toContainText('Multi-arm or repeated-study bus inputs are unsupported');
  await expect(page.locator('#comp-body tr')).toHaveCount(0);
});

test('keyboard and page errors: every control is reachable and used without an error', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await open(page);
  await page.locator('#src').focus();
  const order = [];
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => document.activeElement.id));
  }
  expect(order).toEqual(['inactive', 'model', 'level', 'tau-preset', 'show-tests', 'complex-src', 'compare-src', 'btn-run', 'btn-bus-load']);
  // Keyboard only: tick the z/p box with Space, then run from the Fit button with Enter.
  await page.locator('#show-tests').focus();
  await page.keyboard.press('Space');
  expect(await head(page, 'comp-head')).toEqual(['Component', 'Effect', 'SE', '95% CI', 'z', 'p']);
  await page.locator('#btn-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#comp-body tr')).toHaveCount(3);
  await page.locator('#cma-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#cma-status')).toContainText('Fitted 8 studies');
  // Every option value once.
  for (const model of ['common', 'random']) for (const level of ['0.8', '0.99', '0.95']) for (const tau of ['0', '0.3', '']) {
    await page.locator('#model').selectOption(model);
    await setNumber(page, 'level', level);
    await setNumber(page, 'tau-preset', tau);
    await expect(page.locator('#comp-body tr')).toHaveCount(3);
    await multiFit(page).click();
    await expect(page.locator('#cma-comp-body tr')).toHaveCount(3);
  }
  for (const value of ['', 'drug', 'education', 'control']) {
    await page.locator('#inactive').selectOption(value);
    await expect(status(page), 'inactive ' + value).toBeHidden();
    await expect(page.locator('#comp-body tr'), 'inactive ' + value).not.toHaveCount(0);
  }
  // With exercise inactive, row 8 (drug+exercise | drug) compares drug with drug: refused, and the page says which row.
  await page.locator('#inactive').selectOption('exercise');
  await expect(status(page)).toContainText('line 8: both arms have the same components');
  await page.locator('#inactive').selectOption('control');
  await expect(status(page)).toBeHidden();
  await page.locator('#complex-src').fill('drug+exercise');
  await page.locator('#compare-src').fill('drug | exercise');
  await fitButton(page).click();
  await expect(page.locator('#compare-block')).toBeVisible();
  await enter(page, 'not data');
  await expect(page.locator('#comp-body tr')).toHaveCount(0);
  await page.locator('#btn-bus-load').click();
  await enter(page, DEFAULT);
  for (const a of ['report-md', 'report-txt', 'json', 'csv', 'md']) await download(page, exportBar(page).locator(`[data-action="${a}"]`));
  for (const f of ['svg', 'png', 'jpg']) await download(page, page.locator(`.alm-xbar [data-xfmt="${f}"]`));
  await download(page, page.locator('#cma-csv'));
  expect(errors).toEqual([]);
});
