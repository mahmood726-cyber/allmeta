/**
 * The two HTA panels that used to be simplified and now run the published method, with the real engines:
 *  - Threshold Analysis, context "nma": threshold analysis of Phillippo et al. at study level (nmathresh)
 *  - Publication Bias Sensitivity, method "mathur-vanderweele": corrected estimate, worst case, S-values (PublicationBias)
 * Numbers against R: hub/shared/tests/unit/hta-nma-threshold-r.test.mjs and hta-mathur-vanderweele-r.test.mjs.
 */

'use strict';

global.Chart = jest.fn(() => ({ destroy: jest.fn(), update: jest.fn(), data: { datasets: [] } }));
Chart.defaults = {};

function setupDOM() {
    document.body.innerHTML = `
        <select id="pb-method">
            <option value="copas">Copas-style</option>
            <option value="mathur-vanderweele">Mathur-VanderWeele</option>
        </select>
        <input id="pb-cutoffs" value="0.05,0.10" />
        <div id="pb-mv-options" hidden>
            <input id="pb-mv-eta" value="4" />
            <select id="pb-mv-direction"><option value="auto">auto</option><option value="positive">+</option><option value="negative">-</option></select>
            <select id="pb-mv-model"><option value="robust">robust</option><option value="fixed">fixed</option></select>
            <input id="pb-mv-q" value="0" />
        </div>
        <span id="pb-unadjusted"></span>
        <span id="pb-adjusted"></span>
        <p id="pb-method-note" hidden></p>
        <div id="pb-detailed-results"></div>
        <canvas id="pb-sensitivity-chart"></canvas>

        <select id="threshold-context">
            <option value="nma">Phillippo</option>
            <option value="nma-distance">distance (simplified)</option>
            <option value="cea">CEA</option>
        </select>
        <select id="threshold-criterion"><option value="best">Best</option></select>
        <div id="threshold-nma-options">
            <select id="threshold-direction"><option value="higher">higher</option><option value="lower">lower</option></select>
            <input id="threshold-tau2" value="0" />
            <input id="threshold-rank" value="1" />
            <input id="threshold-mcid" value="0" />
        </div>
        <textarea id="threshold-data-input"></textarea>
        <p id="threshold-method-note" hidden></p>
        <p id="threshold-summary" hidden></p>
        <table><thead id="threshold-results-head"><tr><th>Treatment</th></tr></thead><tbody id="threshold-results-table"></tbody></table>
        <details id="threshold-r-code-box" hidden><pre id="threshold-r-code"></pre></details>
    `;
}

const origAddEventListener = document.addEventListener.bind(document);
document.addEventListener = jest.fn((event, handler) => {
    if (event === 'DOMContentLoaded') return;
    origAddEventListener(event, handler);
});

setupDOM();
const { AdvancedPublicationBias, ThresholdAnalysis } = require('../../src/engine/frontierMeta');
global.AlmNmaThresh = globalThis.AlmNmaThresh;
global.HTAMethodLabels = require('../../src/ui/methodLabels');
const { AdvancedFeaturesUI } = require('../../src/ui/advancedUI');

// BCG vaccine trials (metafor dat.bcg), log risk ratios
const BCG = [
    [-0.8893, 0.5706], [-1.5854, 0.4411], [-1.3481, 0.6445], [-1.4416, 0.1415], [-0.2175, 0.2263], [-0.7861, 0.0831], [-1.6209, 0.4722],
    [0.0120, 0.0629], [-0.4694, 0.2376], [-1.3713, 0.2702], [-0.3394, 0.1114], [0.4459, 0.7297], [-0.0173, 0.2671]
].map(([effect, se], i) => ({ study: `Trial ${i + 1}`, effect, se }));

const NETWORK = [
    'study,treat1,treat2,TE,seTE',
    'S1,B,A,0.50,0.12',
    'S2,C,A,0.35,0.15',
    'S3,B,C,0.10,0.20',
    'S4,C,A,0.42,0.10',
    'S5,D,A,0.20,0.14'
].join('\n');

describe('HTA panels that run the published method', () => {
    let ui, app;

    beforeEach(() => {
        setupDOM();
        jest.clearAllMocks();
        app = { project: null, charts: {}, showToast: jest.fn(), showLoading: jest.fn(), hideLoading: jest.fn(), log: jest.fn() };
        ui = new AdvancedFeaturesUI(app);
        ui.advancedPbEngine = new AdvancedPublicationBias();
        ui.thresholdEngine = new ThresholdAnalysis();
        ui.synthesis = { pairwiseData: () => BCG };
        ui.destroyChart = jest.fn();
    });

    describe('NMA threshold analysis (Phillippo et al.)', () => {
        test('study comparisons give one row per data point, the recommended treatment and the R code', async () => {
            document.getElementById('threshold-data-input').value = NETWORK;
            await ui.runThresholdAnalysis();
            expect(app.showToast).toHaveBeenCalledWith('NMA threshold analysis (Phillippo) completed', 'success');
            const rows = document.querySelectorAll('#threshold-results-table tr');
            expect(rows.length).toBe(5);
            expect(rows[0].textContent).toContain('S1: B vs A');
            const head = document.getElementById('threshold-results-head').textContent;
            expect(head).toContain('Can fall to (new choice)');
            expect(head).toContain('Within the 95% CI?');
            const summary = document.getElementById('threshold-summary');
            expect(summary.hidden).toBe(false);
            expect(summary.textContent).toMatch(/^Recommended treatment: B \(higher values are better/);
            expect(summary.textContent).toMatch(/\d of 5 study results could change this/);
            expect(document.getElementById('threshold-r-code').textContent).toContain('nma_thresh(');
            expect(document.getElementById('threshold-r-code-box').hidden).toBe(false);
            // no "Simplified" note on this analysis
            expect(document.getElementById('threshold-method-note').hidden).toBe(true);
            // the numbers shown are the engine's
            const res = ui.lastThresholdResult;
            expect(res.method).toBe('nma-threshold-phillippo');
            expect(res.currentBest).toEqual(['B']);
            const s1 = res.thresholds[0];
            expect(rows[0].textContent).toContain(ui.formatNum(s1.invariantInterval[0]));
            expect(rows[0].textContent).toContain(s1.newBestLower.join(' + '));
        });

        test('"lower values are better" and the position examined are passed on', async () => {
            document.getElementById('threshold-data-input').value = NETWORK;
            document.getElementById('threshold-direction').value = 'lower';
            await ui.runThresholdAnalysis();
            expect(ui.lastThresholdResult.currentBest).toEqual(['A']);
            expect(document.getElementById('threshold-summary').textContent).toContain('lower values are better');
            document.getElementById('threshold-rank').value = '2';
            await ui.runThresholdAnalysis();
            expect(ui.lastThresholdResult.rank).toBe(2);
            expect(document.getElementById('threshold-summary').textContent).toMatch(/^Treatment in position 2: D/);
        });

        test('treatment-level estimates are not analysed as if they were studies: the user is told what to enter', async () => {
            document.getElementById('threshold-data-input').value = 'treatment,effect,se\nDrugA,0.5,0.1\nDrugB,0.3,0.12';
            await ui.runThresholdAnalysis();
            expect(app.showToast).toHaveBeenCalledWith(expect.stringContaining('study,treat1,treat2,TE,seTE'), 'warning');
            expect(document.getElementById('threshold-results-table').children.length).toBe(0);
        });

        test('a line that cannot be read stops the analysis and names the line', async () => {
            document.getElementById('threshold-data-input').value = NETWORK + '\nS6,D,A,abc,0.1';
            await ui.runThresholdAnalysis();
            expect(app.showToast).toHaveBeenCalledWith(expect.stringMatching(/^Line 7 could not be read .*Nothing was analysed/), 'warning');
            expect(document.getElementById('threshold-results-table').children.length).toBe(0);
        });

        test('a network that is not connected is refused with the reason', async () => {
            document.getElementById('threshold-data-input').value = 'study,treat1,treat2,TE,seTE\nS1,B,A,0.5,0.1\nS2,D,C,0.2,0.1';
            await ui.runThresholdAnalysis();
            expect(app.showToast).toHaveBeenCalledWith(expect.stringContaining('not connected'), 'warning');
        });

        test('a refused run leaves nothing of an earlier analysis on the page', async () => {
            const set = (id, v) => { document.getElementById(id).value = v; };
            const refusals = [
                ['a network that is not connected', () => set('threshold-data-input', NETWORK + '\nS6,Y,Z,0.1,0.1'), /not connected/],
                ['a line that cannot be read', () => set('threshold-data-input', NETWORK + '\nS6,D,A,0.1,0'), /Line 7 could not be read/],
                ['treatment-level input', () => set('threshold-data-input', 'treatment,effect,se\nDrugA,0.5,0.1\nDrugB,0.3,0.12'), /study,treat1,treat2,TE,seTE/],
                ['a between-study variance that cannot be read', () => set('threshold-tau2', 'abc'), /is not a number/],
                ['a position that is not a whole number', () => set('threshold-rank', '1.5'), /whole number/],
                ['a position beyond the number of treatments', () => set('threshold-rank', '9'), /between 1 and K/],
                ['a control treatment that is not in the data', () => { document.body.insertAdjacentHTML('beforeend', '<input id="threshold-reference" value="Placebo">'); }, /not in the data/]
            ];
            for (const [what, change, said] of refusals) {
                setupDOM();
                set('threshold-data-input', NETWORK);
                await ui.runThresholdAnalysis();
                expect(document.getElementById('threshold-results-table').children.length).toBe(5);
                app.showToast.mockClear();
                change();
                await ui.runThresholdAnalysis();
                expect(app.showToast).toHaveBeenCalledWith(expect.stringMatching(said), 'warning');
                // the earlier table, summary and R code are not left as if they were the result of this run
                expect([what, document.getElementById('threshold-results-table').children.length]).toEqual([what, 0]);
                expect([what, document.getElementById('threshold-summary').hidden]).toEqual([what, true]);
                expect(document.getElementById('threshold-summary').textContent).toBe('');
                expect([what, document.getElementById('threshold-r-code-box').hidden]).toEqual([what, true]);
                expect(ui.lastThresholdResult).toBeNull();
            }
        });

        test('the simplified distance calculation is its own option and keeps its note', async () => {
            document.getElementById('threshold-context').value = 'nma-distance';
            document.getElementById('threshold-data-input').value = 'treatment,effect,se\nDrugA,0.5,0.1\nDrugB,0.3,0.12';
            await ui.runThresholdAnalysis();
            expect(app.showToast).toHaveBeenCalledWith('NMA ranking distance analysis (simplified) completed', 'success');
            expect(document.getElementById('threshold-results-head').textContent).toContain('Robustness Ratio');
            const note = document.getElementById('threshold-method-note');
            expect(note.hidden).toBe(false);
            expect(note.textContent).toMatch(/^Simplified: not the Phillippo threshold analysis/);
        });

        test('the options and the input example follow the chosen analysis', () => {
            const sel = document.getElementById('threshold-context');
            ui.syncThresholdContext();
            expect(document.getElementById('threshold-nma-options').hidden).toBe(false);
            expect(document.getElementById('threshold-data-input').placeholder).toMatch(/^study,treat1,treat2,TE,seTE/);
            sel.value = 'nma-distance';
            ui.syncThresholdContext();
            expect(document.getElementById('threshold-nma-options').hidden).toBe(true);
            expect(document.getElementById('threshold-data-input').placeholder).toMatch(/^treatment,effect,se/);
            sel.value = 'cea';
            ui.syncThresholdContext();
            expect(document.getElementById('threshold-data-input').placeholder).toMatch(/^strategy,cost,qaly/);
        });
    });

    describe('Mathur-VanderWeele sensitivity analysis', () => {
        beforeEach(() => { document.getElementById('pb-method').value = 'mathur-vanderweele'; });

        test('the adjusted estimate is the corrected one, not a copy of the unadjusted estimate', async () => {
            await ui.runAdvancedPubBias();
            expect(app.showToast).toHaveBeenCalledWith('Advanced publication-bias method (mathur-vanderweele) completed', 'success');
            const un = Number(document.getElementById('pb-unadjusted').textContent);
            const adj = Number(document.getElementById('pb-adjusted').textContent);
            // PublicationBias::pubbias_meta on dat.bcg, robust model, favouring negative effects:
            // -0.715 at a selection ratio of 1 and -0.410 at 4
            expect(un).toBeCloseTo(-0.715, 2);
            expect(adj).toBeCloseTo(-0.410, 2);
            const text = document.getElementById('pb-detailed-results').textContent;
            expect(text).toContain('13 (8 affirmative, 5 nonaffirmative)');
            expect(text).toContain('favoured direction: negative');
            expect(text).toContain('Worst case (nonaffirmative studies only)');
            expect(text).toMatch(/S-value, estimate:\s+not possible/);
            expect(text).toMatch(/S-value, interval limit:\s+4\.17/);
            expect(text).toContain('E-value, corrected estimate');
            expect(document.getElementById('pb-mv-r-code').textContent).toContain('pubbias_meta(yi = yi, vi = vi, selection_ratio = 4, model_type = "robust", favor_positive = FALSE');
            // no "Simplified" note on this method
            expect(document.getElementById('pb-method-note').hidden).toBe(true);
            // the chart shows the corrected estimate over selection ratios
            const cfg = Chart.mock.calls[Chart.mock.calls.length - 1][1];
            expect(cfg.data.datasets[0].label).toBe('Corrected estimate by selection ratio');
            expect(cfg.data.datasets[0].data.length).toBe(14);
            expect(cfg.data.datasets[0].data[0]).toBeCloseTo(-0.715, 2);
        });

        test('selection ratio, model and favoured direction are read from the page', async () => {
            document.getElementById('pb-mv-eta').value = '1';
            await ui.runAdvancedPubBias();
            expect(document.getElementById('pb-adjusted').textContent).toBe(document.getElementById('pb-unadjusted').textContent);
            document.getElementById('pb-mv-eta').value = '10';
            document.getElementById('pb-mv-model').value = 'fixed';
            await ui.runAdvancedPubBias();
            const text = document.getElementById('pb-detailed-results').textContent;
            expect(text).toContain('model: fixed effects');
            expect(text).toContain('Corrected (selection ratio 10.00)');
            document.getElementById('pb-mv-direction').value = 'positive';
            await ui.runAdvancedPubBias();
            // no trial is significant in the positive direction, so nothing can be corrected: the page says so
            expect(document.getElementById('pb-adjusted').textContent).toBe('Not estimable');
            expect(document.getElementById('pb-detailed-results').textContent).toContain('There are no affirmative studies');
        });

        test('a selection ratio below 1 is refused', async () => {
            document.getElementById('pb-mv-eta').value = '0.5';
            await ui.runAdvancedPubBias();
            expect(app.showToast).toHaveBeenCalledWith('The selection ratio must be 1 or above', 'warning');
            // no number: the result boxes go back to "-" (they are not left as an earlier run wrote them)
            expect(document.getElementById('pb-adjusted').textContent).toBe('-');
            expect(document.getElementById('pb-detailed-results').textContent).toContain('No result.');
        });

        test('a run that gives no result leaves nothing of an earlier run on the page', async () => {
            // an earlier, completed run of another method (Copas) with its numbers, label, chart title and chart
            document.body.insertAdjacentHTML('beforeend', '<span id="pb-unadjusted-label"></span><h4 id="pb-chart-title"></h4>');
            document.getElementById('pb-method').value = 'copas';
            await ui.runAdvancedPubBias();
            expect(Number(document.getElementById('pb-adjusted').textContent)).toBeLessThan(0);
            expect(document.getElementById('pb-detailed-results').textContent).toContain('orthogonal line');
            expect(document.getElementById('pb-chart-title').textContent).toContain('Copas');

            // Mathur-VanderWeele with a selection ratio that cannot be read: the Copas results must not stay
            document.getElementById('pb-method').value = 'mathur-vanderweele';
            for (const [typed, said] of [['abc', 'The selection ratio: "abc" is not a number.'], ['', 'The selection ratio is empty: enter a number.'], ['0.5', 'The selection ratio must be 1 or above']]) {
                document.getElementById('pb-method').value = 'copas';
                await ui.runAdvancedPubBias();
                document.getElementById('pb-method').value = 'mathur-vanderweele';
                document.getElementById('pb-mv-eta').value = typed;
                ui.destroyChart.mockClear();
                await ui.runAdvancedPubBias();
                expect(app.showToast).toHaveBeenCalledWith(said, 'warning');
                expect(document.getElementById('pb-unadjusted').textContent).toBe('-');
                expect(document.getElementById('pb-adjusted').textContent).toBe('-');
                const text = document.getElementById('pb-detailed-results').textContent;
                expect(text).toContain('No result.');
                expect(text).toContain(said);
                expect(text).not.toContain('orthogonal line');
                expect(document.getElementById('pb-unadjusted-label').textContent).toBe('Unadjusted Estimate');
                expect(document.getElementById('pb-chart-title').textContent).toBe('Sensitivity chart');
                expect(ui.destroyChart).toHaveBeenCalledWith('pbSensitivity');
            }
        });

        test('when the correction cannot be estimated the chart of an earlier run is removed', async () => {
            document.getElementById('pb-method').value = 'copas';
            await ui.runAdvancedPubBias();
            const charts = Chart.mock.calls.length;
            document.getElementById('pb-method').value = 'mathur-vanderweele';
            document.getElementById('pb-mv-direction').value = 'positive';   // no trial is significant in this direction
            ui.destroyChart.mockClear();
            await ui.runAdvancedPubBias();
            expect(document.getElementById('pb-adjusted').textContent).toBe('Not estimable');
            expect(Chart.mock.calls.length).toBe(charts);                  // no new chart ...
            expect(ui.destroyChart).toHaveBeenCalledWith('pbSensitivity');  // ... and the Copas one is gone
        });

        test('without affirmative studies the adjusted estimate is "Not estimable", with the reason', async () => {
            ui.synthesis = { pairwiseData: () => [[0.1, 0.2], [0.05, 0.2], [-0.1, 0.3]].map(([effect, se], i) => ({ study: `S${i}`, effect, se })) };
            await ui.runAdvancedPubBias();
            expect(document.getElementById('pb-adjusted').textContent).toBe('Not estimable');
            expect(document.getElementById('pb-detailed-results').textContent).toContain('There are no affirmative studies');
        });

        test('the options of this method are shown only when it is chosen', () => {
            const sel = document.getElementById('pb-method');
            const box = document.getElementById('pb-mv-options');
            expect(box.hidden).toBe(true);
            ui.setupEventListeners ? ui.setupEventListeners() : ui.bindEvents && ui.bindEvents();
            sel.value = 'mathur-vanderweele';
            sel.dispatchEvent(new Event('change'));
            expect(box.hidden).toBe(false);
            sel.value = 'copas';
            sel.dispatchEvent(new Event('change'));
            expect(box.hidden).toBe(true);
        });
    });
});
