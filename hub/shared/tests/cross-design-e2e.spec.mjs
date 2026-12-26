// cross-design (RCT + observational synthesis) end-to-end suite: the page is driven as a user drives it (typing,
// clicks, keyboard, the benchmark picker, downloads, the bus, a restored draft) and every number it SHOWS is
// compared with R.
//
// Reference values: _cross_design_e2e_fixture.json, written by _cross_design_e2e_gen.mjs. For each of 21 datasets
// (the page's default, the BCG benchmark, heterogeneous trials + registries at alpha 0, 0.1, 0.25, 0.5, 0.999 and 1,
// one RCT, one observational study, no RCT, no observational study, effects in units of 1e6 and 1e-6, identical
// effects, long labels, a header line with comments, scientific notation, effects far from 0) it holds the R code
// the page offers under "R code for this analysis" and what R 4.5.1 with metafor 4.8-0 printed when that code was
// run. The suite checks that the page still writes exactly that code for the same input, so the archived R output
// is the output of the page's own R code, and that the table, the design-bias detail, the forest plot and every
// download agree with it. (The engine alone is checked against R on 400 generated datasets in
// unit/cross-design-r-validation.test.mjs.)
//
// Faults this suite found, each fixed with it and pinned below ("was:" = what main showed):
//   1. alpha outside 0..1 was replaced without a word: 2 and -1 were computed as 0.5 while the row said
//      "alpha=2.00"; "0,5" was computed as alpha = 0. Now refused. An empty box still means 0.5, and says so.
//      alpha = 0.999 was labelled "alpha=1.00".
//   2. delta_obs showed 0.000 with no observational studies (now a dash; the engine returns null, as R's NA).
//   3. The standard error and interval of delta_obs and the bias variance were computed but never shown, though
//      the page says the method quantifies them. Now shown under the table, with a plain note when a variance
//      cannot be estimated (one RCT, one observational study).
//   4. Forest plot: the three pooled rows ran below the bottom edge of the drawing (with the default example the
//      design-bias diamond was outside it) and the axis numbers were printed over them; labels longer than
//      about 14 characters were cut off at the left; the pooled numbers ran off the right edge; the dashed zero
//      line was drawn through the label column when 0 lay outside the plotted range.
//   5. Loading the benchmark dataset, or restoring a saved draft, left the previous table and plot under the new
//      studies. The table now always belongs to the studies on screen.
//   6. Data in very small units (effects around 1e-6) showed 0.0000 in every cell.
//   7. At phone width the page was 551 px wide in a 390 px window.
//   8. Refusal rows spanned 7 of 8 columns and used a colour (--bad) that was never defined.
//   9. "Verify in R (WebR)" opened the validator with its default model (Paule-Mandel), which equals no row of
//      this page; it now asks for the model of the Naive pool row (DL, z test).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const APP = '/cross-design/index.html';
const FX = JSON.parse(readFileSync(new URL('./_cross_design_e2e_fixture.json', import.meta.url), 'utf8'));
const CASE = Object.fromEntries(FX.cases.map(c => [c.id, c]));

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(APP);
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await expect(page.locator('#results tbody tr').first()).toContainText('Naive pool');
  return errors;
}
async function enter(page, text, alpha) {
  await page.locator('#src').fill(text);
  if (alpha !== undefined) await page.locator('#f-alpha').fill(alpha);
  await page.locator('#btn-run').click();
}
const table = page => page.evaluate(() => [...document.querySelectorAll('#results tbody tr')].map(r => [...r.cells].map(c => c.innerText.trim())));
// A number as printed (fixed decimals or scientific) agrees with R when R's value rounds to it.
function shownEquals(shown, want, what) {
  const s = String(shown).trim().replace(/\u2212/g, '-');
  expect(s, what).toMatch(/^-?\d+(\.\d+)?(e[+-]\d+)?$/);
  const got = Number(s);
  if (/e/.test(s)) expect(Math.abs(got - want), `${what}: shown ${s}, R ${want}`).toBeLessThanOrEqual(5.01e-4 * Math.abs(want) + 1e-300);
  else { const d = (s.split('.')[1] || '').length; expect(Math.abs(got - want), `${what}: shown ${s}, R ${want}`).toBeLessThanOrEqual(0.5001 * 10 ** -d); }
}
const pair = s => s.split(',').map(x => x.trim());
const KEYS = { mu: 'mu', se: 'sePost', ci_lo: 'ci_lo', ci_hi: 'ci_hi', tau2: 'tau2' };

for (const c of FX.cases) {
  test(`${c.id}: the page writes the archived R code and shows R's numbers`, async ({ page }) => {
    const errors = await open(page);
    if (c.hero) { await page.locator('#alm-hero-mount select').selectOption(c.hero); await page.locator('#f-alpha').fill(c.alpha); }
    else await enter(page, c.text, c.alpha);
    expect(await page.locator('#src').inputValue()).toBe(c.text);
    // the R code offered for this input is the code whose output is archived
    expect(await page.locator('#r-script').textContent()).toBe(c.script);
    const r = c.r, rows = await table(page), last = await page.evaluate(() => window.__almLastCrossDesign());
    const sc = Math.max(...last.rows.map(x => Math.max(Math.abs(x.yi), Math.sqrt(x.vi))));
    const exact = (got, want, what, scale = sc) => { expect(typeof got, what).toBe('number'); expect(Math.abs(got - want), `${what}: page ${got}, R ${want}`).toBeLessThanOrEqual(1e-9 * scale); };
    const noRct = !('design_mu' in r);
    const blocks = [['naive', 0, last.fits.naive], ['power', 1, last.fits.powerPrior], ['design', 2, last.fits.designBias]];
    for (const [name, i, fit] of blocks) {
      const cells = rows[i];
      const ref = name === 'design' && noRct ? 'naive' : name;      // no RCT: the page says it shows the naive pool there
      if (!(ref + '_mu' in r)) {                                     // R: not estimable
        expect(fit.mu, name).toBeNull();
        expect(cells[0]).toContain('Not estimable');
        expect(cells.slice(1, 4).join(' ')).not.toMatch(/\d/);
        continue;
      }
      for (const [k, f] of Object.entries(KEYS)) exact(fit[f], r[`${ref}_${k}`], `${name} ${k}`, k === 'tau2' ? sc * sc : sc);
      shownEquals(cells[1], r[ref + '_mu'], name + ' mu');
      shownEquals(cells[2], r[ref + '_se'], name + ' SE');
      const ci = pair(cells[3]); shownEquals(ci[0], r[ref + '_ci_lo'], name + ' CI low'); shownEquals(ci[1], r[ref + '_ci_hi'], name + ' CI high');
      shownEquals(cells[5], r[ref + '_tau2'], name + ' tau2');
    }
    // prediction interval: the naive row only
    const pi = pair(rows[0][4]); shownEquals(pi[0], r.naive_pi_lo, 'PI low'); shownEquals(pi[1], r.naive_pi_hi, 'PI high');
    exact(last.fits.naive.pi_lo, r.naive_pi_lo, 'PI low'); exact(last.fits.naive.pi_hi, r.naive_pi_hi, 'PI high');
    expect(rows[1][4]).toContain('not defined'); expect(rows[2][4]).toContain('not defined');
    // bias: cell, detail line and full precision
    expect(rows[0][6]).toBe('—'); expect(rows[1][6]).toBe('—');
    if ('design_delta_obs' in r) {
      const db = last.fits.designBias;
      exact(db.deltaObs, r.design_delta_obs, 'delta'); exact(db.deltaSE, r.design_delta_se, 'delta SE'); exact(db.biasVar, r.design_bias_var, 'bias variance', sc * sc);
      if (Math.abs(r.design_delta_obs) > 1e-12 * sc) { shownEquals(rows[2][6], r.design_delta_obs, 'delta cell'); shownEquals(await page.locator('#bd-delta').innerText(), r.design_delta_obs, 'delta detail'); }
      shownEquals(await page.locator('#bd-delta-se').innerText(), r.design_delta_se, 'delta SE detail');
      const dci = pair(await page.locator('#bd-delta-ci').innerText());
      if (Math.abs(r.design_delta_obs) > 1e-12 * sc) { shownEquals(dci[0], r.design_delta_ci_lo, 'delta CI low'); shownEquals(dci[1], r.design_delta_ci_hi, 'delta CI high'); }
      shownEquals(await page.locator('#bd-biasvar').innerText(), r.design_bias_var, 'bias variance detail');
    } else {
      expect(rows[2][6], 'no bias estimate without both designs').toBe('—');
      expect(await page.locator('#bd-delta').count()).toBe(0);
    }
    // forest: one pooled value per estimable method, equal to the table
    const pooled = await page.locator('#forest-host text.pooled-value').allTextContents();
    expect(pooled.length).toBe(blocks.filter(([n]) => ((n === 'design' && noRct ? 'naive' : n) + '_mu') in r).length);
    const m = /^(\S+) \((\S+), (\S+)\)$/.exec(pooled[0]); shownEquals(m[1], r.naive_mu, 'forest naive'); shownEquals(m[2], r.naive_ci_lo, 'forest naive low'); shownEquals(m[3], r.naive_ci_hi, 'forest naive high');
    expect(await page.locator('#forest-host').innerHTML()).not.toMatch(/NaN|Infinity|undefined/);
    expect(errors).toEqual([]);
  });
}

test('alpha that is not a number from 0 to 1 is refused, not replaced (was: 2 and -1 computed as 0.5, "0,5" as 0)', async ({ page }) => {
  await open(page);
  for (const a of ['2', '-1', '1.01']) {
    await page.locator('#f-alpha').fill(a);
    await expect(page.locator('#results tbody')).toContainText('Nothing was calculated');
    await expect(page.locator('#results tbody')).toContainText('must lie from 0 to 1');
    await expect(page.locator('#results tbody')).not.toContainText('Power prior (');
    expect(await page.evaluate(() => window.__almLastCrossDesign())).toBeNull();
    await expect(page.locator('#forest-host svg')).toHaveCount(0);
    await expect(page.locator('#r-script')).toHaveText('');
  }
  // typed text in the number box (a decimal comma); browsers that refuse the keystrokes leave the box empty
  await page.locator('#f-alpha').fill('');
  await page.locator('#f-alpha').pressSequentially('0,5');
  const typed = await page.evaluate(() => { const e = document.getElementById('f-alpha'); return { value: e.value, bad: e.validity.badInput }; });
  if (typed.value === '' && !typed.bad) await expect(page.locator('#results tbody')).toContainText('The α box is empty, so α = 0.5 was used');
  else { await expect(page.locator('#results tbody')).toContainText('Nothing was calculated'); expect(await page.evaluate(() => window.__almLastCrossDesign())).toBeNull(); }
  expect(await page.locator('#results tbody').innerText()).not.toContain('α=0.00');
  // back to a valid value: everything returns
  await page.locator('#f-alpha').fill('0.5');
  await expect(page.locator('#results tbody tr').nth(1)).toContainText('Power prior (α=0.50)');
  await expect(page.locator('#forest-host polygon')).toHaveCount(3);
});

test('an empty alpha box uses 0.5 and says so; alpha is labelled as typed (was: 0.999 labelled 1.00)', async ({ page }) => {
  await open(page);
  await page.locator('#f-alpha').fill('');
  await expect(page.locator('#results tbody')).toContainText('The α box is empty, so α = 0.5 was used');
  expect((await page.evaluate(() => window.__almLastCrossDesign())).alpha).toBe(0.5);
  await page.locator('#f-alpha').fill('0.999');
  await expect(page.locator('#results tbody tr').nth(1)).toContainText('Power prior (α=0.999)');
  await expect(page.locator('#results tbody')).not.toContainText('box is empty');
});

test('no observational studies: no bias is shown (was: delta_obs 0.000)', async ({ page }) => {
  await open(page);
  await enter(page, CASE['no-obs'].text, '0.5');
  expect((await table(page))[2][6]).toBe('—');
  await expect(page.locator('#bias-detail')).toContainText('No observational studies: δ_obs and σ²_bias are not estimated');
  expect((await page.evaluate(() => window.__almLastCrossDesign())).fits.designBias.deltaObs).toBeNull();
});

test('the design-bias detail says when a variance cannot be estimated', async ({ page }) => {
  await open(page);
  await expect(page.locator('#bias-detail')).toContainText('σ²_bias');
  await expect(page.locator('#bias-detail')).not.toContainText('Only one');
  await enter(page, CASE['one-rct'].text, '0.5');
  await expect(page.locator('#bias-detail')).toContainText('Only one RCT: τ² cannot be estimated');
  await enter(page, CASE['one-obs'].text, '0.5');
  await expect(page.locator('#bias-detail')).toContainText('Only one observational study: σ²_bias cannot be estimated');
  await enter(page, CASE['no-rct'].text, '0.5');
  await expect(page.locator('#bias-detail')).toHaveText('');
  await expect(page.locator('#results tbody tr').nth(2)).toContainText('No RCTs');
});

test('refusals span the whole table in the error colour (was: 7 of 8 columns, undefined colour)', async ({ page }) => {
  await open(page);
  const ink = await page.evaluate(() => getComputedStyle(document.querySelector('#results thead th')).color);
  for (const [text, alpha, say] of [['A, 0.1, 0.01, rct\nB, x, 0.02, obs', '0.5', 'Line 2'], ['A, 0.1, 0.01, rct', '0.5', 'Need ≥ 2 studies'], [CASE.default.text, '7', 'must lie from 0 to 1']]) {
    await enter(page, text, alpha);
    const cell = page.locator('#results tbody td');
    await expect(cell).toHaveCount(1); await expect(cell).toContainText(say);
    const got = await cell.evaluate(td => ({ span: td.colSpan, colour: getComputedStyle(td).color, body: getComputedStyle(document.body).color }));
    expect(got.span).toBe(8);
    expect(got.colour).not.toBe(got.body); expect(got.colour).not.toBe(ink);
    await expect(page.locator('#bias-detail')).toHaveText('');
  }
  // a skipped header that does not name the columns is a warning row, also full width
  await enter(page, 'study, effect size, variance of it, design\nA, 0.1, 0.01, rct\nB, 0.2, 0.02, obs', '0.5');
  const warn = page.locator('#results tbody tr').nth(3).locator('td');
  await expect(warn).toContainText('read as a column header'); expect(await warn.evaluate(td => td.colSpan)).toBe(8);
});

// Everything drawn lies inside the drawing, and no two pieces of text cover each other.
async function forestGeometry(page) {
  return page.evaluate(() => {
    const svg = document.querySelector('#forest-host svg'), vb = svg.viewBox.baseVal;
    const box = e => { const b = e.getBBox(); return { x0: b.x, x1: b.x + b.width, y0: b.y, y1: b.y + b.height, t: e.textContent, cls: e.getAttribute('class') || '' }; };
    const texts = [...svg.querySelectorAll('text')].map(box), marks = [...svg.querySelectorAll('polygon, circle')].map(box);
    const overlaps = [];
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      if (a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5) overlaps.push(a.t + ' / ' + b.t);
    }
    const out = texts.concat(marks).filter(b => b.x0 < -0.5 || b.x1 > vb.width + 0.5 || b.y0 < -0.5 || b.y1 > vb.height + 0.5).map(b => b.t || b.cls || 'mark');
    const labelEdge = Math.max(...texts.filter(t => /label/.test(t.cls)).map(t => t.x1));
    const values = texts.filter(t => t.cls === 'pooled-value');
    const diamondOverValue = [...svg.querySelectorAll('polygon')].map(box).some(d => values.some(v => d.x1 > v.x0 && d.y0 < v.y1 && v.y0 < d.y1));
    const zero = svg.querySelector('line.zero-line');
    return { overlaps, out, labelEdge, diamondOverValue, zeroX: zero ? Number(zero.getAttribute('x1')) : null, polygons: svg.querySelectorAll('polygon').length, shownW: svg.getBoundingClientRect().width, hostW: document.getElementById('forest-host').getBoundingClientRect().width };
  });
}

test('forest plot: every label, diamond and number is inside the drawing and nothing overlaps (was: pooled rows below the bottom edge, labels cut off)', async ({ page }) => {
  await open(page);
  for (const id of ['default', 'bcg-hero', 'ppv23-hero', 'long-labels', 'one-rct-one-obs', 'large-units', 'tiny-units', 'positive-effects-away-from-zero', 'no-rct-alpha-0', 'identical-effects']) {
    await enter(page, CASE[id].text, CASE[id].alpha);
    const g = await forestGeometry(page);
    expect(g.out, id + ': outside the drawing').toEqual([]);
    expect(g.overlaps, id + ': overlapping text').toEqual([]);
    expect(g.diamondOverValue, id + ': a diamond covers a pooled number').toBe(false);
    expect(g.shownW, id).toBeLessThanOrEqual(g.hostW + 0.5);
    if (g.zeroX !== null) expect(g.zeroX, id + ': zero line clear of the labels').toBeGreaterThan(g.labelEdge);
  }
  // wide glyphs: the label column is sized from measured text width, not a character count (on the CI runner's
  // wider system font "Comstock + Webster" ran off the left edge)
  for (const text of ['WWWWWWWWWWWWWWWWWW, 0.35, 0.02, obs\nMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM WWWW, 0.30, 0.01, rct\nB, 0.90, 0.01, rct',
                      'T1, -123456.789, 4e8, rct\nT2, -234567.891, 5e8, rct\nO1, -345678.912, 6e8, obs']) {
    await enter(page, text, '0.5');
    const g = await forestGeometry(page);
    expect(g.out, 'wide text: outside the drawing').toEqual([]);
    expect(g.overlaps, 'wide text: overlapping text').toEqual([]);
    expect(g.diamondOverValue, 'wide text: a diamond covers a pooled number').toBe(false);
  }
  // long labels are shortened with an ellipsis and keep their full text as a tooltip
  await enter(page, CASE['long-labels'].text, '0.5');
  const first = page.locator('#forest-host text.study-label').first();
  await expect(first).toContainText('…');
  expect(await first.locator('title').textContent()).toBe('Smith and Jones 2019 (national registry cohort; adjusted)');
  expect(await page.locator('#forest-host').innerHTML()).toContain('Åkesson &amp; Müller &lt;2020&gt;');
});

test('forest plot: the zero line is drawn only when 0 is inside the plotted range', async ({ page }) => {
  await open(page);
  await enter(page, CASE.heterogeneous.text, '0.5');
  await expect(page.locator('#forest-host line.zero-line')).toHaveCount(1);
  await enter(page, CASE['positive-effects-away-from-zero'].text, '0.5');
  await expect(page.locator('#forest-host line.zero-line')).toHaveCount(0);
});

test('data in very small or very large units show their digits (was: 0.0000 in every cell)', async ({ page }) => {
  await open(page);
  await enter(page, CASE['tiny-units'].text, '0.5');
  let rows = await table(page);
  expect(rows[0][1]).toMatch(/^-2\.658e-7$/); expect(rows[0][2]).not.toMatch(/^0\.0+$/);
  await enter(page, CASE['large-units'].text, '0.5');
  rows = await table(page);
  expect(rows[0][1]).toMatch(/^-2\.658e\+5$/);
  await enter(page, CASE.default.text, '0.5');                                           // ordinary units: fixed decimals as before
  rows = await table(page);
  expect(rows[0][1]).toBe('-0.4666'); expect(rows[2][6]).toBe('-0.186');
});

// Independent review, 17 Dec 2026. Effects in ordinary units (risk differences of 0.02 to 0.06, SE about 0.0045) give
// variances (tau2, sigma2_bias) far below 0.001. Four decimals showed the RCT tau2 of 3.89e-5 as "0.0000" in the table
// and "tau2 = 0.0000: from the RCTs alone" in the detail, which reads as no heterogeneity at all.
// R 4.5.1 + metafor 4.8-0, through the page's own R code (naive DL, power prior GENQ, RCT DL, bias DL):
test('a small but non-zero tau2 or bias variance is never shown as 0.0000 (was: RCT tau2 3.9e-5 shown as 0.0000)', async ({ page }) => {
  await open(page);
  const text = ['R1, 0.020, 0.00002, rct', 'R2, 0.028, 0.00002, rct', 'R3, 0.015, 0.00002, rct', 'R4, 0.032, 0.00002, rct',
    'O1, 0.040, 0.00002, obs', 'O2, 0.050, 0.00002, obs', 'O3, 0.062, 0.00002, obs'].join('\n');
  await enter(page, text, '0.5');
  const R = { naive: 0.000256904761905, power: 0.000214764705882, design: 3.89166666667e-05, biasVar: 6.24166666667e-05 };
  const rows = await table(page);
  [['naive', 0], ['power', 1], ['design', 2]].forEach(([k, i]) => {
    expect(rows[i][5], `${k} tau2 cell`).not.toMatch(/^0\.0+$/);
    shownEquals(rows[i][5], R[k], `${k} tau2`);
    expect(Math.abs(Number(rows[i][5]) - R[k]), `${k} tau2 to 3 significant figures`).toBeLessThanOrEqual(5.01e-4 * R[k]);
  });
  const bv = await page.locator('#bd-biasvar').innerText();
  shownEquals(bv, R.biasVar, 'bias variance detail');
  expect(Math.abs(Number(bv) - R.biasVar)).toBeLessThanOrEqual(5.01e-4 * R.biasVar);
  expect(await page.locator('#bias-detail').innerText()).not.toMatch(/τ² = 0\.0+:/);
});

test('the benchmark picker and typing both refresh the table (was: old results stayed under new studies)', async ({ page }) => {
  await open(page);
  await page.locator('#alm-hero-mount select').selectOption('bcg');
  const r = CASE['bcg-hero'].r;
  shownEquals((await table(page))[0][1], r.naive_mu, 'BCG naive');
  expect((await page.evaluate(() => window.__almLastCrossDesign())).rows.length).toBe(13);
  await expect(page.locator('#forest-host text.study-label').first()).toContainText('Aronson 1948');
  // typing: remove the last study with the keyboard
  await page.locator('#src').focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Shift+Home'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
  await expect.poll(async () => (await page.evaluate(() => window.__almLastCrossDesign())).rows.length).toBe(12);
  await expect(page.locator('#results tbody tr').first()).toContainText('1 obs');
});

test('real mixed-design benchmark (PPV23, Falkenhorst 2017 via jarbes::ppvipd): 3 trials + 8 observational studies, every row equals R', async ({ page }) => {
  await open(page);
  await page.locator('#alm-hero-mount select').selectOption('ppv23_ipd');
  const r = CASE['ppv23-hero'].r;
  const last = await page.evaluate(() => window.__almLastCrossDesign());
  expect(last.rows.filter(x => x.design === 'rct').length).toBe(3);
  expect(last.rows.filter(x => x.design === 'obs').length).toBe(8);
  // the studies loaded are the published values: variance = SE squared, to 8 significant figures
  const ds = await page.evaluate(() => window.AlmDatasets.get('ppv23_ipd').effect_se);
  for (const d of ds) expect(Math.abs(d.vi - d.se * d.se)).toBeLessThan(5e-8 * d.vi + 1e-12);
  const rows = await table(page);
  shownEquals(rows[0][1], r.naive_mu, 'PPV23 naive');
  shownEquals(rows[1][1], r.power_mu, 'PPV23 power prior');
  shownEquals(rows[2][1], r.design_mu, 'PPV23 design-bias (the RCT pool)');
  shownEquals(rows[2][6], r.design_delta_obs, 'PPV23 delta_obs');
  await expect(page.locator('#results tbody tr').first()).toContainText('3 rct');
  await expect(page.locator('#results tbody tr').first()).toContainText('8 obs');
});

test('keyboard: Tab from the studies to alpha to Run; Enter runs', async ({ page }) => {
  await open(page);
  await page.locator('#src').fill(CASE.heterogeneous.text);
  await page.locator('#f-alpha').focus();
  await page.keyboard.press('Control+A'); await page.keyboard.type('0.25');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement.id)).toBe('btn-run');
  await page.keyboard.press('Enter');
  shownEquals((await table(page))[1][1], CASE['heterogeneous-alpha-0.25'].r.power_mu, 'power prior mu');
});

async function download(page, action) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator(`#alm-export-mount [data-action="${action}"]`).click()]);
  return readFileSync(await d.path(), 'utf8');
}

test('downloads carry the numbers on screen, equal to R; a refused input exports no stale result', async ({ page }) => {
  await open(page);
  const c = CASE.heterogeneous, r = c.r;
  await enter(page, c.text, c.alpha);
  const json = JSON.parse(await download(page, 'json'));
  expect(json.alpha).toBe(0.5); expect(json.rows.length).toBe(11);
  const near = (a, b) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9);
  near(json.fits.naive.mu, r.naive_mu); near(json.fits.naive.pi_lo, r.naive_pi_lo); near(json.fits.powerPrior.mu, r.power_mu); near(json.fits.powerPrior.sePost, r.power_se);
  near(json.fits.designBias.mu, r.design_mu); near(json.fits.designBias.deltaObs, r.design_delta_obs); near(json.fits.designBias.deltaSE, r.design_delta_se); near(json.fits.designBias.biasVar, r.design_bias_var);
  const csv = Object.fromEntries((await download(page, 'csv')).split('\r\n').slice(1).map(l => { const i = l.indexOf(','); return [l.slice(0, i), l.slice(i + 1)]; }));
  near(Number(csv['fits.powerPrior.tau2']), r.power_tau2); near(Number(csv['fits.designBias.tau2']), r.design_tau2); near(Number(csv['fits.designBias.deltaObs']), r.design_delta_obs);
  const report = await download(page, 'report-md');
  expect(report).toContain('Cross-design synthesis'); expect(report).toContain(String(json.fits.designBias.deltaObs));
  // refused input: nothing from the earlier run is exported
  await page.locator('#f-alpha').fill('3');
  expect(JSON.parse(await download(page, 'json'))).toEqual({});
  expect(await download(page, 'report-md')).toContain('No results yet');
});

test('Save to bus then Load from bus gives the same table', async ({ page }) => {
  await open(page);
  await enter(page, CASE.heterogeneous.text, '0.25');
  const before = await table(page);
  await page.locator('#btn-bus-save').click();
  await enter(page, CASE.default.text);
  expect(await table(page)).not.toEqual(before);
  await page.locator('#btn-bus-load').click();
  expect(await table(page)).toEqual(before);
  const last = await page.evaluate(() => window.__almLastCrossDesign());
  expect(last.rows.map(r => r.design).join('')).toBe('rct'.repeat(6) + 'obs'.repeat(5));
  expect(Math.abs(last.fits.powerPrior.mu - CASE['heterogeneous-alpha-0.25'].r.power_mu)).toBeLessThanOrEqual(1e-9);
});

test('a restored draft is analysed at once (was: the default table stayed above the restored studies)', async ({ page }) => {
  await open(page);
  const c = CASE['one-obs'];
  await enter(page, c.text, c.alpha);
  await expect.poll(() => page.evaluate(() => (localStorage.getItem('alm-autosave:cross-design') || '').includes('Single cohort')), { timeout: 10_000 }).toBe(true);
  await page.reload();
  await expect(page.locator('#results tbody tr').first()).toContainText('5 rct');     // the page default, until the draft is restored
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('#src')).toHaveValue(c.text);
  await expect(page.locator('#f-alpha')).toHaveValue(c.alpha);
  const rows = await table(page);
  expect(rows[0][7]).toMatch(/3 rct\s+1 obs/);
  shownEquals(rows[1][1], c.r.power_mu, 'restored power prior'); shownEquals(rows[2][6], c.r.design_delta_obs, 'restored delta');
  expect(rows[1][0]).toContain('α=0.30');
});

test('Verify in R (WebR) sends the studies on screen and asks for the Naive pool model (DL, z)', async ({ page, context }) => {
  await open(page);
  await enter(page, CASE['one-obs'].text, '0.3');
  await context.route('**/webr-validator/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>stub</title>' }));
  const [popup] = await Promise.all([context.waitForEvent('page'), page.locator('#alm-flow-mount [data-alm-flow="webr-validator"]').click()]);
  const url = new URL(popup.url());
  expect(url.pathname).toContain('/webr-validator/');
  expect(url.searchParams.get('from')).toBe('cross-design'); expect(url.searchParams.get('method')).toBe('DL'); expect(url.searchParams.get('test')).toBe('z');
  const bus = await page.evaluate(() => window.MaStudies.read());
  expect(bus.map(s => s.label)).toEqual(['T1', 'T2', 'T3', 'Single cohort']);
  expect(bus[3].group).toBe('obs'); expect(Math.abs(bus[3].se - Math.sqrt(0.008))).toBeLessThan(1e-12); expect(bus[0].est).toBe(-0.2);
  // refused input: the validator is not opened on stale studies
  await page.locator('#src').fill('A, x, 0.01, rct');
  expect(await page.evaluate(() => window.__almValidatorStudies())).toEqual([]);
});

test('R code: Copy reports what happened; the code names the studies and alpha on screen', async ({ page, context, browserName }) => {
  await open(page);
  await enter(page, CASE['long-labels'].text, '0.5');
  await page.locator('#r-code summary').click();
  await expect(page.locator('#r-script')).toBeVisible();
  const code = await page.locator('#r-script').textContent();
  expect(code).toContain('label <- c("Smith and Jones 2019 (national registry cohort; adjusted)"');
  expect(code).toContain('obs <- c(1, 0, 0, 1)'); expect(code).toContain('alpha <- 0.5');
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('#btn-copy-r').click();
  await expect(page.locator('#r-copy-status')).toHaveText(/Copied\.|Could not copy/);
  if (browserName === 'chromium') { await expect(page.locator('#r-copy-status')).toHaveText('Copied.'); expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code); }
});

test('phone width (390 px): no sideways scroll, the table scrolls inside its own box, nothing covers a control', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  await enter(page, CASE['long-labels'].text, '0.5');
  const g = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const sticking = [...document.querySelectorAll('header, header *, main, main *, #alm-export-mount, #alm-export-mount *, footer, footer *')].filter(e => { if (e.closest('.table-scroll') && !e.classList.contains('table-scroll')) return false; if (e.closest('svg')) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1; }).map(e => e.tagName + '#' + e.id);
    return { vw, sw: document.documentElement.scrollWidth, sticking };
  });
  expect(g.sticking).toEqual([]);
  for (const id of ['#btn-run', '#btn-bus-load', '#btn-bus-save', '#f-alpha']) {
    await page.locator(id).scrollIntoViewIfNeeded();
    const top = await page.locator(id).evaluate(e => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit === e || e.contains(hit) || hit.id === 'hub-back'; });
    expect(top, id + ' is covered').toBe(true);
  }
  const fg = await forestGeometry(page);
  expect(fg.shownW).toBeLessThanOrEqual(fg.hostW + 0.5); expect(fg.out).toEqual([]);
});

test('dark mode: the error colour is defined and readable', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await page.locator('#f-alpha').fill('9');
  const c = await page.locator('#results tbody td').evaluate(td => { const lum = s => { const [r, g, b] = s.match(/\d+(\.\d+)?/g).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    let bg = td, col; do { col = getComputedStyle(bg).backgroundColor; bg = bg.parentElement; } while (bg && /rgba\(0, 0, 0, 0\)|transparent/.test(col));
    const a = lum(getComputedStyle(td).color), b = lum(col); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); });
  expect(c).toBeGreaterThanOrEqual(4.5);
});
