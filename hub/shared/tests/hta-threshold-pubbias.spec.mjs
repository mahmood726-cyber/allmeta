/**
 * HTA page in the browser: the two panels that run the published method.
 *  - Threshold Analysis, "NMA threshold analysis (Phillippo et al.)": numbers shown against nmathresh (hta-nma-threshold-r.json)
 *  - Publication Bias Sensitivity, "Mathur-VanderWeele sensitivity analysis": numbers shown against PublicationBias (hta-mathur-vanderweele-r.json)
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/HTA/index.html';
const thr = JSON.parse(fs.readFileSync(path.join(here, 'unit/hta-nma-threshold-r.json'), 'utf8'));
const mv = JSON.parse(fs.readFileSync(path.join(here, 'unit/hta-mathur-vanderweele-r.json'), 'utf8'));
const f3 = (x) => Number(x).toFixed(3);

async function open(page, section) {
    // no first-visit tutorial over the page
    await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* storage unavailable */ } });
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => typeof window.AlmNmaThresh === 'object' && typeof window.AlmPubBiasSens === 'object' && !!document.getElementById('btn-run-threshold'))).toBe(true);
    // the analysis sections appear once a model is open: load the demo model, then use the menu
    await page.click('#btn-demo');
    await expect(page.locator('#main-content')).toBeVisible();
    await page.locator(`.nav-item[data-section="${section}"]`).click();
    await expect(page.locator('#section-' + section)).toBeVisible();
}

test('threshold analysis: glucose-lowering drugs (Senn2013), numbers as nmathresh', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page, 'threshold');
    const s = thr.sets.find((x) => x.name === 'Senn2013');
    const c = thr.th.find((x) => x.set === 'Senn2013' && x.tau2 === 0 && !x.higher && x.rank === 1 && x.mcid === 0);
    const text = ['study,treat1,treat2,TE,seTE'].concat(s.study.map((st, i) => [st, s.t1[i], s.t2[i], s.te[i], s.se[i]].join(','))).join('\n');
    await expect(page.locator('#threshold-context')).toHaveValue('nma');
    await expect(page.locator('#threshold-nma-options')).toBeVisible();
    await expect(page.locator('#threshold-method-note')).toBeHidden();
    await page.fill('#threshold-data-input', text);
    await page.selectOption('#threshold-direction', 'lower');
    await page.click('#btn-run-threshold');
    const rows = page.locator('#threshold-results-table tr');
    await expect(rows).toHaveCount(c.lo.length);
    await expect(page.locator('#threshold-summary')).toContainText('Recommended treatment: ' + c.kstar[0]);
    await expect(page.locator('#threshold-summary')).toContainText('lower values are better');
    // every row: the invariant interval is the estimate plus R's thresholds, with R's new choice
    const shown = await rows.evaluateAll((trs) => trs.map((tr) => Array.from(tr.children).map((td) => td.textContent.trim())));
    let finite = 0;
    shown.forEach((cells, i) => {
        expect(cells[0]).toBe(`${c.study[i]}: ${c.k[i]} vs ${c.b[i]}`);
        for (const [cell, t, nw] of [[cells[2], c.lo[i], c.loNew[i]], [cells[3], c.hi[i], c.hiNew[i]]]) {
            if (typeof t === 'number' && Math.abs(t) < 1e8) { expect(cell).toBe(`${f3(c.y[i] + t)} (${nw})`); finite++; }
            else expect(cell).toBe('no limit');
        }
    });
    expect(finite).toBeGreaterThan(20);
    await expect(page.locator('#threshold-r-code')).toContainText('nma_thresh(mean.dk = d');
    // rows whose 95% interval reaches past a threshold are marked
    const sensitive = shown.filter((cells) => cells[5] === 'Yes: sensitive').length;
    await expect(page.locator('#threshold-summary')).toContainText(`${sensitive} of ${shown.length} study results`);

    // the simplified calculation is a separate option, with its note and its own input
    await page.selectOption('#threshold-context', 'nma-distance');
    await expect(page.locator('#threshold-nma-options')).toBeHidden();
    await expect(page.locator('#threshold-method-note')).toContainText('Simplified: not the Phillippo threshold analysis');
    await page.fill('#threshold-data-input', 'treatment,effect,se\nA,0.5,0.12\nB,0.35,0.15\nPlacebo,0,0.1');
    await page.click('#btn-run-threshold');
    await expect(rows).toHaveCount(3);
    await expect(page.locator('#threshold-results-head')).toContainText('Robustness Ratio');
    await expect(page.locator('#threshold-summary')).toBeHidden();
    await expect(page.locator('#threshold-r-code-box')).toBeHidden();
    // back to the threshold analysis with treatment-level input: refused with what to enter, the old table is not kept as if it were new
    await page.selectOption('#threshold-context', 'nma');
    await expect(page.locator('#threshold-method-note')).toBeHidden();
    await page.click('#btn-run-threshold');
    await expect(page.locator('.toast, [role="status"], [role="alert"]').filter({ hasText: 'study,treat1,treat2,TE,seTE' }).first()).toBeVisible();
    expect(errors).toEqual([]);
});

test('Mathur-VanderWeele: BCG trials, corrected estimate, worst case and S-value as PublicationBias', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page, 'advanced-pb');
    const si = mv.sets.findIndex((x) => x.name === 'bcg'), s = mv.sets[si];
    const row = (eta) => mv.meta.find((c) => c[0] === si && c[1] === 0 && c[2] === 1 && c[3] === 1 && c[4] === 0.05 && c[5] === 0.95 && c[6] === 1 && c[7] === eta);
    const text = ['study,effect,se'].concat(s.yi.map((y, i) => `Trial ${i + 1},${y},${Math.sqrt(s.vi[i])}`)).join('\n');
    await page.evaluate((t) => { document.getElementById('ma-data-input').value = t; }, text);
    await expect(page.locator('#pb-mv-options')).toBeHidden();
    await page.selectOption('#pb-method', 'mathur-vanderweele');
    await expect(page.locator('#pb-mv-options')).toBeVisible();
    await expect(page.locator('#pb-method-note')).toBeHidden();
    await page.click('#btn-run-advanced-pb');
    const c1 = row(1), c4 = row(4);
    await expect(page.locator('#pb-unadjusted')).toHaveText(f3(c1[8][0]));
    await expect(page.locator('#pb-adjusted')).toHaveText(f3(c4[8][0]));
    expect(f3(c1[8][0])).not.toBe(f3(c4[8][0]));
    const details = page.locator('#pb-detailed-results');
    await expect(details).toContainText(`13 (${c4[10]} affirmative, ${13 - c4[10]} nonaffirmative); favoured direction: negative; model: robust`);
    await expect(details).toContainText(`Corrected (selection ratio 4.00): ${f3(c4[8][0])} (95% CI ${f3(c4[8][2])} to ${f3(c4[8][3])}`);
    await expect(details).toContainText(`Worst case (nonaffirmative studies only): ${f3(c4[11][0])} (95% CI ${f3(c4[11][2])} to ${f3(c4[11][3])}`);
    // S-values: exact roots from R (uniroot on pubbias_meta)
    const sv = mv.sval.find((c) => c[0] === si && c[1] === 0 && c[2] === 1 && c[3] === 1 && c[4] === 0.05 && c[5] === 0.95 && c[6] === 0);
    if (typeof sv[10] === 'number') await expect(details).toContainText(`S-value, estimate: ${Number(sv[10]).toFixed(2)}`);
    else await expect(details).toContainText('S-value, estimate: not possible');
    if (typeof sv[11] === 'number') await expect(details).toContainText(`S-value, interval limit: ${Number(sv[11]).toFixed(2)}`);
    await expect(details).toContainText('E-value, corrected estimate');
    await expect(page.locator('#pb-mv-r-code')).toContainText('pubbias_svalue(yi = yi, vi = vi, q = 0, model_type = "robust", favor_positive = FALSE');

    // fixed-effects model at a selection ratio of 10
    await page.fill('#pb-mv-eta', '10');
    await page.selectOption('#pb-mv-model', 'fixed');
    await page.click('#btn-run-advanced-pb');
    const cf = mv.meta.find((c) => c[0] === si && c[1] === 0 && c[2] === 0 && c[3] === 1 && c[4] === 0.05 && c[5] === 0.95 && c[6] === 1 && c[7] === 10);
    await expect(page.locator('#pb-adjusted')).toHaveText(f3(cf[8][0]));
    await expect(details).toContainText(`Corrected (selection ratio 10.00): ${f3(cf[8][0])} (95% CI ${f3(cf[8][2])} to ${f3(cf[8][3])}`);

    // the other methods keep their "Simplified" note and hide these options
    await page.selectOption('#pb-method', 'robma');
    await expect(page.locator('#pb-mv-options')).toBeHidden();
    await expect(page.locator('#pb-method-note')).toContainText('Simplified: not RoBMA');
    expect(errors).toEqual([]);
});

test('phone width: neither panel makes the page wider than it was', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, 'threshold');
    const s = thr.sets.find((x) => x.name === 'Senn2013');
    const before = await page.evaluate(() => document.documentElement.scrollWidth);
    await page.fill('#threshold-data-input', ['study,treat1,treat2,TE,seTE'].concat(s.study.map((st, i) => [st, s.t1[i], s.t2[i], s.te[i], s.se[i]].join(','))).join('\n'));
    await page.click('#btn-run-threshold');
    await expect(page.locator('#threshold-results-table tr')).toHaveCount(27);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(before);
    await page.evaluate(() => { document.getElementById('threshold-r-code-box').open = true; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(before);

    await open(page, 'advanced-pb');
    const b = mv.sets.find((x) => x.name === 'bcg');
    const before2 = await page.evaluate(() => document.documentElement.scrollWidth);
    await page.evaluate((t) => { document.getElementById('ma-data-input').value = t; }, ['study,effect,se'].concat(b.yi.map((y, i) => `Trial ${i + 1},${y},${Math.sqrt(b.vi[i])}`)).join('\n'));
    await page.selectOption('#pb-method', 'mathur-vanderweele');
    await page.click('#btn-run-advanced-pb');
    await expect(page.locator('#pb-detailed-results')).toContainText('Worst case');
    await page.evaluate(() => { document.querySelector('#pb-detailed-results details').open = true; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(before2);
});

// Independent review, 17 Dec 2026. Numbers checked in R (nmathresh 0.1.6 sourced, netmeta 3.4).
const PLACEHOLDER_NET = 'study,treat1,treat2,TE,seTE\nStudy 1,Drug A,Placebo,0.50,0.12\nStudy 2,Drug B,Placebo,0.35,0.15\nStudy 3,Drug A,Drug B,0.10,0.20';
const toastWith = (page, text) => page.locator('.toast, [role="status"], [role="alert"]').filter({ hasText: text }).first();

test('smallest difference that matters: the set is judged against the chosen control, not the alphabetically first treatment', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page, 'threshold');
    await page.fill('#threshold-data-input', PLACEHOLDER_NET);
    await page.fill('#threshold-mcid', '0.2');
    // without a control the rule has nothing to measure "better by 0.2" against: refused, no table
    await page.click('#btn-run-threshold');
    await expect(toastWith(page, 'control')).toBeVisible();
    await expect(page.locator('#threshold-summary')).toBeHidden();
    // with Placebo as control: nma_thresh(..., mcid = 0.2) with Placebo as treatment 1 gives the set Drug A + Drug B
    await page.fill('#threshold-reference', 'Placebo');
    await page.click('#btn-run-threshold');
    await expect(page.locator('#threshold-results-table tr')).toHaveCount(3);
    await expect(page.locator('#threshold-summary')).toContainText('Drug A + Drug B');
    await expect(page.locator('#threshold-summary')).toContainText('effects against Placebo');
    await expect(page.locator('#threshold-r-code')).toContainText('mcid = 0.2');
    // a control no treatment beats by the difference: said in words, not an empty name
    await page.fill('#threshold-mcid', '0.9');
    await page.click('#btn-run-threshold');
    await expect(page.locator('#threshold-summary')).toContainText('No treatment');
    // nothing recommended is not "nothing can change": the table gives the move that creates a recommendation, and says
    // where nmathresh (which reports no limit anywhere for an empty set) differs
    await expect(page.locator('#threshold-summary')).toContainText('the limits show how far a study result must move before one does');
    await expect(page.locator('#threshold-summary')).toContainText('differ from nmathresh 0.1.6 nma_thresh');
    await expect(page.locator('#threshold-summary')).not.toContainText('no recommendation to overturn');
    await expect(page.locator('#threshold-results-table small', { hasText: 'nmathresh: no limit' }).first()).toBeVisible();
    await expect(page.locator('#threshold-r-code')).toContainText('rows differ from thresh$thresholds');
    expect(errors).toEqual([]);
});

test('number fields: a decimal comma is read and reported, an unreadable or empty field is refused, never replaced by a default', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page, 'threshold');
    await page.fill('#threshold-data-input', PLACEHOLDER_NET);
    // typed key by key, as a person does: a number field in an English browser drops the comma and reads 0,04 as 4
    await page.fill('#threshold-tau2', '');
    await page.locator('#threshold-tau2').pressSequentially('0,04');
    await page.click('#btn-run-threshold');
    await expect(page.locator('#threshold-r-code')).toContainText('with tau2 = 0.04');
    await expect(page.locator('#threshold-summary')).toContainText('τ² 0,04 read as 0.04');
    await page.fill('#threshold-tau2', 'abc');
    await page.click('#btn-run-threshold');
    await expect(toastWith(page, 'τ²')).toBeVisible();
    await page.fill('#threshold-tau2', '0');
    await page.fill('#threshold-rank', '1.5');
    await page.click('#btn-run-threshold');
    await expect(toastWith(page, 'whole number')).toBeVisible();

    await open(page, 'advanced-pb');
    const b = mv.sets.find((x) => x.name === 'bcg');
    await page.evaluate((t) => { document.getElementById('ma-data-input').value = t; }, ['study,effect,se'].concat(b.yi.map((y, i) => `Trial ${i + 1},${y},${Math.sqrt(b.vi[i])}`)).join('\n'));
    await page.selectOption('#pb-method', 'mathur-vanderweele');
    await page.fill('#pb-mv-eta', '');
    await page.click('#btn-run-advanced-pb');
    await expect(toastWith(page, 'selection ratio')).toBeVisible();
    await expect(page.locator('#pb-adjusted')).not.toHaveText(/\d/);
    await page.fill('#pb-mv-eta', '');
    await page.locator('#pb-mv-eta').pressSequentially('4,5');
    await page.click('#btn-run-advanced-pb');
    await expect(page.locator('#pb-detailed-results')).toContainText('Corrected (selection ratio 4.50)');
    expect(errors).toEqual([]);
});
