// HTA Mendelian randomisation panel: fault classes from the MR package register
// (mr_packages_register.md rows MR-6, TS-6, TS-7) that the panel shared before this change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const HTA = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const els = {};
const el = id => (els[id] ??= { id, value: '', innerHTML: '', style: {}, hidden: true, addEventListener() {}, get textContent() { return this.text || ''; }, set textContent(v) { this.text = v; this.innerHTML = ''; } });
globalThis.document = { addEventListener() {}, getElementById: id => (id.endsWith('-chart') ? null : el(id)), querySelectorAll: () => [] };
const { MendelianRandomizationMA } = require(join(HTA, 'src/engine/frontierMeta.js'));
const { AdvancedFeaturesUI } = require(join(HTA, 'src/ui/advancedUI.js'));

const bx = [0.21, 0.12, 0.3, 0.08, 0.17, 0.25, 0.11, 0.19, 0.28, 0.14], bxse = [0.01, 0.012, 0.02, 0.009, 0.015, 0.011, 0.013, 0.01, 0.018, 0.012];
const by = [0.07, 0.03, 0.12, 0.01, 0.05, 0.1, 0.02, 0.08, 0.09, 0.06], byse = [0.02, 0.025, 0.03, 0.015, 0.02, 0.022, 0.03, 0.018, 0.025, 0.02];
const data = () => bx.map((b, i) => ({ betaExposure: b, seBetaExposure: bxse[i], betaOutcome: by[i], seBetaOutcome: byse[i] }));
const csv = (rows = data(), ids = rows.map((_, i) => `rs${i + 1}`)) => 'snp,beta_exposure,se_exposure,beta_outcome,se_outcome\n'
    + rows.map((d, i) => `${ids[i]},${d.betaExposure},${d.seBetaExposure},${d.betaOutcome},${d.seBetaOutcome}`).join('\n');
function page(values, engine = new MendelianRandomizationMA()) {
    for (const id of Object.keys(els)) delete els[id];
    for (const [id, v] of Object.entries(values)) el(id).value = v;
    const ui = Object.create(AdvancedFeaturesUI.prototype);
    const toasts = [];
    Object.assign(ui, { app: { charts: {}, showToast: (m, kind) => toasts.push([kind, m]) }, mrEngine: engine, toasts });
    ui.renderMRScatterChart = () => {};
    return ui;
}

test('MR-6 class: the same data gives the same bootstrap interval on every run of one engine', () => {
    const e = new MendelianRandomizationMA();
    const a = e.weightedMedian(data()), b = e.weightedMedian(data());
    assert.equal(b.se, a.se);
    assert.equal(a.se, 0.04517599771303577); // the first-run value is unchanged by the fix
    e.ivw(data()); e.mrEgger(data());
    const p1 = e.mrPresso(data()), p2 = e.mrPresso(data());
    assert.equal(p2.globalTest.pValue, p1.globalTest.pValue);
    assert.equal(e.weightedMedian(data()).se, a.se); // not moved by a simulation run in between
    assert.equal(new MendelianRandomizationMA().mrPresso(data()).globalTest.pValue, p1.globalTest.pValue);
    // a different seed is a different stream, and the default is the documented one
    assert.notEqual(e.weightedMedian(data(), { seed: 7 }).se, a.se);
    assert.equal(e.weightedMedian(data(), { seed: 12345 }).se, a.se);
});

test('MR-6 class, page: pressing Run twice shows the same interval', async () => {
    const ui = page({ 'mr-data-input': csv(), 'mr-method': 'weighted-median' });
    await ui.runMRMetaAnalysis(); const first = el('mr-results-table').innerHTML;
    await ui.runMRMetaAnalysis();
    assert.equal(el('mr-results-table').innerHTML, first);
    assert.match(first, /0\.374/);
    // WM-1: the row says which of the two package conventions the weights follow
    assert.match(first, /Weighted median \(weights from the outcome SE only, as MendelianRandomization\)/);
});

test('TS-6 class: the engine refuses a row with a missing value instead of returning a number', () => {
    const bad = data(); bad.push({ betaExposure: NaN, seBetaExposure: 0.01, betaOutcome: 0.1, seBetaOutcome: 0.02 });
    const e = new MendelianRandomizationMA();
    for (const run of [d => e.ivw(d), d => e.ivw(d, { fixedEffects: true }), d => e.mrEgger(d), d => e.weightedMedian(d, { bootstrapIterations: 20 }), d => e.mrPresso(d, { nDistributions: 20 })]) {
        assert.throws(() => run(bad), /row 11/);
    }
    const zero = data(); zero[2].betaExposure = 0;
    assert.throws(() => e.weightedMedian(zero), /row 3/);
    const se0 = data(); se0[4].seBetaOutcome = 0;
    assert.throws(() => e.ivw(se0), /row 5/);
    assert.doesNotThrow(() => e.ivw(data().map(d => ({ ...d, seBetaExposure: 0 })))); // exact exposure effects are allowed, as before
});

test('TS-6 class, page: rows with a missing value are left out and counted, and the count is of valid rows', async () => {
    const rows = csv() + '\nrs11,NA,0.01,0.1,0.02\nrs12,0.2,0.01,,0.02';
    const ui = page({ 'mr-data-input': rows, 'mr-method': 'ivw' });
    await ui.runMRMetaAnalysis();
    assert.match(ui.toasts[0][1], /2 row\(s\) left out/);
    const clean = page({ 'mr-data-input': csv(), 'mr-method': 'ivw' });
    await clean.runMRMetaAnalysis();
    assert.equal(el('mr-results-table').innerHTML.length > 0, true);
    const r = new MendelianRandomizationMA().ivw(data());
    assert.match(el('mr-results-table').innerHTML, new RegExp(r.estimate.toFixed(3).replace('.', '\\.')));
});

test('TS-7 class, page: a SNP id that appears twice is reported, not silently counted as two instruments', async () => {
    const rows = data().concat([data()[0], data()[0]]);
    const ids = rows.map((_, i) => (i < 10 ? `rs${i + 1}` : ' RS1 '));
    const ui = page({ 'mr-data-input': csv(rows, ids), 'mr-method': 'ivw' });
    await ui.runMRMetaAnalysis();
    assert.equal(ui.toasts[0][0], 'warning');
    assert.match(ui.toasts[0][1], /2 row\(s\) repeat a SNP id \(rs1\)/i);
    assert.match(ui.toasts[0][1], /counted as separate instruments/);
    // the numbers are those of all 12 rows: the page warns, it does not drop rows on its own
    const r = new MendelianRandomizationMA().ivw(rows);
    assert.match(el('mr-results-table').innerHTML, new RegExp(`${r.ci95[0].toFixed(3)} to ${r.ci95[1].toFixed(3)}`.replace(/\./g, '\\.')));
    // no ids, or distinct ids: no warning
    const plain = page({ 'mr-data-input': csv(), 'mr-method': 'ivw' });
    await plain.runMRMetaAnalysis();
    assert.equal(plain.toasts[0][0], 'success');
    assert.doesNotMatch(plain.toasts[0][1], /repeat/);
    const noId = page({ 'mr-data-input': csv(rows, rows.map(() => '')), 'mr-method': 'ivw' });
    await noId.runMRMetaAnalysis();
    assert.doesNotMatch(noId.toasts[0][1], /repeat/);
});

test('MR-Egger with no spread in the exposure effects is refused with a reason, not shown as an empty row', async () => {
    const flat = data().map(d => ({ ...d, betaExposure: 0.2 }));
    assert.throws(() => new MendelianRandomizationMA().mrEgger(flat), /different exposure effects/);
    const ui = page({ 'mr-data-input': csv(flat), 'mr-method': 'mr-egger' });
    await ui.runMRMetaAnalysis();
    assert.equal(ui.toasts[0][0], 'error');
    assert.match(ui.toasts[0][1], /different exposure effects/);
    assert.equal(el('mr-results-table').innerHTML, '');
    // opposite signs of the same size are also no spread once coded to the exposure-raising allele
    assert.throws(() => new MendelianRandomizationMA().mrEgger(flat.map((d, i) => (i % 2 ? d : { ...d, betaExposure: -0.2, betaOutcome: -d.betaOutcome }))), /different exposure effects/);
});

test('unusable rows are named, including sparse rows and missing bootstrap exposure SE', () => {
    const e = new MendelianRandomizationMA();
    for (const method of ['ivw', 'mrEgger', 'weightedMedian', 'mrPresso']) {
        assert.throws(() => e[method](null), /list of variants/);
        assert.throws(() => e[method]([]), /at least one variant/);
        for (const badRow of [null, { ...data()[0], betaOutcome: Infinity },
            { ...data()[0], seBetaExposure: -1 }, { ...data()[0], seBetaOutcome: '0.02' }]) {
            const rows = data(); rows[1] = badRow;
            assert.throws(() => e[method](rows), /row 2/);
        }
        const sparse = data(); delete sparse[1];
        assert.throws(() => e[method](sparse), /row 2/);
    }
    const rows = data(); delete rows[1].seBetaExposure;
    assert.throws(() => e.weightedMedian(rows), /row 2/);
    assert.doesNotThrow(() => e.ivw(rows)); // IVW does not use exposure SE.
});

test('a refused Egger run clears the preceding successful result', async () => {
    const ui = page({ 'mr-data-input': csv(), 'mr-method': 'mr-egger' });
    await ui.runMRMetaAnalysis();
    assert.match(el('mr-results-table').innerHTML, /MR-Egger/);
    el('mr-data-input').value = csv(data().map(d => ({ ...d, betaExposure: .2 })));
    await ui.runMRMetaAnalysis();
    assert.equal(ui.toasts.at(-1)[0], 'error');
    assert.equal(el('mr-results-table').innerHTML, '');
});

test('bootstrap intervals and simulated p values agree with R 4.6.0, including the page display', async () => {
    const lines = readFileSync(new URL('./mr-panel-reference.csv', import.meta.url), 'utf8').trim().split(/\r?\n/);
    const e = new MendelianRandomizationMA();
    for (const line of lines.slice(1)) {
        const [seed, iterations, estimate, se, lower, upper, p, globalP] = line.split(',').map(Number);
        const r = e.weightedMedian(data(), { seed, bootstrapIterations: iterations });
        for (const [actual, expected] of [[r.estimate, estimate], [r.se, se],
            [r.ci95[0], lower], [r.ci95[1], upper]]) {
            assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} vs R ${expected}`);
        }
        assert.ok(Math.abs(r.pValue / p - 1) < 1e-8);
        assert.equal(e.mrPresso(data(), { seed, nDistributions: iterations }).globalTest.pValue, globalP);
        if (seed === 12345 && iterations === 500) {
            const ui = page({ 'mr-data-input': csv(), 'mr-method': 'weighted-median' }, e);
            await ui.runMRMetaAnalysis();
            const html = el('mr-results-table').innerHTML;
            assert.ok(html.includes(`${lower.toFixed(3)} to ${upper.toFixed(3)}`));
            assert.ok(html.includes(`>${estimate.toFixed(3)}</td>`));
            assert.ok(html.includes(`>${p.toFixed(4)}</td>`));
        }
    }
});
