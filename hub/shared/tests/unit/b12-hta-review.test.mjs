// HTA: wrong or invented numbers found in review (B10 to B15, and R1 to R5 from a second reviewer).
// Reference values: R 4.6.0, metafor 5.0.1. The R call is beside each value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HTA = join(dirname(fileURLToPath(import.meta.url)), '../../../../HTA');
const require = createRequire(import.meta.url);

// A minimal page: elements by id, with the tables the panels read.
const els = {};
const el = id => (els[id] ??= {
    id, value: '', innerHTML: '', style: {}, addEventListener() {}, text: '',
    get textContent() { return this.text; },
    set textContent(v) { this.text = v; this.innerHTML = ''; } // as a browser does
});
let outcomeNames = [];
globalThis.document = {
    addEventListener() {},
    getElementById: id => (id.endsWith('-chart') ? null : el(id)),
    querySelectorAll: sel => (sel === '.mv-outcome-name' ? outcomeNames.map(value => ({ value })) : [])
};
const { IPDMetaAnalysis, MendelianRandomizationMA, HistoricalBorrowing } = require(join(HTA, 'src/engine/frontierMeta.js'));
const { AdvancedMetaAnalysis } = require(join(HTA, 'src/engine/advancedMeta.js'));
const { HTAAdvancedSynthesis } = require(join(HTA, 'src/ui/advancedSynthesis.js'));
const { AdvancedFeaturesUI } = require(join(HTA, 'src/ui/advancedUI.js'));

function page(values) {
    for (const id of Object.keys(els)) delete els[id];
    for (const [id, v] of Object.entries(values)) el(id).value = v;
    const ui = Object.create(AdvancedFeaturesUI.prototype);
    const toasts = [];
    Object.assign(ui, {
        app: { charts: {}, showToast: (m, kind) => toasts.push([kind, m]) },
        synthesis: Object.create(HTAAdvancedSynthesis.prototype),
        advancedMetaEngine: new AdvancedMetaAnalysis(), ipdEngine: new IPDMetaAnalysis(),
        mrEngine: new MendelianRandomizationMA(), historicalEngine: new HistoricalBorrowing(), toasts
    });
    return ui;
}
const refused = (ui, re) => {
    assert.equal(ui.toasts.length, 1, JSON.stringify(ui.toasts));
    assert.equal(ui.toasts[0][0], 'error', JSON.stringify(ui.toasts));
    assert.match(ui.toasts[0][1], re);
};
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, R ${b}`);

/* ---------------------------------------------------------------- B10 ---- */
// lm(outcome ~ treatment + factor(study)); the arms are unequal and the studies differ in level.
const cont = (() => {
    const tr = [1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0];
    const y = [1.2, .4, 1.9, .8, 1.1, .3, 4.2, 3.6, 4.9, 3.1, 2.8, 3.9, 7.4, 5.9, 6.3, 6.8, 5.2, 6.1];
    const age = [50, 61, 44, 58, 70, 49, 55, 63, 41, 66, 52, 47, 60, 45, 57, 68, 51, 62];
    return y.map((outcome, i) => ({ study: `S${Math.floor(i / 6)}`, treatment: tr[i], outcome, age: age[i] }));
})();
// [study, treatment, no event, event]
const bin = [['S0', 0, 21, 3], ['S0', 1, 57, 19], ['S1', 0, 28, 14], ['S1', 1, 34, 24],
    ['S2', 0, 31, 26], ['S2', 1, 15, 28], ['S3', 0, 27, 59], ['S3', 1, 5, 9]]
    .flatMap(([study, treatment, n0, n1]) => Array.from({ length: n0 + n1 }, (_, i) => ({ study, treatment, outcome: i < n1 ? 1 : 0 })));

test('B10 one-stage IPD, continuous: R lm(outcome ~ treatment + factor(study))', () => {
    const r = new IPDMetaAnalysis().oneStage(cont, { outcome: 'continuous' });
    near(r.treatmentEffect.estimate, 1.0157894736842, 1e-10, 'estimate');
    near(r.treatmentEffect.se, 0.3089228384928, 1e-10, 'se');
    near(r.treatmentEffect.ci95[0], 0.353215882091, 1e-9, 'lower'); // confint()
    near(r.treatmentEffect.ci95[1], 1.678363065277, 1e-9, 'upper');
    near(r.treatmentEffect.pValue, 0.0053876655433, 1e-10, 'p');
    near(r.modelFit.aic, 35.0184637774, 1e-8, 'AIC');
});

test('B10 one-stage IPD with a covariate: R lm(outcome ~ treatment + age + factor(study))', () => {
    const fe = new IPDMetaAnalysis().oneStage(cont, { outcome: 'continuous', covariates: ['age'] }).fixedEffects;
    near(fe.treatment.estimate, 1.0462986090177, 1e-10, 'treatment');
    near(fe.treatment.se, 0.3105248019336, 1e-10, 'se');
    near(fe.age.estimate, -0.0156668532794, 1e-10, 'age');
});

test('B10 one-stage IPD, binary: R glm(outcome ~ treatment + factor(study), binomial); was -0.280', () => {
    const ipd = new IPDMetaAnalysis();
    const r = ipd.oneStage(bin, { outcome: 'binary' }).treatmentEffect;
    near(r.estimate, 0.500213856979, 1e-8, 'log OR');
    near(r.se, 0.247680590926, 1e-8, 'se');
    near(r.pValue, 0.043425676622, 1e-7, 'p');
    // a study in which nobody had the event changes nothing
    const more = bin.concat([0, 1, 0, 1].map(treatment => ({ study: 'S4', treatment, outcome: 0 })));
    near(ipd.oneStage(more, { outcome: 'binary' }).treatmentEffect.estimate, 0.500213856979, 1e-8, 'with an empty study');
});

test('B10 one-stage IPD refuses what it cannot fit', () => {
    const ipd = new IPDMetaAnalysis();
    assert.throws(() => ipd.oneStage(cont, { randomSlopes: true }), /Random slopes are not available/);
    const surv = cont.map(d => ({ ...d, outcome: { time: d.age, event: 1 } }));
    assert.throws(() => ipd.oneStage(surv, { outcome: 'survival' }), /Time-to-event IPD is not available/);
    assert.throws(() => ipd.twoStage(surv, { outcome: 'survival' }), /Time-to-event IPD is not available/);
    assert.throws(() => ipd.oneStage(cont.map(d => ({ ...d, treatment: d.study === 'S0' ? 1 : 0 }))), /cannot be estimated/);
    assert.throws(() => ipd.oneStage(bin.map(d => ({ ...d, outcome: d.treatment })), { outcome: 'binary' }), /cannot be estimated/);
    assert.throws(() => ipd.oneStage(bin.map(d => ({ ...d, outcome: d.treatment ? 0 : d.outcome })), { outcome: 'binary' }), /cannot be estimated/);
});

test('B10 page: a refused IPD run clears the old result', async () => {
    const csv = 'study,treatment,outcome\n' + cont.map(d => `${d.study},${d.treatment},${d.outcome}`).join('\n');
    const ui = page({ 'ipd-data-input': csv, 'ipd-method': 'one-stage', 'ipd-random-slopes': 'yes' });
    el('ipd-results').textContent = 'old';
    await ui.runIPDMetaAnalysis();
    refused(ui, /Random slopes are not available/);
    assert.match(el('ipd-results').textContent, /Random slopes are not available/);
    const nma = page({ 'ipd-data-input': csv, 'ipd-method': 'ipd-nma' });
    await nma.runIPDMetaAnalysis();
    refused(nma, /network meta-analysis is not available/);
});

/* ---------------------------------------------------------------- B11 ---- */
const one = 'study,effect,se\nSmith 2001,.10,.10\nJones 1999,.55,.12\nKim 2010,.40,.15\nLee 2015,.62,.14\nAli 2005,-.2,.11';

test('B11 multivariate MA shows no result for an outcome that was never entered', async () => {
    const ui = page({ 'ma-data-input': one });
    outcomeNames = ['Outcome 1', 'Outcome 2'];
    await ui.runMultivariateMA();
    refused(ui, /one outcome only/);
    assert.equal(el('mv-results').style.display, 'none');
    assert.equal(el('mv-effects-body').innerHTML, '');
    const rows = [[.1, .01, .2, .02], [.5, .02, .6, .03], [.4, .02, .3, .02]].map(r => ({ a_yi: r[0], a_vi: r[1], b_yi: r[2], b_vi: r[3] }));
    assert.throws(() => new AdvancedMetaAnalysis().multivariate(rows, { outcomes: ['a', 'b'] }), /not available/);
});

/* ---------------------------------------------------------------- B12 ---- */
const three = (s, y, v) => y.map((yi, i) => ({ study: s[i], effect_id: i, yi, vi: v[i] }));
const L = three([...'AABBCCDDEE'], [.1, .55, .4, .62, -.2, .05, .8, .5, .3, .9],
    [.1, .12, .15, .14, .11, .13, .2, .18, .1, .16].map(x => x * x));
const M = three([...'112223444455666'], [.1, .3, .8, 1.1, .9, .2, -.3, .1, -.1, -.2, .6, .3, .5, .9, .4],
    [1, 2, 2, 3, 2, 1, 2, 1, 3, 2, 1, 2, 3, 1, 2].map(x => x / 100));

test('B12 three-level MA: R rma.mv(y, v, random = ~ 1 | s/e)', () => {
    const check = (r, [mu, se, lo, hi, tb, tw]) => {
        near(r.mu, mu, 1e-6, 'mu'); near(r.se, se, 1e-6, 'se');
        near(r.ci[0], lo, 2e-6, 'lower'); near(r.ci[1], hi, 2e-6, 'upper');
        near(r.tau2Between, tb, 2e-6, 'tau2 between'); near(r.tau2Within, tw, 2e-6, 'tau2 within');
    };
    const A = new AdvancedMetaAnalysis();
    check(A.threeLevel(L), [0.3851997023479, 0.1306656224322, 0.1290997883633, 0.6412996163325, 0.0459471249036, 0.0591140844420]);
    check(A.threeLevel(L, { method: 'ML' }), [0.3833392775524, 0.1170083154403, 0.1540071933976, 0.6126713617071, 0.0292756186330, 0.0587250736776]);
    const r = A.threeLevel(M);
    check(r, [0.3852548241689, 0.1544065095930, 0.0826236263880, 0.6878860219497, 0.1243107717657, 0.0246172356913]);
    // I2 = 100 * sigma2 / (sum(sigma2) + vt), vt = (k-1) * sum(w) / (sum(w)^2 - sum(w^2)), w = 1/v
    near(r.I2Level3, 75.3764117325, 1e-3, 'I2 between'); near(r.I2Level2, 14.9267747825, 1e-3, 'I2 within');
});

test('B12 page: takes repeated study names, honours the level, refuses one row per study', async () => {
    const csv = 'study,effect,se\n' + L.map(d => `${d.study},${d.yi},${Math.sqrt(d.vi)}`).join('\n');
    const ui = page({ 'ma-data-input': csv, '3level-method': 'REML', '3level-ci': '0.99' });
    await ui.runThreeLevelMA();
    assert.equal(ui.toasts[0]?.[0], 'success', JSON.stringify(ui.toasts));
    assert.equal(el('3level-pooled').textContent, '0.385');
    assert.equal(el('3level-ci-display').textContent, '99% CI 0.049 to 0.722'); // 0.3851997 -/+ qnorm(.995) * 0.1306656
    const single = page({ 'ma-data-input': one });
    await single.runThreeLevelMA();
    refused(single, /every study has only one row/);
    assert.equal(el('3level-results').style.display, 'none');
    // Pairwise MA still refuses a repeated study
    const pw = page({ 'ma-data-input': csv });
    assert.throws(() => pw.getMADataFromInputs(), /duplicate study name/);
});

/* ------------------------------------------------------------ B13, E3 ---- */
const mr = [[.05, .02, .008], [.08, .025, .01], [-.06, -.04, .009], [.11, .02, .012], [.04, .03, .01], [.09, .06, .011]]
    .map(([betaExposure, betaOutcome, seBetaOutcome]) => ({ betaExposure, seBetaExposure: .01, betaOutcome, seBetaOutcome }));

test('B13 MR-Egger: b <- abs(bx); o <- sign(bx) * by; R lm(o ~ b, weights = 1 / so^2), t with n - 2 df', () => {
    const r = new MendelianRandomizationMA().mrEgger(mr);
    near(r.causalEstimate.estimate, 0.1233848603035, 1e-10, 'slope');
    near(r.causalEstimate.se, 0.290334820441, 1e-10, 'se');
    near(r.causalEstimate.ci95[0], -0.6827138307774, 1e-9, 'lower');
    near(r.causalEstimate.ci95[1], 0.9294835513844, 1e-9, 'upper');
    near(r.causalEstimate.pValue, 0.692719368730, 1e-9, 'p');
    near(r.pleiotropyTest.intercept, 0.0232544286948, 1e-10, 'intercept');
    near(r.pleiotropyTest.pValue, 0.319672620024, 1e-9, 'intercept p');
    near(r.pleiotropyTest.ci95[0], -0.0336170056929, 1e-9, 'intercept lower');
});

test('B13 MR-Egger: too little scatter does not narrow the interval below the stated standard errors', () => {
    const r = new MendelianRandomizationMA().mrEgger(mr.map(d => ({ ...d, seBetaOutcome: d.seBetaOutcome * 100 })));
    near(r.causalEstimate.se, 100 * 0.290334820441 / 1.62464486112, 1e-8, 'se at scale 1');
});

test('E3, R4 random-effects IVW: m <- lm(o ~ 0 + b, weights = 1 / so^2); se / min(1, sigma); normal', () => {
    const r = new MendelianRandomizationMA().ivw(mr);
    near(r.estimate, 0.436154513216, 1e-10, 'estimate');
    near(r.se, 0.0942235714892, 1e-10, 'se');
    near(r.ci95[0], 0.2514797066024, 1e-8, 'lower'); // estimate -/+ qnorm(.975) * se
    near(r.ci95[1], 0.6208293198296, 1e-8, 'upper');
    near(r.pValue, 3.675562782757e-06, 1e-12, 'p');
});

test('B13 page: the intercept interval is the t interval', async () => {
    const csv = 'snp,beta_exposure,se_exposure,beta_outcome,se_outcome\n'
        + mr.map((d, i) => `rs${i},${d.betaExposure},.01,${d.betaOutcome},${d.seBetaOutcome}`).join('\n');
    const ui = page({ 'mr-data-input': csv, 'mr-method': 'mr-egger' });
    await ui.runMRMetaAnalysis();
    assert.match(el('mr-results-table').innerHTML, /-0\.034 to 0\.080/);
    assert.match(el('mr-results-table').innerHTML, /-0\.683 to 0\.929/);
});

/* ---------------------------------------------------------------- B14 ---- */
test('B14 dose-response never reads doses from study names', async () => {
    const ui = page({ 'ma-data-input': one });
    await ui.runDoseResponseMA();
    refused(ui, /has no doses/);
    assert.equal(el('dr-results').style.display, 'none');
    assert.equal(el('dr-nonlin-p').textContent, '');
});

/* ---------------------------------------------------------------- B15 ---- */
test('B15 MAP needs two historical studies and never makes them up', async () => {
    const input = { 'current-n': '50', 'current-mean': '1.2', 'current-sd': '1', 'historical-n': '100', 'historical-mean': '.8', 'historical-sd': '1.1' };
    for (const method of ['map', 'robust-map']) {
        const ui = page({ ...input, 'historical-method': method });
        await ui.runHistoricalMA();
        refused(ui, /at least two historical studies/);
        assert.equal(el('hist-with-borrowing').textContent, '-');
    }
    const pp = page({ ...input, 'historical-method': 'power-prior', 'historical-a0': '0.5' });
    await pp.runHistoricalMA();
    assert.equal(pp.toasts[0][0], 'success');
    const hb = new HistoricalBorrowing();
    assert.throws(() => hb.mapPrior({ n: 50, mean: 1.2, sd: 1 }, [{ n: 100, mean: .8, sd: 1.1 }]), /at least two historical studies/);
});

/* ---------------------------------------------------------------- E2 ----- */
test('E2 the header makes no claim to exceed all other software', () => {
    for (const f of ['index.html', 'Submission/index.html']) {
        assert.doesNotMatch(readFileSync(join(HTA, f), 'utf8'), /exceeds all/i, f);
    }
});

/* ------------------------------------------------- R1: IPD arms ---------- */
const ipdCsv = (arm, data = cont) => 'study,arm,outcome\n' + data.map(d => `${d.study},${arm[d.treatment]},${d.outcome}`).join('\n');
const flip = csv => { const [h, ...rows] = csv.split('\n'); return [h, ...rows.reverse()].join('\n'); };
async function runIPD(csv, extra = {}) {
    const ui = page({ 'ipd-data-input': csv, 'ipd-method': 'one-stage', ...extra });
    el('ipd-results').innerHTML = 'OLD';
    await ui.runIPDMetaAnalysis();
    return { ui, html: el('ipd-results').innerHTML, text: el('ipd-results').textContent };
}

test('R1 the sign of the IPD effect does not depend on row order', async () => {
    // [arm of treatment 0, arm of treatment 1], what is shown, estimate
    for (const [arm, title, est] of [
        [['Placebo', 'Drug'], 'Drug vs Placebo', '1.016'],
        [['usual_care', 'Active'], 'Active vs usual_care', '1.016'],
        [['Zeta control group', 'Alpha'], 'Alpha vs Zeta control group', '1.016'],
        [['0', '1'], '1 vs 0', '1.016'],
        [['1', '2'], '2 vs 1', '1.016'],
        [['Drug B', 'Drug A'], 'Drug B vs Drug A', '-1.016']
    ]) {
        const csv = ipdCsv(arm);
        for (const text of [csv, flip(csv)]) {
            const { ui, html } = await runIPD(text);
            assert.equal(ui.toasts[0][0], 'success', JSON.stringify(ui.toasts));
            assert.ok(html.includes(`${title}: mean difference`), html);
            assert.ok(html.includes(`"value">${est}<`), html);
            assert.equal(/first by name/.test(html), title === '2 vs 1' || title === 'Drug B vs Drug A', title);
        }
    }
});

test('R1 three arms, or one, are refused', async () => {
    const csv = ipdCsv(['Placebo', 'Low']).replace('S0,Low', 'S0,High');
    refused((await runIPD(csv)).ui, /exactly two treatment arms.*Found 3/);
    refused((await runIPD(ipdCsv(['Drug', 'Drug']))).ui, /exactly two treatment arms.*Found 1/);
});

/* ------------------------------------------------- R2: covariates -------- */
test('R2 covariates: R lm(outcome ~ treatment + age + site + factor(study)) with one missing age', async () => {
    const site = ['north', 'east', 'west'];
    const csv = 'study,arm,outcome,age,site\n' + cont.map((d, i) =>
        `${d.study},${d.treatment},${d.outcome},${i === 10 ? 'NA' : d.age},${site[i % 3]}`).join('\n');
    const { html } = await runIPD(csv, { 'ipd-covariates': 'age, site' });
    // 1.154178685199911, confint 0.5745496384175 to 1.7338077319823, 17 observations
    assert.match(html, /"value">1\.154</);
    assert.match(html, /0\.575 to 1\.734/);
    assert.match(html, /Patients: 17 /);
    assert.match(html, /1 row left out/);
    refused((await runIPD(csv, { 'ipd-covariates': 'weight' })).ui, /no column called "weight"/);
    refused((await runIPD(csv, { 'ipd-covariates': 'age', 'ipd-method': 'two-stage' })).ui, /two-stage method cannot adjust/);
    const e = new IPDMetaAnalysis();
    assert.throws(() => e.twoStage(cont, { covariates: ['age'] }), /cannot adjust/);
    assert.throws(() => e.oneStage(cont.map((d, i) => (i ? d : { ...d, age: undefined })), { covariates: ['age'] }), /missing or is not a number/);
});

test('R2 a blank outcome, arm or study is left out, not read as 0', async () => {
    const csv = ipdCsv(['0', '1']) + '\nS1,1,\nS1,,3\n,0,2\nS1,0,NA';
    const { html } = await runIPD(csv);
    assert.match(html, /"value">1\.016</);
    assert.match(html, /4 rows left out/);
    assert.equal(page({}).parseNumber(''), NaN);
});

/* ------------------------------------------------- R3: old results ------- */
test('R3 a run that stops early leaves no old result', async () => {
    const few = await runIPD('study,arm,outcome\nA,0,1\nA,1,2');
    assert.equal(few.ui.toasts[0][0], 'warning');
    assert.equal(few.html, '');

    const ui = page({ 'mr-data-input': 'snp,beta_exposure,se_exposure,beta_outcome,se_outcome\nr1,.1,.01,.05,.02\nr2,.1,.01,,.02\nr3,.1,.01,.05,' });
    el('mr-results-table').innerHTML = 'OLD';
    await ui.runMRMetaAnalysis();
    assert.match(ui.toasts[0][1], /at least 3 valid SNP rows/);
    assert.equal(el('mr-results-table').innerHTML, '');

    const good = { 'current-n': '50', 'current-mean': '1.2', 'current-sd': '1', 'historical-n': '100', 'historical-mean': '.8', 'historical-sd': '1.1', 'historical-method': 'power-prior', 'historical-a0': '0.5' };
    for (const bad of [{ 'current-mean': '' }, { 'current-n': '0' }, { 'historical-n': '-5' }, { 'historical-sd': '0' }, { 'historical-a0': '' }, { 'historical-a0': '2' }]) {
        const h = page({ ...good, ...bad });
        for (const id of ['hist-current-only', 'hist-with-borrowing', 'hist-effective-n']) el(id).textContent = 'OLD';
        await h.runHistoricalMA();
        assert.notEqual(h.toasts[0][0], 'success', JSON.stringify(bad));
        assert.equal(el('hist-current-only').textContent, '-', JSON.stringify(bad));
        assert.equal(el('hist-with-borrowing').textContent, '-');
        assert.equal(el('hist-effective-n').textContent, '-');
    }
});

/* ------------------------------------------------- R5: empty cell -------- */
test('R5 two-stage binary: a study with an empty cell is named', async () => {
    const data = [['A', 0, 10, 3, 10], ['B', 4, 12, 6, 12], ['C', 3, 10, 5, 11]].flatMap(([s, e1, n1, e0, n0]) =>
        [[1, e1, n1], [0, e0, n0]].flatMap(([t, e, n]) => Array.from({ length: n }, (_, i) => `${s},${t},${i < e ? 1 : 0}`)));
    const { ui, text } = await runIPD('study,arm,outcome\n' + data.join('\n'), { 'ipd-method': 'two-stage', 'ipd-outcome': 'binary' });
    refused(ui, /Study "A" has no usable effect/);
    assert.match(text, /Study "A"/);
});
