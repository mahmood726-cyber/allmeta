/**
 * Advanced Features UI Module for HTA Artifact Standard v0.2
 *
 * Adds UI support for:
 * - Microsimulation
 * - EVPPI with metamodeling
 * - Model Calibration
 * - Survival Curve Fitting
 * - Discrete Event Simulation (DES)
 */

/** Replace expression-valued parameters ("c_drug * 2") by their numbers, in whatever order they depend on each other */
function resolveDesParameters(evaluate, params) {
    let pending = Object.keys(params).filter(id => typeof params[id] === 'string');
    while (pending.length) {
        const known = Object.fromEntries(Object.entries(params).filter(([, value]) => typeof value === 'number'));
        const left = [];
        let failure = null;
        for (const id of pending) {
            try {
                params[id] = evaluateDesExpression(evaluate, params[id], known, `Parameter ${id}`);
            } catch (error) {
                failure = failure || error;
                left.push(id);
            }
        }
        if (left.length === pending.length) throw failure;
        pending = left;
    }
}

function evaluateDesExpression(evaluate, expr, params, where) {
    let value;
    try {
        value = evaluate(expr, params);
    } catch (error) {
        const timed = typeof expr === 'string' && /\b(cycle|time|age)\b/.test(expr);
        throw new Error(timed
            ? `${where}: "${expr}" changes over time, which this simulation (constant rates) cannot represent; use the cohort model or the microsimulation`
            : `${where}: "${expr}" could not be read (${error.message})`);
    }
    if (!Number.isFinite(value)) throw new Error(`${where}: "${expr}" is not a number`);
    return value;
}

class AdvancedFeaturesUI {
    constructor(app) {
        this.app = app;
        this.survivalEngine = null;
        this.microsimEngine = null;
        this.desEngine = null;
        this.calibrationEngine = null;
        this.evppiCalculator = null;
        this.advancedMetaEngine = null;
        this.ipdEngine = null;
        this.dtaEngine = null;
        this.advancedPbEngine = null;
        this.fabricationEngine = null;
        this.mrEngine = null;
        this.historicalEngine = null;
        this.survivalMetaEngine = null;
        this.thresholdEngine = null;
        this.federatedEngine = null;

        this.synthesis = typeof HTAAdvancedSynthesis !== 'undefined' ? new HTAAdvancedSynthesis(app) : null;
        this.initEngines();
        this.setupEventListeners();
    }

    initEngines() {
        // Initialize engines if available
        if (typeof SurvivalAnalysisEngine !== 'undefined') {
            this.survivalEngine = new SurvivalAnalysisEngine();
        }
        if (typeof MicrosimulationEngine !== 'undefined') {
            this.microsimEngine = new MicrosimulationEngine();
        }
        if (typeof DiscreteEventSimulationEngine !== 'undefined') {
            this.desEngine = new DiscreteEventSimulationEngine();
        }
        if (typeof CalibrationEngine !== 'undefined') {
            this.calibrationEngine = new CalibrationEngine();
        }
        if (typeof EVPPICalculator !== 'undefined') {
            this.evppiCalculator = new EVPPICalculator();
        }
        if (typeof AdvancedMetaAnalysis !== 'undefined') {
            this.advancedMetaEngine = new AdvancedMetaAnalysis();
        }
        if (typeof IPDMetaAnalysis !== 'undefined') {
            this.ipdEngine = new IPDMetaAnalysis();
        }
        if (typeof DTAMetaAnalysis !== 'undefined') {
            this.dtaEngine = new DTAMetaAnalysis();
        }
        if (typeof AdvancedPublicationBias !== 'undefined') {
            this.advancedPbEngine = new AdvancedPublicationBias();
        }
        if (typeof DataFabricationDetection !== 'undefined') {
            this.fabricationEngine = new DataFabricationDetection();
        }
        if (typeof MendelianRandomizationMA !== 'undefined') {
            this.mrEngine = new MendelianRandomizationMA();
        }
        if (typeof HistoricalBorrowing !== 'undefined') {
            this.historicalEngine = new HistoricalBorrowing();
        }
        if (typeof SurvivalMetaAnalysis !== 'undefined') {
            this.survivalMetaEngine = new SurvivalMetaAnalysis();
        }
        if (typeof ThresholdAnalysis !== 'undefined') {
            this.thresholdEngine = new ThresholdAnalysis();
        }
        if (typeof FederatedMetaAnalysis !== 'undefined') {
            this.federatedEngine = new FederatedMetaAnalysis();
        }
    }

    setupEventListeners() {
        // Microsimulation
        const microsimBtn = document.getElementById('btn-run-microsim');
        if (microsimBtn) {
            microsimBtn.addEventListener('click', () => this.runMicrosimulation());
        }

        // Survival Fitting
        const survivalBtn = document.getElementById('btn-fit-survival');
        if (survivalBtn) {
            survivalBtn.addEventListener('click', () => this.fitSurvivalCurves());
        }

        // DES
        const desBtn = document.getElementById('btn-run-des');
        if (desBtn) {
            desBtn.addEventListener('click', () => this.runDES());
        }
        const desDiscount = document.getElementById('des-discount');
        if (desDiscount) desDiscount.addEventListener('input', () => { desDiscount.dataset.edited = 'true'; });

        // Calibration
        const calibrationBtn = document.getElementById('btn-run-calibration');
        if (calibrationBtn) {
            calibrationBtn.addEventListener('click', () => this.runCalibration());
        }

        // EVPPI
        const evppiBtn = document.getElementById('btn-calc-evppi');
        if (evppiBtn) {
            evppiBtn.addEventListener('click', () => this.calculateEVPPI());
        }

        // KM Data import
        const kmImportBtn = document.getElementById('btn-import-km');
        if (kmImportBtn) {
            kmImportBtn.addEventListener('click', () => this.importKaplanMeier());
        }

        // File input for KM data
        const kmFileInput = document.getElementById('km-file-input');
        if (kmFileInput) {
            kmFileInput.addEventListener('change', (e) => this.handleKMFileUpload(e));
        }

        // Network Meta-Analysis
        const nmaBtn = document.getElementById('btn-run-nma');
        if (nmaBtn) {
            nmaBtn.addEventListener('click', () => this.runNMA());
        }

        // Pairwise Meta-Analysis
        const maBtn = document.getElementById('btn-run-ma');
        if (maBtn) {
            maBtn.addEventListener('click', () => this.runMetaAnalysis());
        }

        // Publication Bias
        const pubBiasBtn = document.getElementById('btn-run-pub-bias');
        if (pubBiasBtn) {
            pubBiasBtn.addEventListener('click', () => this.runPublicationBias());
        }

        // Three-Level Meta-Analysis
        const threeLevelBtn = document.getElementById('btn-run-3level');
        if (threeLevelBtn) {
            threeLevelBtn.addEventListener('click', () => this.runThreeLevelMA());
        }

        // Multivariate Meta-Analysis
        const mvBtn = document.getElementById('btn-run-mv');
        if (mvBtn) {
            mvBtn.addEventListener('click', () => this.runMultivariateMA());
        }
        const addMvOutcomeBtn = document.getElementById('btn-add-mv-outcome');
        if (addMvOutcomeBtn) {
            addMvOutcomeBtn.addEventListener('click', () => this.addMVOutcomeRow());
        }

        // Dose-Response Meta-Analysis
        const drBtn = document.getElementById('btn-run-dr');
        if (drBtn) {
            drBtn.addEventListener('click', () => this.runDoseResponseMA());
        }

        // Component NMA
        const cnmaBtn = document.getElementById('btn-run-cnma');
        if (cnmaBtn) {
            cnmaBtn.addEventListener('click', () => this.runComponentNMA());
        }

        // IPD Meta-Analysis
        const ipdBtn = document.getElementById('btn-run-ipd');
        if (ipdBtn) {
            ipdBtn.addEventListener('click', () => this.runIPDMetaAnalysis());
        }

        // DTA Meta-Analysis
        const dtaBtn = document.getElementById('btn-run-dta');
        if (dtaBtn) {
            dtaBtn.addEventListener('click', () => this.runDTAMetaAnalysis());
        }

        // Advanced Publication Bias
        const advPbBtn = document.getElementById('btn-run-advanced-pb');
        if (advPbBtn) {
            advPbBtn.addEventListener('click', () => this.runAdvancedPubBias());
        }

        // Notes for the methods that are simplified versions of a published method
        [['pb-method', 'pb-method-note', 'pb:'], ['mr-method', 'mr-method-note', 'mr:'], ['threshold-context', 'threshold-method-note', 'threshold:']]
            .forEach(([selectId, noteId, prefix]) => {
                const select = document.getElementById(selectId);
                if (!select) return;
                const refresh = () => this.showMethodNote(noteId, prefix + select.value);
                select.addEventListener('change', refresh);
                refresh();
            });

        // Options that belong to one method only
        const pbMethod = document.getElementById('pb-method');
        if (pbMethod) {
            const showMv = () => {
                const box = document.getElementById('pb-mv-options');
                if (box) box.hidden = pbMethod.value !== 'mathur-vanderweele';
            };
            pbMethod.addEventListener('change', showMv);
            showMv();
        }
        const thresholdContext = document.getElementById('threshold-context');
        if (thresholdContext) {
            const showNma = () => this.syncThresholdContext();
            thresholdContext.addEventListener('change', showNma);
            showNma();
        }

        // Fabrication Detection
        const fabBtn = document.getElementById('btn-run-fabrication');
        if (fabBtn) {
            fabBtn.addEventListener('click', () => this.runFabricationDetection());
        }

        // MR Meta-Analysis
        const mrBtn = document.getElementById('btn-run-mr');
        if (mrBtn) {
            mrBtn.addEventListener('click', () => this.runMRMetaAnalysis());
        }

        // Historical Meta-Analysis
        const histBtn = document.getElementById('btn-run-historical');
        if (histBtn) {
            histBtn.addEventListener('click', () => this.runHistoricalMA());
        }

        // Survival Meta-Analysis
        const survMaBtn = document.getElementById('btn-run-survival-ma');
        if (survMaBtn) {
            survMaBtn.addEventListener('click', () => this.runSurvivalMA());
        }

        // Threshold Analysis
        const threshBtn = document.getElementById('btn-run-threshold');
        if (threshBtn) {
            threshBtn.addEventListener('click', () => this.runThresholdAnalysis());
        }

        // Federated Meta-Analysis
        const fedBtn = document.getElementById('btn-run-federated');
        if (fedBtn) {
            fedBtn.addEventListener('click', () => this.runFederatedMA());
        }
    }

    // ============ MICROSIMULATION ============

    async runMicrosimulation() {
        if (!this.app.project) {
            this.app.showToast('No model loaded', 'error');
            return;
        }

        if (!this.microsimEngine) {
            this.app.showToast('Microsimulation engine not available', 'error');
            return;
        }

        const patientsText = document.getElementById('microsim-patients')?.value ?? '10000';
        const seedText = document.getElementById('microsim-seed')?.value ?? '12345';
        const numPatients = patientsText.trim() === '' ? NaN : Number(patientsText);
        const seed = seedText.trim() === '' ? NaN : Number(seedText);
        const historyBox = document.getElementById('microsim-record-history');
        const recordHistory = historyBox?.type === 'checkbox' ? historyBox.checked : historyBox?.value === 'true';
        if (!Number.isInteger(numPatients) || numPatients < 2 || numPatients > 1000000) {
            this.app.showToast('Number of patients must be a whole number from 2 to 1,000,000', 'error');
            return;
        }
        if (!Number.isSafeInteger(seed) || seed < 0) {
            this.app.showToast('The random seed must be a whole number, 0 or more', 'error');
            return;
        }

        this.app.showLoading('Running microsimulation...');
        const progressBar = document.getElementById('microsim-progress-bar');
        const progressText = document.getElementById('microsim-progress-text');
        document.getElementById('microsim-progress').style.display = 'block';

        try {
            this.microsimEngine.options = {
                ...this.microsimEngine.options,
                patients: numPatients,
                seed: seed,
                recordHistory: recordHistory,
                recordSummary: true,
                progressInterval: Math.max(1, Math.min(1000, Math.floor(numPatients / 20)))
            };

            // One arm per strategy, comparator last; a model without strategies is run once as it stands
            const strategies = Object.entries(this.app.project.strategies || {})
                .map(([id, strat]) => ({
                    id,
                    label: strat.label || id,
                    isComparator: !!strat.is_comparator,
                    overrides: strat.parameter_overrides || {}
                }))
                .sort((a, b) => Number(a.isComparator) - Number(b.isComparator));
            if (!strategies.length) strategies.push({ id: 'base', label: 'Base case', isComparator: false, overrides: {} });

            const arms = [];
            for (const strategy of strategies) {
                this.microsimEngine.onProgress = (current, total) => {
                    const pct = Math.round(((arms.length + current / total) / strategies.length) * 100);
                    if (progressBar) progressBar.style.width = `${pct}%`;
                    if (progressText) progressText.textContent = `${pct}%`;
                };
                arms.push({ ...strategy, results: await this.microsimEngine.run(this.app.project, strategy.overrides) });
            }

            const shown = arms[0];
            const comparator = arms.find(arm => arm.isComparator && arm !== shown);
            this.displayMicrosimResults({
                ...shown.results,
                arms,
                ...(shown.results.stateOccupancy && comparator?.results.stateOccupancy ? {
                    intervention: { label: shown.label, trace: shown.results.stateOccupancy },
                    comparator: { label: comparator.label, trace: comparator.results.stateOccupancy }
                } : {})
            });
            this.app.hideLoading();
            document.getElementById('microsim-progress').style.display = 'none';
            this.app.showToast(`Microsimulation complete (${numPatients} patients)`, 'success');

        } catch (e) {
            this.app.hideLoading();
            document.getElementById('microsim-progress').style.display = 'none';
            this.app.showToast(`Error: ${e.message}`, 'error');
        }
    }

    displayMicrosimResults(results) {
        const container = document.getElementById('microsim-results');
        if (!container) return;

        container.style.display = 'block';

        // Summary statistics
        const s = this.microsimSummary(results.summary);
        const money = value => this.formatMicrosimMoney(value);
        document.getElementById('microsim-mean-cost').textContent = money(s.meanCost);
        document.getElementById('microsim-mean-qaly').textContent = s.meanQALY.toFixed(4);
        document.getElementById('microsim-mean-ly').textContent = s.meanLY.toFixed(2);

        const costCI = document.getElementById('microsim-cost-ci');
        if (costCI) costCI.textContent = s.costCI ? `[${money(s.costCI[0])} to ${money(s.costCI[1])}]` : '-';
        const qalyCI = document.getElementById('microsim-qaly-ci');
        if (qalyCI) qalyCI.textContent = s.qalyCI ? `[${s.qalyCI[0].toFixed(4)} to ${s.qalyCI[1].toFixed(4)}]` : '-';

        this.renderMicrosimArms(results.arms || []);

        // State time distribution
        if (results.stateTimeDistribution) {
            this.renderStateTimeChart(results.stateTimeDistribution);
        }

        // Trace comparison
        if (results.intervention && results.comparator) {
            this.renderMicrosimTraceComparison(results);
        }
    }

    /** The engine names its summary fields mean_costs, ci_costs_lower...; the cards use one short shape */
    microsimSummary(summary) {
        const pair = (low, high) => (Number.isFinite(low) && Number.isFinite(high) ? [low, high] : null);
        return {
            meanCost: summary.meanCost ?? summary.mean_costs,
            meanQALY: summary.meanQALY ?? summary.mean_qalys,
            meanLY: summary.meanLY ?? summary.mean_lys,
            costCI: summary.costCI ?? pair(summary.ci_costs_lower, summary.ci_costs_upper),
            qalyCI: summary.qalyCI ?? pair(summary.ci_qalys_lower, summary.ci_qalys_upper)
        };
    }

    formatMicrosimMoney(value) {
        const currency = typeof this.app.currencyCode === 'function' ? this.app.currencyCode() : '£';
        const number = value.toFixed(2);
        return `${currency} ${number}`;
    }

    /** One row per strategy, incremental results against the comparator, and (on request) the first patient paths */
    renderMicrosimArms(arms) {
        const target = document.getElementById('microsim-arms');
        if (!target) return;
        if (!arms.length) {
            target.innerHTML = '';
            return;
        }
        const esc = value => this.escapeHTML(value);
        const money = value => this.formatMicrosimMoney(value);
        const comparator = arms.length > 1 ? arms.find(arm => arm.isComparator) : null;
        const ref = comparator && this.microsimSummary(comparator.results.summary);
        const rows = arms.map(arm => {
            const s = this.microsimSummary(arm.results.summary);
            const incremental = ref && arm !== comparator
                ? [money(s.meanCost - ref.meanCost), (s.meanQALY - ref.meanQALY).toFixed(4)]
                : ['-', '-'];
            const cells = [
                money(s.meanCost), s.costCI ? `${money(s.costCI[0])} to ${money(s.costCI[1])}` : '-',
                s.meanQALY.toFixed(4), s.qalyCI ? `${s.qalyCI[0].toFixed(4)} to ${s.qalyCI[1].toFixed(4)}` : '-',
                s.meanLY.toFixed(2), ...incremental
            ];
            return `<tr><td style="padding: 8px;">${esc(arm.label)}${arm === comparator ? ' (comparator)' : ''}</td>${
                cells.map(cell => `<td style="padding: 8px; text-align: right;">${esc(cell)}</td>`).join('')}</tr>`;
        }).join('');
        const heads = ['Strategy', 'Mean cost', '95% CI', 'Mean QALYs', '95% CI', 'Life years', 'Incremental cost', 'Incremental QALYs'];
        const stateLabel = id => this.app.project?.states?.[id]?.label || id;
        const paths = (arms[0].results.patients || []).filter(p => p.history).slice(0, 10).map(patient => {
            const stays = [];
            for (const step of patient.history) {
                if (stays.at(-1)?.state !== step.state) stays.push({ state: step.state, from: step.cycle });
            }
            if (stays.at(-1)?.state !== patient.finalState) stays.push({ state: patient.finalState, from: patient.history.length });
            return `<li>${stays.map(stay => `${esc(stateLabel(stay.state))} from cycle ${stay.from}`).join(', ')}</li>`;
        });
        const warnings = [...new Set(arms.flatMap(arm => arm.results.warnings || []))];
        target.innerHTML = `
            <p style="margin: 16px 0 8px;">The cards above and the state chart show <strong>${esc(arms[0].label)}</strong>${
                comparator ? `; the trace chart compares it with ${esc(comparator.label)} (dashed)` : ''}. The intervals reflect the number of simulated patients only, not parameter uncertainty.</p>
            ${warnings.map(warning => `<p role="alert">${esc(warning)}</p>`).join('')}
            <div style="overflow-x: auto;"><table class="data-table" style="width: 100%;">
                <thead><tr>${heads.map((head, i) => `<th style="padding: 8px; text-align: ${i ? 'right' : 'left'};">${head}</th>`).join('')}</tr></thead>
                <tbody>${rows}</tbody>
            </table></div>
            ${paths.length ? `<details id="microsim-paths" style="margin-top: 12px;"><summary>First ${paths.length} patient histories (${esc(arms[0].label)})</summary><ol>${paths.join('')}</ol></details>` : ''}`;
    }

    renderStateTimeChart(distribution) {
        const ctx = document.getElementById('microsim-state-chart');
        if (!ctx) return;

        if (this.app.charts.microsimState) {
            this.app.charts.microsimState.destroy();
        }

        const labels = Object.keys(distribution).map(id => this.app.project?.states?.[id]?.label || id);
        const data = Object.values(distribution).map(d => d.mean);

        this.app.charts.microsimState = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Mean Time in State',
                    data: data,
                    backgroundColor: '#2563eb'
                }]
            },
            options: {
                responsive: true,
                scales: {
                    y: { title: { display: true, text: 'Years' } }
                }
            }
        });
    }

    renderMicrosimTraceComparison(results) {
        const ctx = document.getElementById('microsim-trace-chart');
        if (!ctx) return;

        if (this.app.charts.microsimTrace) {
            this.app.charts.microsimTrace.destroy();
        }

        const intTrace = results.intervention.trace;
        const compTrace = results.comparator.trace;

        const datasets = [];
        const colors = ['#2563eb', '#dc2626', '#16a34a', '#f59e0b', '#8b5cf6'];

        // Add traces for each state
        const stateNames = Object.keys(intTrace);
        stateNames.forEach((state, i) => {
            const color = colors[i % colors.length];
            const stateLabel = this.app.project?.states?.[state]?.label || state;
            datasets.push({
                label: `${results.intervention.label || 'Int'}: ${stateLabel}`,
                data: intTrace[state].map((v, j) => ({ x: j, y: v })),
                borderColor: color,
                fill: false,
                tension: 0.1
            });
            datasets.push({
                label: `${results.comparator.label || 'Comp'}: ${stateLabel}`,
                data: compTrace[state].map((v, j) => ({ x: j, y: v })),
                borderColor: color,
                borderDash: [5, 5],
                fill: false,
                tension: 0.1
            });
        });

        this.app.charts.microsimTrace = new Chart(ctx, {
            type: 'line',
            data: { datasets },
            options: {
                responsive: true,
                scales: {
                    x: { type: 'linear', title: { display: true, text: 'Cycle' } },
                    y: { title: { display: true, text: 'Proportion' }, min: 0, max: 1 }
                }
            }
        });
    }

    // ============ SURVIVAL CURVE FITTING ============

    importKaplanMeier() {
        const input = document.getElementById('km-file-input');
        if (input) input.click();
    }

    async handleKMFileUpload(e) {
        const file = e.target.files[0];
        if (!file) return;

        // A new file replaces the old curve and its fits, also when it cannot be read
        this.clearKMData();

        try {
            const text = (await file.text()).replace(/^\uFEFF/, '');
            const name = file.name.toLowerCase();
            let data;

            if (name.endsWith('.json')) {
                data = JSON.parse(text);
                if (!Array.isArray(data)) data = data?.points;
                if (!Array.isArray(data)) throw new Error('JSON must be a list of {time, survival} points');
            } else if (name.endsWith('.csv')) {
                data = this.parseCSV(text);
            } else {
                throw new Error('Unsupported file format. Use .json or .csv');
            }

            const { points, totalPatients, notes } = this.normaliseKMPoints(data);
            const kmData = this.survivalEngine.importKaplanMeier(points, totalPatients ? { totalPatients } : {});
            if (kmData.raw.fromRiskTable) {
                notes.push('The numbers at risk were read as a published risk table at set times: the events and censorings between two rows are estimated, not exact. They are placed at the later row, so with rows far apart the fitted rates come out too low and the Weibull shape too high.');
            }
            this.kmData = { ...kmData, notes };
            this.displayKMData();
            this.app.showToast('Kaplan-Meier data imported', notes.length ? 'warning' : 'success');

        } catch (error) {
            this.app.showToast(`Error: ${error.message}`, 'error');
        } finally {
            e.target.value = '';   // so that the same file, corrected, can be chosen again
        }
    }

    clearKMData() {
        this.kmData = null;
        this.survivalFitResults = null;
        for (const id of ['km-data-summary', 'survival-fit-results']) {
            const node = document.getElementById(id);
            if (node) node.style.display = 'none';
        }
        for (const key of ['km', 'survivalComparison']) {
            this.app.charts?.[key]?.destroy?.();
            if (this.app.charts) delete this.app.charts[key];
        }
    }

    /**
     * Check the points of an imported curve and bring survival to a proportion. Whatever is changed or left out
     * is said in `notes`; what cannot be a survival curve is refused.
     */
    normaliseKMPoints(rows) {
        const notes = [];
        const number = value => (typeof value === 'number' ? value
            : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
        const read = rows.map(row => ({
            time: number(row?.time), survival: number(row?.survival), atRisk: number(row?.atRisk)
        }));
        let points = read.filter(p => Number.isFinite(p.time) && Number.isFinite(p.survival));
        const unread = read.length - points.length + (rows.unreadRows || 0);
        if (unread) notes.push(`${unread} row${unread === 1 ? '' : 's'} without a readable time and survival left out.`);
        if (points.length < 2) throw new Error('At least two points with a time and a survival are needed');
        if (points.some(p => p.time < 0)) throw new Error('Times must be 0 or more');

        const highest = Math.max(...points.map(p => p.survival));
        const lowest = Math.min(...points.map(p => p.survival));
        if (highest > 1.05) {
            if (highest > 105) throw new Error(`Survival must be a proportion (0 to 1) or a percentage (0 to 100); the file has ${highest}`);
            points = points.map(p => ({ ...p, survival: p.survival / 100 }));
            notes.push('Survival was read as a percentage (values above 1) and divided by 100.');
        }
        if (lowest < (highest > 1.05 ? -5 : -0.05)) throw new Error(`Survival cannot be negative; the file has ${lowest}`);
        const outside = points.filter(p => p.survival > 1 || p.survival < 0).length;
        if (outside) {
            points = points.map(p => ({ ...p, survival: Math.min(1, Math.max(0, p.survival)) }));
            notes.push(`${outside} point${outside === 1 ? '' : 's'} just outside 0 to 1 moved to the limit.`);
        }

        points.sort((a, b) => a.time - b.time);
        let level = 1, rises = 0;
        for (const p of points) {
            if (p.survival > level) rises++;
            level = Math.min(level, p.survival);
        }
        if (rises) notes.push(`Survival rises at ${rises} point${rises === 1 ? '' : 's'}; ${rises === 1 ? 'it was' : 'they were'} held at the earlier level.`);

        const given = points.filter(p => Number.isFinite(p.atRisk));
        const falling = given.every((p, i) => p.atRisk >= 0 && (i === 0 || p.atRisk <= given[i - 1].atRisk));
        let totalPatients = null;
        if (given.length && !falling) {
            notes.push('The numbers at risk rise over time and were not used.');
        } else if (given.length && given.length < points.length) {
            totalPatients = given[0] === points[0] && points[0].atRisk > 0 ? points[0].atRisk : null;
            notes.push(`Numbers at risk were given for ${given.length} of ${points.length} points; ${totalPatients
                ? 'only the first was used, and no censoring before the last point is assumed.' : 'they were not used.'}`);
        }
        if (!(given.length === points.length && falling)) {
            if (!totalPatients) notes.push('No starting number of patients: 100 are assumed, so AIC, BIC and the event count depend on that.');
            points = points.map(({ time, survival }) => ({ time, survival }));
        } else if (!(points[0].atRisk > 0)) {
            throw new Error('The first number at risk must be more than 0');
        }
        return { points, totalPatients, notes };
    }

    parseCSV(text) {
        const lines = text.replace(/^\uFEFF/, '').trim().split(/\r\n|\n|\r/);
        const delimiter = ['\t', ';', ','].find(d => lines[0].includes(d)) || ',';
        const split = line => line.split(delimiter).map(cell => cell.trim().replace(/^"(.*)"$/, '$1').trim());
        const header = split(lines[0]).map(h => h.toLowerCase().replace(/[^a-z]/g, ''));
        const timeIdx = header.findIndex(h => h === 'time' || h === 't');
        const survIdx = header.findIndex(h => h === 'survival' || h === 's' || h === 'surv');
        const riskIdx = header.findIndex(h => h === 'atrisk' || h === 'n' || h === 'nrisk' || h === 'numberatrisk');

        if (timeIdx === -1 || survIdx === -1) {
            throw new Error('CSV must have time and survival columns');
        }

        // The whole cell must be a number ("12abc" is not 12); a decimal comma is read where commas do not separate cells
        const number = cell => {
            if (cell === undefined || cell === '') return NaN;
            return Number(delimiter !== ',' && /^-?\d+,\d+$/.test(cell) ? cell.replace(',', '.') : cell);
        };
        const rows = lines.slice(1).filter(line => line.trim() !== '').map(line => {
            const parts = split(line);
            if (parts.length > header.length) return { time: NaN, survival: NaN };   // e.g. 0,95 in a comma-separated file
            return {
                time: number(parts[timeIdx]),
                survival: number(parts[survIdx]),
                atRisk: riskIdx >= 0 ? number(parts[riskIdx]) : undefined
            };
        });
        const kept = rows.filter(p => !isNaN(p.time) && !isNaN(p.survival));
        kept.unreadRows = rows.length - kept.length;
        return kept;
    }

    displayKMData() {
        const container = document.getElementById('km-data-summary');
        if (!container || !this.kmData) return;

        container.innerHTML = `
            <p><strong>Points:</strong> ${this.kmData.points.length}</p>
            <p><strong>Total Patients:</strong> ${this.kmData.raw.totalPatients}</p>
            <p><strong>Total Events:</strong> ${this.kmData.raw.totalEvents}</p>
            <p><strong>Median Survival:</strong> ${this.kmData.medianSurvival?.toFixed(2) || 'Not reached'}</p>
            <p><strong>RMST:</strong> ${this.kmData.meanSurvival?.toFixed(2)}</p>
            ${(this.kmData.notes || []).map(note => `<p role="alert">${this.escapeHTML(note)}</p>`).join('')}
        `;
        container.style.display = 'block';

        this.renderKMChart();
    }

    renderKMChart() {
        const ctx = document.getElementById('km-chart');
        if (!ctx || !this.kmData) return;

        if (this.app.charts.km) {
            this.app.charts.km.destroy();
        }

        const data = this.kmData.points.map(p => ({ x: p.time, y: p.survival }));

        this.app.charts.km = new Chart(ctx, {
            type: 'line',
            data: {
                datasets: [{
                    label: 'Kaplan-Meier',
                    data: data,
                    borderColor: '#2563eb',
                    backgroundColor: '#2563eb20',
                    stepped: 'before',
                    fill: true,
                    pointRadius: 2
                }]
            },
            options: {
                responsive: true,
                scales: {
                    x: { type: 'linear', title: { display: true, text: 'Time' } },
                    y: { min: 0, max: 1, title: { display: true, text: 'Survival Probability' } }
                }
            }
        });
    }

    async fitSurvivalCurves() {
        if (!this.kmData) {
            this.app.showToast('Import Kaplan-Meier data first', 'warning');
            return;
        }

        if (!this.survivalEngine) {
            this.app.showToast('Survival engine not available', 'error');
            return;
        }

        this.app.showLoading('Fitting survival curves...');

        try {
            const distributions = [];
            const checkboxes = document.querySelectorAll('.dist-checkbox:checked');
            checkboxes.forEach(cb => distributions.push(cb.value));

            if (distributions.length === 0) {
                distributions.push('exponential', 'weibull', 'lognormal', 'loglogistic', 'gompertz', 'gamma');
            }

            this.survivalFitResults = this.survivalEngine.fitAllDistributions(this.kmData, {
                distributions
            });

            this.displaySurvivalFitResults();
            this.app.hideLoading();
            this.app.showToast('Survival curves fitted', 'success');

        } catch (e) {
            this.app.hideLoading();
            this.app.showToast(`Error: ${e.message}`, 'error');
        }
    }

    displaySurvivalFitResults() {
        const container = document.getElementById('survival-fit-results');
        if (!container || !this.survivalFitResults) return;

        container.style.display = 'block';

        // Best model
        const best = this.survivalFitResults.best;
        document.getElementById('best-model').textContent = best?.distribution || '-';
        document.getElementById('best-aic').textContent = best?.aic?.toFixed(2) || '-';
        document.getElementById('best-bic').textContent = best?.bic?.toFixed(2) || '-';
        document.getElementById('best-r2').textContent = best?.r2?.toFixed(4) || '-';

        // Recommendation
        document.getElementById('model-recommendation').textContent =
            this.survivalFitResults.recommendation || '';

        // Fit comparison table
        const tbody = document.getElementById('survival-fit-body');
        let html = '';
        for (const result of this.survivalFitResults.ranked) {
            const deltaAIC = result.deltaAIC?.toFixed(2) || '0.00';
            html += `
                <tr class="${result.rank === 1 ? 'best-fit' : ''}">
                    <td>${result.rank}</td>
                    <td>${result.distribution}</td>
                    <td>${result.aic?.toFixed(2) || '-'}</td>
                    <td>${result.bic?.toFixed(2) || '-'}</td>
                    <td>${deltaAIC}</td>
                    <td>${result.r2?.toFixed(4) || '-'}</td>
                    <td>${result.convergence ? '✓' : '✗'}</td>
                </tr>
            `;
        }
        tbody.innerHTML = html;

        // Render comparison chart
        this.renderSurvivalComparisonChart();
    }

    renderSurvivalComparisonChart() {
        const ctx = document.getElementById('survival-comparison-chart');
        if (!ctx || !this.survivalFitResults || !this.kmData) return;

        if (this.app.charts.survivalComparison) {
            this.app.charts.survivalComparison.destroy();
        }

        const maxTime = Math.max(...this.kmData.points.map(p => p.time));
        const datasets = [];

        // KM curve
        datasets.push({
            label: 'Kaplan-Meier',
            data: this.kmData.points.map(p => ({ x: p.time, y: p.survival })),
            borderColor: '#000000',
            borderWidth: 2,
            stepped: 'before',
            fill: false,
            pointRadius: 0
        });

        // Fitted curves
        const colors = ['#2563eb', '#dc2626', '#16a34a', '#f59e0b', '#8b5cf6', '#ec4899'];
        this.survivalFitResults.ranked.slice(0, 6).forEach((result, i) => {
            if (!result.fitted) return;

            const curve = this.survivalEngine.generateCurve(result.fitted, maxTime * 1.2, 100);
            datasets.push({
                label: result.distribution,
                data: curve.map(p => ({ x: p.time, y: p.survival })),
                borderColor: colors[i],
                borderWidth: 1.5,
                fill: false,
                pointRadius: 0
            });
        });

        this.app.charts.survivalComparison = new Chart(ctx, {
            type: 'line',
            data: { datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { type: 'linear', title: { display: true, text: 'Time' } },
                    y: { min: 0, max: 1, title: { display: true, text: 'Survival Probability' } }
                },
                plugins: {
                    legend: { position: 'right' }
                }
            }
        });
    }

    // ============ DISCRETE EVENT SIMULATION ============

    async runDES() {
        if (!this.app.project) {
            this.app.showToast('No model loaded', 'error');
            return;
        }

        if (!this.desEngine) {
            this.app.showToast('DES engine not available', 'error');
            return;
        }

        const read = (id, fallback) => {
            const text = document.getElementById(id)?.value ?? fallback;
            return text.trim() === '' ? NaN : Number(text);
        };
        const numPatients = read('des-patients', '1000');
        const maxTime = read('des-max-time', '50');
        const seed = read('des-seed', '12345');
        if (!Number.isInteger(numPatients) || numPatients < 1 || numPatients > 100000 ||
            !(maxTime > 0) || !Number.isFinite(maxTime) || !Number.isSafeInteger(seed) || seed < 0) {
            this.app.showToast('Enter a whole number of patients (up to 100,000), a maximum time above 0 and a whole-number seed', 'error');
            return;
        }

        // The rates are the project's until the user edits the box, which then sets both. The box shows the rate in use.
        const settings = this.app.project.settings || {};
        const discountBox = document.getElementById('des-discount');
        // an entered rate of 0 is kept (it used to be replaced by 3.5%); QALYs use their own rate
        let discountRate = settings.discount_rate_costs ?? 0.035;
        let discountRateQalys = settings.discount_rate_qalys ?? settings.discount_rate_costs ?? 0.035;
        if (discountBox?.dataset.edited === 'true') {
            discountRate = discountRateQalys = read('des-discount', '');
            if (!(discountRate >= 0 && discountRate < 1)) {
                this.app.showToast('The discount rate must be a proportion, for example 0.035', 'error');
                return;
            }
        } else if (discountBox) {
            discountBox.value = String(discountRate);
        }

        this.app.showLoading('Running DES...');
        const progressBar = document.getElementById('des-progress-bar');
        const progressText = document.getElementById('des-progress-text');
        document.getElementById('des-progress').style.display = 'block';

        try {
            this.desEngine.options = {
                patients: numPatients,
                maxTime: maxTime,
                seed: seed,
                recordHistory: true
            };

            // Convert Markov model to DES model
            const desModel = this.convertToDesModel(this.app.project);
            const strategies = Object.entries(this.app.project.strategies || {});
            const runs = strategies.length + 1;
            let done = 0;
            const simulate = async (model) => {
                const outcome = await this.desEngine.run(model, null, {
                    discountRate,
                    discountRateQalys,
                    onProgress: (progress) => {
                        const pct = Math.round((done * 100 + progress.percent) / runs);
                        if (progressBar) progressBar.style.width = `${pct}%`;
                        if (progressText) progressText.textContent = `${pct}%`;
                    }
                });
                done++;
                return outcome;
            };

            const results = await simulate(desModel);
            // Every strategy from the same seed; the cards keep the parameter values as entered
            results.strategies = [];
            for (const [id, strategy] of strategies) {
                const model = this.convertToDesModel(this.app.project, strategy.parameter_overrides || {});
                results.strategies.push({
                    label: strategy.label || id,
                    isComparator: !!strategy.is_comparator,
                    summary: (await simulate(model)).summary
                });
            }
            results.discount = { costs: discountRate, qalys: discountRateQalys };

            this.displayDESResults(results);
            this.app.hideLoading();
            document.getElementById('des-progress').style.display = 'none';
            this.app.showToast(`DES complete (${numPatients} patients)`, 'success');

        } catch (e) {
            this.app.hideLoading();
            document.getElementById('des-progress').style.display = 'none';
            this.app.showToast(`Error: ${e.message}`, 'error');
            console.error(e);
        }
    }

    convertToDesModel(project, overrides = {}) {
        // Convert Markov cohort to DES model structure
        const states = {};
        const events = {};
        const transitions = [];

        // Get parameter values
        const params = {};
        for (const [id, param] of Object.entries(project.parameters || {})) {
            params[id] = typeof param === 'object' ? param.value : param;
        }
        const evaluate = (expr, values) => this.evaluateExpression(expr, values);
        resolveDesParameters(evaluate, params);
        // Strategy overrides are read in the context of the base values, as in the cohort model
        const changed = {};
        for (const [id, value] of Object.entries(overrides)) {
            changed[id] = evaluateDesExpression(evaluate, value, params, `Override ${id}`);
        }
        Object.assign(params, changed);

        // Convert states
        for (const [id, state] of Object.entries(project.states || {})) {
            const costExpr = state.cost;
            const utilExpr = state.utility;

            let costValue = 0;
            if (typeof costExpr === 'number') {
                costValue = costExpr;
            } else if (typeof costExpr === 'string' && params[costExpr] !== undefined) {
                costValue = params[costExpr];
            } else if (typeof costExpr === 'string' && costExpr.trim() !== '') {
                // an expression (for example "c_drug + c_admin") is evaluated, not read as 0
                const evaluated = evaluateDesExpression(evaluate, costExpr, params, `State ${id}`);
                if (!Number.isFinite(evaluated)) throw new Error(`State ${id}: "${costExpr}" is not a number`);
                costValue = evaluated;
            }

            const label = String(state.label || id).toLowerCase();
            const absorbing = state.type === 'absorbing';
            const dead = absorbing && (label.includes('dead') || label.includes('death'));
            // A state without a utility counts 1, as in the cohort model (0 for the dead)
            let utilValue = dead ? 0 : 1;
            if (typeof utilExpr === 'number') {
                utilValue = utilExpr;
            } else if (typeof utilExpr === 'string' && params[utilExpr] !== undefined) {
                utilValue = params[utilExpr];
            } else if (typeof utilExpr === 'string' && utilExpr.trim() !== '') {
                // an expression (for example "c_drug + c_admin") is evaluated, not read as 0
                const evaluated = evaluateDesExpression(evaluate, utilExpr, params, `State ${id}`);
                if (!Number.isFinite(evaluated)) throw new Error(`State ${id}: "${utilExpr}" is not a number`);
                utilValue = evaluated;
            }

            states[id] = {
                costPerTime: costValue,
                utilityPerTime: utilValue,
                // An absorbing state with a payoff (for example "Cured") goes on counting to the end of follow-up
                terminal: absorbing && !costValue && !utilValue,
                absorbing,
                lifeYearWeight: absorbing && (dead || utilValue <= 0) ? 0 : 1,
                scheduledEvents: []
            };
        }

        // Convert transitions to events.
        //
        // Per-cycle probabilities become exponential clocks. For a state with exits p_1..p_m per cycle
        // of length L (years) and P = p_1 + ... + p_m, the clocks have rates
        //     rate_j = -ln(1 - P) / L * p_j / P,
        // so the chance of leaving within one cycle is P and exits split in the ratio of the p_j
        // (competing risks). Converting each exit separately, as -ln(1 - p_j), made a state with two or
        // more exits lose patients more slowly than the cohort model, and ignored the cycle length.
        const cycleLength = Number(project.settings?.cycle_length);
        const yearsPerCycle = Number.isFinite(cycleLength) && cycleLength > 0 ? cycleLength : 1;
        const isComplement = (v) => typeof v === 'string' && ['c', 'complement', '#'].includes(v.trim().toLowerCase());
        const exitsByState = {};
        for (const [id, trans] of Object.entries(project.transitions || {})) {
            if (!states[trans.from] || !states[trans.to]) continue;
            const entry = { id, to: trans.to, prob: null, complement: false };
            if (isComplement(trans.probability)) {
                entry.complement = true;
            } else {
                // A probability that cannot be evaluated stops the run (it used to be replaced by 0.1).
                entry.prob = evaluateDesExpression(evaluate, trans.probability, params, `Transition ${id}`);
                if (!Number.isFinite(entry.prob) || entry.prob < 0 || entry.prob > 1) {
                    throw new Error(`Transition ${id}: probability ${entry.prob} is not between 0 and 1`);
                }
            }
            (exitsByState[trans.from] || (exitsByState[trans.from] = [])).push(entry);
        }
        for (const [from, list] of Object.entries(exitsByState)) {
            if (states[from].absorbing) continue;
            const explicit = list.filter(e => !e.complement).reduce((sum, e) => sum + e.prob, 0);
            if (explicit > 1 + 1e-9) {
                throw new Error(`State ${from}: transition probabilities sum to ${explicit}, above 1`);
            }
            for (const e of list) if (e.complement) e.prob = Math.max(0, 1 - explicit);
            const exits = list.filter(e => e.to !== from && e.prob > 0);   // staying is not an event
            const leave = exits.reduce((sum, e) => sum + e.prob, 0);
            if (exits.length === 0) continue;
            if (leave >= 1 - 1e-12) {
                throw new Error(`State ${from} is left with probability 1 in every cycle; an exponential clock cannot represent that`);
            }
            const totalRate = -Math.log1p(-leave) / yearsPerCycle;
            for (const e of exits) {
                const eventName = `${from}_to_${e.to}`;
                events[eventName] = { cost: 0 };
                states[from].scheduledEvents.push({
                    event: eventName,
                    distribution: 'exponential',
                    parameters: { rate: totalRate * e.prob / leave }
                });
                transitions.push({ trigger: eventName, from: from, to: e.to });
            }
        }

        // Determine initial state
        const initialDistribution = {};
        for (const [id, state] of Object.entries(project.states || {})) {
            if (state.initial_probability > 0) initialDistribution[id] = state.initial_probability;
        }
        const initialState = Object.keys(initialDistribution)[0] || Object.keys(states)[0] || 'stable';

        return {
            initialState,
            initialDistribution,
            states,
            events,
            transitions
        };
    }

    evaluateExpression(expr, params) {
        if (typeof expr === 'number') return expr;
        if (typeof expr !== 'string') {
            throw new Error('Expression must be a string or number');
        }

        if (typeof ExpressionParser !== 'undefined') {
            return ExpressionParser.evaluate(expr, params || {});
        }

        const trimmed = expr.trim();
        if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed) && Object.hasOwn(params || {}, trimmed)) {
            return params[trimmed];
        }

        const numeric = Number(trimmed);
        if (Number.isFinite(numeric)) {
            return numeric;
        }

        throw new Error('Expression parser unavailable for non-trivial expression');
    }

    displayDESResults(results) {
        const container = document.getElementById('des-results');
        if (!container) return;

        container.style.display = 'block';

        const s = results.summary;
        const currency = typeof this.app.currencyCode === 'function' ? this.app.currencyCode() : '£';
        const money = value => `${currency} ${value.toFixed(2)}`;
        document.getElementById('des-mean-cost').textContent = money(s.meanDiscountedCost ?? s.meanCost);
        document.getElementById('des-mean-qaly').textContent = (s.meanDiscountedQALY ?? s.meanQALY)?.toFixed(4);
        document.getElementById('des-mean-ly').textContent = s.meanLY?.toFixed(2);

        const strategyBox = document.getElementById('des-strategies');
        if (strategyBox) {
            const rows = results.strategies || [];
            const comparators = rows.filter(row => row.isComparator);
            const ref = rows.length > 1 && comparators.length === 1 ? comparators[0].summary : null;
            const rate = value => `${+(value * 100).toFixed(3)}%`;
            strategyBox.innerHTML = `
                <p style="margin: 16px 0 8px;">The cards and the state and event tables use the parameter values as entered, before any strategy override.${results.discount
                    ? ` Costs are discounted at ${rate(results.discount.costs)} and QALYs at ${rate(results.discount.qalys)} a year.` : ''}</p>
                ${rows.length ? `<div style="overflow-x: auto;"><table class="data-table" style="width: 100%;">
                    <thead><tr><th>Strategy</th><th>Mean cost</th><th>Mean QALYs</th><th>Life years (undiscounted)</th><th>Incremental cost</th><th>Incremental QALYs</th></tr></thead>
                    <tbody>${rows.map(row => {
                        const cells = [money(row.summary.meanDiscountedCost), row.summary.meanDiscountedQALY.toFixed(4), row.summary.meanLY.toFixed(2),
                            ...(ref && row.summary !== ref ? [money(row.summary.meanDiscountedCost - ref.meanDiscountedCost),
                                (row.summary.meanDiscountedQALY - ref.meanDiscountedQALY).toFixed(4)] : ['-', '-'])];
                        return `<tr><td>${this.escapeHTML(row.label)}${row.isComparator ? ' (comparator)' : ''}</td>${cells.map(cell => `<td>${this.escapeHTML(cell)}</td>`).join('')}</tr>`;
                    }).join('')}</tbody></table></div>` : ''}`;
        }

        // State statistics
        const stateBody = document.getElementById('des-state-stats-body');
        let stateHtml = '';
        for (const [name, stats] of Object.entries(results.stateStatistics || {})) {
            stateHtml += `
                <tr>
                    <td>${this.escapeHTML(name)}</td>
                    <td>${stats.entries}</td>
                    <td>${stats.meanTime?.toFixed(2) || '-'}</td>
                    <td>${stats.totalTime?.toFixed(2) || '-'}</td>
                </tr>
            `;
        }
        if (stateBody) stateBody.innerHTML = stateHtml;

        // Event statistics
        const eventBody = document.getElementById('des-event-stats-body');
        let eventHtml = '';
        for (const [name, stats] of Object.entries(results.eventStatistics || {})) {
            eventHtml += `
                <tr>
                    <td>${this.escapeHTML(name)}</td>
                    <td>${stats.count}</td>
                    <td>${stats.meanTime?.toFixed(2) || '-'}</td>
                </tr>
            `;
        }
        if (eventBody) eventBody.innerHTML = eventHtml;
    }

    // ============ MODEL CALIBRATION ============

    async runCalibration() {
        if (!this.app.project) {
            this.app.showToast('No model loaded', 'error');
            return;
        }

        if (!this.calibrationEngine) {
            this.app.showToast('Calibration engine not available', 'error');
            return;
        }

        // Get calibration settings
        const method = document.getElementById('calibration-method')?.value || 'nelder-mead';
        const maxIter = parseInt(document.getElementById('calibration-iterations')?.value || '1000');
        const tolerance = this.parseNumber(document.getElementById('calibration-tolerance')?.value, 1e-8);

        // Nothing of an earlier run stays on the page if this one stops
        const container = document.getElementById('calibration-results');
        if (container) container.style.display = 'none';

        // Get calibration parameters and targets from UI
        let calibParams, targets;
        try {
            if (!(tolerance > 0)) throw new Error('the tolerance must be above 0');
            calibParams = this.getCalibrationParameters();
            targets = this.getCalibrationTargets();
        } catch (e) {
            this.app.showToast(`Error: ${e.message}`, 'error');
            return;
        }

        if (calibParams.length === 0 || targets.length === 0) {
            this.app.showToast('Define calibration parameters and targets', 'warning');
            return;
        }

        this.app.showLoading(`Running calibration (${method})...`);
        document.getElementById('calibration-progress').style.display = 'block';

        try {
            this.calibrationEngine.progressCallback = (iteration, maxIter, currentFit) => {
                const pct = Math.round((iteration / maxIter) * 100);
                const bar = document.getElementById('calibration-progress-bar');
                const text = document.getElementById('calibration-progress-text');
                if (bar) bar.style.width = `${pct}%`;
                if (text) text.textContent = `${pct}% (fit: ${currentFit?.toFixed(4) || '-'})`;
            };

            const inputs = this.toEngineCalibrationInputs(calibParams, targets);
            const results = await this.calibrationEngine.calibrate(
                this.app.project,
                inputs.params,
                inputs.targets,
                {
                    method,
                    maxIterations: maxIter,
                    tolerance,
                    // grid search: as many equally spaced points per parameter as the iterations allow
                    gridPoints: Math.max(2, Math.floor(Math.pow(maxIter, 1 / inputs.params.length) + 1e-9))
                }
            );

            this.displayCalibrationResults(results);
            this.app.hideLoading();
            document.getElementById('calibration-progress').style.display = 'none';
            this.app.showToast('Calibration complete', 'success');

        } catch (e) {
            this.app.hideLoading();
            document.getElementById('calibration-progress').style.display = 'none';
            this.app.showToast(`Error: ${e.message}`, 'error');
        }
    }

    /**
     * Translate the panel's rows into what CalibrationEngine.calibrate reads.
     * The panel has no state or standard-error column, so:
     *  - "State Proportion" takes the state from the target name (a state id or label);
     *  - "Survival" is overall survival (1 - proportion dead) unless the name is a state;
     *  - time is in years and is converted to a whole number of cycles;
     *  - the standard error is the engine default, 10% of the observed value.
     */
    toEngineCalibrationInputs(calibParams, targets) {
        const project = this.app.project;
        const cycleLength = project.settings?.cycle_length || 1;
        const states = project.states || {};
        const findState = (name) => {
            const key = String(name).trim().toLowerCase();
            return Object.keys(states).find(id =>
                id.toLowerCase() === key || String(states[id]?.label ?? '').toLowerCase() === key);
        };
        const params = calibParams.map(p => ({ id: String(p.name).trim(), lower: p.bounds[0], upper: p.bounds[1] }));
        const engineTargets = targets.map(t => {
            if (!Number.isFinite(t.time)) {
                throw new Error(`Target "${t.name}": enter a time`);
            }
            const cycle = t.time / cycleLength;
            if (Math.abs(cycle - Math.round(cycle)) > 1e-6) {
                throw new Error(`Target "${t.name}": time ${t.time} is not a whole number of model cycles (cycle length ${cycleLength} years)`);
            }
            const target = { id: t.name, observed: t.observed, weight: t.weight, time: Math.round(cycle) };
            const state = findState(t.name);
            if (t.type === 'state_proportion') {
                if (!state) {
                    throw new Error(`Target "${t.name}": name a model state (${Object.keys(states).join(', ')})`);
                }
                return { ...target, type: 'prevalence', state };
            }
            if (t.type === 'survival') {
                return state ? { ...target, type: 'survival', state } : { ...target, type: 'cumulative_survival' };
            }
            return { ...target, type: t.type };
        });
        return { params, targets: engineTargets };
    }

    getCalibrationParameters() {
        // Parse calibration parameters from UI
        const params = [];
        const rows = document.querySelectorAll('.calibration-param-row');

        rows.forEach((row, i) => {
            const cell = cls => String(row.querySelector(cls)?.value ?? '').trim();
            const name = cell('.calib-param-name');
            const lower = parseFloat(cell('.calib-param-lower'));
            const upper = parseFloat(cell('.calib-param-upper'));
            if (!name && isNaN(lower) && isNaN(upper)) return; // an empty row

            // a row that is only half filled is reported, never left out in silence
            if (!name) throw new Error(`Parameter row ${i + 1}: enter a parameter name`);
            if (isNaN(lower) || isNaN(upper)) throw new Error(`Parameter "${name}": enter a lower and an upper bound`);
            params.push({ name, bounds: [lower, upper] });
        });

        return params;
    }

    getCalibrationTargets() {
        // Parse calibration targets from UI
        const targets = [];
        const rows = document.querySelectorAll('.calibration-target-row');

        rows.forEach((row, i) => {
            const cell = cls => String(row.querySelector(cls)?.value ?? '').trim();
            const name = cell('.calib-target-name');
            const observed = parseFloat(cell('.calib-target-observed'));
            const type = cell('.calib-target-type') || 'state_proportion';
            const time = parseFloat(cell('.calib-target-time'));
            // blank means 1; a typed 0 is not turned into 1
            const weight = cell('.calib-target-weight') === '' ? 1 : parseFloat(cell('.calib-target-weight'));
            if (!name && isNaN(observed) && isNaN(time)) return; // an empty row

            if (!name) throw new Error(`Target row ${i + 1}: enter a target name`);
            if (isNaN(observed)) throw new Error(`Target "${name}": enter an observed value`);
            if (!(weight > 0)) throw new Error(`Target "${name}": the weight must be above 0 (remove the row to leave the target out)`);
            targets.push({ name, observed, type, time, weight });
        });

        return targets;
    }

    displayCalibrationResults(results) {
        const container = document.getElementById('calibration-results');
        if (!container) return;

        container.style.display = 'block';

        // Summary
        // A grid search does not converge: it is as fine as its grid
        document.getElementById('calib-converged').textContent = results.method === 'grid' ? 'Not applicable (grid)' : results.converged ? 'Yes' : 'No';
        const strategies = Object.values(this.app.project?.strategies || {});
        this.setText('calib-note', `Targets are compared with the first strategy${strategies[0]?.label ? ` (${strategies[0].label})` : ''}. ` +
            'There is no box for the standard error of a target, so 10% of each observed value is used; the log-likelihood, AIC, BIC and Std. Error rest on it.' +
            (results.method === 'grid' ? ` Best of ${results.gridPoints} equally spaced values per parameter between its bounds; a value between grid points may fit better.` : ''));
        document.getElementById('calib-iterations').textContent = results.iterations ?? results.samples ?? results.totalEvaluations ?? '-';
        document.getElementById('calib-log-likelihood').textContent = results.logLikelihood?.toFixed(4) || '-';

        // Goodness of fit
        const gof = results.goodnessOfFit;
        if (gof) {
            document.getElementById('calib-r2').textContent = (gof.rSquared ?? gof.r2)?.toFixed(4) || '-';
            { const el = document.getElementById('calib-rmse'); if (el) el.textContent = gof.rmse?.toFixed(4) || '-'; }
            { const el = document.getElementById('calib-aic'); if (el) el.textContent = gof.aic?.toFixed(2) || '-'; }
            { const el = document.getElementById('calib-bic'); if (el) el.textContent = gof.bic?.toFixed(2) || '-'; }
        }

        // Calibrated parameters
        const paramBody = document.getElementById('calib-param-results-body');
        let paramHtml = '';
        for (const [name, value] of Object.entries(results.parameters || results.calibratedParameters || {})) {
            const original = this.app.project.parameters[name]?.value ?? '-';
            paramHtml += `
                <tr>
                    <td>${this.escapeHTML(name)}</td>
                    <td>${this.escapeHTML(original)}</td>
                    <td><strong>${value.toFixed(6)}</strong></td>
                    <td>${(results.posteriorSDs?.[name] ?? results.uncertainty?.[name]?.se)?.toFixed(6) || '-'}</td>
                </tr>
            `;
        }
        if (paramBody) paramBody.innerHTML = paramHtml;

        // Target comparison
        const targetBody = document.getElementById('calib-target-results-body');
        let targetHtml = '';
        for (const target of results.targetComparison || []) {
            const diff = target.predicted - target.observed;
            const pctDiff = (diff / target.observed * 100).toFixed(1);
            targetHtml += `
                <tr>
                    <td>${this.escapeHTML(target.name ?? target.id)}</td>
                    <td>${target.observed.toFixed(4)}</td>
                    <td>${target.predicted.toFixed(4)}</td>
                    <td class="${Math.abs(diff) < 0.01 ? 'good-fit' : 'poor-fit'}">${pctDiff}%</td>
                </tr>
            `;
        }
        if (targetBody) targetBody.innerHTML = targetHtml;
    }

    // ============ EVPPI CALCULATION ============

    async calculateEVPPI() {
        if (!this.app.psaResults?.scatter) {
            this.app.showToast('Run PSA first to calculate EVPPI', 'warning');
            return;
        }

        if (!this.evppiCalculator) {
            this.app.showToast('EVPPI calculator not available', 'error');
            return;
        }

        const read = (id, fallback) => {
            const text = document.getElementById(id)?.value ?? fallback;
            return text.trim() === '' ? NaN : Number(text);
        };
        const wtp = read('evppi-wtp', '30000');
        const population = read('evppi-population', '50000');
        const years = read('evppi-years', '10');
        if (!(wtp >= 0) || !(population >= 0) || !(years > 0) || ![wtp, population, years].every(Number.isFinite)) {
            this.app.showToast('Enter a WTP threshold, an annual population and a time horizon for EVPPI', 'error');
            return;
        }

        this.app.showLoading('Calculating EVPPI...');
        // The regressions block the page for some seconds after a large PSA: let the message appear first
        const psaResults = this.app.psaResults;
        await this.nextPaint();

        try {
            if (this.app.psaResults !== psaResults) throw new Error('The PSA changed; calculate EVPPI again.');
            // Get parameter samples from PSA
            const parameterSamples = psaResults.parameterSamples || {};
            if (!Object.keys(parameterSamples).length) {
                throw new Error('The PSA varied no parameter (none has a distribution), so there is no EVPPI to calculate.');
            }

            // Calculate EVPPI for all parameters
            const results = this.evppiCalculator.calculateAll(
                psaResults,
                wtp,
                parameterSamples
            );

            this.displayEVPPIResults({ ...results, population, years });
            this.app.hideLoading();
            this.app.showToast('EVPPI calculated', 'success');

        } catch (e) {
            this.app.hideLoading();
            this.app.showToast(`Error: ${e.message}`, 'error');
        }
    }

    /** Resolves once the browser has drawn the current page (or after 200 ms in a background tab, which is not drawn) */
    nextPaint() {
        return new Promise(resolve => {
            if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(resolve, 0));
            setTimeout(resolve, 200);
        });
    }

    displayEVPPIResults(results) {
        const container = document.getElementById('evppi-results');
        if (!container) return;

        container.style.display = 'block';

        const currency = this.evppiCurrency();
        const evpi = results.totalEVPI ?? results.evpi;

        // Total EVPI
        document.getElementById('evppi-total-evpi').textContent =
            Number.isFinite(evpi) ? `${currency} ${evpi.toFixed(2)}` : '-';
        const head = document.getElementById('evppi-value-head');
        if (head) head.textContent = `EVPPI (${currency}/patient)`;
        const populationHead = document.getElementById('evppi-population-head');
        if (populationHead) populationHead.textContent = `Population EVPPI (${currency} million)`;

        // EVPPI table
        const tbody = document.getElementById('evppi-results-body');
        const hasPopulation = Number.isFinite(results.population) && Number.isFinite(results.years);
        let html = '';

        for (const [index, param] of (results.parameters || []).entries()) {
            const pctOfEvpi = evpi > 0 ? ((param.evppi / evpi) * 100).toFixed(1) : '0.0';
            const label = this.app.project?.parameters?.[param.parameter]?.label;
            html += `
                <tr>
                    <td>${param.rank ?? index + 1}</td>
                    <td>${this.escapeHTML(param.parameter)}${label && label !== param.parameter ? ` (${this.escapeHTML(label)})` : ''}</td>
                    <td>${param.evppi.toFixed(2)}${Number.isFinite(param.se) ? ` (SE ${param.se.toFixed(2)})` : ''}</td>
                    <td>${hasPopulation ? (param.evppi * results.population * results.years / 1e6).toFixed(2) : '-'}</td>
                    <td>${pctOfEvpi}%</td>
                    <td>${this.getResearchPriority(pctOfEvpi)}</td>
                </tr>
            `;
        }
        if (tbody) tbody.innerHTML = html;

        // Render EVPPI chart
        this.renderEVPPIChart(results);
    }

    evppiCurrency() {
        return typeof this.app.currencyCode === 'function' ? this.app.currencyCode() : '£';
    }

    getResearchPriority(pctOfEvpi) {
        const pct = parseFloat(pctOfEvpi);
        if (pct >= 20) return '<span class="priority-high">High</span>';
        if (pct >= 10) return '<span class="priority-medium">Medium</span>';
        return '<span class="priority-low">Low</span>';
    }

    renderEVPPIChart(results) {
        const ctx = document.getElementById('evppi-chart');
        if (!ctx) return;

        if (this.app.charts.evppi) {
            this.app.charts.evppi.destroy();
        }

        const topParams = (results.parameters || []).slice(0, 10);
        const labels = topParams.map(p => p.parameter);
        const data = topParams.map(p => p.evppi);

        this.app.charts.evppi = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: `EVPPI (${this.evppiCurrency()})`,
                    data: data,
                    backgroundColor: '#2563eb'
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { title: { display: true, text: `EVPPI (${this.evppiCurrency()} per patient)` } }
                },
                plugins: {
                    legend: { display: false },
                    title: { display: true, text: 'Top 10 Parameters by EVPPI' }
                }
            }
        });
    }

    // Persistent pairwise/network panels share the documented import contract.
    async runNMA() {
        if (!this.synthesis) return this.showUnavailableMethod('Advanced synthesis');
        return this.synthesis.runNMA();
    }

    getNMADataFromInputs() {
        return this.synthesis ? this.synthesis.networkData() : [];
    }

    async runMetaAnalysis() {
        if (!this.synthesis) return this.showUnavailableMethod('Advanced synthesis');
        return this.synthesis.runMA();
    }

    getMADataFromInputs(options) {
        return this.synthesis ? this.synthesis.pairwiseData(options).map(s => ({ ...s, yi: s.effect, sei: s.se })) : [];
    }

    async runPublicationBias() {
        if (!this.synthesis) return this.showUnavailableMethod('Advanced synthesis');
        return this.synthesis.runBias();
    }

    // ============ HELPER CHART METHODS ============

    renderNetworkGraph(container, network) {
        container.innerHTML = '';
        const width = container.clientWidth || 400;
        const height = 300;

        const svg = d3.select(container)
            .append('svg')
            .attr('width', width)
            .attr('height', height);

        // Simple force-directed graph
        const nodes = network.nodes || [];
        const links = network.edges || [];

        const simulation = d3.forceSimulation(nodes)
            .force('link', d3.forceLink(links).id(d => d.id).distance(80))
            .force('charge', d3.forceManyBody().strength(-200))
            .force('center', d3.forceCenter(width / 2, height / 2));

        const link = svg.selectAll('line')
            .data(links)
            .enter().append('line')
            .attr('stroke', '#999')
            .attr('stroke-width', d => Math.sqrt(d.weight || 1));

        const node = svg.selectAll('circle')
            .data(nodes)
            .enter().append('circle')
            .attr('r', d => Math.sqrt(d.size || 10) * 3)
            .attr('fill', '#2563eb')
            .call(d3.drag()
                .on('start', d => { if (!d.active) simulation.alphaTarget(0.3).restart(); })
                .on('drag', (event, d) => { d.fx = event.x; d.fy = event.y; })
                .on('end', d => { if (!d.active) simulation.alphaTarget(0); }));

        const label = svg.selectAll('text')
            .data(nodes)
            .enter().append('text')
            .text(d => d.id)
            .attr('font-size', '10px')
            .attr('text-anchor', 'middle');

        simulation.on('tick', () => {
            link.attr('x1', d => d.source.x).attr('y1', d => d.source.y)
                .attr('x2', d => d.target.x).attr('y2', d => d.target.y);
            node.attr('cx', d => d.x).attr('cy', d => d.y);
            label.attr('x', d => d.x).attr('y', d => d.y - 12);
        });
    }

    renderForestPlot(container, studies, title) {
        container.innerHTML = '';
        const canvas = document.createElement('canvas');
        container.appendChild(canvas);

        const labels = studies.map(s => s.study || s.comparison || 'Study');
        const effects = studies.map(s => s.effect || s.yi || 0);
        const lowers = studies.map(s => s.ci_lower || (s.effect - 1.96 * s.se) || 0);
        const uppers = studies.map(s => s.ci_upper || (s.effect + 1.96 * s.se) || 0);

        new Chart(canvas, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Effect Size',
                    data: effects,
                    backgroundColor: '#2563eb80',
                    borderColor: '#2563eb',
                    borderWidth: 1
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: { display: true, text: title },
                    legend: { display: false }
                },
                scales: {
                    x: {
                        title: { display: true, text: 'Effect Size' },
                        ticks: { callback: v => v.toFixed(2) }
                    }
                }
            }
        });
    }

    renderFunnelPlot(container, studies, pooledEffect) {
        container.innerHTML = '';
        const canvas = document.createElement('canvas');
        container.appendChild(canvas);

        const data = studies.map(s => ({
            x: s.yi || s.effect || 0,
            y: s.sei || s.se || 0
        }));

        new Chart(canvas, {
            type: 'scatter',
            data: {
                datasets: [{
                    label: 'Studies',
                    data: data,
                    backgroundColor: '#2563eb'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    title: { display: true, text: 'Funnel Plot' }
                },
                scales: {
                    x: { title: { display: true, text: 'Effect Size' } },
                    y: { title: { display: true, text: 'Standard Error' }, reverse: true }
                }
            }
        });
    }

    // ============ ADDITIONAL META-ANALYSIS METHODS ============

    addMVOutcomeRow() {
        const container = document.getElementById('mv-outcomes-container');
        if (!container) return;
        const row = document.createElement('div');
        row.className = 'mv-outcome-row';
        row.style.display = 'flex';
        row.style.gap = '8px';
        row.style.marginBottom = '8px';

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'mv-outcome-name';
        input.style.flex = '1';
        input.style.padding = '8px';
        input.style.border = '1px solid var(--border)';
        input.style.borderRadius = '4px';
        input.value = `Outcome ${container.querySelectorAll('.mv-outcome-name').length + 1}`;

        row.appendChild(input);
        container.appendChild(row);
    }

    normalizeHeader(name) {
        return String(name || '')
            .trim()
            .toLowerCase()
            .replace(/[^\w]+/g, '_')
            .replace(/^_+|_+$/g, '');
    }

    splitCSVLine(line) {
        const cells = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
                if (inQuotes && line[i + 1] === '"') {
                    current += '"';
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch === ',' && !inQuotes) {
                cells.push(current.trim());
                current = '';
            } else {
                current += ch;
            }
        }
        cells.push(current.trim());
        return cells;
    }

    parseCSVTextArea(id) {
        const el = document.getElementById(id);
        if (!el) return [];
        const text = String(el.value || '').trim();
        if (!text) return [];

        if (text.startsWith('[')) {
            try {
                const parsed = JSON.parse(text);
                if (Array.isArray(parsed)) {
                    return parsed.map(row => {
                        const out = {};
                        Object.entries(row || {}).forEach(([k, v]) => {
                            out[this.normalizeHeader(k)] = String(v ?? '').trim();
                        });
                        return out;
                    });
                }
            } catch (_err) {
                // Fall through to CSV parsing.
            }
        }

        const lines = text
            .replace(/\r/g, '\n')
            .split('\n')
            .map(line => line.trim())
            .filter(Boolean);
        if (lines.length < 2) return [];

        const headers = this.splitCSVLine(lines[0]).map(h => this.normalizeHeader(h));
        return lines.slice(1)
            .map(line => {
                const values = this.splitCSVLine(line);
                const row = {};
                headers.forEach((h, idx) => {
                    row[h] = String(values[idx] || '').trim();
                });
                return row;
            })
            .filter(row => Object.values(row).some(v => v !== ''));
    }

    getRowValue(row, keys, fallback = '') {
        for (const key of keys) {
            const normalized = this.normalizeHeader(key);
            if (Object.prototype.hasOwnProperty.call(row, normalized) && row[normalized] !== '') {
                return row[normalized];
            }
        }
        return fallback;
    }

    parseNumber(value, fallback = NaN) {
        if (value === null || value === undefined || String(value).trim() === '') return fallback; // Number('') is 0
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    /**
     * Read a number typed in a text field. A decimal comma (0,5) is read as a point and reported;
     * an empty or unreadable field gives { error } instead of a default value.
     */
    readDecimalField(id, label) {
        const raw = String(document.getElementById(id)?.value ?? '').trim();
        if (raw === '') return { error: `${label} is empty: enter a number.` };
        const text = /^[-+]?\d+,\d+$/.test(raw) ? raw.replace(',', '.') : raw;
        if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text)) return { error: `${label}: "${raw}" is not a number.` };
        return { value: Number(text), raw, decimalComma: text !== raw };
    }

    parseBooleanLike(value, fallback = null) {
        if (value === null || value === undefined) return fallback;
        const s = String(value).trim().toLowerCase();
        if (s === '1' || s === 'true' || s === 'yes' || s === 'y' || s === 'event') return 1;
        if (s === '0' || s === 'false' || s === 'no' || s === 'n' || s === 'censor') return 0;
        const n = Number(s);
        if (Number.isFinite(n)) return n > 0 ? 1 : 0;
        return fallback;
    }

    isMissing(value) {
        return /^(|na|n\/a|nan|null|missing|\.|-)$/i.test(String(value ?? '').trim());
    }

    /**
     * Decide which IPD arm is the control, never from the order of the rows.
     * Two arms only: 0/1, or two labels of which one names a control; otherwise the first by name.
     * @returns {{ isTreated: function(string): number, treated: string, control: string, guessed: boolean }}
     */
    readIPDArms(labels) {
        const key = v => (Number.isFinite(this.parseNumber(v)) ? String(Number(v)) : String(v).trim().toLowerCase().replace(/[\s_-]+/g, ' '));
        const shown = new Map();
        labels.forEach(v => { if (!shown.has(key(v))) shown.set(key(v), String(v).trim()); });
        const arms = [...shown.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
        if (arms.length !== 2) {
            throw new Error(`exactly two treatment arms are needed. Found ${arms.length}: ${[...shown.values()].slice(0, 6).join(', ') || 'none'}.`);
        }
        const exact = /^(control|controls|ctrl|con|placebo|pbo|sham|standard|standard care|standard of care|standard treatment|soc|usual care|care as usual|treatment as usual|tau|comparator|reference|ref|untreated|no treatment|none)$/;
        const loose = /\b(control|controls|placebo|sham|standard of care|standard care|usual care|as usual|comparator|untreated|no treatment)\b/;
        let named = arms.filter(a => exact.test(a));
        if (named.length !== 1) named = arms.filter(a => loose.test(a));
        const zeroOne = arms[0] === '0' && arms[1] === '1';
        const control = named.length === 1 ? named[0] : arms[0];
        const treated = arms.find(a => a !== control);
        return {
            isTreated: v => (key(v) === treated ? 1 : 0),
            treated: shown.get(treated),
            control: shown.get(control),
            guessed: !zeroOne && named.length !== 1
        };
    }

    parseCovariateList(id) {
        const raw = String(document.getElementById(id)?.value || '');
        return raw.split(',').map(v => this.normalizeHeader(v)).filter(Boolean);
    }

    parseComponentLabel(label) {
        const chunks = String(label || '')
            .split(/[+,&|/]/g)
            .map(v => v.trim())
            .filter(Boolean);
        return chunks.length > 0 ? chunks : (label ? [String(label).trim()] : []);
    }

    formatNum(value, digits = 3, fallback = 'N/A') {
        return Number.isFinite(value) ? Number(value).toFixed(digits) : fallback;
    }

    setText(id, value) {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    }

    showPanel(id, visible = true) {
        const el = document.getElementById(id);
        if (el) el.style.display = visible ? 'block' : 'none';
    }

    escapeHTML(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    ensureChartStore() {
        if (!this.app.charts) this.app.charts = {};
    }

    destroyChart(key) {
        this.ensureChartStore();
        if (this.app.charts[key]) {
            this.app.charts[key].destroy();
            delete this.app.charts[key];
        }
    }

    computeUnadjustedFromEffects(data) {
        if (!Array.isArray(data) || data.length === 0) return NaN;
        const weights = data.map(d => 1 / Math.max((d.se || 0) ** 2, 1e-12));
        const sumW = weights.reduce((a, b) => a + b, 0);
        if (sumW <= 0) return NaN;
        return data.reduce((sum, d, i) => sum + weights[i] * d.effect, 0) / sumW;
    }

    renderDoseResponseChart(curve) {
        const ctx = document.getElementById('dr-curve-chart');
        if (!ctx || !Array.isArray(curve) || curve.length === 0) return;
        this.destroyChart('doseResponse');

        this.app.charts.doseResponse = new Chart(ctx, {
            type: 'line',
            data: {
                labels: curve.map(p => p.dose),
                datasets: [
                    {
                        label: 'Estimated Effect',
                        data: curve.map(p => p.effect),
                        borderColor: '#2563eb',
                        backgroundColor: '#2563eb22',
                        fill: false,
                        tension: 0.2
                    },
                    {
                        label: '95% CI Lower',
                        data: curve.map(p => p.ciLower),
                        borderColor: '#94a3b8',
                        borderDash: [4, 4],
                        fill: false,
                        pointRadius: 0,
                        tension: 0.2
                    },
                    {
                        label: '95% CI Upper',
                        data: curve.map(p => p.ciUpper),
                        borderColor: '#94a3b8',
                        borderDash: [4, 4],
                        fill: '-1',
                        backgroundColor: '#94a3b81f',
                        pointRadius: 0,
                        tension: 0.2
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { title: { display: true, text: 'Dose' } },
                    y: { title: { display: true, text: 'Effect' } }
                }
            }
        });
    }

    renderDTASROCChart(studyPoints, summaryPoint = null) {
        const ctx = document.getElementById('dta-sroc-chart');
        if (!ctx || !Array.isArray(studyPoints)) return;
        this.destroyChart('dtaSROC');

        const datasets = [{
            label: 'Studies',
            type: 'scatter',
            data: studyPoints.map(point => ({
                x: Math.max(0, Math.min(1, 1 - point.specificity)),
                y: Math.max(0, Math.min(1, point.sensitivity))
            })),
            backgroundColor: '#2563eb'
        }];

        if (summaryPoint && Number.isFinite(summaryPoint.sensitivity) && Number.isFinite(summaryPoint.specificity)) {
            datasets.push({
                label: 'Summary Point',
                type: 'scatter',
                data: [{ x: 1 - summaryPoint.specificity, y: summaryPoint.sensitivity }],
                backgroundColor: '#dc2626',
                pointRadius: 8
            });
        }

        this.app.charts.dtaSROC = new Chart(ctx, {
            data: { datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { min: 0, max: 1, title: { display: true, text: '1 - Specificity' } },
                    y: { min: 0, max: 1, title: { display: true, text: 'Sensitivity' } }
                }
            }
        });
    }

    renderPBSensitivityChart(labels, values, label) {
        const ctx = document.getElementById('pb-sensitivity-chart');
        if (!ctx || !Array.isArray(labels) || !Array.isArray(values)) return;
        this.destroyChart('pbSensitivity');

        this.app.charts.pbSensitivity = new Chart(ctx, {
            type: 'line',
            data: {
                labels,
                datasets: [{
                    label,
                    data: values,
                    borderColor: '#2563eb',
                    backgroundColor: '#2563eb22',
                    fill: false,
                    tension: 0.2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false
            }
        });
    }

    renderMRScatterChart(data, slope, intercept = 0) {
        const ctx = document.getElementById('mr-scatter-chart');
        if (!ctx || !Array.isArray(data) || data.length === 0) return;
        this.destroyChart('mrScatter');

        const xValues = data.map(point => point.betaExposure);
        const minX = Math.min(...xValues);
        const maxX = Math.max(...xValues);

        this.app.charts.mrScatter = new Chart(ctx, {
            data: {
                datasets: [
                    {
                        type: 'scatter',
                        label: 'Instruments',
                        data: data.map(point => ({ x: point.betaExposure, y: point.betaOutcome })),
                        backgroundColor: '#2563eb'
                    },
                    {
                        type: 'line',
                        label: 'MR Fit',
                        data: [
                            { x: minX, y: intercept + slope * minX },
                            { x: maxX, y: intercept + slope * maxX }
                        ],
                        borderColor: '#dc2626',
                        pointRadius: 0,
                        fill: false
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { title: { display: true, text: 'SNP-Exposure Effect' } },
                    y: { title: { display: true, text: 'SNP-Outcome Effect' } }
                }
            }
        });
    }

    renderSurvivalMetaChart(curves) {
        const ctx = document.getElementById('survival-curves-chart');
        if (!ctx || !Array.isArray(curves) || curves.length === 0) return;
        this.destroyChart('survivalMA');

        const palette = ['#2563eb', '#16a34a', '#dc2626', '#ea580c', '#7c3aed', '#0f766e'];
        const datasets = curves.map((curve, idx) => ({
            label: curve.label,
            data: curve.points.map(point => ({ x: point.time, y: point.survival })),
            borderColor: palette[idx % palette.length],
            tension: 0.15,
            fill: false
        }));

        this.app.charts.survivalMA = new Chart(ctx, {
            type: 'line',
            data: { datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { type: 'linear', title: { display: true, text: 'Time' } },
                    y: { min: 0, max: 1, title: { display: true, text: 'Survival Probability' } }
                }
            }
        });
    }

    renderFederatedWeightsChart(contributions) {
        const ctx = document.getElementById('federated-weights-chart');
        if (!ctx || !Array.isArray(contributions) || contributions.length === 0) return;
        this.destroyChart('federatedWeights');

        this.app.charts.federatedWeights = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: contributions.map(c => c.siteId),
                datasets: [{
                    label: 'Meta-analytic weight',
                    data: contributions.map(c => c.weight),
                    backgroundColor: '#2563eb80',
                    borderColor: '#2563eb',
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: { min: 0, title: { display: true, text: 'Weight' } }
                }
            }
        });
    }

    async runThreeLevelMA() {
        const engine = typeof AdvancedMetaAnalysis !== 'undefined'
            ? new AdvancedMetaAnalysis({
                method: document.getElementById('3level-method')?.value || 'REML',
                alpha: 1 - (parseFloat(document.getElementById('3level-ci')?.value || '0.95'))
            })
            : this.advancedMetaEngine;
        if (!engine) {
            this.app.showToast('Three-level meta-analysis engine not available', 'error');
            return;
        }

        try {
            this.showPanel('3level-results', false);
            const maData = this.getMADataFromInputs({ allowRepeats: true });
            if (!maData || maData.length < 3) {
                this.app.showToast('Enter at least 3 studies in Pairwise MA data before running Three-Level MA', 'warning');
                return;
            }
            if (new Set(maData.map(s => s.study)).size === maData.length) {
                throw new Error('every study has only one row. Give a study more than one row (same study name), or use Pairwise MA.');
            }
            const level = Number(document.getElementById('3level-ci')?.value) || 0.95;

            const studyVar = this.normalizeHeader(document.getElementById('3level-study-var')?.value || 'study');
            const data = maData.map((s, idx) => ({
                [studyVar]: s.study,
                effect_id: `${s.study}_${idx + 1}`,
                yi: s.yi,
                vi: Math.pow(s.sei, 2)
            }));

            const results = engine.threeLevel(data, {
                studyVar,
                effectVar: 'effect_id',
                yiVar: 'yi',
                viVar: 'vi',
                method: document.getElementById('3level-method')?.value || 'REML',
                alpha: 1 - level
            });

            this.showPanel('3level-results', true);
            this.setText('3level-pooled', this.formatNum(results.mu));
            this.setText('3level-ci-display', `${Math.round(level * 100)}% CI ${this.formatNum(results.ci[0])} to ${this.formatNum(results.ci[1])}`);
            this.setText('3level-tau2-between', this.formatNum(results.tau2Between, 4));
            this.setText('3level-tau2-within', this.formatNum(results.tau2Within, 4));
            this.setText('3level-i2-l2', `${this.formatNum(results.I2Level2, 1)}%`);
            this.setText('3level-i2-l3', `${this.formatNum(results.I2Level3, 1)}%`);
            this.setText('3level-interpretation', results.interpretation || 'No interpretation available.');

            this.app.showToast(
                `Three-Level MA: effect ${results.mu.toFixed(3)} (${results.ci[0].toFixed(3)} to ${results.ci[1].toFixed(3)})`,
                'success'
            );
        } catch (e) {
            this.app.showToast(`Three-Level MA failed: ${e.message}`, 'error');
        }
    }

    async runMultivariateMA() {
        const engine = this.advancedMetaEngine || (typeof AdvancedMetaAnalysis !== 'undefined' ? new AdvancedMetaAnalysis() : null);
        if (!engine) {
            this.app.showToast('Multivariate meta-analysis engine not available', 'error');
            return;
        }

        try {
            const outcomes = Array.from(document.querySelectorAll('.mv-outcome-name'))
                .map(input => String(input.value || '').trim())
                .filter(Boolean);
            if (outcomes.length < 1) {
                this.app.showToast('Add at least one outcome name', 'warning');
                return;
            }

            this.showPanel('mv-results', false);
            throw new Error('the data table holds one outcome only. Run Pairwise MA for each outcome instead. No result is shown.');
        } catch (e) {
            this.app.showToast(`Multivariate MA failed: ${e.message}`, 'error');
        }
    }

    async runDoseResponseMA() {
        const engine = this.advancedMetaEngine || (typeof AdvancedMetaAnalysis !== 'undefined' ? new AdvancedMetaAnalysis() : null);
        if (!engine) {
            this.app.showToast('Dose-response engine not available', 'error');
            return;
        }

        try {
            this.showPanel('dr-results', false);
            throw new Error('the Pairwise MA data table has no doses. Doses are never guessed from study names or row order. No result is shown.');
        } catch (e) {
            this.app.showToast(`Dose-response MA failed: ${e.message}`, 'error');
        }
    }

    async runComponentNMA() {
        const engine = this.advancedMetaEngine || (typeof AdvancedMetaAnalysis !== 'undefined' ? new AdvancedMetaAnalysis() : null);
        if (!engine) {
            this.app.showToast('Component NMA engine not available', 'error');
            return;
        }

        try {
            const nmaData = this.getNMADataFromInputs();
            if (!nmaData || nmaData.length < 2) {
                this.app.showToast('Enter NMA study-arm rows first', 'warning');
                return;
            }

            this.showPanel('cnma-results', false);
            this.showPanel('cnma-prediction', false);

            const byStudy = {};
            nmaData.forEach(row => {
                const key = row.study || 'Study';
                if (!byStudy[key]) byStudy[key] = [];
                byStudy[key].push(row);
            });

            // Offer every component label as the inactive arm (placebo / no treatment), keeping the choice made
            const refSelect = document.getElementById('cnma-reference');
            const labels = [...new Set(nmaData.flatMap(row => this.parseComponentLabel(row.treatment)))].sort();
            let inactive = [];
            if (refSelect) {
                const chosen = refSelect.value;
                refSelect.innerHTML = '';
                const none = document.createElement('option');
                none.value = 'none';
                none.textContent = 'None (every label is a component)';
                refSelect.appendChild(none);
                labels.forEach(label => {
                    const option = document.createElement('option');
                    option.value = label;
                    option.textContent = label;
                    refSelect.appendChild(option);
                });
                refSelect.value = labels.includes(chosen) ? chosen : 'none';
                if (refSelect.value !== 'none') inactive = [refSelect.value];
            }

            // The contrasts of a study with three or more arms are correlated; this model treats every
            // contrast as independent, so such studies are refused rather than analysed wrongly.
            const multiArm = Object.keys(byStudy).filter(key => byStudy[key].length > 2);
            if (multiArm.length > 0) {
                throw new Error(`studies with more than two arms are not supported here (${multiArm.slice(0, 5).join(', ')}). No result is shown.`);
            }

            let cnmaData = [];
            Object.values(byStudy).forEach(arms => {
                if (arms.length < 2) return;
                const base = arms[0];
                const comp = arms[1];
                cnmaData.push({
                    yi: comp.effect - base.effect,
                    vi: Math.pow(comp.se, 2) + Math.pow(base.se, 2),
                    treat1Components: this.parseComponentLabel(base.treatment),
                    treat2Components: this.parseComponentLabel(comp.treatment)
                });
            });

            // Arms are never compared across studies: a study contributes only if it has two arms.
            if (cnmaData.length === 0) {
                this.app.showToast('Need at least one study with two treatment arms for Component NMA', 'warning');
                return;
            }

            const model = document.getElementById('cnma-model')?.value || 'additive';
            const results = engine.componentNMA(cnmaData, { model, inactive });
            this.cnmaLatest = results;
            this.showPanel('cnma-results', true);

            const effectsBody = document.getElementById('cnma-effects-body');
            if (effectsBody) {
                const totalContribution = Math.max(
                    1e-12,
                    (results.componentEffects || []).reduce((sum, effect) => sum + Math.abs(effect.estimate), 0)
                );
                effectsBody.innerHTML = (results.componentEffects || []).map(effect => `
                    <tr>
                        <td>${this.escapeHTML(effect.component)}</td>
                        <td>${this.formatNum(effect.estimate)}</td>
                        <td>${this.formatNum(effect.ci[0])} to ${this.formatNum(effect.ci[1])}</td>
                        <td>${this.formatNum(effect.pValue, 4)}</td>
                        <td>${this.formatNum(100 * Math.abs(effect.estimate) / totalContribution, 1)}%</td>
                    </tr>
                `).join('');
            }

            const compSelect = document.getElementById('cnma-components-select');
            if (compSelect) {
                compSelect.innerHTML = '';
                (results.components || []).forEach(component => {
                    const label = document.createElement('label');
                    label.style.display = 'inline-flex';
                    label.style.alignItems = 'center';
                    label.style.gap = '6px';
                    const input = document.createElement('input');
                    input.type = 'checkbox';
                    input.value = component;
                    label.appendChild(input);
                    label.appendChild(document.createTextNode(` ${component}`));
                    compSelect.appendChild(label);
                });
            }

            const predictBtn = document.getElementById('btn-predict-cnma');
            if (predictBtn) {
                predictBtn.onclick = () => {
                    const selected = Array.from(document.querySelectorAll('#cnma-components-select input:checked'))
                        .map(el => el.value);
                    const pred = results.predictCombination(selected);
                    this.showPanel('cnma-prediction', true);
                    this.setText('cnma-pred-effect', this.formatNum(pred.effect));
                    this.setText('cnma-pred-ci', `(${this.formatNum(pred.ci[0])} to ${this.formatNum(pred.ci[1])})`);
                };
            }

            this.app.showToast('Component NMA completed', 'success');
        } catch (e) {
            this.app.showToast(`Component NMA failed: ${e.message}`, 'error');
        }
    }

    async runIPDMetaAnalysis() {
        const engine = this.ipdEngine || (typeof IPDMetaAnalysis !== 'undefined' ? new IPDMetaAnalysis() : null);
        if (!engine) {
            this.app.showToast('IPD meta-analysis engine not available', 'error');
            return;
        }

        try {
            this.setText('ipd-results', 'No result yet.');
            const rows = this.parseCSVTextArea('ipd-data-input');
            if (rows.length < 4) {
                this.app.showToast('Enter at least 4 IPD rows', 'warning');
                return;
            }

            const method = document.getElementById('ipd-method')?.value || 'one-stage';
            const outcomeType = document.getElementById('ipd-outcome')?.value || 'continuous';
            const randomSlopes = (document.getElementById('ipd-random-slopes')?.value || 'no') === 'yes';
            const covariates = [...new Set(this.parseCovariateList('ipd-covariates'))];

            if (method === 'ipd-nma') {
                throw new Error('IPD network meta-analysis is not available here. No result is shown.');
            }
            if (outcomeType === 'survival') {
                throw new Error('Time-to-event IPD is not available here. No result is shown.');
            }
            if (method === 'two-stage' && covariates.length > 0) {
                throw new Error('the two-stage method cannot adjust for covariates. Use the one-stage method, or clear the covariates.');
            }
            const columns = {
                study: ['study', 'trial', 'study_id'],
                treatment: ['treatment', 'arm', 'group'],
                outcome: outcomeType === 'binary' ? ['outcome', 'y', 'response'] : ['outcome', 'y', 'value']
            };
            covariates.forEach(cov => { columns[`cov:${cov}`] = [cov]; });
            Object.entries(columns).forEach(([name, keys]) => {
                if (!rows.some(r => keys.some(k => k in r))) {
                    throw new Error(`there is no column called "${name.replace('cov:', '')}".`);
                }
            });

            // Complete cases only, as R lm: a row with any value missing is left out and counted.
            const complete = [];
            rows.forEach(row => {
                const cell = name => {
                    const v = this.getRowValue(row, columns[name], '');
                    return this.isMissing(v) ? '' : v;
                };
                const cells = Object.fromEntries(Object.keys(columns).map(name => [name, cell(name)]));
                if (Object.values(cells).some(v => v === '')) return;
                const n = this.parseNumber(cells.outcome, NaN);
                if (outcomeType === 'binary') {
                    // A number other than 0 or 1 is not a yes/no outcome.
                    cells.outcome = Number.isFinite(n) && n !== 0 && n !== 1 ? null : this.parseBooleanLike(cells.outcome, null);
                } else {
                    cells.outcome = n;
                }
                if (Number.isFinite(cells.outcome)) complete.push(cells);
            });
            const leftOut = rows.length - complete.length;
            if (complete.length < 4) {
                throw new Error(`fewer than 4 complete rows. ${leftOut} left out because a value is missing or not valid.`);
            }

            const arms = this.readIPDArms(complete.map(c => c.treatment));
            const ipdData = complete.map(c => ({ study: c.study, treatment: arms.isTreated(c.treatment), outcome: c.outcome }));
            // Numbers stay numbers; text becomes one 0/1 column per category after the first by name (R factor).
            const terms = [];
            covariates.forEach(cov => {
                const raw = complete.map(c => c[`cov:${cov}`]);
                if (raw.every(v => Number.isFinite(this.parseNumber(v, NaN)))) {
                    terms.push(`cov:${cov}`);
                    raw.forEach((v, i) => { ipdData[i][`cov:${cov}`] = Number(v); });
                } else {
                    [...new Set(raw)].sort().slice(1).forEach(level => {
                        terms.push(`cov:${cov}=${level}`);
                        raw.forEach((v, i) => { ipdData[i][`cov:${cov}=${level}`] = v === level ? 1 : 0; });
                    });
                }
            });

            const options = {
                outcome: outcomeType,
                treatmentVar: 'treatment',
                outcomeVar: 'outcome',
                studyVar: 'study',
                covariates: terms,
                randomSlopes
            };
            const results = method === 'two-stage' ? engine.twoStage(ipdData, options) : engine.oneStage(ipdData, options);
            const notes = [];
            if (arms.guessed) notes.push(`No arm is named as a control, so ${arms.control} (first by name) is the reference.`);
            if (covariates.length > 0) notes.push(`Adjusted for ${covariates.join(', ')}.`);
            if (leftOut > 0) notes.push(`${leftOut} row${leftOut === 1 ? '' : 's'} left out: a value is missing or not valid.`);

            const container = document.getElementById('ipd-results');
            if (container) {
                if (results.treatmentEffect) {
                    container.innerHTML = `
                        <div class="result-highlight">
                            <label>${this.escapeHTML(arms.treated)} vs ${this.escapeHTML(arms.control)}: ${outcomeType === 'binary' ? 'log odds ratio' : 'mean difference'} (${this.escapeHTML(method)})</label>
                            <div class="value">${this.formatNum(results.treatmentEffect.estimate)}</div>
                            <div class="unit">${this.formatNum(results.treatmentEffect.ci95?.[0])} to ${this.formatNum(results.treatmentEffect.ci95?.[1])}</div>
                        </div>
                        <p style="margin-top: 12px;">Patients: ${this.escapeHTML(results.nPatients)} | Studies: ${this.escapeHTML(results.nStudies)}</p>
                        ${notes.map(n => `<p style="margin-top: 8px;">${this.escapeHTML(n)}</p>`).join('')}
                    `;
                } else {
                    container.textContent = 'IPD analysis completed.';
                }
            }

            this.app.showToast(`IPD ${method} analysis completed`, 'success');
        } catch (e) {
            this.setText('ipd-results', e.message);
            this.app.showToast(`IPD analysis failed: ${e.message}`, 'error');
        }
    }

    async runDTAMetaAnalysis() {
        const engine = this.dtaEngine || (typeof DTAMetaAnalysis !== 'undefined' ? new DTAMetaAnalysis() : null);
        if (!engine) {
            this.app.showToast('DTA meta-analysis engine not available', 'error');
            return;
        }

        try {
            ['dta-sensitivity', 'dta-specificity', 'dta-auc'].forEach(id => this.setText(id, '-'));
            ['dta-sensitivity-ci', 'dta-specificity-ci'].forEach(id => this.setText(id, ''));
            this.setText('dta-by-test', '');
            this.destroyChart('dtaSROC');
            const rows = this.parseCSVTextArea('dta-data-input');
            const read = rows.map((row, idx) => ({
                id: this.getRowValue(row, ['study', 'id'], `Study${idx + 1}`),
                test: this.getRowValue(row, ['test', 'index_test', 'method'], 'IndexTest'),
                tp: this.parseNumber(this.getRowValue(row, ['tp', 'true_positive'], ''), NaN),
                fp: this.parseNumber(this.getRowValue(row, ['fp', 'false_positive'], ''), NaN),
                fn: this.parseNumber(this.getRowValue(row, ['fn', 'false_negative'], ''), NaN),
                tn: this.parseNumber(this.getRowValue(row, ['tn', 'true_negative'], ''), NaN)
            }));
            // a 2x2 table holds counts: whole numbers of 0 or more, with at least one patient in each group
            const usable = item => [item.tp, item.fp, item.fn, item.tn].every(v => Number.isInteger(v) && v >= 0) &&
                item.tp + item.fn > 0 && item.fp + item.tn > 0;
            const allTests = read.filter(usable);
            const notes = [];
            const leftOut = read.filter(item => !usable(item));
            if (leftOut.length) {
                notes.push(`Left out (TP, FP, FN and TN must be whole numbers of 0 or more, with diseased and non-diseased patients): ${leftOut.map(item => `${item.id}, ${item.test}`).join('; ')}.`);
            }
            this.setText('dta-by-test', notes.join(' '));

            if (allTests.length < 2) {
                this.app.showToast('Enter at least two DTA studies with TP/FP/FN/TN', 'warning');
                return;
            }

            const model = document.getElementById('dta-model')?.value || 'bivariate';
            const referenceTest = String(document.getElementById('dta-reference')?.value || '').trim();
            const tests = [...new Set(allTests.map(item => item.test))];
            const studiesOf = test => allTests.filter(item => item.test === test);
            if (model === 'network-dta' && referenceTest && !tests.includes(referenceTest)) {
                this.app.showToast(`Reference test "${referenceTest}" is not in the data (tests: ${tests.join(', ')})`, 'warning');
                return;
            }
            // Bivariate and HSROC pool the studies of ONE test. Results of different tests are never pooled together.
            const shownTest = tests.reduce((best, test) => studiesOf(test).length > studiesOf(best).length ? test : best, tests[0]);
            const data = model === 'network-dta' ? allTests : studiesOf(shownTest);
            if (data.length < 2) {
                this.app.showToast('Enter at least two DTA studies of the same test with TP/FP/FN/TN', 'warning');
                return;
            }
            let results;
            if (model === 'hsroc') {
                results = engine.hsroc(data);
            } else if (model === 'network-dta') {
                results = engine.networkDTA(data, { referenceTest: referenceTest || null });
            } else {
                results = engine.bivariate(data);
            }
            // every test in the table counts, not only the one on the cards
            const smallTest = tests.some(test => studiesOf(test).length < 4);
            this.showMethodNote('dta-method-note', model !== 'hsroc' && smallTest ? 'dta:bivariate-small' : null);
            if (tests.length > 1 || model === 'network-dta') {
                const reference = referenceTest || tests[0];
                const summaries = tests.map(test => {
                    const own = studiesOf(test);
                    const fit = model === 'hsroc' ? engine.hsroc(own) : engine.bivariate(own);
                    return {
                        test,
                        k: own.length,
                        se: model === 'hsroc' ? fit.summaryPoint?.sensitivity : fit.pooledEstimates?.sensitivity?.estimate,
                        sp: model === 'hsroc' ? fit.summaryPoint?.specificity : fit.pooledEstimates?.specificity?.estimate,
                        auc: model === 'hsroc' ? fit.srocCurve?.auc : fit.sroc?.auc
                    };
                });
                const cardTest = model === 'network-dta' ? results.rankings?.[0]?.test : shownTest;
                this.renderDTAByTest(summaries, cardTest, model === 'network-dta' ? reference : null, notes);
            }

            if (model === 'network-dta') {
                const top = (results.rankings || [])[0];
                this.setText('dta-sensitivity', this.formatNum(top?.sensitivity, 3));
                this.setText('dta-specificity', this.formatNum(top?.specificity, 3));
                this.setText('dta-auc', this.formatNum(top?.auc, 3));
                const summaryPoints = (results.rankings || []).map(r => ({
                    sensitivity: r.sensitivity,
                    specificity: r.specificity
                }));
                this.renderDTASROCChart(summaryPoints, top ? {
                    sensitivity: top.sensitivity,
                    specificity: top.specificity
                } : null);
            } else if (model === 'hsroc') {
                this.setText('dta-sensitivity', this.formatNum(results.summaryPoint?.sensitivity, 3));
                this.setText('dta-specificity', this.formatNum(results.summaryPoint?.specificity, 3));
                this.setText('dta-auc', this.formatNum(results.srocCurve?.auc, 3));
                this.renderDTASROCChart(
                    data.map(study => ({
                        sensitivity: study.tp / Math.max(study.tp + study.fn, 1),
                        specificity: study.tn / Math.max(study.tn + study.fp, 1)
                    })),
                    results.summaryPoint
                );
            } else {
                this.setText('dta-sensitivity', this.formatNum(results.pooledEstimates?.sensitivity?.estimate, 3));
                this.setText('dta-specificity', this.formatNum(results.pooledEstimates?.specificity?.estimate, 3));
                this.setText('dta-auc', this.formatNum(results.sroc?.auc, 3));
                for (const part of ['sensitivity', 'specificity']) {
                    const ci = results.pooledEstimates?.[part]?.ci95;
                    if (ci && ci.every(Number.isFinite)) this.setText(`dta-${part}-ci`, `95% CI ${ci[0].toFixed(3)} to ${ci[1].toFixed(3)}`);
                }
                this.renderDTASROCChart(results.studyData || [], {
                    sensitivity: results.pooledEstimates?.sensitivity?.estimate,
                    specificity: results.pooledEstimates?.specificity?.estimate
                });
            }

            this.app.showToast(`DTA ${model} analysis completed`, 'success');
        } catch (e) {
            this.app.showToast(`DTA analysis failed: ${e.message}`, 'error');
        }
    }

    /** One line per index test; the cards above show one of them, named here. */
    renderDTAByTest(summaries, cardTest, reference, notes) {
        const box = document.getElementById('dta-by-test');
        if (!box) return;
        const ref = summaries.find(row => row.test === reference);
        const cell = value => `<td style="padding: 4px 8px; text-align: right;">${value}</td>`;
        const head = ['Studies', 'Sensitivity', 'Specificity', 'AUC', ...(ref ? ['Sensitivity minus reference', 'Specificity minus reference'] : [])];
        box.innerHTML = `
            <p>The figures above are for <strong>${this.escapeHTML(cardTest)}</strong>${ref ? ' (highest AUC)' : ''}. Each test is pooled on its own.</p>
            <table style="border-collapse: collapse; margin: 8px 0;">
                <caption style="text-align: left; font-weight: 600; padding-bottom: 4px;">Pooled accuracy by test${ref ? `, reference ${this.escapeHTML(reference)}` : ''}</caption>
                <thead><tr><th scope="col" style="padding: 4px 8px; text-align: left;">Test</th>${head.map(h => `<th scope="col" style="padding: 4px 8px; text-align: right;">${h}</th>`).join('')}</tr></thead>
                <tbody>${summaries.map(row => `<tr><td style="padding: 4px 8px;">${this.escapeHTML(row.test)}</td>${cell(row.k)}${cell(this.formatNum(row.se, 3))}${cell(this.formatNum(row.sp, 3))}${cell(this.formatNum(row.auc, 3))}${ref ? cell(this.formatNum(row.se - ref.se, 3)) + cell(this.formatNum(row.sp - ref.sp, 3)) : ''}</tr>`).join('')}</tbody>
            </table>
            ${ref ? '<p>No interval is given for the differences: tests compared within the same studies are correlated, and this model does not use that.</p>' : ''}
            ${notes.map(note => `<p>${this.escapeHTML(note)}</p>`).join('')}`;
    }

    async runAdvancedPubBias() {
        const engine = this.advancedPbEngine || (typeof AdvancedPublicationBias !== 'undefined' ? new AdvancedPublicationBias() : null);
        if (!engine) {
            this.app.showToast('Advanced publication-bias engine not available', 'error');
            return;
        }

        try {
            const maData = this.getMADataFromInputs();
            if (!maData || maData.length < 3) {
                this.app.showToast('Enter at least 3 Pairwise MA studies before running advanced publication-bias methods', 'warning');
                return;
            }

            const data = maData.map(study => ({ effect: study.yi, se: study.sei }));
            const method = document.getElementById('pb-method')?.value || 'copas';
            this.showMethodNote('pb-method-note', `pb:${method}`);
            let results;
            let unadjusted = this.computeUnadjustedFromEffects(data);
            let unadjustedLabel = 'Unadjusted Estimate';
            let adjusted = NaN;
            let chartLabels = [];
            let chartValues = [];
            let chartLabel = 'Sensitivity';
            let chartTitle = 'Sensitivity chart';
            let details = '';
            let refusal = null;

            if (method === 'robma') {
                results = engine.robma(data);
                adjusted = results.modelAveragedEstimate?.effect;
                chartLabels = (results.modelWeights || []).map(weight => weight.model);
                chartValues = (results.modelWeights || []).map(weight => weight.weight);
                chartLabel = 'Posterior Model Weight';
                details = `
                    <p><strong>Model weight for an effect (approximate):</strong> ${this.formatNum(results.posteriorProbabilities?.H1, 3)}</p>
                    <p><strong>Model weight for publication bias (approximate):</strong> ${this.formatNum(results.posteriorProbabilities?.publicationBias, 3)}</p>
                    <p><strong>Weight ratio, effect vs none:</strong> ${this.formatNum(results.bayesFactor?.effect, 3)}</p>
                `;
            } else if (method === 'andrews-kasy') {
                // every token must be a number: a mistyped cutoff is refused, not dropped
                const tokens = String(document.getElementById('pb-cutoffs')?.value ?? '').split(',').map(v => v.trim()).filter(v => v !== '');
                const cutoffs = tokens.map(v => (/^[+]?(\d+\.?\d*|\.\d+)$/.test(v) ? Number(v) : NaN));
                const symmetric = (document.getElementById('pb-ak-shape')?.value || 'symmetric') !== 'asymmetric';
                results = cutoffs.some(v => !Number.isFinite(v))
                    ? { refused: true, message: 'Every p-value cutoff must be a number between 0 and 1, separated by commas (for example 0.05, 0.10).' }
                    : engine.andrewsKasy(data, { cutoffs, symmetric });
                if (results.refused) {
                    refusal = results.message;
                } else {
                    adjusted = results.adjustedEstimate;
                    unadjusted = results.unadjustedEstimate.effect;
                    unadjustedLabel = 'Unadjusted Estimate (random effects, ML)';
                    const cells = results.relativePublicationProbabilities || [];
                    chartLabels = cells.map(cell => cell.label);
                    chartValues = cells.map(cell => cell.relativeWeight);
                    chartLabel = 'Relative publication probability';
                    chartTitle = 'Relative publication probability by z-statistic cell';
                    const pct = Math.round(results.level * 100);
                    const rows = cells.map(cell => `
                        <tr>
                            <td style="padding: 4px 8px;">${this.escapeHTML(cell.label)}</td>
                            <td style="padding: 4px 8px; text-align: right;">${cell.studies}</td>
                            <td style="padding: 4px 8px; text-align: right;">${cell.reference ? '1 (reference)' : this.formatNum(cell.relativeWeight, 3)}</td>
                            <td style="padding: 4px 8px; text-align: right;">${cell.reference ? '' : (cell.boundary ? 'none (no study in this cell)' : this.formatNum(cell.se, 3))}</td>
                        </tr>`).join('');
                    const notes = [];
                    if (results.boundary.includes('tau')) notes.push('The between-study standard deviation is estimated at 0 (its lower limit), so it has no standard error; the other standard errors are computed with it held at 0.');
                    if (cells.some(cell => cell.boundary)) notes.push('A cell that holds no study has an estimated relative publication probability of 0 (its lower limit) and no standard error.');
                    if (results.otherMaxima > 0) notes.push('The likelihood has more than one local maximum for these data; the highest one found from six starting points is shown. Treat the estimate with caution.');
                    if (results.unboundedDirection) notes.push('For these data the likelihood also keeps rising as the mean moves far away from every study (a cell holds no study, so selection cannot be told from a shifted, widely spread distribution of effects). The estimate shown is the maximum near the data; treat it with caution.');
                    if (!results.converged) notes.push('The optimiser did not meet its convergence test; the estimate may be inaccurate.');
                    details = `
                        <p><strong>Adjusted mean effect:</strong> ${this.formatNum(results.adjustedEstimate, 4)} (robust SE ${this.formatNum(results.adjustedSE, 4)}; ${pct}% CI ${this.formatNum(results.adjustedCI[0], 4)} to ${this.formatNum(results.adjustedCI[1], 4)})</p>
                        <p><strong>Between-study SD (tau):</strong> ${this.formatNum(results.tau, 4)}${Number.isFinite(results.tauSE) ? ` (robust SE ${this.formatNum(results.tauSE, 4)})` : ''}</p>
                        <table style="border-collapse: collapse; margin: 8px 0;">
                            <caption style="text-align: left; font-weight: 600; padding-bottom: 4px;">Relative publication probability by cell</caption>
                            <thead><tr>
                                <th scope="col" style="padding: 4px 8px; text-align: left;">Cell</th>
                                <th scope="col" style="padding: 4px 8px; text-align: right;">Studies</th>
                                <th scope="col" style="padding: 4px 8px; text-align: right;">Relative publication probability</th>
                                <th scope="col" style="padding: 4px 8px; text-align: right;">Robust SE</th>
                            </tr></thead>
                            <tbody>${rows}</tbody>
                        </table>
                        <p><strong>Likelihood-ratio test of no selection:</strong> chi-square ${this.formatNum(results.selectionTest.statistic, 3)} on ${results.selectionTest.df} df, p = ${this.formatNum(results.selectionTest.p, 4)}</p>
                        <p><strong>Unadjusted (no selection, ML):</strong> mean ${this.formatNum(results.unadjustedEstimate.effect, 4)}, tau ${this.formatNum(results.unadjustedEstimate.tau, 4)}</p>
                        ${notes.map(note => `<p>${this.escapeHTML(note)}</p>`).join('')}
                    `;
                }
            } else if (method === 'mathur-vanderweele') {
                const direction = document.getElementById('pb-mv-direction')?.value || 'auto';
                // a field that cannot be read stops the analysis; it is never replaced by a default
                const eta = this.readDecimalField('pb-mv-eta', 'The selection ratio');
                const qField = this.readDecimalField('pb-mv-q', 'The value to shift the estimate to (q)');
                const unread = eta.error || qField.error;
                if (unread) {
                    this.clearPubBiasResults(unread);
                    this.app.showToast(unread, 'warning');
                    return;
                }
                const mvOptions = {
                    selectionRatio: eta.value,
                    modelType: document.getElementById('pb-mv-model')?.value || 'robust',
                    favorPositive: direction === 'auto' ? null : direction === 'positive',
                    q: qField.value
                };
                if (!(mvOptions.selectionRatio >= 1)) {
                    this.clearPubBiasResults('The selection ratio must be 1 or above');
                    this.app.showToast('The selection ratio must be 1 or above', 'warning');
                    return;
                }
                results = engine.mathurVanderWeele(data, mvOptions);
                const pbRes = results.publicationBias || {};
                unadjusted = pbRes.uncorrected ? pbRes.uncorrected.estimate : results.standardEstimate?.effect;
                adjusted = pbRes.corrected ? pbRes.corrected.estimate : NaN;
                chartLabels = (pbRes.curve || []).map(point => this.formatNum(point.selectionRatio, 1));
                chartValues = (pbRes.curve || []).map(point => point.estimate);
                chartLabel = 'Corrected estimate by selection ratio';
                details = this.mathurVanderWeeleDetails(results, mvOptions);
            } else {
                results = engine.copasModel(data);
                if (results.refused) {
                    refusal = results.message;
                } else {
                    adjusted = results.adjustedEstimate.effect;
                    unadjusted = results.unadjustedEstimate.effect;
                    unadjustedLabel = 'Unadjusted Estimate (random effects, REML)';
                    const line = results.sensitivityAnalysis || [];
                    chartLabels = line.map(item => this.formatNum(item.publicationProbability, 2));
                    chartValues = line.map(item => item.mu);
                    chartLabel = 'Estimate along the orthogonal line';
                    chartTitle = 'Copas estimate by probability of publishing the least precise study';
                    const pct = Math.round(results.level * 100);
                    const adj = results.adjustedEstimate;
                    const rows = line.map((item, idx) => `
                        <tr${adj.available && idx + 1 === adj.pointOnLine ? ' style="font-weight: 600;"' : ''}>
                            <td style="padding: 4px 8px; text-align: right;">${this.formatNum(item.publicationProbability, 3)}</td>
                            <td style="padding: 4px 8px; text-align: right;">${this.formatNum(item.mu, 4)}</td>
                            <td style="padding: 4px 8px; text-align: right;">${this.formatNum(item.ci[0], 4)} to ${this.formatNum(item.ci[1], 4)}</td>
                            <td style="padding: 4px 8px; text-align: right;">${this.formatNum(item.pValueResidualSelectionBias, 4)}</td>
                            <td style="padding: 4px 8px; text-align: right;">${this.formatNum(item.nUnpublished, 1)}</td>
                        </tr>`).join('');
                    const failures = results.optimiserFailures || {};
                    const failed = (failures.contour || 0) + (failures.slope || 0) + (failures.rsb || 0);
                    details = `
                        ${adj.available ? `<p><strong>Adjusted estimate:</strong> ${this.formatNum(adj.effect, 4)} (SE ${this.formatNum(adj.se, 4)}; ${pct}% CI ${this.formatNum(adj.ci[0], 4)} to ${this.formatNum(adj.ci[1], 4)}), tau ${this.formatNum(adj.tau, 4)}, about ${this.formatNum(adj.nUnpublished, 1)} unpublished studies, residual selection bias p = ${this.formatNum(adj.pValueResidualSelectionBias, 4)}</p>` : ''}
                        ${results.tau0StartWouldChange ? `<p><strong>Note: a better fit exists.</strong> At ${results.tau0StartWouldChange.points} point(s) of the line the residual-selection-bias fit has a higher likelihood at &tau; = 0 than the fit used here. Using it would select a different point and give ${Number.isFinite(results.tau0StartWouldChange.estimate) ? `an adjusted estimate of ${this.formatNum(results.tau0StartWouldChange.estimate)} (SE ${this.formatNum(results.tau0StartWouldChange.se)})` : 'no adjusted estimate'}. The result shown is unchanged and is the one to compare with metasens::copas(). The Copas page in this collection has a setting that uses the better fit.</p>` : ''}
                        ${(results.residualBiasSecondStartBetter || 0) > 0 ? '<p style="color:#666;font-size:0.85em;">R&rsquo;s residual-selection-bias p-value can be too large when its optimiser stops early (a single start can end at a local point). This page also starts from the stage-4 maximum and keeps the better fit. The second start can change the selected adjusted estimate or cause it to be withheld, because it can lower the residual-selection-bias p-values used to select the estimate.</p>' : ''}
                        <p>${this.escapeHTML(results.interpretation || '')}</p>
                        <table style="border-collapse: collapse; margin: 8px 0;">
                            <caption style="text-align: left; font-weight: 600; padding-bottom: 4px;">Estimates along the orthogonal line${adj.available ? ' (adjusted estimate in bold)' : ''}</caption>
                            <thead><tr>
                                <th scope="col" style="padding: 4px 8px; text-align: right;">Probability of publishing the least precise study</th>
                                <th scope="col" style="padding: 4px 8px; text-align: right;">Estimate</th>
                                <th scope="col" style="padding: 4px 8px; text-align: right;">${pct}% CI</th>
                                <th scope="col" style="padding: 4px 8px; text-align: right;">Residual selection bias p</th>
                                <th scope="col" style="padding: 4px 8px; text-align: right;">Unpublished studies</th>
                            </tr></thead>
                            <tbody>${rows}</tbody>
                        </table>
                        ${failed > 0 ? `<p>${failed} of the likelihood fits failed and took the previous fit's values, as they do in metasens; treat the surface with caution.</p>` : ''}
                        ${results.adjustedSECarriedFrom != null ? `<p>The standard error of the adjusted estimate was not computed at the selected point (the curvature of the likelihood there is not positive). As in metasens, the standard error shown is the one of the point with publication probability ${this.formatNum(results.adjustedSECarriedFrom, 3)}; the CI is built from it.</p>` : ''}
                        ${(results.seCarried || 0) > 0 ? `<p>At ${results.seCarried} of the ${line.length} points of the line the standard error and CI shown were carried over from the previous point, as in metasens (R reports only "NaNs produced").</p>` : ''}
                        ${(results.notConverged || 0) > 0 ? `<p>The optimiser did not report convergence in ${results.notConverged} of the fits along the line (metasens does not show this); those values may be inaccurate.</p>` : ''}
                    `;
                }
            }

            const detailsDiv = document.getElementById('pb-detailed-results');
            if (refusal) {
                // a refused analysis shows no number at all
                this.clearPubBiasResults(refusal);
                this.app.showToast(`Publication-bias method (${method}) gave no result: ${refusal}`, 'warning');
                return;
            }

            this.setText('pb-unadjusted', this.formatNum(unadjusted, 3));
            this.setText('pb-adjusted', this.formatNum(adjusted, 3, 'Not estimable'));
            this.setText('pb-unadjusted-label', unadjustedLabel);
            this.setText('pb-chart-title', chartTitle);
            if (detailsDiv) detailsDiv.innerHTML = details;
            if (chartLabels.length > 0 && chartValues.length > 0) {
                this.renderPBSensitivityChart(chartLabels, chartValues, chartLabel);
            } else {
                // nothing to draw for this run: the chart of an earlier run (possibly of another method) must not stay
                this.destroyChart('pbSensitivity');
            }

            this.app.showToast(`Advanced publication-bias method (${method}) completed`, 'success');
        } catch (e) {
            this.app.showToast(`Advanced publication-bias analysis failed: ${e.message}`, 'error');
        }
    }

    /**
     * A publication-bias run that gives no result leaves nothing of an earlier run on the page:
     * no numbers, the reason in place of the details, the neutral label and chart title, no chart.
     */
    clearPubBiasResults(message) {
        this.setText('pb-unadjusted', '-');
        this.setText('pb-adjusted', '-');
        this.setText('pb-unadjusted-label', 'Unadjusted Estimate');
        this.setText('pb-chart-title', 'Sensitivity chart');
        const detailsDiv = document.getElementById('pb-detailed-results');
        if (detailsDiv) detailsDiv.innerHTML = `<p role="alert"><strong>No result.</strong> ${this.escapeHTML(message)}</p>`;
        this.destroyChart('pbSensitivity');
    }

    /**
     * Results of the Mathur-VanderWeele sensitivity analysis as HTML (numbers only; texts are fixed).
     */
    mathurVanderWeeleDetails(results, options) {
        const pb = results.publicationBias || {};
        const f = (v, d = 3) => this.formatNum(v, d);
        if (pb.error) {
            return `<p><strong>The correction could not be estimated.</strong> ${this.escapeHTML(pb.error)}</p>
                <p><strong>E-value of the uncorrected estimate:</strong> ${f(results.eValue?.point)} (interval limit ${f(results.eValue?.ci)})</p>`;
        }
        const line = (st) => `${f(st.estimate)} (95% CI ${f(st.ciLower)} to ${f(st.ciUpper)}; p = ${f(st.pValue, 4)})`;
        const sText = (s, what) => {
            if (!s) return 'not computed';
            if (s.status === 'ok') return f(s.value, 2);
            if (s.status === 'above-max') return `above ${f(pb.sValue.selectionRatioMax, 0)}`;
            if (s.status === 'already') return `not applicable: the uncorrected interval already contains ${f(options.q)}`;
            return `not possible: no amount of this kind of selection moves the ${what} to ${f(options.q)}`;
        };
        const sv = pb.sValue || {};
        const rows = [
            `<p><strong>Studies:</strong> ${pb.k} (${pb.kAffirmative} affirmative, ${pb.kNonaffirmative} nonaffirmative); favoured direction: ${pb.favorPositive ? 'positive' : 'negative'}; model: ${pb.modelType === 'fixed' ? 'fixed effects' : 'robust'}</p>`,
            `<p><strong>Uncorrected (selection ratio 1):</strong> ${line(pb.uncorrected)}</p>`,
            `<p><strong>Corrected (selection ratio ${f(pb.selectionRatio, 2)}):</strong> ${line(pb.corrected)}</p>`,
            pb.worstCase ? `<p><strong>Worst case (nonaffirmative studies only):</strong> ${line(pb.worstCase)}</p>` : '',
            sv.error
                ? `<p><strong>S-values:</strong> ${this.escapeHTML(sv.error)}</p>`
                : `<p><strong>S-value, estimate:</strong> ${sText(sv.estimate, 'estimate')}<br><strong>S-value, interval limit:</strong> ${sText(sv.ci, 'interval limit')}</p>`,
            `<p><strong>E-value, uncorrected estimate (as a log risk ratio):</strong> ${f(results.eValue?.point)} (interval limit ${f(results.eValue?.ci)})<br>
                <strong>E-value, corrected estimate:</strong> ${f(results.eValueCorrected?.point)} (interval limit ${f(results.eValueCorrected?.ci)})</p>`,
            (pb.warnings || []).map(w => `<p role="alert">${this.escapeHTML(w)}</p>`).join(''),
            pb.rCode ? `<details><summary>R code (PublicationBias) for this analysis</summary><pre id="pb-mv-r-code" style="white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; background: #f8fafc; padding: 12px; border-radius: 4px;">${this.escapeHTML(pb.rCode)}</pre></details>` : ''
        ];
        return rows.join('\n');
    }

    async runFabricationDetection() {
        const engine = this.fabricationEngine || (typeof DataFabricationDetection !== 'undefined' ? new DataFabricationDetection() : null);
        if (!engine) {
            this.app.showToast('Fabrication-detection engine not available', 'error');
            return;
        }

        try {
            const emptyBody = document.getElementById('fabrication-table-body');
            if (emptyBody) emptyBody.innerHTML = '<tr><td colspan="6" style="padding: 24px; text-align: center; color: var(--text-muted);">No results</td></tr>';
            this.setText('fabrication-note', '');
            const rows = this.parseCSVTextArea('fabrication-data-input');
            const data = rows.map((row, idx) => ({
                id: this.getRowValue(row, ['study', 'id'], `Study${idx + 1}`),
                row: idx + 1,
                n: this.parseNumber(this.getRowValue(row, ['n', 'sample_size'], ''), NaN),
                mean: this.parseNumber(this.getRowValue(row, ['mean'], ''), NaN),
                sd: this.parseNumber(this.getRowValue(row, ['sd', 'std_dev', 'standard_deviation'], ''), NaN),
                t: this.parseNumber(this.getRowValue(row, ['t'], ''), NaN),
                df: this.parseNumber(this.getRowValue(row, ['df'], ''), NaN),
                p: this.parseNumber(this.getRowValue(row, ['p', 'p_value'], ''), NaN),
                F: this.parseNumber(this.getRowValue(row, ['f'], ''), NaN),
                df1: this.parseNumber(this.getRowValue(row, ['df1'], ''), NaN),
                df2: this.parseNumber(this.getRowValue(row, ['df2'], ''), NaN),
                d: this.parseNumber(this.getRowValue(row, ['d'], ''), NaN),
                n1: this.parseNumber(this.getRowValue(row, ['n1'], ''), NaN),
                n2: this.parseNumber(this.getRowValue(row, ['n2'], ''), NaN)
            })).filter(item =>
                // a row is used by GRIM/GRIMMER/SPRITE (n, mean, sd) or by StatCheck (a test statistic or p)
                [item.n, item.mean, item.sd].every(Number.isFinite) || [item.t, item.F, item.p].some(Number.isFinite)
            );

            if (data.length === 0) {
                this.app.showToast('Enter study,n,mean,sd rows, or study,t,df,p (or F,df1,df2,p) rows for StatCheck', 'warning');
                return;
            }

            // One result per row: two rows can carry the same study name (two outcomes of one trial).
            const names = data.map(study => study.id);
            data.forEach((study, idx) => {
                if (data.filter(other => other.id === study.id).length > 1) names[idx] = `${study.id} (row ${study.row})`;
            });
            data.forEach((study, idx) => { study.id = names[idx]; });
            const notTested = rows.map((row, idx) => ({ row, idx })).filter(({ row }) =>
                ![['n', 'sample_size'], ['mean'], ['sd', 'std_dev', 'standard_deviation']].every(keys =>
                    Number.isFinite(this.parseNumber(this.getRowValue(row, keys, ''), NaN))))
                .map(({ row, idx }) => this.getRowValue(row, ['study', 'id'], `row ${idx + 1}`));
            if (notTested.length) {
                this.setText('fabrication-note', `n, mean or SD missing or not a number, so GRIM, GRIMMER and SPRITE were not run for: ${notTested.join(', ')}.`);
            }

            const decimals = parseInt(document.getElementById('fab-decimals')?.value || '2', 10);
            const runGrim = document.getElementById('test-grim')?.checked;
            const runGrimmer = document.getElementById('test-grimmer')?.checked;
            const runSprite = document.getElementById('test-sprite')?.checked;
            const runStatcheck = document.getElementById('test-statcheck')?.checked;

            const summaryRows = data.filter(item => [item.n, item.mean, item.sd].every(Number.isFinite));
            const grim = runGrim ? engine.grim(summaryRows, { decimals }) : null;
            const grimmer = runGrimmer ? engine.grimmer(summaryRows, { decimals }) : null;
            const sprite = runSprite ? engine.sprite(summaryRows, { decimals }) : null;
            const statcheck = runStatcheck ? engine.statcheck(data) : null;

            const byStudy = {};
            data.forEach(study => {
                byStudy[study.id] = {
                    study: study.id,
                    grim: '-',
                    grimmer: '-',
                    sprite: '-',
                    statcheck: '-'
                };
            });

            if (grim) grim.results.forEach(result => { byStudy[result.study].grim = result.flag; });
            if (grimmer) grimmer.results.forEach(result => { byStudy[result.study].grimmer = result.flag; });
            if (sprite) sprite.results.forEach(result => { byStudy[result.study].sprite = result.flag; });
            if (statcheck) statcheck.results.forEach(result => { byStudy[result.study].statcheck = result.checks?.length ? result.flag : '-'; }); // no t, F or d to check: not "OK"

            const tableBody = document.getElementById('fabrication-table-body');
            if (tableBody) {
                tableBody.innerHTML = Object.values(byStudy).map(row => {
                    const failed = [row.grim, row.grimmer, row.sprite, row.statcheck].some(flag =>
                        flag && flag !== '-' && flag !== 'OK' && flag !== 'POSSIBLE' && flag !== 'NOT_CHECKED'
                    );
                    const tested = [row.grim, row.grimmer, row.sprite, row.statcheck].some(flag => flag && !['-', 'NOT_CHECKED'].includes(flag));
                    return `
                        <tr>
                            <td style="padding: 12px;">${this.escapeHTML(row.study)}</td>
                            <td style="padding: 12px; text-align: center;">${this.escapeHTML(row.grim)}</td>
                            <td style="padding: 12px; text-align: center;">${this.escapeHTML(row.grimmer)}</td>
                            <td style="padding: 12px; text-align: center;">${this.escapeHTML(row.sprite)}</td>
                            <td style="padding: 12px; text-align: center;">${this.escapeHTML(row.statcheck)}</td>
                            <td style="padding: 12px; text-align: center; font-weight: 600; color: ${failed ? '#dc2626' : tested ? '#16a34a' : '#6b7280'};">
                                ${failed ? 'FLAG' : tested ? 'OK' : 'Not checked'}
                            </td>
                        </tr>
                    `;
                }).join('');
            }

            const flagged = Object.values(byStudy).filter(row =>
                [row.grim, row.grimmer, row.sprite, row.statcheck].some(flag =>
                    flag && flag !== '-' && flag !== 'OK' && flag !== 'POSSIBLE' && flag !== 'NOT_CHECKED'
                )
            ).length;
            // StatCheck needs t, df, p (or F, df1, df2, p) columns. Without them nothing is tested; say so.
            const scNote = statcheck && statcheck.summary.notChecked > 0
                ? `; StatCheck tested ${statcheck.summary.checked} of ${statcheck.summary.total} studies (it needs columns t, df, p or F, df1, df2, p)`
                : '';
            this.app.showToast(`Fabrication screening completed (${flagged} flagged studies${scNote})`, (flagged > 0 || scNote) ? 'warning' : 'success');
        } catch (e) {
            this.app.showToast(`Fabrication detection failed: ${e.message}`, 'error');
        }
    }

    async runMRMetaAnalysis() {
        const engine = this.mrEngine || (typeof MendelianRandomizationMA !== 'undefined' ? new MendelianRandomizationMA() : null);
        if (!engine) {
            this.app.showToast('MR engine not available', 'error');
            return;
        }

        try {
            this.setText('mr-results-table', '');
            this.destroyChart('mrScatter');
            const rows = this.parseCSVTextArea('mr-data-input');
            const data = rows.map(row => ({
                snp: this.getRowValue(row, ['snp', 'variant', 'id'], ''),
                betaExposure: this.parseNumber(this.getRowValue(row, ['beta_exposure', 'betaexposure', 'bx'], ''), NaN),
                seBetaExposure: this.parseNumber(this.getRowValue(row, ['se_exposure', 'sebetaexposure', 'se_bx'], ''), NaN),
                betaOutcome: this.parseNumber(this.getRowValue(row, ['beta_outcome', 'betaoutcome', 'by'], ''), NaN),
                seBetaOutcome: this.parseNumber(this.getRowValue(row, ['se_outcome', 'sebetaoutcome', 'se_by'], ''), NaN)
            })).filter(item =>
                Number.isFinite(item.betaExposure) &&
                Number.isFinite(item.seBetaExposure) &&
                Number.isFinite(item.betaOutcome) &&
                Number.isFinite(item.seBetaOutcome) &&
                item.seBetaExposure >= 0 &&
                item.seBetaOutcome > 0 &&
                Math.abs(item.betaExposure) > 1e-12
            );
            const leftOut = rows.length - data.length;
            // A SNP id that appears more than once is counted as a separate instrument each time
            // (as TwoSampleMR does after harmonise_data). Say so: the page does not drop rows on its own.
            const seenIds = new Map();
            data.forEach(d => {
                const id = String(d.snp ?? '').trim().toLowerCase();
                if (id) seenIds.set(id, (seenIds.get(id) || 0) + 1);
            });
            const repeatedIds = [...seenIds].filter(([, n]) => n > 1);
            const repeatedRows = repeatedIds.reduce((sum, [, n]) => sum + n - 1, 0);

            if (data.length < 3) {
                this.app.showToast('Enter at least 3 valid SNP rows for MR analysis', 'warning');
                return;
            }

            const method = document.getElementById('mr-method')?.value || 'ivw';
            const effectType = document.getElementById('mr-effect')?.value || 'random';
            let slope = 0;
            let intercept = 0;
            const outputRows = [];

            if (method === 'mr-egger') {
                const result = engine.mrEgger(data);
                slope = result.causalEstimate?.estimate || 0;
                intercept = result.pleiotropyTest?.intercept || 0;
                outputRows.push({
                    method: 'MR-Egger (causal)',
                    estimate: result.causalEstimate?.estimate,
                    ci: result.causalEstimate?.ci95,
                    pValue: result.causalEstimate?.pValue
                });
                outputRows.push({
                    method: 'MR-Egger intercept',
                    estimate: result.pleiotropyTest?.intercept,
                    ci: result.pleiotropyTest?.ci95,
                    pValue: result.pleiotropyTest?.pValue
                });
            } else if (method === 'weighted-median') {
                const result = engine.weightedMedian(data, { bootstrapIterations: 500 });
                slope = result.estimate || 0;
                outputRows.push({
                    // The two R packages weight differently: say which convention this is.
                    method: 'Weighted median (weights from the outcome SE only, as MendelianRandomization)',
                    estimate: result.estimate,
                    ci: result.ci95,
                    pValue: result.pValue
                });
            } else if (method === 'mr-presso') {
                const result = engine.mrPresso(data, { nDistributions: 500 });
                slope = result.correctedEstimate?.estimate || 0;
                outputRows.push({
                    method: this.methodLabel('mr:mr-presso', 'Outlier-removed IVW (simplified, MR-PRESSO-style)'),
                    estimate: result.correctedEstimate?.estimate,
                    ci: result.correctedEstimate?.ci95,
                    pValue: result.correctedEstimate?.pValue
                });
            } else {
                const result = engine.ivw(data, { fixedEffects: effectType === 'fixed' });
                slope = result.estimate || 0;
                outputRows.push({
                    method: result.method || 'IVW',
                    estimate: result.estimate,
                    ci: result.ci95,
                    pValue: result.pValue
                });
            }

            const tbody = document.getElementById('mr-results-table');
            if (tbody) {
                tbody.innerHTML = outputRows.map(row => `
                    <tr>
                        <td style="padding: 12px;">${this.escapeHTML(row.method)}</td>
                        <td style="padding: 12px; text-align: center;">${this.formatNum(row.estimate)}</td>
                        <td style="padding: 12px; text-align: center;">${this.formatNum(row.ci?.[0])} to ${this.formatNum(row.ci?.[1])}</td>
                        <td style="padding: 12px; text-align: center;">${this.formatNum(row.pValue, 4)}</td>
                    </tr>
                `).join('');
            }

            // Egger's line belongs to variants coded with a positive exposure effect: plot them that way.
            const points = method === 'mr-egger'
                ? data.map(d => d.betaExposure < 0 ? { ...d, betaExposure: -d.betaExposure, betaOutcome: -d.betaOutcome } : d)
                : data;
            this.renderMRScatterChart(points, slope, intercept);
            const repeatNote = repeatedRows > 0
                ? `. ${repeatedRows} row(s) repeat a SNP id (${repeatedIds.slice(0, 3).map(([id]) => id).join(', ')}${repeatedIds.length > 3 ? ', ...' : ''}) and are counted as separate instruments: remove the repeats unless they are meant`
                : '';
            this.app.showToast(`MR analysis (${method}) completed${leftOut > 0 ? `. ${leftOut} row(s) left out: a value is missing or not valid` : ''}${repeatNote}`, repeatedRows > 0 ? 'warning' : 'success');
        } catch (e) {
            this.app.showToast(`MR analysis failed: ${e.message}`, 'error');
        }
    }

    async runHistoricalMA() {
        const engine = this.historicalEngine || (typeof HistoricalBorrowing !== 'undefined' ? new HistoricalBorrowing() : null);
        if (!engine) {
            this.app.showToast('Historical borrowing engine not available', 'error');
            return;
        }

        const clear = () => ['hist-current-only', 'hist-with-borrowing', 'hist-effective-n'].forEach(id => this.setText(id, '-'));
        try {
            clear();
            const method = document.getElementById('historical-method')?.value || 'power-prior';
            const currentData = {
                n: this.parseNumber(document.getElementById('current-n')?.value, NaN),
                mean: this.parseNumber(document.getElementById('current-mean')?.value, NaN),
                sd: this.parseNumber(document.getElementById('current-sd')?.value, NaN)
            };
            const historicalData = {
                n: this.parseNumber(document.getElementById('historical-n')?.value, NaN),
                mean: this.parseNumber(document.getElementById('historical-mean')?.value, NaN),
                sd: this.parseNumber(document.getElementById('historical-sd')?.value, NaN)
            };

            if (![currentData, historicalData].every(d => d.n > 0 && d.sd > 0 && Number.isFinite(d.mean))) {
                this.app.showToast('Please enter valid current and historical summary statistics: fill in every box, with sample sizes and SDs above 0', 'warning');
                return;
            }

            let result;
            if (method === 'map' || method === 'robust-map') {
                throw new Error('a MAP prior needs at least two historical studies, and this page takes one. Use the power prior or commensurate prior.');
            } else if (method === 'commensurate') {
                result = engine.commensuratePrior(currentData, historicalData);
            } else {
                const a0 = this.parseNumber(document.getElementById('historical-a0')?.value, NaN);
                if (!(a0 >= 0 && a0 <= 1)) throw new Error('the power parameter a0 must be from 0 to 1.');
                result = engine.powerPrior(currentData, historicalData, { a0 });
            }

            this.setText('hist-current-only', this.formatNum(currentData.mean, 3));
            this.setText('hist-with-borrowing', this.formatNum(result.posteriorEstimate?.mean, 3));
            const effectiveN = result.effectiveBorrowing ??
                result.borrowingMetrics?.effectiveSampleSize ??
                result.mapPrior?.effectiveN;
            this.setText('hist-effective-n', this.formatNum(effectiveN, 1));

            this.app.showToast(`Historical borrowing (${method}) completed`, 'success');
        } catch (e) {
            clear();
            this.app.showToast(`Historical borrowing failed: ${e.message}`, 'error');
        }
    }

    /**
     * Draws the survival curves entered, S(t) = exp(-H(t)). Nothing is pooled: the fractional polynomial and
     * Royston-Parmar routines behind this panel return placeholder coefficients (an intercept and zeros), so
     * running them and reporting "completed" above the input curves claimed an analysis that had not been done.
     */
    async runSurvivalMA() {
        const note = document.getElementById('survival-ma-note');
        const say = (text) => { if (note) note.textContent = text; };
        this.destroyChart('survivalMA');
        say('');
        try {
            const rows = this.parseCSVTextArea('survival-data-input');
            const grouped = new Map();
            let unread = 0;
            rows.forEach((row, idx) => {
                const study = this.getRowValue(row, ['study', 'trial', 'id'], `Study${idx + 1}`);
                const treatment = this.getRowValue(row, ['treatment', 'arm'], 'Treatment');
                const time = this.parseNumber(this.getRowValue(row, ['time', 't'], ''), NaN);
                const cumHazard = this.parseNumber(this.getRowValue(row, ['cumhazard', 'cum_hazard', 'h'], ''), NaN);
                if (!Number.isFinite(time) || !Number.isFinite(cumHazard) || time < 0 || cumHazard < 0) {
                    unread++;
                    return;
                }
                const key = JSON.stringify([study, treatment]);
                if (!grouped.has(key)) grouped.set(key, { study, treatment, rows: [] });
                grouped.get(key).rows.push({ time, cumHazard });
            });

            const groups = [...grouped.values()].filter(group => group.rows.length >= 2);
            if (groups.length === 0) {
                this.app.showToast('Provide survival data with columns: study,treatment,time,cumHazard', 'warning');
                return;
            }
            for (const group of groups) {
                group.rows.sort((a, b) => a.time - b.time);
                if (group.rows.some((row, i) => i > 0 && row.cumHazard < group.rows[i - 1].cumHazard)) {
                    throw new Error(`the cumulative hazard of ${group.treatment} (${group.study}) falls over time; enter cumulative hazards, not survival`);
                }
            }

            this.renderSurvivalMetaChart(groups.map(group => ({
                label: `${group.treatment} (${group.study})`,
                points: group.rows.map(row => ({ time: row.time, survival: Math.exp(-row.cumHazard) }))
            })));
            const single = grouped.size - groups.length;
            say([`${groups.length} entered curve${groups.length === 1 ? '' : 's'} drawn. No pooled curve is estimated.`,
                unread ? `${unread} row${unread === 1 ? '' : 's'} without a readable time and cumulative hazard (both 0 or more) left out.` : '',
                single ? `${single} arm${single === 1 ? '' : 's'} with a single point left out.` : ''].filter(Boolean).join(' '));
            this.app.showToast('Curves drawn; no pooled estimate', unread || single ? 'warning' : 'info');
        } catch (e) {
            this.app.showToast(`Survival curves: ${e.message}`, 'error');
        }
    }

    async runThresholdAnalysis() {
        const engine = this.thresholdEngine || (typeof ThresholdAnalysis !== 'undefined' ? new ThresholdAnalysis() : null);
        if (!engine) {
            this.app.showToast('Threshold analysis engine not available', 'error');
            return;
        }

        try {
            const rows = this.parseCSVTextArea('threshold-data-input');
            const context = document.getElementById('threshold-context')?.value || 'nma';
            const tbody = document.getElementById('threshold-results-table');
            if (!tbody) return;

            const heads = ['Treatment', 'Current Effect', 'Threshold', 'Robustness Ratio'];
            // a refused run leaves nothing of an earlier analysis on the page
            const refuse = message => {
                tbody.innerHTML = '';
                this.setThresholdHead(heads);
                this.showMethodNote('threshold-method-note', null);
                this.app.showToast(message, 'warning');
            };
            if (context === 'cea') {
                const read = this.readThresholdRows(rows, ['strategy', 'treatment', 'name'], 'Strategy',
                    { costs: ['cost', 'costs'], qalys: ['qaly', 'qalys', 'effect'] });
                const strategies = read.items;
                if (read.repeated.length) {
                    refuse(`Entered more than once: ${read.repeated.join(', ')}. Keep one row for each treatment.`);
                    return;
                }
                if (Object.keys(strategies).length < 2) {
                    refuse('For CEA threshold analysis, provide at least two rows with treatment,cost,qaly');
                    return;
                }
                this.showMethodNote('threshold-method-note', null);

                this.setThresholdHead(['Treatment', 'Current Effect', 'Threshold', 'Robustness Ratio']);
                const result = engine.voiThreshold({ strategies }, { willingnessToPay: 30000 });
                tbody.innerHTML = (result.thresholdWTP || []).map(point => `
                    <tr>
                        <td style="padding: 12px;">${this.escapeHTML(point.best)}</td>
                        <td style="padding: 12px; text-align: center;">NMB switch</td>
                        <td style="padding: 12px; text-align: center;">WTP ${this.formatNum(point.wtp, 0)}</td>
                        <td style="padding: 12px; text-align: center;">-</td>
                    </tr>
                `).join('');
                const beyond = (engine.voiThreshold({ strategies }, { willingnessToPay: 30000, maxWTP: Number.MAX_VALUE }).thresholdWTP || [])
                    .filter(point => point.wtp > 100000);
                this.showThresholdNotes([
                    read.omittedText,
                    beyond.length ? `Not in the table, because it is above 100,000 per QALY: ${beyond.map(p => `switch to ${p.best} at ${this.formatNum(p.wtp, 0)}`).join(', ')}.` : ''
                ]);
                this.app.showToast('CEA threshold analysis completed', 'success');
            } else if (context === 'nma-distance') {
                this.setThresholdHead(['Treatment', 'Current Effect', 'Threshold', 'Robustness Ratio']);
                const read = this.readThresholdRows(rows, ['treatment', 'name', 'strategy'], 'Treatment',
                    { estimate: ['effect', 'estimate'], se: ['se', 'std_error'] }, item => item.se > 0);
                const effects = read.items;
                if (read.repeated.length) {
                    refuse(`Entered more than once: ${read.repeated.join(', ')}. Keep one row for each treatment.`);
                    return;
                }
                if (Object.keys(effects).length < 2) {
                    refuse('Provide at least two treatment rows with treatment,effect,se');
                    return;
                }

                const criterion = document.getElementById('threshold-criterion')?.value || 'best';
                const result = engine.nmaThreshold({ effects }, { decisionCriterion: criterion });
                tbody.innerHTML = (result.thresholds || []).map(row => {
                    const robust = (result.robustness || []).find(item => item.treatment === row.treatment);
                    return `
                        <tr>
                            <td style="padding: 12px;">${this.escapeHTML(row.treatment)}</td>
                            <td style="padding: 12px; text-align: center;">${this.formatNum(row.currentEffect)}</td>
                            <td style="padding: 12px; text-align: center;">${this.formatNum(row.threshold)}</td>
                            <td style="padding: 12px; text-align: center;">${this.formatNum(robust?.robustnessRatio, 2)}</td>
                        </tr>
                    `;
                }).join('');
                this.showMethodNote('threshold-method-note', 'threshold:nma-distance');
                this.showThresholdNotes([read.omittedText]);
                this.app.showToast('NMA ranking distance analysis (simplified) completed', 'success');
            } else {
                this.runPhillippoThreshold(engine, tbody);
            }
        } catch (e) {
            this.app.showToast(`Threshold analysis failed: ${e.message}`, 'error');
        }
    }

    /** Treatment-level rows of the threshold panel, with the names of the rows that cannot be used and of repeats. */
    readThresholdRows(rows, nameKeys, prefix, fields, valid = () => true) {
        const items = {}, omitted = [], repeated = new Set();
        rows.forEach((row, idx) => {
            const name = String(this.getRowValue(row, nameKeys, `${prefix}${idx + 1}`));
            const item = {};
            for (const [key, columns] of Object.entries(fields)) {
                item[key] = this.parseNumber(this.getRowValue(row, columns, ''), NaN);
            }
            if (!Object.values(item).every(Number.isFinite) || !valid(item)) omitted.push(name);
            else if (Object.prototype.hasOwnProperty.call(items, name)) repeated.add(name);
            else items[name] = item;
        });
        const omittedText = omitted.length ? `Left out, because a number is missing or not usable: ${omitted.join(', ')}.` : '';
        return { items, repeated: [...repeated], omittedText };
    }

    showThresholdNotes(notes) {
        const summary = document.getElementById('threshold-summary');
        if (!summary) return;
        summary.textContent = notes.filter(Boolean).join(' ');
        summary.hidden = !summary.textContent;
    }

    /** Column headings of the threshold results table (it serves three analyses). */
    setThresholdHead(labels) {
        const head = document.getElementById('threshold-results-head');
        if (head) {
            head.innerHTML = `<tr style="background: #f8fafc;">${labels.map((label, i) =>
                `<th style="padding: 12px; text-align: ${i === 0 ? 'left' : 'center'}; border-bottom: 2px solid var(--border);">${this.escapeHTML(label)}</th>`).join('')}</tr>`;
        }
        const summary = document.getElementById('threshold-summary');
        if (summary) { summary.hidden = true; summary.textContent = ''; }
        const box = document.getElementById('threshold-r-code-box');
        if (box) box.hidden = true;
    }

    /** Show the options and the input format that belong to the chosen threshold analysis. */
    syncThresholdContext() {
        const context = document.getElementById('threshold-context')?.value || 'nma';
        const box = document.getElementById('threshold-nma-options');
        if (box) box.hidden = context !== 'nma';
        const input = document.getElementById('threshold-data-input');
        if (input) {
            input.placeholder = context === 'nma'
                ? 'study,treat1,treat2,TE,seTE\nStudy 1,Drug A,Placebo,0.50,0.12\nStudy 2,Drug B,Placebo,0.35,0.15\nStudy 3,Drug A,Drug B,0.10,0.20\n...'
                : context === 'cea'
                    ? 'strategy,cost,qaly\nDrug A,50000,3.5\nDrug B,30000,3.0\n...'
                    : 'treatment,effect,se\nTreatment A,0.5,0.12\nTreatment B,0.35,0.15\nTreatment C,0.28,0.18\nPlacebo,0,0.1\n...';
        }
    }

    /**
     * NMA threshold analysis of Phillippo et al. at study level (engine.phillippoThreshold,
     * which reproduces nmathresh::nma_thresh). Input: study,treat1,treat2,TE,seTE.
     */
    runPhillippoThreshold(engine, tbody) {
        const core = typeof AlmNmaThresh !== 'undefined' ? AlmNmaThresh : null;
        if (!core || typeof engine.phillippoThreshold !== 'function') {
            this.app.showToast('NMA threshold analysis engine not available', 'error');
            return;
        }
        this.showMethodNote('threshold-method-note', null);
        // a run that is refused leaves nothing of an earlier analysis on the page: the table, the summary and
        // the R code of other data or other settings must not stand there as if they were this run's result
        const refuse = (message) => {
            tbody.innerHTML = '';
            const oldSummary = document.getElementById('threshold-summary');
            if (oldSummary) { oldSummary.hidden = true; oldSummary.textContent = ''; }
            const oldCode = document.getElementById('threshold-r-code-box');
            if (oldCode) oldCode.hidden = true;
            this.lastThresholdResult = null;
            this.app.showToast(message, 'warning');
        };
        const text = String(document.getElementById('threshold-data-input')?.value || '');
        const parsed = core.parse(text);
        if (parsed.error) {
            refuse(parsed.error);
            return;
        }
        if (parsed.rows.length === 0) {
            refuse('Enter one row per study comparison: study,treat1,treat2,TE,seTE. For treatment-level estimates (treatment,effect,se) choose "distance to the best treatment (simplified)".');
            return;
        }
        if (parsed.rejected.length > 0) {
            const first = parsed.rejected[0];
            refuse(`Line ${first.line} could not be read (${first.reason}). Nothing was analysed.`);
            return;
        }
        // a field that cannot be read stops the analysis; it is never replaced by a default
        const tau2 = this.readDecimalField('threshold-tau2', 'The between-study variance (τ²)');
        const rank = this.readDecimalField('threshold-rank', 'The position examined');
        const mcid = this.readDecimalField('threshold-mcid', 'The smallest difference that matters');
        const unread = tau2.error || rank.error || mcid.error
            || (!Number.isInteger(rank.value) || rank.value < 1 ? 'The position examined must be a whole number of 1 or more.' : null);
        if (unread) {
            refuse(unread);
            return;
        }
        const reference = String(document.getElementById('threshold-reference')?.value || '').trim();
        // nmathresh's rule with a smallest difference ("decision" type) keeps the treatments that beat treatment 1 of
        // the analysis by at least that much: treatment 1 must be the control, so the user has to name it
        if (mcid.value > 0 && !reference) {
            refuse('With a smallest difference that matters, name the control treatment (for example Placebo): a treatment counts only if it beats the control by at least that difference.');
            return;
        }
        const options = {
            higherIsBetter: (document.getElementById('threshold-direction')?.value || 'higher') !== 'lower',
            tau2: tau2.value,
            rank: rank.value,
            mcid: mcid.value,
            reference: reference || null
        };
        const commaNotes = [['τ²', tau2], ['position', rank], ['smallest difference', mcid]]
            .filter(([, f]) => f.decimalComma).map(([name, f]) => `${name} ${f.raw} read as ${f.value}`);
        let result;
        try {
            result = engine.phillippoThreshold(parsed.rows, options);
        } catch (e) {
            refuse(e.userMessage || `Threshold analysis failed: ${e.message}`);
            return;
        }
        this.setThresholdHead(['Study: comparison', 'Estimate (95% CI)', 'Can fall to (new choice)', 'Can rise to (new choice)', 'Smaller threshold in SEs', 'Within the 95% CI?']);
        const side = (limit, names, row, key) => {
            const own = Number.isFinite(limit)
                ? `${this.formatNum(limit)} (${(names || []).length ? this.escapeHTML(names.join(' + ')) : 'no treatment recommended'})`
                : 'no limit';
            // smallest-difference rule: where nmathresh's own value for this limit is another one, it is shown beside it
            const nm = row.nmathresh ? row.estimate + row.nmathresh[key] : null;
            const differs = nm !== null && nm !== limit && !(Number.isFinite(nm) && Number.isFinite(limit) && Math.abs(nm - limit) <= 1e-9 * Math.max(Math.abs(nm), Math.abs(limit)));
            return differs ? `${own}<br><small>nmathresh: ${Number.isFinite(nm) ? this.formatNum(nm) : 'no limit'}</small>` : own;
        };
        tbody.innerHTML = result.thresholds.map(row => `
            <tr${row.sensitive ? ' style="background: #fef2f2;"' : ''}>
                <td style="padding: 12px;">${this.escapeHTML(row.study)}: ${this.escapeHTML(row.treatment)} vs ${this.escapeHTML(row.baseline)}</td>
                <td style="padding: 12px; text-align: center;">${this.formatNum(row.estimate)} (${this.formatNum(row.ci95[0])} to ${this.formatNum(row.ci95[1])})</td>
                <td style="padding: 12px; text-align: center;">${side(row.invariantInterval[0], row.newBestLower, row, 'thresholdLower')}</td>
                <td style="padding: 12px; text-align: center;">${side(row.invariantInterval[1], row.newBestUpper, row, 'thresholdUpper')}</td>
                <td style="padding: 12px; text-align: center;">${Number.isFinite(row.robustnessRatio) ? this.formatNum(row.robustnessRatio, 2) : 'no limit'}</td>
                <td style="padding: 12px; text-align: center;">${row.sensitive ? 'Yes: sensitive' : 'No'}</td>
            </tr>
        `).join('');
        const summary = document.getElementById('threshold-summary');
        if (summary) {
            const estimates = result.treatments.map(t => `${t.treatment} ${this.formatNum(t.effect)}`).join(', ');
            const head = result.currentBest.length > 0
                ? `${result.rank === 1 ? (result.mcid > 0 ? 'Recommended treatments' : 'Recommended treatment') : `Treatment in position ${result.rank}`}: ${result.currentBest.join(' + ')} `
                : `No treatment beats ${result.reference} by the smallest difference that matters (${this.formatNum(result.mcid)}); the limits show how far a study result must move before one does `;
            summary.textContent = head
                + `(${result.higherIsBetter ? 'higher' : 'lower'} values are better; effects against ${result.reference}: ${estimates}). `
                + `${result.nSensitive} of ${result.thresholds.length} study results could change this by moving within their 95% confidence interval.`
                + (result.nDiffersFromNmathresh > 0
                    ? ` With a smallest difference that matters, ${result.nDiffersFromNmathresh} of ${result.thresholds.length} rows differ from nmathresh 0.1.6 nma_thresh, which solves one crossing per pair of treatments and reports no limit when nothing is recommended; the table gives the limits found by following every treatment effect as the study result moves, and the nmathresh value is shown beside each limit that differs.`
                    : '')
                + (commaNotes.length ? ` Decimal comma: ${commaNotes.join('; ')}.` : '');
            summary.hidden = false;
        }
        const code = document.getElementById('threshold-r-code');
        const box = document.getElementById('threshold-r-code-box');
        if (code && box) { code.textContent = result.rCode; box.hidden = false; }
        this.lastThresholdResult = result;
        this.app.showToast('NMA threshold analysis (Phillippo) completed', 'success');
    }

    async runFederatedMA() {
        const engine = this.federatedEngine || (typeof FederatedMetaAnalysis !== 'undefined' ? new FederatedMetaAnalysis() : null);
        if (!engine) {
            this.app.showToast('Federated meta-analysis engine not available', 'error');
            return;
        }

        try {
            const rows = this.parseCSVTextArea('federated-data-input');
            const read = rows.map((row, idx) => ({
                siteId: this.getRowValue(row, ['site', 'siteid', 'hospital', 'center'], `Site${idx + 1}`),
                n: this.parseNumber(this.getRowValue(row, ['n', 'sample_size'], ''), NaN),
                mean: this.parseNumber(this.getRowValue(row, ['mean', 'effect'], ''), NaN),
                variance: this.parseNumber(this.getRowValue(row, ['variance', 'var'], ''), NaN)
            }));
            const usable = item => Number.isFinite(item.n) && Number.isFinite(item.mean) &&
                Number.isFinite(item.variance) && item.n > 0 && item.variance > 0;
            const siteSummaries = read.filter(usable);
            const omitted = read.filter(item => !usable(item)).map(item => item.siteId);
            const repeated = [...new Set(siteSummaries.map(s => s.siteId).filter((id, i, all) => all.indexOf(id) !== i))];
            const notes = [];
            if (omitted.length) notes.push(`Left out, because n, mean or variance is missing or not positive: ${omitted.join(', ')}.`);
            if (repeated.length) notes.push(`Entered more than once, each row counted as its own site: ${repeated.join(', ')}.`);
            const showNotes = () => this.setText('fed-notes', notes.join(' '));
            const clear = () => {
                for (const id of ['fed-estimate', 'fed-privacy', 'fed-privacy-desc']) this.setText(id, '-');
                this.setText('fed-ci', '95% CI: -');
                this.destroyChart('federatedWeights');
                showNotes();
            };

            if (siteSummaries.length < 2) {
                clear();
                this.app.showToast('Provide at least two site summaries with site,n,mean,variance', 'warning');
                return;
            }

            const method = document.getElementById('federated-method')?.value || 'distributed';
            let result;
            if (method === 'differential-privacy') {
                const epsilon = this.parseNumber(document.getElementById('federated-epsilon')?.value, NaN);
                const sensitivity = this.parseNumber(document.getElementById('federated-sensitivity')?.value ?? '1', NaN);
                if (!(epsilon > 0) || !(sensitivity > 0)) {
                    clear();
                    this.app.showToast('Epsilon and the largest change one person can make must be numbers above 0', 'error');
                    return;
                }
                result = engine.differentiallyPrivateMA(siteSummaries, { epsilon, sensitivity });
                notes.push(`Laplace noise with scale ${this.formatNum(sensitivity / epsilon)} was added to each site mean. The guarantee holds only if one person can change a site mean by at most ${sensitivity}, and covers the means, not n or the variances, which are used as entered. Every run draws new noise, and each result you release uses up privacy again.`);
            } else {
                result = engine.distributedMA(siteSummaries);
            }
            showNotes();

            this.setText('fed-estimate', this.formatNum(result.pooledEstimate?.effect));
            this.setText('fed-ci', `95% CI: ${this.formatNum(result.pooledEstimate?.ci95?.[0])} to ${this.formatNum(result.pooledEstimate?.ci95?.[1])}`);
            this.setText('fed-privacy', result.privacyGuarantee || 'Summary statistics only');
            this.setText('fed-privacy-desc', result.dataShared || result.interpretation || 'Privacy-preserving evidence synthesis');

            const contributions = result.siteContributions || siteSummaries.map(site => ({
                siteId: site.siteId,
                weight: 1 / (site.variance / site.n)
            }));
            const totalWeight = contributions.reduce((sum, contrib) => sum + contrib.weight, 0);
            const normalized = contributions.map(contrib => ({
                siteId: contrib.siteId,
                weight: totalWeight > 0 ? contrib.weight / totalWeight : 0
            }));
            this.renderFederatedWeightsChart(normalized);

            this.app.showToast(`Federated MA (${method}) completed`, 'success');
        } catch (e) {
            this.app.showToast(`Federated MA failed: ${e.message}`, 'error');
        }
    }

    /**
     * Show (or clear) the note that says what a simplified method computes.
     * Wording lives in src/ui/methodLabels.js.
     */
    showMethodNote(noteId, key) {
        const labels = typeof HTAMethodLabels !== 'undefined' ? HTAMethodLabels : null;
        const el = document.getElementById(noteId);
        if (!labels || !el) return false;
        return labels.render(el, key);
    }

    methodLabel(key, fallback) {
        const entry = typeof HTAMethodLabels !== 'undefined' ? HTAMethodLabels.get(key) : null;
        return entry ? (entry.rowLabel || entry.label) : fallback;
    }

    showUnavailableMethod(methodName) {
        this.app.showToast(`${methodName} is not implemented in this build yet`, 'warning');
    }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    // Wait for main app to initialize
    setTimeout(() => {
        // Check both window.app and window.htaApp for compatibility
        const app = window.app || window.htaApp;
        if (app) {
            window.advancedUI = new AdvancedFeaturesUI(app);
        }
    }, 100);
});

// Export
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AdvancedFeaturesUI };
}

if (typeof window !== 'undefined') {
    window.AdvancedFeaturesUI = AdvancedFeaturesUI;
}
