// transported-nma end-to-end workflow suite: every control on the page, driven only by real user events
// (typing, clicks, keyboard, selects, checkboxes), with the downloaded R script read back and compared with
// what the page shows. No validation hooks (__almTransportedNMA, __lastTNMA) are called to produce results.
//
// Reference numbers (the page's built-in example: 6 two-arm studies, treatments A, B, C, modifier age,
// target age = 72) are R 4.5.1 values, pinned below with the call that made them:
//   NETMETA  netmeta 3.4-0, independent of the page's own R script:
//            entropy weights w_i ~ exp(lambda (age_i - 72)) with lambda from uniroot(sum(w (age - 72)) = 0);
//            source  netmeta(TE = yi, seTE = sei, treat1 = trtB, treat2 = trtA, studlab, method.tau = "DL",
//                            reference.group = "B", common = FALSE)   (tau^2 = 0, so DL = the page's PM)
//            target  the same call with seTE = sei / sqrt(w / mean(w));
//            P-scores netrank(x, small.values = "undesirable")$ranking.random.
//            The page's 95% limits are est -/+ qt(0.975, contrasts - (treatments - 1)) * seTE.random (df = 4).
//   SCRIPT   the page's own exported transported-nma-check.R, run in webR (metafor 4.8-0): MATCH 28/28 for
//            the example (reference B, age = 72) and for reference C, age = 55.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// NETMETA values, example, reference B
const R = {
  ess: 3.590514,                                         // 1 / sum(w^2)
  target: { A: -0.345532, C: 0.224002 },                 // tg$TE.random[, "B"]
  targetSe: { A: 0.058118, C: 0.068036 },                // tg$seTE.random[, "B"]
  source: { A: -0.287312, C: 0.267973 },                 // src$TE.random[, "B"]
  sourceZ: { A: [-0.406661, -0.167963], C: [0.138839, 0.397106] },   // src$lower.random / upper.random (normal quantile)
  pSource: { A: 5.946661e-07, B: 0.5000113, C: 0.9999881 },
  pTarget: { A: 6.898367e-10, B: 0.5002483, C: 0.9997517 },
  t4: 2.7764451052,                                      // qt(0.975, 4)
};
const f3 = (v) => v.toFixed(3);

async function open(page) {
  await page.goto('/transported-nma/index.html');
  await expect(page.locator('#btn-run')).toBeVisible();
}
async function example(page) {
  await page.locator('#btn-example').click();
  await expect(page.locator('#league table')).toBeVisible();
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
}
const leagueRow = (page, trt) => page.locator('#league tbody tr').filter({ has: page.locator('td:first-child', { hasText: new RegExp('^' + trt + '$') }) });
const rankRow = (page, trt) => page.locator('#ranks tbody tr').filter({ has: page.locator('td:first-child', { hasText: new RegExp('^' + trt + '$') }) });

test.describe.configure({ timeout: 120_000 });

test('built-in example: ESS, transported league and P-scores equal netmeta on the reweighted network', async ({ page }) => {
  await open(page);
  await expect(page.locator('#rank-panel')).toBeHidden();
  await expect(page.locator('#league-panel')).toBeHidden();
  await example(page);
  await expect(page.locator('#result')).toContainText(`Effective sample size ${R.ess.toFixed(1)} / 6 (60%)`);
  await expect(page.locator('#result')).toContainText('age 72.00→72.00');
  await expect(page.locator('#result')).toContainText('τ² source 0.0000 → target 0.0000');
  await expect(page.locator('#f-ref')).toHaveValue('B');
  await expect(page.locator('#league thead th').first()).toHaveText('vs B');
  for (const t of ['A', 'C']) {
    const cells = leagueRow(page, t).locator('td');
    await expect(cells.nth(1)).toHaveText(f3(R.target[t]));
    await expect(cells.nth(2)).toHaveText(`${f3(R.target[t] - R.t4 * R.targetSe[t])} to ${f3(R.target[t] + R.t4 * R.targetSe[t])}`);
  }
  await expect(leagueRow(page, 'B').locator('td').nth(1)).toHaveText('0.000');
  for (const t of ['A', 'B', 'C']) {
    await expect(rankRow(page, t).locator('td').nth(1)).toHaveText(f3(R.pSource[t]));
    await expect(rankRow(page, t).locator('td').nth(2)).toHaveText(f3(R.pTarget[t]));
  }
  // ranking table is ordered best first for the chosen direction
  await expect(page.locator('#ranks tbody tr td:first-child')).toHaveText(['C', 'B', 'A']);
});

test('reference select: the league is re-expressed against the chosen treatment, signs reversed', async ({ page }) => {
  await open(page);
  await example(page);
  await page.locator('#f-ref').selectOption('A');
  await expect(page.locator('#league thead th').first()).toHaveText('vs A');
  await expect(leagueRow(page, 'B').locator('td').nth(1)).toHaveText(f3(-R.target.A));     // B vs A = -(A vs B)
  await expect(leagueRow(page, 'C').locator('td').nth(1)).toHaveText(f3(R.target.C - R.target.A));
  await expect(leagueRow(page, 'A').locator('td').nth(2)).toHaveText('—');
  // the ranking does not depend on the reference
  await expect(page.locator('#ranks tbody tr td:first-child')).toHaveText(['C', 'B', 'A']);
});

test('direction checkbox: P-scores are complemented, the league is unchanged', async ({ page }) => {
  await open(page);
  await example(page);
  const before = await leagueRow(page, 'A').innerText();
  await page.locator('#f-higher').uncheck();
  await expect(page.locator('#ranks tbody tr td:first-child')).toHaveText(['A', 'B', 'C']);
  await expect(rankRow(page, 'A').locator('td').nth(2)).toHaveText(f3(1 - R.pTarget.A));
  await expect(rankRow(page, 'C').locator('td').nth(2)).toHaveText(f3(1 - R.pTarget.C));
  expect(await leagueRow(page, 'A').innerText()).toBe(before);
});

test('a new target population: the caution verdict, ESS and league follow it (R: exported script, reference C)', async ({ page }) => {
  await open(page);
  await example(page);
  await page.locator('#f-target').fill('age=55');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('age 55.00→55.00');
  await expect(page.locator('#result')).toContainText('Effective sample size 2.9 / 6 (48%)');      // SCRIPT: 2.89287767362
  await expect(page.locator('#result .verdict')).toContainText('CAUTION');
  await page.locator('#f-ref').selectOption('C');
  // SCRIPT (reference C, age = 55): B -0.320906749739 [-0.523838445834, -0.117975053645]; A -0.533432384631 [-0.727969638009, -0.338895131254]
  await expect(leagueRow(page, 'B').locator('td').nth(1)).toHaveText('-0.321');
  await expect(leagueRow(page, 'B').locator('td').nth(2)).toHaveText('-0.524 to -0.118');
  await expect(leagueRow(page, 'A').locator('td').nth(1)).toHaveText('-0.533');
  await expect(leagueRow(page, 'A').locator('td').nth(2)).toHaveText('-0.728 to -0.339');
});

test('editing the target, the contrasts or the covariates never leaves the previous population on screen', async ({ page }) => {
  await open(page);
  await example(page);
  await expect(page.locator('#result')).toContainText('age 72.00→72.00');
  // FAULT (before the fix): the page kept showing the age = 72 ranking and league under a target box reading age=55.
  await page.locator('#f-target').fill('age=55');
  await expect(page.locator('#result')).not.toContainText('72.00→72.00');
  await expect(page.locator('#result')).toContainText('age 55.00→55.00');
  await page.locator('#f-target').fill('age=');
  await expect(page.locator('#league-panel')).toBeHidden();
  await expect(page.locator('#rank-panel')).toBeHidden();
  await page.locator('#f-target').fill('age=72');
  await expect(leagueRow(page, 'A').locator('td').nth(1)).toHaveText(f3(R.target.A));
  const contrasts = await page.locator('#f-contrasts').inputValue();
  await page.locator('#f-contrasts').fill(contrasts.replace('S1, A, B, 0.20', 'S1, A, B, 0.90'));
  await expect(leagueRow(page, 'A').locator('td').nth(1)).not.toHaveText(f3(R.target.A));
  await page.locator('#f-contrasts').fill(contrasts);
  const cov = await page.locator('#f-cov').inputValue();
  await page.locator('#f-cov').fill(cov.replace('S1, 52', 'S1, 70'));
  await expect(page.locator('#result')).not.toContainText(`Effective sample size ${R.ess.toFixed(1)} / 6`);
});

test('the source league is shown beside the transported one, as the page text promises (netmeta source fit)', async ({ page }) => {
  await open(page);
  await example(page);
  // FAULT (before the fix): header and caveats say "shows the source vs target league" and "read the source league
  // alongside it", but only the transported league was on the page.
  const heads = page.locator('#league thead th');
  await expect(heads).toHaveText(['vs B', 'Effect', '95% CI', 'Source effect', 'Source 95% CI']);
  for (const t of ['A', 'C']) {
    const se = (R.sourceZ[t][1] - R.sourceZ[t][0]) / (2 * 1.959963984540054);
    const cells = leagueRow(page, t).locator('td');
    await expect(cells.nth(3)).toHaveText(f3(R.source[t]));
    await expect(cells.nth(4)).toHaveText(`${f3(R.source[t] - R.t4 * se)} to ${f3(R.source[t] + R.t4 * se)}`);
  }
  await expect(leagueRow(page, 'B').locator('td').nth(4)).toHaveText('—');
});

test('the league says which interval it shows: t quantile on contrasts minus parameters, not the normal one', async ({ page }) => {
  await open(page);
  await example(page);
  // FAULT (before the fix): "95% CI" with no method; it is est -/+ qt(0.975, 4) * SE, wider than netmeta's normal interval
  // (A vs B: -0.507 to -0.184 here, -0.459 to -0.232 in netmeta).
  const note = page.locator('#league .hint');
  await expect(note).toContainText('t quantile');
  await expect(note).toContainText('4 degrees of freedom');
  await expect(note).toContainText('6 contrasts');
});

test('covariate rows that are repeated or belong to no contrast are named, not silently resolved', async ({ page }) => {
  await open(page);
  await example(page);
  const cov = await page.locator('#f-cov').inputValue();
  // FAULT (before the fix): a second, different row for S1 silently replaced the first (ESS 3.6 -> 6.0 of 6), and a
  // row for a study with no contrast was dropped, with nothing said.
  await page.locator('#f-cov').fill(cov + '\nS1, 99\nS9, 60');
  await page.locator('#btn-run').click();
  const notes = page.locator('#result .input-notes');
  await expect(notes).toContainText("study 'S1' has 2 covariate rows");
  await expect(notes).toContainText('last');
  await expect(notes).toContainText("'S9'");
  await expect(notes).toContainText('no contrast');
  await page.locator('#f-cov').fill(cov);
  await page.locator('#btn-run').click();
  await expect(page.locator('#result .input-notes')).toHaveCount(0);
});

test('ranking shifts never print a negative zero', async ({ page }) => {
  await open(page);
  await example(page);
  // FAULT (before the fix): delta = -5.9e-07 was printed as "-0.000".
  const deltas = await page.locator('#ranks tbody tr td:nth-child(4)').allInnerTexts();
  expect(deltas).toHaveLength(3);
  for (const d of deltas) expect(d).toMatch(/^[+-]\d\.\d{3}$/);
  expect(deltas).not.toContain('-0.000');
});

test('refusals: decimal commas, Unicode minus, header rows, multi-arm trials and bad targets give no league', async ({ page }) => {
  await open(page);
  await example(page);
  const contrasts = await page.locator('#f-contrasts').inputValue();
  const cov = await page.locator('#f-cov').inputValue();
  const refused = async (what) => {
    await page.locator('#btn-run').click();
    await expect(page.locator('#result')).toContainText(what);
    await expect(page.locator('#league-panel')).toBeHidden();
    await expect(page.locator('#rank-panel')).toBeHidden();
  };
  await page.locator('#f-contrasts').fill(contrasts.replace(/,/g, ';').replace(/\./g, ','));
  await refused('line 1: need study, trtA, trtB, effect, SE');
  await page.locator('#f-contrasts').fill(contrasts.replace('0.20, 0.10', '0,20, 0,10'));
  await refused('comma inside a number');
  await page.locator('#f-contrasts').fill(contrasts.replace('0.20', '−0.20'));
  await refused('line 1: bad effect/SE');
  await page.locator('#f-contrasts').fill('study, trtA, trtB, effect, SE\n' + contrasts);
  await refused('line 1: bad effect/SE');
  await page.locator('#f-contrasts').fill(contrasts.replace('0.10', '0'));
  await refused('line 1: bad effect/SE');
  await page.locator('#f-contrasts').fill(contrasts + '\nS1, A, C, 0.5, 0.1');
  await refused('one contrast');
  await page.locator('#f-contrasts').fill(contrasts.split('\n')[0]);
  await refused('need ≥2 studies');
  await page.locator('#f-contrasts').fill(contrasts);
  for (const [target, msg] of [['age=72,5', 'not a plain number'], ['72', 'not a plain number'], ['Age=72', "missing covariate 'Age'"],
    ['age=90', 'did not converge'], ['', 'Enter a target profile']]) {
    await page.locator('#f-target').fill(target);
    await refused(msg);
  }
  await page.locator('#f-target').fill('age=72');
  await page.locator('#f-cov').fill(cov.split('\n').slice(0, 6).join('\n'));
  await refused("no covariate row for study 'S6'");
  await page.locator('#f-cov').fill(cov.replace('S2, 55', 'S2, 5o'));
  await refused("is not a number");
  await page.locator('#f-cov').fill(cov);
  await page.locator('#btn-run').click();
  await expect(leagueRow(page, 'A').locator('td').nth(1)).toHaveText(f3(R.target.A));
});

test('spreadsheet paste: tab-separated contrasts and covariates, CRLF and a BOM give the same numbers', async ({ page }) => {
  await open(page);
  await example(page);
  const contrasts = await page.locator('#f-contrasts').inputValue();
  const cov = await page.locator('#f-cov').inputValue();
  await page.locator('#f-contrasts').fill('﻿' + contrasts.replace(/, /g, '\t').replace(/\n/g, '\r\n'));
  await page.locator('#f-cov').fill(cov.replace(/, /g, '\t').replace(/\n/g, '\r\n'));
  await page.locator('#f-target').fill(' age : 72 ');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText(`Effective sample size ${R.ess.toFixed(1)} / 6 (60%)`);
  await expect(leagueRow(page, 'A').locator('td').nth(1)).toHaveText(f3(R.target.A));
  await expect(leagueRow(page, 'C').locator('td').nth(1)).toHaveText(f3(R.target.C));
});

test('two modifiers: both target moments are matched and reported', async ({ page }) => {
  await open(page);
  await example(page);
  await page.locator('#f-cov').fill('study, age, female\nS1, 52, 0.40\nS2, 55, 0.55\nS3, 58, 0.45\nS4, 71, 0.60\nS5, 74, 0.35\nS6, 76, 0.50');
  await page.locator('#f-target').fill('age=65, female=0.5');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('age 65.00→65.00');
  await expect(page.locator('#result')).toContainText('female 0.50→0.50');
  await expect(page.locator('#ranks tbody tr')).toHaveCount(3);
});

test('R script download: generated from the analysed inputs and carrying the numbers on screen', async ({ page }) => {
  await open(page);
  await page.locator('#btn-rscript').click();
  await expect(page.locator('#r-status')).toContainText('Run the analysis first');
  await example(page);
  await page.locator('#f-ref').selectOption('C');
  const { name, text } = await download(page, page.locator('#btn-rscript'));
  expect(name).toBe('transported-nma-check.R');
  expect(text).toContain('trts <- c("C", "B", "A")   # reference first');
  expect(text).toContain('target <- c(72); names(target) <- colnames(X_cov)');
  expect(text).toContain('X_cov <- cbind("age" = c(52, 55, 58, 71, 74, 76))');
  expect(text).toContain('higher_is_better <- TRUE');
  expect(text).toContain('yi    = c(0.2, 0.55, 0.3, 0.62, 0.18, 0.34)');
  // the page values written into the script are the ones displayed (same rounding as the league)
  const vec = (n) => text.match(new RegExp(n + '\\s*<- c\\(([^)]*)\\)'))[1].split(',').map(Number);
  const eff = vec('page_eff'), lo = vec('page_lo'), hi = vec('page_hi');
  const sourceEff = vec('page_eff_src'), sourceLo = vec('page_lo_src'), sourceHi = vec('page_hi_src');
  const shown = await page.locator('#league tbody tr').evaluateAll(trs => trs.map(tr => [...tr.cells].map(c => c.textContent)));
  expect(shown.map(r => r[0])).toEqual(['C', 'B', 'A']);
  shown.forEach((r, i) => {
    expect(r[1]).toBe(eff[i].toFixed(3));
    if (i > 0) expect(r[2]).toBe(`${lo[i].toFixed(3)} to ${hi[i].toFixed(3)}`);
    expect(r[3]).toBe(sourceEff[i].toFixed(3));
    if (i > 0) expect(r[4]).toBe(`${sourceLo[i].toFixed(3)} to ${sourceHi[i].toFixed(3)}`);
  });
  expect(Number(text.match(/page_ess <- ([\d.]+)/)[1])).toBeCloseTo(R.ess, 5);
  await expect(page.locator('#r-status')).toContainText('Downloaded transported-nma-check.R');
});

test('Verify in R (WebR): the bundled R reproduces the page, and an edit clears the verdict', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the bundled webR run is exercised once, in Chromium');
  test.setTimeout(240_000);
  await open(page);
  await example(page);
  await page.locator('#btn-webr').click();
  await expect(page.locator('#r-status')).toContainText(/^MATCH 28\/28/, { timeout: 180_000 });
  await expect(page.locator('#r-out')).toBeVisible();
  await expect(page.locator('#r-out')).toContainText('transported effect vs B: A');
  await expect(page.locator('#r-out')).toContainText('source effect vs B: A');
  await expect(page.locator('#r-out')).toContainText('source 95% CI lower: A');
  await expect(page.locator('#r-out')).toContainText('source 95% CI upper: A');
  await page.locator('#f-ref').selectOption('A');
  await expect(page.locator('#r-out')).toBeHidden();
  await expect(page.locator('#r-status')).toContainText('verdict was cleared');
});

test('keyboard only: load the example, change the reference and re-run without a mouse', async ({ page }) => {
  await open(page);
  await page.locator('#btn-example').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#league table')).toBeVisible();
  await page.locator('#f-target').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#f-ref')).toBeFocused();
  await page.locator('#f-ref').selectOption('C');
  await expect(page.locator('#league thead th').first()).toHaveText('vs C');
  await page.locator('#btn-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#league thead th').first()).toHaveText('vs C');
  await page.keyboard.press('Tab');
  await expect(page.locator('#btn-example')).toBeFocused();
});

test('no page errors or dialogs while every control is used', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await open(page);
  await page.locator('#btn-run').click();
  await page.locator('#btn-rscript').click();
  await example(page);
  for (const ref of ['A', 'C', 'B']) await page.locator('#f-ref').selectOption(ref);
  await page.locator('#f-higher').uncheck();
  await page.locator('#f-higher').check();
  await page.locator('#f-target').fill('age=60');
  await page.locator('#btn-run').click();
  await page.locator('#f-contrasts').fill('<b>S1</b>, "A, low", B, 0.2, 0.1\nS2, "A, low", C, 0.5, 0.1\nS3, B, C, 0.3, 0.1\nS4, B, C, 0.2, 0.1');
  await page.locator('#f-cov').fill('study, age\n<b>S1</b>, 50\nS2, 60\nS3, 70\nS4, 65');
  await page.locator('#btn-run').click();
  await expect(page.locator('#league')).toContainText('A, low');
  await expect(page.locator('#result b')).toHaveCount(0);
  await page.locator('#f-contrasts').fill('');
  await page.locator('#btn-run').click();
  expect(errors).toEqual([]);
});
