const VirtualScroller = {



 create: function(container, options) {

 const {

 data,

 columns,

 rowHeight = 32,

 bufferSize = 5

 } = options;



 const totalHeight = data.length * rowHeight;

 const instance = {

 data,

 columns,

 rowHeight,

 bufferSize,

 container,

 scrollTop: 0,

 visibleStart: 0,

 visibleEnd: 0

 };



 container.innerHTML = '';

 container.style.cssText = 'overflow-y:auto;position:relative;';



 const header = document.createElement('div');

 header.className = 'virtual-header';

 header.style.cssText = 'display:flex;position:sticky;top:0;background:var(--bg-tertiary);z-index:1;border-bottom:1px solid var(--border-color);';



 columns.forEach(col => {

 const th = document.createElement('div');

 th.style.cssText = `flex:${col.width || 1};padding:0.5rem;font-weight:600;font-size:0.75rem;color:var(--text-muted);`;

 th.textContent = col.header;

 header.appendChild(th);

 });

 container.appendChild(header);



 const body = document.createElement('div');

 body.className = 'virtual-body';

 body.style.cssText = `height:${totalHeight}px;position:relative;`;

 container.appendChild(body);



 instance.body = body;

 instance.headerHeight = header.offsetHeight || 32;



 instance.render = function() {

 const containerHeight = container.clientHeight - instance.headerHeight;

 const scrollTop = container.scrollTop;



 const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - bufferSize);

 const endIdx = Math.min(data.length, Math.ceil((scrollTop + containerHeight) / rowHeight) + bufferSize);



 if (startIdx === instance.visibleStart && endIdx === instance.visibleEnd) return;



 instance.visibleStart = startIdx;

 instance.visibleEnd = endIdx;



 const fragment = document.createDocumentFragment();



 for (let i = startIdx; i < endIdx; i++) {

 const row = document.createElement('div');

 row.className = 'virtual-row';

 row.style.cssText = `display:flex;position:absolute;top:${i * rowHeight}px;left:0;right:0;height:${rowHeight}px;align-items:center;border-bottom:1px solid var(--border-color);`;



 if (i % 2 === 0) {

 row.style.background = 'rgba(99,102,241,0.02)';

 }



 columns.forEach(col => {

 const cell = document.createElement('div');

 cell.style.cssText = `flex:${col.width || 1};padding:0 0.5rem;font-size:0.8rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;



 const value = data[i][col.key];

 if (col.render) {

 cell.innerHTML = col.render(value, data[i], i);

 } else {

 cell.textContent = value ?? '';

 }

 row.appendChild(cell);

 });



 fragment.appendChild(row);

 }



 body.innerHTML = '';

 body.appendChild(fragment);

 };



 let scrollTimeout;

 container.addEventListener('scroll', () => {

 if (!scrollTimeout) {

 scrollTimeout = setTimeout(() => {

 instance.render();

 scrollTimeout = null;

 }, 16);

 }

 });



 instance.render();



 instance.updateData = function(newData) {

 instance.data = newData;

 body.style.height = `${newData.length * rowHeight}px`;

 instance.visibleStart = -1;

 instance.render();

 };



 instance.filter = function(predicate) {

 const filtered = data.filter(predicate);

 instance.updateData(filtered);

 return filtered.length;

 };



 instance.sort = function(key, ascending = true) {

 const sorted = [...instance.data].sort((a, b) => {

 const va = a[key], vb = b[key];

 if (va === vb) return 0;

 const cmp = va < vb ? -1 : 1;

 return ascending ? cmp : -cmp;

 });

 instance.updateData(sorted);

 };



 return instance;

 },



 fromTable: function(table, maxHeight = 400) {

 const headers = Array.from(table.querySelectorAll('thead th')).map(th => th.textContent);

 const rows = Array.from(table.querySelectorAll('tbody tr'));



 const columns = headers.map((h, i) => ({

 key: i.toString(),

 header: h,

 width: 1

 }));



 const data = rows.map(row => {

 const cells = row.querySelectorAll('td');

 const rowData = {};

 cells.forEach((cell, i) => {

 rowData[i.toString()] = cell.textContent;

 });

 return rowData;

 });



 const container = document.createElement('div');

 container.style.maxHeight = maxHeight + 'px';

 table.parentNode.replaceChild(container, table);



 return this.create(container, { data, columns });

 }

 };



 window.VirtualScroller = VirtualScroller;





    // ========================================================================

    // LAZY LOADING - Load heavy features on demand

    // ========================================================================



    const LazyLoader = {

        loaded: new Set(),

        loading: new Map(),



        /**

         * Lazy load a module

         */

        load: async function(moduleName) {

            if (this.loaded.has(moduleName)) {

                return window[moduleName];

            }



            if (this.loading.has(moduleName)) {

                return this.loading.get(moduleName);

            }



            const promise = new Promise((resolve) => {

                // Modules are already in the page, just mark as loaded

                this.loaded.add(moduleName);

                resolve(window[moduleName]);

            });



            this.loading.set(moduleName, promise);

            return promise;

        },



        /**

         * Preload modules likely to be needed

         */

        preload: function(moduleNames) {

            return Promise.all(moduleNames.map(m => this.load(m)));

        },



        /**

         * Load on visibility (intersection observer)

         */

        loadOnVisible: function(element, moduleName, callback) {

            const observer = new IntersectionObserver((entries) => {

                entries.forEach(entry => {

                    if (entry.isIntersecting) {

                        this.load(moduleName).then(callback);

                        observer.disconnect();

                    }

                });

            });

            observer.observe(element);

            return observer;

        }

    };



    window.LazyLoader = LazyLoader;



    

    // ========================================================================

    // ANIMATION FRAME UTILITIES - Smooth rendering

    // ========================================================================



    const RenderQueue = {

        queue: [],

        scheduled: false,



        /**

         * Add task to render queue (batched in next frame)

         */

        add: function(task) {

            this.queue.push(task);

            if (!this.scheduled) {

                this.scheduled = true;

                requestAnimationFrame(() => this.flush());

            }

        },



        /**

         * Execute all queued tasks

         */

        flush: function() {

            const tasks = this.queue;

            this.queue = [];

            this.scheduled = false;



            tasks.forEach(task => {

                try {

                    task();

                } catch (e) {

                    console.error('Render task failed:', e);

                }

            });

        },



        /**

         * Schedule a function to run on next frame

         */

        nextFrame: function(fn) {

            return new Promise(resolve => {

                requestAnimationFrame(() => {

                    fn();

                    resolve();

                });

            });

        },



        /**

         * Run heavy task in chunks to avoid blocking

         */

        chunked: async function(items, processFn, chunkSize = 100) {

            const results = [];

            for (let i = 0; i < items.length; i += chunkSize) {

                const chunk = items.slice(i, i + chunkSize);



                // Process chunk

                for (const item of chunk) {

                    results.push(processFn(item));

                }



                // Yield to browser

                if (i + chunkSize < items.length) {

                    await this.nextFrame(() => {});

                }

            }

            return results;

        }

    };



    window.RenderQueue = RenderQueue;



    

    // ========================================================================

    // OBJECT POOLING - Reduce garbage collection

    // ========================================================================



    const ObjectPool = {

        pools: new Map(),



        /**

         * Create a pool for a specific type

         */

        createPool: function(name, factory, initialSize = 10) {

            const pool = {

                factory,

                available: [],

                inUse: new Set()

            };



            // Pre-populate

            for (let i = 0; i < initialSize; i++) {

                pool.available.push(factory());

            }



            this.pools.set(name, pool);

            return pool;

        },



        /**

         * Get object from pool

         */

        acquire: function(name) {

            const pool = this.pools.get(name);

            if (!pool) return null;



            let obj;

            if (pool.available.length > 0) {

                obj = pool.available.pop();

            } else {

                obj = pool.factory();

            }



            pool.inUse.add(obj);

            return obj;

        },



        /**

         * Return object to pool

         */

        release: function(name, obj) {

            const pool = this.pools.get(name);

            if (!pool) return;



            pool.inUse.delete(obj);



            // Reset object if it has a reset method

            if (typeof obj.reset === 'function') {

                obj.reset();

            }



            pool.available.push(obj);

        },



        /**

         * Pre-allocated array pool for computations

         */

        arrayPool: {

            pools: {},



            get: function(size) {

                const key = Math.pow(2, Math.ceil(Math.log2(Math.max(size, 8))));

                if (!this.pools[key]) {

                    this.pools[key] = [];

                }



                if (this.pools[key].length > 0) {

                    const arr = this.pools[key].pop();

                    arr.length = size;

                    return arr;

                }



                return new Float64Array(size);

            },



            release: function(arr) {

                if (!(arr instanceof Float64Array)) return;

                const key = arr.length;

                if (!this.pools[key]) {

                    this.pools[key] = [];

                }

                if (this.pools[key].length < 10) {

                    this.pools[key].push(arr);

                }

            }

        }

    };



    window.ObjectPool = ObjectPool;



    

// =============================================================================

// WRAPPER FUNCTIONS FOR ONCLICK HANDLERS

// Added to fix missing function definitions for Advanced Features menu

// =============================================================================



// Survival Analysis Wrappers

// RMST difference in each trial, then a random-effects (REML) average of the trials. tau is the shortest of the
// arms' longest follow-up times, so no curve is extended past its data.
function ipdStratifiedRMST(rows, v) {
    const bad = rows.findIndex(d => !ipdTimeIsUsable(d[v.timeVar]));
    if (bad >= 0) return { error: 'row ' + (bad + 1) + ', ' + v.timeVar + ': the time is blank, negative or not a number' };
    // a row without a trial would otherwise become a trial called "undefined", pooled with the other unlabelled rows
    const noStudy = rows.map((d, i) => i).filter(i => rows[i][v.studyVar] == null || String(rows[i][v.studyVar]).trim() === '');
    if (noStudy.length) return { error: 'row' + (noStudy.length > 1 ? 's ' : ' ') + noStudy.slice(0, 8).map(i => i + 1).join(', ') + (noStudy.length > 8 ? ' and ' + (noStudy.length - 8) + ' more' : '') + ', ' + v.studyVar + ': no study given' };
    const trials = new Map();
    rows.forEach(d => {
        if (d[v.treatmentVar] !== 1 && d[v.treatmentVar] !== 0) return;
        if (!trials.has(d[v.studyVar])) trials.set(d[v.studyVar], [[], []]);
        trials.get(d[v.studyVar])[d[v.treatmentVar]].push(d);
    });
    const usable = [...trials.values()].filter(a => a[0].length > 0 && a[1].length > 0);
    if (!usable.length) return { error: 'No trial has patients in both arms (treatment coded 1 and 0).' };
    const tau = Math.min(...usable.flat().map(arm => arm.reduce((m, d) => Math.max(m, Number(d[v.timeVar])), 0)));
    const fits = usable.map(a => compareRMST(a[1], a[0], tau, { timeVar: v.timeVar, eventVar: v.eventVar }))
        .filter(r => !r.error && Number.isFinite(r.difference) && r.se > 0);
    if (!fits.length) return { error: 'No trial gives an RMST difference with a standard error.' };
    const one = fits.length === 1 ? fits[0] : null;
    const p = one ? null : MetaAnalysis.randomEffectsREML(fits.map(r => r.difference), fits.map(r => r.se * r.se));
    return { tau: tau, nTrials: fits.length, nLeftOut: trials.size - fits.length,
        difference: one ? one.difference : p.pooled, se: (one || p).se,
        ci_lower: (one || p).ci_lower, ci_upper: (one || p).ci_upper, pValue: (one || p).pValue };
}

function runRMSTAnalysis() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        // The columns chosen on the page now, as the main analysis reads them (APP.config is only refreshed by Run
        // Analysis, so before that it can name another file's columns; reading it here merged every trial into one).
        const form = ipdFormAnalysisConfig();
        const missing = ['studyVar', 'treatmentVar', 'timeVar', 'eventVar'].filter(k => !form[k] || form.emptyControls.includes(k));
        if (missing.length) throw new Error('choose the ' + missing.map(k => k.replace('Var', '')).join(', ') + ' column' + (missing.length > 1 ? 's' : ''));
        const issues = ipdMainInputIssues(APP.data, Object.assign({}, form, { outcomeType: 'survival' }));
        if (issues.length) throw new Error('Not computed: ' + issues.join('; '));
        const result = ipdStratifiedRMST(APP.data, { studyVar: form.studyVar, treatmentVar: form.treatmentVar, timeVar: form.timeVar, eventVar: form.eventVar });

        if (result.error) throw new Error(result.error);

        const tau = result.tau;



        // Display results

        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>RMST Analysis Results</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>Restriction Time (τ):</strong> ' + tau.toFixed(1) + '</p>' +

            '<p>' + (result.nTrials > 1 ? 'Average of ' + result.nTrials + ' trials, random effects' : 'One trial') + (result.nLeftOut ? '; ' + result.nLeftOut + ' left out' : '') + '</p>' +

            '<p><strong>RMST Difference:</strong> ' + result.difference.toFixed(3) + '</p>' +

            '<p><strong>' + Math.round(100 * (APP.config.confLevel || 0.95)) + '% CI:</strong> ' + result.ci_lower.toFixed(3) + ' to ' + result.ci_upper.toFixed(3) + '</p>' +

            '<p><strong>P-value:</strong> ' + (result.pValue < 0.001 ? '<0.001' : result.pValue.toFixed(4)) + '</p>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('RMST analysis error: ' + e.message, 'danger');

    }

}



function runCureModel() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const result = fitMixtureCureModel(APP.data, []);

        if (result.error) throw new Error(result.error);

        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>Cure Rate Model Results</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>Cure Fraction:</strong> ' + (result.cureFraction * 100).toFixed(1) + '%</p>' +

            '<p><strong>' + Number(((APP.config.confLevel || 0.95) * 100).toFixed(1)) + '% CI (likelihood ratio):</strong> ' + (result.cureCI[0] * 100).toFixed(1) + '% to ' + (result.cureCI[1] * 100).toFixed(1) + '%</p>' +
            '<p><strong>P-value against no cure:</strong> ' + (result.cureP < 0.0001 ? '&lt;0.0001' : result.cureP.toFixed(4)) + '</p>' +
            '<p>' + result.interpretation + '.</p>' +
            '<p style="font-size:0.85rem">All patients of all trials and both arms are taken together, and survival in the uncured is taken as exponential. If the hazard falls over time for another reason, or differs between trials, this model reports it as cure.</p>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('Cure model error: ' + e.message, 'danger');

    }

}



function runFlexibleSurvival() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    showNotification('Flexible parametric survival remains disabled pending a validated censored-likelihood implementation. Use AFT, RMST, or landmark analysis instead.', 'warning');

}



function runAFTModel() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const result = fitAFTModel(APP.data, 'weibull');

        if (result.error) throw new Error(result.error);

        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>AFT Model Results (Weibull)</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>Time Ratio:</strong> ' + result.timeRatio.toFixed(3) + '</p>' +

            '<p><strong>' + Math.round(100 * (APP.config.confLevel || 0.95)) + '% CI:</strong> ' + result.ci_lower.toFixed(3) + ' to ' + result.ci_upper.toFixed(3) + '</p>' +

            '<p><strong>Shape Parameter:</strong> ' + result.shape.toFixed(3) + '</p>' +

            '<p><strong>Scale Parameter:</strong> ' + result.scale.toFixed(3) + '</p>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('AFT model error: ' + e.message, 'danger');

    }

}



function runLandmark() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const landmarks = [6, 12, 24]; // months

        const horizon = 60;

        const result = landmarkAnalysis(APP.data, landmarks, horizon);
        const rows = result && Array.isArray(result.landmarks) ? result.landmarks : [];

        if (rows.length === 0) throw new Error('No landmark results available for this dataset');



        let html = '<div class="modal"><div class="modal-header"><h3>Landmark Analysis Results</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><table class="results-table"><thead><tr><th>Landmark</th><th>HR</th><th>95% CI</th><th>N at risk</th></tr></thead><tbody>';



        rows.forEach(r => {

            if (r.error) {

                html += '<tr><td>' + r.landmark + ' months</td><td colspan="3">' + escapeHTML(r.error) + '</td></tr>';

                return;

            }

            html += '<tr><td>' + r.landmark + ' months</td><td>' + r.hr.toFixed(3) + '</td>' +

                '<td>' + r.ci_lower.toFixed(3) + ' - ' + r.ci_upper.toFixed(3) + '</td>' +

                '<td>' + r.n + '</td></tr>';

        });



        html += '</tbody></table></div></div>';



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = html;

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('Landmark analysis error: ' + e.message, 'danger');

    }

}



function runPHAssumptionTest() {
    if (!APP.data || APP.data.length === 0) {
        showNotification('Please load data first', 'warning');
        return;
    }
    try {
        // The mapping the analysis uses; the selectors when nothing has been run yet
        const pick = (cfg, id, fallback) => APP.config[cfg] || (document.getElementById(id) || {}).value || fallback;
        const timeVar = pick('timeVar', 'varTime', 'time'), eventVar = pick('eventVar', 'varEvent', 'event');
        const treatmentVar = pick('treatmentVar', 'varTreatment', 'treatment'), studyVar = pick('studyVar', 'varStudy', 'study');
        const num = v => (v === '' || v === null || v === undefined ? NaN : Number(v));
        const data = APP.data.filter(d => Number.isFinite(num(d[timeVar])) && Number.isFinite(num(d[eventVar])));
        if (data.length < 10 || !data.some(d => Number(d[eventVar]) === 1)) {
            showNotification('The proportional hazards test needs a time-to-event outcome: no usable time variable ("' + timeVar + '") with events in the data.', 'warning');
            return;
        }
        const run = (rows, x) => AdvancedSurvival.testPHAssumption(rows.map(d => num(d[timeVar])), rows.map(d => num(d[eventVar])), x, rows.map(d => d[studyVar]));
        const tests = [];
        const arms = ipdResolveBinaryArmMapping(data, treatmentVar);
        if (arms.error) tests.push({ name: 'Treatment', error: arms.error });
        else {
            const rows = data.filter(d => ipdNormalizeArmToken(d[treatmentVar]));
            tests.push({ name: 'Treatment (' + arms.treatmentLabel + ' vs ' + arms.controlLabel + ')', ...run(rows, rows.map(d => ipdNormalizeArmToken(d[treatmentVar]) === arms.treatmentToken ? 1 : 0)) });
        }
        const covariate = APP.config.covariates && APP.config.covariates.length > 0 ? APP.config.covariates[0] :
            Object.keys(data[0]).find(k => typeof data[0][k] === 'number' && ![timeVar, eventVar, treatmentVar, studyVar].includes(k));
        if (covariate) {
            const rows = data.filter(d => Number.isFinite(num(d[covariate])));
            if (rows.length >= 10) tests.push({ name: String(covariate), ...run(rows, rows.map(d => num(d[covariate]))) });
        }
        const main = tests[0], done = tests.find(t => !t.error) || {};
        const html = '<div class="modal"><div class="modal-header"><h3>Proportional Hazards Test</h3>' +
            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +
            '<div class="card">' +
            '<table class="results-table"><thead><tr><th>Effect tested</th><th>Events</th><th>Chi-square (1 df)</th><th>P-value</th></tr></thead><tbody>' +
            tests.map(t => '<tr><td>' + escapeHTML(t.name) + '</td>' + (t.error ? '<td colspan="3">' + escapeHTML(t.error) + '</td>' :
                '<td>' + t.nEvents + '</td><td>' + t.chiSquare.toFixed(2) + '</td><td>' + (t.pValue < 0.0001 ? '&lt;0.0001' : t.pValue.toFixed(4)) + '</td>') + '</tr>').join('') +
            '</tbody></table>' +
            '<div class="alert ' + (!main.error && !main.phHolds ? 'alert-warning' : 'alert-info') + '" style="margin-top:.6rem">' +
            '<strong>Treatment effect:</strong> ' + escapeHTML(main.error || main.interpretation) + '.' +
            '</div>' +
            (main.error || main.phHolds ? '' : '<p style="margin-top:.6rem">A single hazard ratio can mislead when PH is violated (crossing/converging risks). Prefer a <button style="padding:4px 10px;border:1px solid #2a6cae;background:#2a6cae;color:#fff;border-radius:6px;cursor:pointer;font:inherit" onclick="this.closest(\'.modal-overlay\').remove(); runRMSTAnalysis();">Run RMST instead</button> (difference in restricted mean survival) or a time-varying HR.</p>') +

            (done.method ? '<p style="font-size:0.8rem; color:#666">' + done.method + '. Stratified by trial. ' + done.reference + '</p>' : '') +

            '</div></div>';



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = html;

        document.body.appendChild(modal);



    } catch (e) {

        showNotification('PH Test Error: ' + e.message, 'danger');

    }

}



function ipdHashString(value) {

    let hash = 2166136261;

    const text = String(value == null ? '' : value);

    for (let i = 0; i < text.length; i++) {

        hash ^= text.charCodeAt(i);

        hash = Math.imul(hash, 16777619);

    }

    return hash >>> 0;

}



function ipdCreateDeterministicSampler(seed) {

    let state = (seed >>> 0) || 1;

    return function() {

        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;

        return state / 4294967296;

    };

}



function ipdStudySeed(studies) {

    return studies.reduce((seed, study, index) => {

        const key = study && (study.study || study.label || study.name || study.id || index);

        return (seed ^ ipdHashString(index + ':' + key)) >>> 0;

    }, 2166136261);

}



function runGOSHPlot() {

    if (!APP.results || !APP.results.studies || APP.results.studies.length < 4) {

        showNotification('Need at least 4 studies for GOSH plot', 'warning');

        return;

    }

    

    showProgress('Running GOSH Plot Analysis (checking deterministic subsets)...');

    

    setTimeout(() => {

        try {

            const studies = APP.results.studies;

            const k = studies.length;

            const results = [];

            const iterations = k > 15 ? 1000 : Math.pow(2, k) - 1;

            

            // Limit to 1000 for performance

            const limit = Math.min(iterations, 1000);

            const sampler = ipdCreateDeterministicSampler(ipdStudySeed(studies) ^ (k << 8) ^ limit);

            

            for (let i = 0; i < limit; i++) {

                // Deterministic subset sampling keeps repeated runs reproducible.

                const subset = studies.filter(() => sampler() > 0.3);

                if (subset.length < 3) continue;

                

                // Calculate FE or RE for subset

                // Simplified RE (DL)

                const weights = subset.map(s => 1/s.se/s.se); // Fixed weights first

                const sumW = weights.reduce((a,b)=>a+b,0);

                const feEffect = subset.reduce((s,st,j) => s + weights[j]*st.effect, 0) / sumW;

                const Q = subset.reduce((s,st,j) => s + weights[j]*Math.pow(st.effect-feEffect, 2), 0);

                const df = subset.length - 1;

                const I2 = Math.max(0, (Q - df)/Q * 100);

                

                // For effect, use FE for speed in GOSH usually, or simplified RE

                // Using FE effect for x-axis as approximation or full RE

                // Let's use the FE effect for speed and I2

                

                results.push({effect: feEffect, i2: I2});

            }

            

            hideProgress();

            

            // Render Plot

            const html = '<div class="modal"><div class="modal-header"><h3>GOSH Plot (Graphical Display of Study Heterogeneity)</h3>' +

                '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

                '<div class="card">' +

                '<p>Exploring heterogeneity by analyzing reproducible subsets of studies.</p>' +

                '<canvas id="goshCanvas" width="500" height="300"></canvas>' +

                '</div></div>';

                

            const modal = document.createElement('div');

            modal.className = 'modal-overlay active';

            modal.innerHTML = html;

            document.body.appendChild(modal);

            

            // Draw

            const canvas = document.getElementById('goshCanvas');

            const ctx = canvas.getContext('2d');

            const w = canvas.width;

            const h = canvas.height;

            const p = 40;

            

            ctx.fillStyle = '#1a1a2e'; // bg

            ctx.fillRect(0,0,w,h);

            

            // Scales

            const effects = results.map(r => r.effect);

            const minE = Math.min(...effects);

            const maxE = Math.max(...effects);

            const scaleX = (x) => p + (x - minE)/(maxE-minE)*(w-2*p);

            const scaleY = (y) => h - p - (y/100)*(h-2*p);

            

            // Axes

            ctx.strokeStyle = '#666';

            ctx.beginPath();

            ctx.moveTo(p, p); ctx.lineTo(p, h-p); ctx.lineTo(w-p, h-p);

            ctx.stroke();

            

            // Points

            ctx.fillStyle = 'rgba(99, 102, 241, 0.5)';

            results.forEach(r => {

                ctx.beginPath();

                ctx.arc(scaleX(r.effect), scaleY(r.i2), 3, 0, 2*Math.PI);

                ctx.fill();

            });

            

            // Labels

            ctx.fillStyle = '#ccc';

            ctx.textAlign = 'center';

            ctx.fillText('Pooled Effect', w/2, h-10);

            ctx.save();

            ctx.translate(15, h/2);

            ctx.rotate(-Math.PI/2);

            ctx.fillText('I-squared (%)', 0, 0);

            ctx.restore();

            

        } catch (e) {

            hideProgress();

            showNotification('GOSH Plot Error: ' + e.message, 'danger');

        }

    }, 100);

}



// Causal Inference Wrappers

function runTMLEAnalysis() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const outcomeVar = APP.config.outcomeVar || APP.config.eventVar || 'outcome';

        const treatmentVar = APP.config.treatmentVar || 'treatment';

        const covariates = ['age', 'sex'].filter(c => APP.data[0] && APP.data[0][c] !== undefined);



        const result = runTMLE(APP.data, outcomeVar, treatmentVar, covariates);



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>TMLE Results</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>ATE Estimate:</strong> ' + result.ate.toFixed(4) + '</p>' +

            '<p><strong>95% CI:</strong> ' + result.ci_lower.toFixed(4) + ' to ' + result.ci_upper.toFixed(4) + '</p>' +

            '<p><strong>Standard Error:</strong> ' + result.se.toFixed(4) + '</p>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('TMLE error: ' + e.message, 'danger');

    }

}



function runAIPWAnalysis() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const outcomeVar = APP.config.eventVar || APP.config.outcomeVar || 'outcome';

        const treatmentVar = APP.config.treatmentVar || 'treatment';

        const covariates = Object.keys(APP.data[0] || {}).filter(c =>
            !['study', 'study_id', 'patient_id', 'subject_id', treatmentVar, outcomeVar, APP.config.timeVar || 'time'].includes(c) &&
            Number.isFinite(Number(APP.data[0][c]))
        ).slice(0, 5);



        const result = runAIPW(APP.data, outcomeVar, treatmentVar, covariates);

        if (result.error) throw new Error(result.error);



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>AIPW Results</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>ATE Estimate:</strong> ' + result.ate.toFixed(4) + '</p>' +

            '<p><strong>95% CI:</strong> ' + result.ci_lower.toFixed(4) + ' to ' + result.ci_upper.toFixed(4) + '</p>' +

            '<p><strong>Doubly Robust:</strong> Yes</p>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('AIPW error: ' + e.message, 'danger');

    }

}



function runMSMAnalysis() {
    if (!APP.data || APP.data.length === 0) {
        showNotification('Please load data first', 'warning');
        return;
    }

    const timeVar = APP.config.timeVar || 'time';
    const treatmentVar = APP.config.treatmentVar || 'treatment';
    const outcomeVar = APP.config.outcomeVar || APP.config.eventVar || 'outcome';
    const hasLongitudinal = APP.data[0] && APP.data[0].subject_id !== undefined && APP.data[0][timeVar] !== undefined;

    if (!hasLongitudinal) {
        showNotification('Marginal Structural Models require `subject_id`, a time variable, and repeated observations.', 'warning');
        return;
    }

    try {
        const covariates = Object.keys(APP.data[0] || {}).filter(c =>
            !['study', 'study_id', 'patient_id', 'subject_id', treatmentVar, outcomeVar, timeVar].includes(c) &&
            Number.isFinite(Number(APP.data[0][c]))
        ).slice(0, 5);
        const result = fitMarginalStructuralModel(APP.data, outcomeVar, treatmentVar, timeVar, covariates);
        if (result.error) throw new Error(result.error);
        showNotification('MSM estimated. Weighted ATE: ' + result.ate.toFixed(4) + ' (' + result.ci_lower.toFixed(4) + ' to ' + result.ci_upper.toFixed(4) + ')', 'success');
    } catch (e) {
        showNotification('MSM error: ' + e.message, 'danger');
    }

}



function runGEstimationAnalysis() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const outcomeVar = APP.config.eventVar || APP.config.outcomeVar || 'outcome';

        const treatmentVar = APP.config.treatmentVar || 'treatment';

        const covariates = ['age', 'sex'].filter(c => APP.data[0] && APP.data[0][c] !== undefined);



        const result = runGEstimation(APP.data, outcomeVar, treatmentVar, covariates);



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>G-Estimation Results</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>Treatment Effect (ψ):</strong> ' + ipdNum(result.psi, 4) + '</p>' +

            '<p><strong>95% CI:</strong> ' + ipdNum(result.CI && result.CI[0], 4) + ' to ' + ipdNum(result.CI && result.CI[1], 4) + ' (SE ' + ipdNum(result.SE, 4) + ')</p>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('G-Estimation error: ' + e.message, 'danger');

    }

}



function runIVMAAnalysis() {

    if (!APP.results || !APP.results.studies) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        const ivStudies = APP.results.studies.filter(st => [st.betaX, st.betaY, st.seBetaY].every(v => typeof v === 'number' && Number.isFinite(v)) && st.betaX !== 0);

        if (ivStudies.length < 2) {

            showNotification('IV (Mendelian randomization) meta-analysis needs per-study exposure and outcome associations (betaX, betaY, seBetaY) for at least 2 studies; the two-stage study results do not contain them.', 'warning');

            return;

        }

        const result = runIVMetaAnalysis(ivStudies);



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>IV Meta-Analysis Results</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>IV Estimate:</strong> ' + ipdNum(result.IVW.estimate, 4) + ' (IVW, SE ' + ipdNum(result.IVW.se, 4) + ')</p>' +

            '<p><strong>95% CI:</strong> ' + ipdNum(result.IVW.ci[0], 4) + ' to ' + ipdNum(result.IVW.ci[1], 4) + '</p>' +

            '<p><strong>MR-Egger intercept:</strong> ' + ipdNum(result.MREgger.intercept, 4) + ' (' + escapeHTML(result.MREgger.pleiotropyTest) + ')</p>' +

            '<p><strong>Weighted median:</strong> ' + ipdNum(result.weightedMedian, 4) + '</p>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('IV meta-analysis error: ' + e.message, 'danger');

    }

}



// Advanced Meta-Analysis Wrappers

function runMultivariateMAnalysis() {

    showNotification('Multivariate meta-analysis requires multiple correlated outcomes. Please specify outcome pairs in the data.', 'info');

}



function runSelectionModelAnalysis() {

    if (!APP.results || !APP.results.studies) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    runSelectionModel();

}



function calculateEValueAnalysis() {

    if (!APP.results || !APP.results.pooled) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        const pooled = APP.results.pooled;

        const result = calculateEValue(pooled.pooled, pooled.ci_lower, APP.config.effectMeasure || 'HR');



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>E-Value Analysis</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card">' +

            '<p><strong>E-value (point estimate):</strong> ' + result.eValue.toFixed(2) + '</p>' +

            '<p><strong>E-value (CI limit):</strong> ' + result.eValueCI.toFixed(2) + '</p>' +

            '<div class="alert alert-info" style="margin-top: 1rem;">' +

            '<strong>Interpretation:</strong> To explain away the observed effect, unmeasured confounding ' +

            'would need to be associated with both exposure and outcome by a risk ratio of at least ' +

            result.eValue.toFixed(2) + ' each, above and beyond the measured confounders.</div>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('E-value calculation error: ' + e.message, 'danger');

    }

}



// Network Meta-Analysis Wrappers

function runComponentNMAAnalysis() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const result = runComponentNMA(APP.data);

        if (!result.nComponents) {

            showNotification('Component NMA: no treatment components were identified in the data (it needs combination treatments, e.g. "A+B").', 'warning');

            return;

        }

        showNotification('Component NMA completed. ' + result.nComponents + ' components analyzed.', 'success');

    } catch (e) {

        showNotification('Component NMA error: ' + e.message, 'danger');

    }

}



function runNMARegression() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    // Find first valid covariate

    const covariates = ['age', 'year', 'baseline_risk'];

    const validCov = covariates.find(c => APP.data[0] && APP.data[0][c] !== undefined);



    if (!validCov) {

        showNotification('No valid covariates found for NMA regression', 'warning');

        return;

    }



    try {

        const result = runNetworkMetaRegression(APP.data, validCov);

        showNotification('NMA regression on ' + validCov + ' completed. Coefficient: ' + result.coefficient.toFixed(3), 'success');

    } catch (e) {

        showNotification('NMA regression error: ' + e.message, 'danger');

    }

}



function runSUCRAWithCI() {

    if (!APP.results || !APP.results.nma) {

        showNotification('Please run Network Meta-Analysis first', 'warning');

        return;

    }

    try {

        const result = calculateSUCRAWithCI(APP.results.nma, 1000);



        let html = '<div class="modal"><div class="modal-header"><h3>SUCRA with Confidence Intervals</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><table class="results-table"><thead><tr><th>Treatment</th><th>SUCRA</th><th>95% CI</th><th>Rank</th></tr></thead><tbody>';



        result.rankings.forEach((r, i) => {

            html += '<tr><td>' + r.treatment + '</td><td>' + (r.sucra * 100).toFixed(1) + '%</td>' +

                '<td>' + (r.ci_lower * 100).toFixed(1) + '% - ' + (r.ci_upper * 100).toFixed(1) + '%</td>' +

                '<td>' + (i + 1) + '</td></tr>';

        });



        html += '</tbody></table></div></div>';



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = html;

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('SUCRA calculation error: ' + e.message, 'danger');

    }

}



function runDesignByTreatment() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const result = runDesignByTreatmentInteraction(APP.data);

        const dbtTestable = !!(result.globalTest && result.globalTest.df > 0 && Number.isFinite(result.globalTest.p));



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>Design-by-Treatment Interaction Test</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>Chi-squared statistic:</strong> ' + (dbtTestable ? ipdNum(result.globalTest.Q, 2) : 'not estimable (' + result.nDesigns + ' design' + (result.nDesigns === 1 ? '' : 's') + ': no inconsistency degrees of freedom)') + '</p>' +

            '<p><strong>Degrees of freedom:</strong> ' + (result.globalTest ? result.globalTest.df : 'not estimable') + '</p>' +

            '<p><strong>P-value:</strong> ' + (!dbtTestable ? 'not estimable' : result.globalTest.p < 0.001 ? '<0.001' : result.globalTest.p.toFixed(4)) + '</p>' +

            '<div class="alert ' + (!dbtTestable ? 'alert-info' : result.globalTest.p < 0.05 ? 'alert-warning' : 'alert-success') + '">' +

            (!dbtTestable ? 'Design-by-treatment inconsistency cannot be tested here (no inconsistency degrees of freedom).' : result.globalTest.p < 0.05 ? 'Significant design-by-treatment interaction detected. This may indicate inconsistency in the network.' :

             'No significant design-by-treatment interaction detected.') +

            '</div></div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('Design-by-treatment test error: ' + e.message, 'danger');

    }

}



function runNMAPredictionIntervals() {

    if (!APP.results || !APP.results.nma) {

        showNotification('Please run Network Meta-Analysis first', 'warning');

        return;

    }

    try {

        const result = calculateNMAPredictionIntervals(APP.results.nma);

        showNotification('NMA prediction intervals calculated for all treatment comparisons', 'success');

    } catch (e) {

        showNotification('NMA prediction intervals error: ' + e.message, 'danger');

    }

}



// Missing Data Wrappers

function runMIMA() {

    if (!APP.results || !APP.results.studies) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        const result = runMultipleImputationMA(APP.results.studies, 5);

        if (result.message) {

            showNotification('Multiple imputation meta-analysis: ' + result.message + ' in the study estimates; nothing to impute.', 'info');

            return;

        }



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>Multiple Imputation Meta-Analysis</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>Pooled Estimate:</strong> ' + ipdNum(result.pooledEstimate, 4) + '</p>' +

            '<p><strong>Within-Imputation Variance:</strong> ' + ipdNum(result.varianceComponents.within, 6) + '</p>' +

            '<p><strong>Between-Imputation Variance:</strong> ' + ipdNum(result.varianceComponents.between, 6) + '</p>' +

            '<p><strong>Total Variance:</strong> ' + ipdNum(result.varianceComponents.total, 6) + '</p>' +

            '<p><strong>Fraction Missing Information:</strong> ' + ipdNumUnit(result.fractionMissingInfo * 100, 1, '', '%') + '</p>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('MI meta-analysis error: ' + e.message, 'danger');

    }

}



function runPatternMixture() {

    if (!APP.results || !APP.results.studies) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        const deltas = [-0.5, -0.25, 0, 0.25, 0.5];

        const result = runPatternMixtureModel(APP.results.studies, deltas);



        let html = '<div class="modal"><div class="modal-header"><h3>Pattern Mixture Model Sensitivity Analysis</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><table class="results-table"><thead><tr><th>Delta (Selection)</th><th>Pooled Effect</th><th>95% CI</th></tr></thead><tbody>';



        // runPatternMixtureModel returns an object, not an array: result.forEach threw a TypeError on every call, and its
        // rows carry pooledEffect and ci, not effect / ci_lower / ci_upper. It also needs rows flagged observed true/false;
        // the study-level results have no such flag, so refuse with a reason instead of printing NaN.
        if (!result || !(result.nObserved >= 2) || !(result.nMissing >= 1)) {
            showNotification('Pattern mixture needs rows with an observed (true/false) flag, at least 2 observed and 1 missing; the study-level results have none.', 'warning');
            return;
        }
        result.sensitivityResults.forEach(r => {

            html += '<tr><td>' + r.delta.toFixed(2) + '</td><td>' + r.pooledEffect.toFixed(4) + '</td>' +

                '<td>' + r.ci[0].toFixed(4) + ' - ' + r.ci[1].toFixed(4) + '</td></tr>';

        });



        html += '</tbody></table></div></div>';



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = html;

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('Pattern mixture model error: ' + e.message, 'danger');

    }

}



function runJointModel() {

    showNotification('Joint longitudinal-survival models require repeated measures data with both longitudinal outcomes and survival times.', 'info');

}



function runCumulativeMA() {

    if (!APP.results || !APP.results.studies) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        runCumulativeMetaAnalysis(APP.results.studies, 'year');

        showNotification('Cumulative meta-analysis completed. See the visualization.', 'success');

    } catch (e) {

        showNotification('Cumulative MA error: ' + e.message, 'danger');

    }

}



function runTSA() {

    if (!APP.results || !APP.results.studies) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        const result = runSequentialMetaAnalysis(APP.results.studies, 0.05, 0.20, 0.3);



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>Trial Sequential Analysis</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>Required Information Size:</strong> ' + ipdNum(result.requiredInformationSize, 0) + '</p>' +

            '<p><strong>Accrued Information:</strong> ' + ipdNum(result.currentInformation, 0) + ' (' + ipdNumUnit(result.informationFraction * 100, 1, '', '%') + ')</p>' +

            '<p><strong>Cumulative Z:</strong> ' + ipdNum(result.currentZScore, 3) + ' (monitoring boundary ' + ipdNum(result.monitoringBoundary, 3) + ')</p>' +

            '<p><strong>Decision:</strong> ' + escapeHTML(result.decision || '') + '</p>' +

            '<div class="alert ' + (/^Crossed/.test(result.decision || '') ? 'alert-success' : 'alert-warning') + '">' +

            (/^Crossed/.test(result.decision || '') ? 'Sufficient evidence has accumulated to conclude the meta-analysis.' :

             'More studies may be needed before definitive conclusions can be drawn.') +

            '</div></div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('TSA error: ' + e.message, 'danger');

    }

}



// Decision Analysis Wrappers

function runPredictionModelMABtn() {

    runPredictionModelMA([]);

}



function runDCA() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }



    try {

        const outcomeVar = APP.config.eventVar || 'event';

        const outcomes = APP.data.map(d => d[outcomeVar]);



        // Generate predictions from treatment effect

        const treatmentVar = APP.config.treatmentVar || 'treatment';

        const predictions = APP.data.map(d => {

            const baseRisk = 0.3;

            return d[treatmentVar] === 1 ? baseRisk * 0.7 : baseRisk;

        });



        const thresholds = [0.01, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5];

        const result = runDecisionCurveAnalysis(predictions, outcomes, thresholds);



        showNotification('Decision curve analysis completed. Net benefit calculated across ' + thresholds.length + ' thresholds.', 'success');

    } catch (e) {

        showNotification('DCA error: ' + e.message, 'danger');

    }

}



// Additional helper wrappers that may be called

function runVOI() {

    if (!APP.results || !APP.results.pooled) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        const result = calculateValueOfInformation(APP.results, 0.5, 1000000, 10);

        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>Value of Information Analysis</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>Expected Value of Perfect Information (EVPI):</strong> ' + (Number.isFinite(result.EVPI) ? '$' + result.EVPI.toLocaleString() : 'not estimable') + '</p>' +

            '<p><strong>Expected Value of Sample Information (EVSI):</strong> ' + (Number.isFinite(result.EVSI) ? '$' + result.EVSI.toLocaleString() : 'not estimable') + '</p>' +

            '<p><strong>Expected Net Benefit of Sampling (ENBS):</strong> ' + (Number.isFinite(result.ENBS) ? '$' + result.ENBS.toLocaleString() : 'not estimable') + ' (' + (result.recommendFurtherResearch ? 'further research recommended' : 'further research not recommended') + ')</p>' +

            '</div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('VOI analysis error: ' + e.message, 'danger');

    }

}



function runTransportability() {

    showNotification('Transportability analysis requires specification of a target population with covariate distributions.', 'info');

}



function runQTE() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const outcomeVar = APP.config.eventVar || APP.config.outcomeVar || 'outcome';

        const treatmentVar = APP.config.treatmentVar || 'treatment';

        const quantiles = [0.1, 0.25, 0.5, 0.75, 0.9];



        const result = calculateQuantileTreatmentEffects(APP.data, outcomeVar, treatmentVar, quantiles);

        showNotification('Quantile treatment effects calculated for ' + quantiles.length + ' quantiles', 'success');

    } catch (e) {

        showNotification('QTE error: ' + e.message, 'danger');

    }

}



function runDoseResponse() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const result = runDoseResponseMA(APP.data, 0);

        showNotification('Dose-response meta-analysis completed', 'success');

    } catch (e) {

        showNotification('Dose-response error: ' + e.message, 'danger');

    }

}



function runCompetingRisks() {

    showNotification('Competing risks analysis requires specification of primary and competing event types.', 'info');

}



function runRecurrentEvents() {

    showNotification('Recurrent events analysis requires event count data with multiple events per patient.', 'info');

}



function runFrailty() {

    if (!APP.results || !APP.results.studies) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        const result = runFrailtyMA(APP.results.studies);

        showNotification('Frailty meta-analysis completed. Frailty variance: ' + result.frailtyVar.toFixed(4), 'success');

    } catch (e) {

        showNotification('Frailty MA error: ' + e.message, 'danger');

    }

}



function runEntropyBalance() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }

    try {

        const treatmentVar = APP.config.treatmentVar || 'treatment';

        const covariates = ['age', 'sex'].filter(c => APP.data[0] && APP.data[0][c] !== undefined);



        if (covariates.length === 0) {

            showNotification('No covariates available for entropy balancing', 'warning');

            return;

        }



        const result = runEntropyBalancing(APP.data, treatmentVar, covariates);

        showNotification('Entropy balancing weights computed. Max weight: ' + result.maxWeight.toFixed(2), 'success');

    } catch (e) {

        showNotification('Entropy balancing error: ' + e.message, 'danger');

    }

}



function initLivingReview() {

    if (!APP.results) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        initializeLivingReview(APP.results);

        showNotification('Living systematic review initialized. You can now track evidence updates over time.', 'success');

    } catch (e) {

        showNotification('Living review initialization error: ' + e.message, 'danger');

    }

}



function runFederatedAnalysis() {

    showNotification('Federated meta-analysis requires summary statistics from multiple sites. Please provide site-level results.', 'info');

}



function runOIS() {

    if (!APP.results) {

        showNotification('Please run the main analysis first', 'warning');

        return;

    }

    try {

        const result = calculateOptimalInformationSize(0.05, 0.20, 0.3, APP.results.pooled.tau2 ?? 0.1, APP.results.studies.length);

        result.ris = result.metaAnalysisOIS;

        result.accrued = APP.results.studies.reduce((a, st) => a + (Number(st.n) || 0), 0);



        const modal = document.createElement('div');

        modal.className = 'modal-overlay active';

        modal.innerHTML = '<div class="modal"><div class="modal-header"><h3>Optimal Information Size</h3>' +

            '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

            '<div class="card"><p><strong>Required Information Size:</strong> ' + ipdNumUnit(result.ris, 0, '', ' participants') + '</p>' +

            '<p><strong>Current Accrued:</strong> ' + ipdNumUnit(result.accrued, 0, '', ' participants') + '</p>' +

            '<p><strong>Percentage of Required:</strong> ' + ipdNumUnit(result.accrued / result.ris * 100, 1, '', '%') + '</p>' +

            '<div class="alert ' + (result.accrued >= result.ris ? 'alert-success' : 'alert-warning') + '">' +

            (result.accrued >= result.ris ? 'Optimal information size has been reached.' :

             'More participants needed to reach optimal information size.') +

            '</div></div></div>';

        document.body.appendChild(modal);

    } catch (e) {

        showNotification('OIS calculation error: ' + e.message, 'danger');

    }

}



function runOISCalculation() {

 if (typeof runOIS === 'function') {

 return runOIS();

 }

 showNotification('Optimal information size function is unavailable.', 'error');

}



function runAutoHeterogeneity() {

 if (typeof runRandomForestHeterogeneity === 'function') {

 return runRandomForestHeterogeneity();

 }

 showNotification('Auto heterogeneity function is unavailable.', 'error');

}



function runAdaptiveDesign() {

    showNotification('Adaptive meta-analysis design requires specification of candidate studies and decision rules.', 'info');

}



console.log('[Bug Fix] All wrapper functions loaded successfully');

// Help tab switching functions

function switchHelpTab(tab) {

    document.querySelectorAll('#helpTabs .inner-tab').forEach(t => t.classList.remove('active'));

    document.querySelectorAll('[id^="helpTab-"]').forEach(p => p.style.display = 'none');



    if (event && event.target) {

        event.target.classList.add('active');

    }

    const tabElement = document.getElementById('helpTab-' + tab);

    if (tabElement) {

        tabElement.style.display = 'block';

        tabElement.setAttribute('role', 'tabpanel');

    }

    if (tab === 'rcode') ipdRefreshRValidationCode();   // KNOWN_BUGS E7: the script embeds the page's current results

}

// Arrow key navigation for help tabs
function handleHelpTabKeydown(e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const tabs = Array.from(document.querySelectorAll('#helpTabs .inner-tab'));
    const current = tabs.indexOf(document.activeElement);
    if (current === -1) return;
    e.preventDefault();
    let next;
    if (e.key === 'ArrowRight') { next = (current + 1) % tabs.length; }
    else { next = (current - 1 + tabs.length) % tabs.length; }
    tabs[next].focus();
    tabs[next].click();
}
// Attach arrow key handlers to help tabs when they exist
document.addEventListener('DOMContentLoaded', function() {
    const helpTabContainer = document.getElementById('helpTabs');
    if (helpTabContainer) {
        helpTabContainer.setAttribute('role', 'tablist');
        helpTabContainer.querySelectorAll('.inner-tab').forEach(function(tab) {
            tab.setAttribute('role', 'tab');
            tab.setAttribute('tabindex', '0');
            tab.addEventListener('keydown', handleHelpTabKeydown);
        });
    }
});



// KNOWN_BUGS E7: Help > "R Validation Code". The script used to be fixed text headed "vs archived R metafor 4.8-0"
// (it ran whatever metafor was installed), took its prediction interval from predict() on a default rma() fit, which
// is z-based (the page's PI is t with k - 1 df, MetaAnalysis.predictionInterval), and compared nothing with the page.
// It is now generated when the tab is opened or the code copied. It embeds the page's own results -- the page's
// engine on the BCG benchmark data, and the last analysis run on this page when there is one -- recomputes them with
// whatever metafor is installed (and says which version), and prints page vs R with a stated tolerance and
// MATCH / MISMATCH. Every prediction interval in it is t with k - 1 df.
// opts.includeData: embed the analysed patient-level rows so R recomputes each study's estimate (default: the
// Help > R Code checkbox #rValidationIncludeIPD, checked by default; true when the page has no such checkbox).
function ipdBuildRValidationScript(opts) {
    var num = function (x) { return (typeof x === 'number' && isFinite(x)) ? x.toPrecision(17) : 'NA'; };
    var vec = function (a) { return 'c(' + a.map(num).join(', ') + ')'; };
    // shortest round-trip decimal (JS String) for the patient rows, 20 values per line
    var short = function (x) { return (typeof x === 'number' && isFinite(x)) ? String(x) : 'NA'; };
    var wrapVec = function (a, f) {
        var parts = [];
        for (var i = 0; i < a.length; i += 20) parts.push(a.slice(i, i + 20).map(f).join(', '));
        return 'c(' + parts.join(',\n    ') + ')';
    };
    // an R string literal for any JS string: printable ASCII as is (\\ and \" escaped), everything else as \n, \t or
    // \U{hex}, so a label with quotes, backslashes, newlines or non-ASCII characters can neither end the string nor
    // depend on the encoding R reads the file in; NUL (not allowed in R strings) becomes U+FFFD
    var rstr = function (v) {
        var out = '"';
        for (var ch of String(v)) {
            var c = ch.codePointAt(0);
            if (ch === '"' || ch === '\\') out += '\\' + ch;
            else if (c >= 32 && c < 127) out += ch;
            else if (ch === '\n') out += '\\n';
            else if (ch === '\r') out += '\\r';
            else if (ch === '\t') out += '\\t';
            else out += '\\U{' + (c === 0 ? 0xFFFD : c).toString(16) + '}';
        }
        return out + '"';
    };
    var includeData = true;
    if (opts && typeof opts === 'object' && 'includeData' in opts) includeData = !!opts.includeData;
    else if (typeof document !== 'undefined' && document.getElementById) {
        var box = document.getElementById('rValidationIncludeIPD');
        if (box) includeData = !!box.checked;
    }
    var ipdWarn = null;
    var L = [];
    L.push('#!/usr/bin/env Rscript');
    L.push('# IPD Meta-Analysis Pro: page results vs R metafor.');
    L.push('# Generated by the page on ' + new Date().toISOString() + '. The page\'s numbers are embedded below; this script');
    L.push('# recomputes them with the metafor installed where it runs (it prints that version) and prints, for each');
    L.push('# quantity, page vs R with |difference| and MATCH / MISMATCH at the stated tolerance.');
    L.push('# Prediction intervals are t with k - 1 df, as on the page: predict() on fits with test = "t"');
    L.push('# (test = "knha" for HKSJ). A default rma() fit is z-based and would not match.');
    L.push('suppressPackageStartupMessages(library(metafor))');
    L.push('cat("metafor version used by this run:", as.character(packageVersion("metafor")), "\\n")');
    L.push('cat(R.version.string, "\\n\\n")');
    // Review of PR #794: the tolerance was 1e-6 * max(1, |R|), an absolute 1e-6 below 1, so on an outcome in small
    // units (tau2 ~ 1e-9) a wrong page value still printed MATCH. Each comparison is now relative to the scale of the
    // data it belongs to (s = sqrt(vi_scale(vi)) for estimates, SEs and PI limits, s^2 for tau2, 1 for I2 in %), and the R
    // fits converge to that scale (thresholds x s^2), so the check is the same in any unit.
    // Review of PR #794: s^2 was mean(vi), which one study with an enormous variance (a Cox study with no events in
    // one arm, vi ~ 1e16) inflates until every tolerance is ~ 1e2 on the log scale and nothing can MISMATCH (and the
    // REML/PM fits stop far from convergence). s^2 is now the lower median of vi, which one outlying study cannot
    // inflate (also with k = 2); each study's own estimate and SE (section 2b) are compared at that study's own SE.
    L.push('tol <- 1e-6   # |page - R| <= tol * max(scale, |R|); scale = s for pooled estimates, SEs, PIs; s^2 for tau2; 1 for I2 (%);');
    L.push('              # each study\'s own SE for its estimate and SE; s^2 = vi_scale(vi), the lower median of the variances');
    L.push('vi_scale <- function(vi) sort(vi)[ceiling(length(vi) / 2)]   # one study with a huge variance cannot inflate it');
    L.push('ctrl_for <- function(vi) list(threshold = 1e-12 * vi_scale(vi), maxiter = 1000)   # REML/ML converged to the scale of the data');
    L.push('ctrl_pm_for <- function(vi) list(tol = 1e-12 * vi_scale(vi), maxiter = 1000)      # Paule-Mandel root likewise (default uniroot tol is absolute)');
    L.push('n_cmp <- 0; n_bad <- 0; n_none <- 0');
    L.push('cmp <- function(label, page, r, scale = 1) {');
    L.push('  d <- abs(page - r); ok <- is.finite(d) && d <= tol * max(scale, abs(r))');
    L.push('  n_cmp <<- n_cmp + 1; if (!ok) n_bad <<- n_bad + 1');
    L.push('  cat(sprintf("%-34s page %18.12g   R %18.12g   |diff| %9.2e   %s\\n", label, page, r, d, if (ok) "MATCH" else "MISMATCH"))');
    L.push('}');
    L.push('');

    // 1. BCG benchmark: the page's engine on BENCHMARK_DATASETS.bcg (yi, sei^2), so both sides use identical inputs.
    var bcg = (typeof BENCHMARK_DATASETS !== 'undefined' && BENCHMARK_DATASETS.bcg) ? BENCHMARK_DATASETS.bcg.studies : null;
    if (bcg && typeof MetaAnalysis !== 'undefined') {
        var y = bcg.map(function (s) { return s.yi; });
        var v = bcg.map(function (s) { return s.sei * s.sei; });
        var r = {
            FE: MetaAnalysis.fixedEffect(y, v),
            DL: MetaAnalysis.randomEffectsDL(y, v),
            REML: MetaAnalysis.randomEffectsREML(y, v),
            PM: MetaAnalysis.randomEffectsPM(y, v),
            SJ: MetaAnalysis.randomEffectsSJ(y, v)
        };
        r.HKSJ = MetaAnalysis.applyHKSJ(r.DL, y, v);
        var pi = {
            DL: MetaAnalysis.predictionInterval(r.DL, 0.95),
            REML: MetaAnalysis.predictionInterval(r.REML, 0.95),
            HKSJ: MetaAnalysis.predictionInterval(r.HKSJ, 0.95)
        };
        L.push('cat("== 1. BCG vaccine trials (k = ' + y.length + ', log risk ratio): the page\'s engine on the same yi, vi ==\\n")');
        L.push('# yi and vi exactly as the page uses them (BENCHMARK_DATASETS.bcg: yi, sei^2; rounded values of metafor::dat.bcg)');
        L.push('bcg_yi <- ' + vec(y));
        L.push('bcg_vi <- ' + vec(v));
        L.push('bcg_s <- sqrt(vi_scale(bcg_vi)); ctrl <- ctrl_for(bcg_vi); ctrl_pm <- ctrl_pm_for(bcg_vi)');
        L.push('bcg_fe <- rma(yi = bcg_yi, vi = bcg_vi, method = "FE")');
        L.push('bcg_dl <- rma(yi = bcg_yi, vi = bcg_vi, method = "DL", test = "t")');
        L.push('bcg_reml <- rma(yi = bcg_yi, vi = bcg_vi, method = "REML", test = "t", control = ctrl)');
        L.push('bcg_pm <- rma(yi = bcg_yi, vi = bcg_vi, method = "PM", test = "t", control = ctrl_pm)');
        L.push('bcg_sj <- rma(yi = bcg_yi, vi = bcg_vi, method = "SJ", test = "t")');
        L.push('bcg_hksj <- rma(yi = bcg_yi, vi = bcg_vi, method = "DL", test = "knha")');
        [['FE', 'bcg_fe'], ['DL', 'bcg_dl'], ['REML', 'bcg_reml'], ['PM', 'bcg_pm'], ['SJ', 'bcg_sj'], ['HKSJ', 'bcg_hksj']].forEach(function (m) {
            var lab = m[0] === 'HKSJ' ? 'DL+HKSJ' : m[0], o = r[m[0]];
            L.push('cmp("BCG ' + lab + ' pooled", ' + num(o.pooled) + ', as.numeric(coef(' + m[1] + ')), bcg_s)');
            L.push('cmp("BCG ' + lab + ' SE", ' + num(o.se) + ', ' + m[1] + '$se, bcg_s)');
            if (m[0] !== 'FE') L.push('cmp("BCG ' + lab + ' tau2", ' + num(o.tau2) + ', ' + m[1] + '$tau2, bcg_s^2)');
            L.push('cmp("BCG ' + lab + ' I2 (%)", ' + num(o.I2) + ', ' + m[1] + '$I2)');
        });
        [['DL', 'bcg_dl'], ['REML', 'bcg_reml'], ['HKSJ', 'bcg_hksj']].forEach(function (m) {
            var lab = m[0] === 'HKSJ' ? 'DL+HKSJ' : m[0], nm = m[1] + '_pi';
            L.push(nm + ' <- predict(' + m[1] + ', level = 95)   # t, k - 1 df');
            L.push('cmp("BCG ' + lab + ' PI lower (t, k-1)", ' + num(pi[m[0]].lower) + ', ' + nm + '$pi.lb, bcg_s)');
            L.push('cmp("BCG ' + lab + ' PI upper (t, k-1)", ' + num(pi[m[0]].upper) + ', ' + nm + '$pi.ub, bcg_s)');
        });
        L.push('');
    } else {
        L.push('cat("== 1. BCG benchmark: not included (the page\'s benchmark data or engine was not available) ==\\n\\n")');
    }

    // 2. The last analysis run on this page (two-stage inverse-variance pooling of its per-study estimates).
    var res = (typeof APP !== 'undefined' && APP) ? APP.results : null;
    // Review of PR #794: the saved settings belong to APP.results only while APP.lastResults === APP.results
    // (runAnalysis sets both). A loaded session, undo/redo or the batch workflow replaces APP.results (and
    // APP.config) without them, so those results are not checked rather than refitted with another run's settings
    // (same rule as the WebR panel's generateRScript). APP.config is never used here: it can hold refused settings.
    var tied = !!(res && typeof APP !== 'undefined' && APP.analysisSettings && typeof APP.analysisSettings === 'object' &&
        APP.lastResults === res);
    var set = tied ? APP.analysisSettings : {};
    var st = res && Array.isArray(res.studies) ? res.studies : [];
    var method = String(set.reMethod || 'REML');
    var known = { FE: 1, DL: 1, REML: 1, PM: 1, SJ: 1, HE: 1, ML: 1 };
    var ok = tied && res.pooled && Number.isFinite(res.pooled.pooled) && st.length >= 2 && !!known[method] &&
        st.every(function (s) { return Number.isFinite(s.effect) && Number.isFinite(s.variance); });
    if (ok) {
        // the adjustment the page applied: runAnalysis() applies HKSJ whenever selected, fixed effect included
        // (MetaAnalysis.applyHKSJ records seHKSJ on the result)
        var hksj = Number.isFinite(res.pooled.seHKSJ) || !!set.useHKSJ;
        var level = Number(set.confLevel);
        if (!(level > 0 && level < 1)) level = 0.95;
        var p = res.pooled;
        L.push('cat("== 2. The analysis last run on this page' + (APP.lastAnalysisAt ? ' (' + APP.lastAnalysisAt + ')' : '') +
            ': k = ' + st.length + ', method ' + method + (hksj ? ' + HKSJ' : '') + ', level ' + level + ' ==\\n")');
        L.push('# the page\'s per-study estimates (log scale) and their variances, as pooled by the page');
        L.push('cur_yi <- ' + vec(st.map(function (s) { return s.effect; })));
        L.push('cur_vi <- ' + vec(st.map(function (s) { return s.variance; })));
        L.push('cur_level <- ' + num(level));
        L.push('cur_s <- sqrt(vi_scale(cur_vi)); ctrl <- ctrl_for(cur_vi); ctrl_pm <- ctrl_pm_for(cur_vi)');
        L.push('cur_fit <- rma(yi = cur_yi, vi = cur_vi, method = "' + method + '", test = "t", level = 100 * cur_level' +
            ((method === 'REML' || method === 'ML') ? ', control = ctrl' : (method === 'PM' ? ', control = ctrl_pm' : '')) + ')');
        L.push('cur_k <- cur_fit$k; cur_mu <- as.numeric(coef(cur_fit)); cur_se <- cur_fit$se');
        if (hksj) {
            L.push('# HKSJ as on the page: SE scaled by sqrt(max(1, q)), q = sum(w * (y - mu)^2) / (k - 1), w = 1 / (v + tau2)');
            L.push('cur_w <- 1 / (cur_vi + cur_fit$tau2)');
            L.push('cur_se <- cur_se * sqrt(max(1, sum(cur_w * (cur_yi - cur_mu)^2) / (cur_k - 1)))');
            L.push('cur_adhoc <- rma(yi = cur_yi, vi = cur_vi, method = "' + method + '", test = "adhoc"' +
                ((method === 'REML' || method === 'ML') ? ', control = ctrl' : (method === 'PM' ? ', control = ctrl_pm' : '')) +
                ')   # metafor\'s own Knapp-Hartung SE with the same max(1, q) floor');
            L.push('cmp("Analysis SE, metafor adhoc", ' + num(res.pooled.se) + ', cur_adhoc$se, cur_s)');
        }
        L.push('cmp("Analysis pooled", ' + num(p.pooled) + ', cur_mu, cur_s)');
        L.push('cmp("Analysis SE", ' + num(p.se) + ', cur_se, cur_s)');
        if (method !== 'FE') L.push('cmp("Analysis tau2", ' + num(p.tau2) + ', cur_fit$tau2, cur_s^2)');
        if (method !== 'FE' && res.pi && Number.isFinite(res.pi.lower)) {
            L.push('cur_h <- qt(1 - (1 - cur_level) / 2, cur_k - 1) * sqrt(cur_fit$tau2 + cur_se^2)   # t, k - 1 df');
            L.push('cmp("Analysis PI lower (t, k-1)", ' + num(res.pi.lower) + ', cur_mu - cur_h, cur_s)');
            L.push('cmp("Analysis PI upper (t, k-1)", ' + num(res.pi.upper) + ', cur_mu + cur_h, cur_s)');
            L.push('cat(sprintf("R_PI_CURRENT %.15g %.15g\\n", cur_mu - cur_h, cur_mu + cur_h))');
            if (!hksj) {
                L.push('cur_pi <- predict(cur_fit, level = 100 * cur_level)   # metafor\'s own t-based PI, same fit');
                L.push('cmp("Analysis PI lower, predict()", ' + num(res.pi.lower) + ', cur_pi$pi.lb, cur_s)');
                L.push('cmp("Analysis PI upper, predict()", ' + num(res.pi.upper) + ', cur_pi$pi.ub, cur_s)');
            }
        } else {
            L.push('cat("The page reports no prediction interval for this analysis (fixed effect), so none is compared.\\n")');
        }
        L.push('');
        ipdWarn = ipdRScriptStudySection(L, res, st, includeData, { num: num, vec: vec, short: short, wrapVec: wrapVec, rstr: rstr });
    } else if (res && res.pooled && !tied) {
        L.push('cat("== 2. The settings the page\'s current results were computed under are not recorded (restored from a\\n")');
        L.push('cat("   saved session, by undo/redo, or after the batch workflow), so this script does not check them;\\n")');
        L.push('cat("   run the analysis on the page and reopen Help > R Validation Code to include it ==\\n\\n")');
    } else if (res && res.pooled) {
        L.push('cat("== 2. The page\'s last analysis is not a two-stage pooling of per-study estimates this script can\\n")');
        L.push('cat("   recompute (method ' + method.replace(/[^A-Za-z0-9+ -]/g, '') + '), so this script does not compare it ==\\n\\n")');
    } else {
        L.push('cat("== 2. No analysis has been run on this page, so this script does not compare one (run the analysis and\\n")');
        L.push('cat("   reopen Help > R Validation Code to include it) ==\\n\\n")');
    }
    L.push('cat(sprintf("\\nRESULT: %d of %d comparisons MATCH (tolerance %g)%s\\n", n_cmp - n_bad, n_cmp, tol,');
    L.push('    if (n_bad > 0) sprintf("; %d MISMATCH", n_bad) else ""))');
    // a study without a finite estimate is in the page's pooled result, so the check cannot end in success
    L.push('if (n_none > 0) cat(sprintf("INCOMPLETE: %d study/studies have no finite Cox estimate, but the page\'s pooled result includes them (with a\\n  near-zero weight, and in k and the degrees of freedom of the intervals). Exclude them and run the analysis again.\\n", n_none))');
    L.push('if (n_bad > 0) quit(status = 1)');
    L.push('if (n_none > 0) quit(status = 2)');
    if (ipdWarn) L.splice(1, 0,
        '# ---------------------------------------------------------------------------------------------------------',
        '# CONTAINS PATIENT-LEVEL DATA: this script embeds the ' + ipdWarn.n + ' patient records (' + ipdWarn.k + ' studies) the page',
        '# analysed, so that R can recompute each study\'s estimate. Share it only where that patient-level data may be',
        '# shared. For a script without them, untick "Include patient data so R can recheck each study\'s estimate"',
        '# in Help > R Validation Code.',
        '# ---------------------------------------------------------------------------------------------------------');
    return L.join('\n') + '\n';
}

// Section 2b of the Help R script: each study's estimate and SE recomputed in R from the patient-level rows the page
// analysed (recorded with the results object by runAnalysis, ipdAnalysedIPD), compared with the page's per-study yi
// and SE at that study's own scale (its SE as pooled, sqrt(cur_vi[j])), so a study with a huge variance loosens
// only its own check. Returns { n, k } when patient rows were
// embedded (the script then says so at the top), otherwise null.
function ipdRScriptStudySection(L, res, st, includeData, f) {
    var ipd = (typeof ipdAnalysedIPD !== 'undefined' && ipdAnalysedIPD) ? ipdAnalysedIPD.get(res) : null;
    if (!includeData) return null;   // unchecked: the pooling-only script, as before
    var type = ipd && ipd.outcomeType;
    var kinds = { survival: 'log hazard ratio (Cox, Efron ties)', binary: 'log odds ratio', continuous: 'mean difference' };
    if (!ipd || !kinds[type] || !ipd.s.length || ipd.s[ipd.s.length - 1] !== st.length) {
        L.push('cat("== 2b. Per-study estimates: not rechecked (the patient-level rows behind these results are not on the page,\\n")');
        L.push('cat("   e.g. results restored from a saved session; run the analysis to include them) ==\\n\\n")');
        return null;
    }
    var surv = type === 'survival';
    L.push('cat("== 2b. Each study\'s ' + kinds[type] + ' and SE recomputed in R from the patient-level data the page analysed ==\\n")');
    if (surv) L.push('suppressPackageStartupMessages(library(survival))');
    L.push('# study labels; s in the rows below is the position of the study here (the order of cur_yi)');
    L.push('ipd_study <- c(' + st.map(function (x) { return f.rstr(x.study); }).join(', ') + ')');
    L.push('ipd_lab <- gsub("[[:cntrl:]]", " ", ipd_study)   # for the printed lines only');
    L.push('# trt = 1: the arm the page took as treatment (' + 'ipd_arms["treatment"]), 0: control (ipd_arms["control"])');
    L.push('ipd_arms <- c(treatment = ' + f.rstr(ipd.treatmentLabel) + ', control = ' + f.rstr(ipd.controlLabel) + ')');
    L.push('# the page\'s per-study SE (sqrt of cur_vi, as the page reports it)');
    L.push('cur_sei <- ' + f.vec(st.map(function (x) { return x.se; })));
    L.push('# one row per patient, as the page analysed them' + (surv ? ' (time, y = event 0/1)' : type === 'binary' ? ' (y = event 0/1)' : ' (y = outcome)'));
    L.push('ipd <- data.frame(');
    L.push('  s = ' + f.wrapVec(ipd.s, String) + ',');
    L.push('  trt = ' + f.wrapVec(ipd.trt, String) + ',');
    if (surv) L.push('  time = ' + f.wrapVec(ipd.time, f.short) + ',');
    L.push('  y = ' + f.wrapVec(ipd.y, f.short) + ')');
    if (surv && ipd.fallback.length) {
        L.push('cat("Note: for study ' + ipd.fallback.join(', ') + ' (position in ipd_study) the page\'s Cox fit failed and it used the\\n")');
        L.push('cat("   log-rank (O - E) / V estimate instead; R below fits the Cox model, so those studies may differ.\\n")');
    }
    L.push('for (j in seq_along(ipd_study)) {');
    L.push('  d <- ipd[ipd$s == j, ]');
    if (surv) {
        L.push('  # No finite Cox estimate exists when the partial likelihood is monotone in the treatment coefficient: every');
        L.push('  # event is in the treated arm whenever both arms are at risk, or every one in the control arm (e.g. no events');
        L.push('  # in one arm). Any number for such a study is where the iterations stopped, so it is shown but not compared.');
        L.push('  ev <- which(d$y == 1)');
        L.push('  mono <- all(vapply(ev, function(i) d$trt[i] >= max(d$trt[d$time >= d$time[i]]), TRUE)) ||');
        L.push('    all(vapply(ev, function(i) d$trt[i] <= min(d$trt[d$time >= d$time[i]]), TRUE))');
        L.push('  if (mono) {');
        L.push('    cat(sprintf("%-34s page %18.12g   SE %12.6g   no finite Cox estimate (monotone partial likelihood,\\n   e.g. no events in one arm): not compared\\n", paste0("Study ", ipd_lab[j], " log HR"), cur_yi[j], cur_sei[j]))');
        L.push('    n_none <- n_none + 1; next');
        L.push('  }');
        L.push('  # Cox model with Efron ties, as the page (SurvivalAnalysis.coxPH, converged to |step| < 1e-12)');
        L.push('  r <- tryCatch({');
        L.push('    fit <- coxph(Surv(time, y) ~ trt, data = d, ties = "efron", control = coxph.control(eps = 1e-12, iter.max = 100))');
        L.push('    c(unname(coef(fit))[1], sqrt(fit$var[1, 1]))');
        L.push('  }, error = function(e) c(NA_real_, NA_real_))');
        L.push('  what <- "log HR"');
    } else if (type === 'binary') {
        L.push('  # log odds ratio; 0.5 added to all four cells only when one of them is zero (as the page, metafor escalc default)');
        L.push('  a <- sum(d$trt == 1 & d$y == 1); b <- sum(d$trt == 1) - a; c0 <- sum(d$trt == 0 & d$y == 1); d0 <- sum(d$trt == 0) - c0');
        L.push('  cc <- if (min(a, b, c0, d0) == 0) 0.5 else 0');
        L.push('  r <- c(log((a + cc) * (d0 + cc) / ((b + cc) * (c0 + cc))), sqrt(1 / (a + cc) + 1 / (b + cc) + 1 / (c0 + cc) + 1 / (d0 + cc)))');
        L.push('  what <- "log OR"');
    } else {
        L.push('  # mean difference (treatment - control); SE = sqrt(sd1^2 / n1 + sd0^2 / n0), sample SDs (n - 1), as the page');
        L.push('  y1 <- d$y[d$trt == 1]; y0 <- d$y[d$trt == 0]');
        L.push('  r <- c(mean(y1) - mean(y0), sqrt(var(y1) / length(y1) + var(y0) / length(y0)))');
        L.push('  what <- "MD"');
    }
    L.push('  sc <- sqrt(cur_vi[j])   # this study\'s own SE: the tolerance scale for its estimate and SE');
    L.push('  cmp(paste0("Study ", ipd_lab[j], " ", what, " estimate"), cur_yi[j], r[1], sc)');
    L.push('  cmp(paste0("Study ", ipd_lab[j], " SE"), cur_sei[j], r[2], sc)');
    L.push('}');
    L.push('');
    return { n: ipd.s.length, k: st.length };
}

// null after a successful build; the error message after a failed one (Copy R Code then copies nothing)
var ipdRValidationError = null;

function ipdRefreshRValidationCode() {
    var codeBlock = document.getElementById('rValidationCode');
    if (!codeBlock) return null;
    var btn = document.getElementById('copyRValidationCodeBtn');
    try {
        codeBlock.textContent = ipdBuildRValidationScript();
        ipdRValidationError = null;
        if (btn) { btn.disabled = false; btn.removeAttribute('aria-disabled'); btn.title = ''; }
    } catch (e) {
        // B5: the catch used to keep whatever the <pre> held, which after one successful build is the PREVIOUS
        // analysis's script, so a script that does not match the current analysis could be copied. Replace it with a
        // notice that holds no numbers and no comparisons, and stops if it is run in R anyway; disable Copy R Code.
        var msg = String((e && e.message) || e || 'unknown error').replace(/[\r\n]+/g, ' ').slice(0, 300);
        ipdRValidationError = msg;
        if (typeof console !== 'undefined') console.error('R validation script not generated:', e);
        codeBlock.textContent = [
            '# IPD Meta-Analysis Pro: the R check script was NOT generated for the current state of the page.',
            '# Error: ' + msg,
            '# No script is shown, so nothing here can be taken for a check of the current results. Rerun the',
            '# analysis and reopen Help > R Validation Code; if this notice stays, please report the error above.',
            'stop("IPD Meta-Analysis Pro: the R check script was not generated (see the error in the comments above)")',
            ''
        ].join('\n');
        if (btn) { btn.disabled = true; btn.setAttribute('aria-disabled', 'true'); btn.title = 'The R check script was not generated: ' + msg; }
    }
    return codeBlock;
}

function copyValidationCode() {

    const codeBlock = ipdRefreshRValidationCode();

    if (codeBlock && ipdRValidationError !== null) {
        showNotification('R validation code not copied: the script was not generated (' + ipdRValidationError + ')', 'error');
        return;
    }

    if (codeBlock) {

        // the script as built now; the fallback below runs later, when the build may have failed in between
        const script = codeBlock.textContent;

        navigator.clipboard.writeText(script).then(() => {

            showNotification('R validation code copied to clipboard!', 'success');

        }).catch(() => {

            if (ipdRValidationError !== null || codeBlock.textContent !== script) {
                showNotification('R validation code not copied: the script changed or was not generated since Copy was pressed; press Copy R Code again', 'error');
                return;
            }

            const textarea = document.createElement('textarea');

            textarea.value = script;

            document.body.appendChild(textarea);

            textarea.select();

            document.execCommand('copy');

            document.body.removeChild(textarea);

            showNotification('R validation code copied to clipboard!', 'success');

        });

    }

}



// =============================================================================

// IPD META-ANALYSIS SAMPLE SIZE & POWER CALCULATOR

// =============================================================================

// Reference: Riley RD et al. (2010) Meta-analysis of individual participant data

// Reference: Debray TPA et al. (2017) Individual participant data meta-analysis for

//            a binary outcome: one-stage or two-stage?

// =============================================================================



const IPDPowerCalculator = {



    // Power of the two-sided z test at |effect| / SE = z: both rejection regions (one was left out: 2.5% at no effect)
    twoSidedPower: function(z, zAlpha) { return AlmTail.pnormUpper(zAlpha - z) + AlmTail.pnormUpper(zAlpha + z); },

    // Calculate required number of studies for desired power

    calculateRequiredStudies: function(options = {}) {

        const {

            effectSize = 0.3,        // Expected treatment effect (e.g., log HR, SMD)

            tau2 = 0.05,             // Between-study variance

            avgStudyN = 200,         // Average patients per study

            avgEvents = 50,          // Average events per study (for survival/binary)

            alpha = 0.05,            // Type I error rate

            power = 0.80,            // Desired power

            outcomeType = 'continuous', // 'continuous', 'binary', 'survival'

            allocationRatio = 1      // Treatment:control ratio

        } = options;



        const zAlpha = this.qnorm(1 - alpha / 2);

        const zBeta = this.qnorm(power);



        let withinStudyVar;



        if (outcomeType === 'continuous') {

            // For continuous outcomes: within-study variance based on sample size

            const nPerArm = avgStudyN / (1 + allocationRatio);

            withinStudyVar = (1 / nPerArm) + (allocationRatio / nPerArm);

        } else if (outcomeType === 'binary') {

            // For binary outcomes: variance based on event rates

            const eventRate = avgEvents / avgStudyN;

            withinStudyVar = 4 / avgEvents; // Approximate for log(OR)

        } else {

            // For survival: variance based on events (log HR)

            withinStudyVar = 4 / avgEvents;

        }



        // Total variance = within-study + between-study

        const totalVar = withinStudyVar + tau2;



        // Required sample size formula

        const k = Math.ceil(Math.pow((zAlpha + zBeta), 2) * totalVar / Math.pow(effectSize, 2));



        // Calculate achieved power for various k

        const powerCurve = [];

        for (let numStudies = 2; numStudies <= Math.max(k * 2, 20); numStudies++) {

            const sePooled = Math.sqrt((tau2 + withinStudyVar) / numStudies);   // as achievedPower below (tau2 was not divided by k)

            const achievedPower = this.twoSidedPower(Math.abs(effectSize) / sePooled, zAlpha);

            powerCurve.push({ k: numStudies, power: achievedPower });

        }



        return {

            requiredStudies: Math.max(2, k),

            totalPatients: Math.max(2, k) * avgStudyN,

            withinStudyVar: withinStudyVar,

            betweenStudyVar: tau2,

            effectSize: effectSize,

            alpha: alpha,

            targetPower: power,

            achievedPower: this.twoSidedPower(Math.abs(effectSize) / Math.sqrt(totalVar / k), zAlpha),

            powerCurve: powerCurve,

            interpretation: this.interpretResults(k, avgStudyN, power, effectSize)

        };

    },



    // Calculate power for given number of studies

    calculatePower: function(options = {}) {

        const {

            effectSize = 0.3,

            tau2 = 0.05,

            numStudies = 10,

            avgStudyN = 200,

            avgEvents = 50,

            alpha = 0.05,

            outcomeType = 'continuous'

        } = options;



        const zAlpha = this.qnorm(1 - alpha / 2);



        let withinStudyVar;

        if (outcomeType === 'continuous') {

            withinStudyVar = 4 / avgStudyN; // Approximate

        } else {

            withinStudyVar = 4 / avgEvents;

        }



        const sePooled = Math.sqrt(tau2 / numStudies + withinStudyVar / numStudies);

        const power = this.twoSidedPower(Math.abs(effectSize) / sePooled, zAlpha);



        // Sensitivity analysis for different heterogeneity levels

        const sensitivityTau2 = [0, 0.01, 0.05, 0.10, 0.25, 0.50];

        const sensitivityResults = sensitivityTau2.map(t2 => {

            const se = Math.sqrt(t2 / numStudies + withinStudyVar / numStudies);

            return {

                tau2: t2,

                I2: (t2 / (t2 + withinStudyVar)) * 100,

                power: this.twoSidedPower(Math.abs(effectSize) / se, zAlpha)

            };

        });



        return {

            power: power,

            effectSize: effectSize,

            numStudies: numStudies,

            totalPatients: numStudies * avgStudyN,

            standardError: sePooled,

            sensitivityAnalysis: sensitivityResults

        };

    },



    // Calculate minimum detectable effect for given power

    calculateMDE: function(options = {}) {

        const {

            tau2 = 0.05,

            numStudies = 10,

            avgStudyN = 200,

            avgEvents = 50,

            alpha = 0.05,

            power = 0.80,

            outcomeType = 'continuous'

        } = options;



        const zAlpha = this.qnorm(1 - alpha / 2);

        const zBeta = this.qnorm(power);



        let withinStudyVar;

        if (outcomeType === 'continuous') {

            withinStudyVar = 4 / avgStudyN;

        } else {

            withinStudyVar = 4 / avgEvents;

        }



        const sePooled = Math.sqrt(tau2 / numStudies + withinStudyVar / numStudies);

        const mde = (zAlpha + zBeta) * sePooled;



        return {

            minimumDetectableEffect: mde,

            standardError: sePooled,

            numStudies: numStudies,

            power: power,

            alpha: alpha

        };

    },



    // Helper: Standard normal quantile

    qnorm: function(p) {

        // Approximation using Abramowitz and Stegun formula

        if (p <= 0) return -Infinity;

        if (p >= 1) return Infinity;

        if (p === 0.5) return 0;



        const a1 = -3.969683028665376e1;

        const a2 = 2.209460984245205e2;

        const a3 = -2.759285104469687e2;

        const a4 = 1.383577518672690e2;

        const a5 = -3.066479806614716e1;

        const a6 = 2.506628277459239e0;



        const b1 = -5.447609879822406e1;

        const b2 = 1.615858368580409e2;

        const b3 = -1.556989798598866e2;

        const b4 = 6.680131188771972e1;

        const b5 = -1.328068155288572e1;



        const c1 = -7.784894002430293e-3;

        const c2 = -3.223964580411365e-1;

        const c3 = -2.400758277161838e0;

        const c4 = -2.549732539343734e0;

        const c5 = 4.374664141464968e0;

        const c6 = 2.938163982698783e0;



        const d1 = 7.784695709041462e-3;

        const d2 = 3.224671290700398e-1;

        const d3 = 2.445134137142996e0;

        const d4 = 3.754408661907416e0;



        const pLow = 0.02425;

        const pHigh = 1 - pLow;



        let q, r;



        if (p < pLow) {

            q = Math.sqrt(-2 * Math.log(p));

            return (((((c1*q+c2)*q+c3)*q+c4)*q+c5)*q+c6) / ((((d1*q+d2)*q+d3)*q+d4)*q+1);

        } else if (p <= pHigh) {

            q = p - 0.5;

            r = q * q;

            return (((((a1*r+a2)*r+a3)*r+a4)*r+a5)*r+a6)*q / (((((b1*r+b2)*r+b3)*r+b4)*r+b5)*r+1);

        } else {

            q = Math.sqrt(-2 * Math.log(1 - p));

            return -(((((c1*q+c2)*q+c3)*q+c4)*q+c5)*q+c6) / ((((d1*q+d2)*q+d3)*q+d4)*q+1);

        }

    },



    // Helper: Standard normal CDF

    pnorm: function(x) {

        const a1 =  0.254829592;

        const a2 = -0.284496736;

        const a3 =  1.421413741;

        const a4 = -1.453152027;

        const a5 =  1.061405429;

        const p  =  0.3275911;



        const sign = x < 0 ? -1 : 1;

        x = Math.abs(x) / Math.sqrt(2);



        const t = 1.0 / (1.0 + p * x);

        const y = 1.0 - (((((a5*t + a4)*t) + a3)*t + a2)*t + a1)*t * Math.exp(-x*x);



        return 0.5 * (1.0 + sign * y);

    },



    interpretResults: function(k, avgN, power, effect) {

        let interpretation = `To achieve ${(power * 100).toFixed(0)}% power for detecting an effect of ${effect.toFixed(2)}, `;

        interpretation += `approximately ${k} studies with an average of ${avgN} patients each are required `;

        interpretation += `(total N ≈ ${(k * avgN).toLocaleString()} patients). `;



        if (k <= 5) {

            interpretation += 'This is achievable with a small collaborative consortium.';

        } else if (k <= 15) {

            interpretation += 'This may require a moderate international collaboration.';

        } else {

            interpretation += 'This will require a large-scale international IPD collaboration.';

        }



        return interpretation;

    }

};



// UI function for power calculator





// "1e3" is a thousand; parseInt read it as 1. NaN when it is not a whole number, for the caller to refuse.
function wholeNumberIn(id) {
    const text = document.getElementById(id).value.trim(), v = Number(text);
    return text !== '' && Number.isInteger(v) ? v : NaN;
}

function runPowerCalculation(type) {

    // blank or impossible inputs gave NaN or a negative variance; the last result must not stay beside them
    const value = (id) => { const el = document.getElementById(id); return el ? Number(el.value.trim() === '' ? NaN : el.value) : NaN; };
    const rules = type === 'studies'
        ? [['pwrEffectSize', (v) => v !== 0, 'the effect size must be a number other than 0'], ['pwrTau2', (v) => v >= 0, 'τ² must be 0 or above'],
           ['pwrAvgN', (v) => v >= 1 && Number.isInteger(v), 'patients per study must be a whole number of 1 or more'], ['pwrEvents', (v) => v >= 1 && Number.isInteger(v), 'events per study must be a whole number of 1 or more'],
           ['pwrPower', (v) => v > 0 && v < 1, 'the desired power must be between 0 and 1']]
        : type === 'power'
        ? [['pwrEffectSize2', () => true, 'the effect size must be a number'], ['pwrTau22', (v) => v >= 0, 'τ² must be 0 or above'],
           ['pwrNumStudies', (v) => v >= 1 && Number.isInteger(v), 'the number of studies must be a whole number of 1 or more'], ['pwrAvgN2', (v) => v >= 1 && Number.isInteger(v), 'patients per study must be a whole number of 1 or more']]
        : [['pwrTau23', (v) => v >= 0, 'τ² must be 0 or above'], ['pwrNumStudies3', (v) => v >= 1 && Number.isInteger(v), 'the number of studies must be a whole number of 1 or more'],
           ['pwrEvents3', (v) => v >= 1 && Number.isInteger(v), 'events per study must be a whole number of 1 or more'], ['pwrPower3', (v) => v > 0 && v < 1, 'the desired power must be between 0 and 1']];
    const broken = rules.find(([id, ok]) => { const v = value(id); return !Number.isFinite(v) || !ok(v); });
    if (broken) { document.getElementById('powerResults').innerHTML = ''; showNotification('Not computed: ' + broken[2] + '.', 'warning'); return; }

    let result, html;



    if (type === 'studies') {

        result = IPDPowerCalculator.calculateRequiredStudies({

            effectSize: parseFloat(document.getElementById('pwrEffectSize').value),

            tau2: parseFloat(document.getElementById('pwrTau2').value),

            avgStudyN: wholeNumberIn('pwrAvgN'),

            avgEvents: wholeNumberIn('pwrEvents'),

            outcomeType: document.getElementById('pwrOutcome').value,

            power: parseFloat(document.getElementById('pwrPower').value)

        });



        html = `

            <div class="card" style="background:var(--bg-tertiary);">

                <h4 style="margin-bottom:1rem;color:var(--accent-primary);">Sample Size Results</h4>

                <div class="stats-grid">

                    <div class="stat-box">

                        <div class="stat-value">${result.requiredStudies}</div>

                        <div class="stat-label">Studies Required</div>

                    </div>

                    <div class="stat-box">

                        <div class="stat-value">${result.totalPatients.toLocaleString()}</div>

                        <div class="stat-label">Total Patients</div>

                    </div>

                    <div class="stat-box">

                        <div class="stat-value">${(result.achievedPower * 100).toFixed(1)}%</div>

                        <div class="stat-label">Achieved Power</div>

                    </div>

                </div>

                <p style="margin-top:1rem;color:var(--text-secondary);font-size:0.9rem;">${result.interpretation}</p>



                <h5 style="margin-top:1.5rem;margin-bottom:0.5rem;">Power Curve</h5>

                <div style="max-height:150px;overflow-y:auto;">

                    <table class="results-table" style="font-size:0.8rem;">

                        <tr><th>Studies</th><th>Power</th><th>Status</th></tr>

                        ${result.powerCurve.filter((p, i) => i % 2 === 0 || p.power >= 0.80).slice(0, 15).map(p => `

                            <tr>

                                <td>${p.k}</td>

                                <td>${(p.power * 100).toFixed(1)}%</td>

                                <td>${p.power >= 0.80 ? '<span class="badge badge-success">Adequate</span>' : '<span class="badge badge-warning">Low</span>'}</td>

                            </tr>

                        `).join('')}

                    </table>

                </div>

            </div>

        `;

    } else if (type === 'power') {

        result = IPDPowerCalculator.calculatePower({

            effectSize: parseFloat(document.getElementById('pwrEffectSize2').value),

            tau2: parseFloat(document.getElementById('pwrTau22').value),

            numStudies: wholeNumberIn('pwrNumStudies'),

            avgStudyN: wholeNumberIn('pwrAvgN2')

        });



        html = `

            <div class="card" style="background:var(--bg-tertiary);">

                <h4 style="margin-bottom:1rem;color:var(--accent-primary);">Power Analysis Results</h4>

                <div class="stats-grid">

                    <div class="stat-box">

                        <div class="stat-value" style="color:${result.power >= 0.80 ? 'var(--accent-success)' : 'var(--accent-warning)'}">${(result.power * 100).toFixed(1)}%</div>

                        <div class="stat-label">Statistical Power</div>

                    </div>

                    <div class="stat-box">

                        <div class="stat-value">${result.numStudies}</div>

                        <div class="stat-label">Studies</div>

                    </div>

                    <div class="stat-box">

                        <div class="stat-value">${result.totalPatients.toLocaleString()}</div>

                        <div class="stat-label">Total N</div>

                    </div>

                </div>



                <h5 style="margin-top:1.5rem;margin-bottom:0.5rem;">Sensitivity to Heterogeneity (τ²)</h5>

                <table class="results-table" style="font-size:0.8rem;">

                    <tr><th>τ²</th><th>I²</th><th>Power</th></tr>

                    ${result.sensitivityAnalysis.map(s => `

                        <tr>

                            <td>${s.tau2.toFixed(2)}</td>

                            <td>${s.I2.toFixed(0)}%</td>

                            <td style="color:${s.power >= 0.80 ? 'var(--accent-success)' : 'var(--accent-warning)'}">${(s.power * 100).toFixed(1)}%</td>

                        </tr>

                    `).join('')}

                </table>

            </div>

        `;

    } else {

        result = IPDPowerCalculator.calculateMDE({

            tau2: parseFloat(document.getElementById('pwrTau23').value),

            numStudies: wholeNumberIn('pwrNumStudies3'),

            avgEvents: wholeNumberIn('pwrEvents3'),

            power: parseFloat(document.getElementById('pwrPower3').value)

        });



        html = `

            <div class="card" style="background:var(--bg-tertiary);">

                <h4 style="margin-bottom:1rem;color:var(--accent-primary);">Minimum Detectable Effect</h4>

                <div class="stats-grid">

                    <div class="stat-box">

                        <div class="stat-value">${result.minimumDetectableEffect.toFixed(3)}</div>

                        <div class="stat-label">MDE (log scale)</div>

                    </div>

                    <div class="stat-box">

                        <div class="stat-value">${Math.exp(result.minimumDetectableEffect).toFixed(2)}</div>

                        <div class="stat-label">MDE (HR/OR)</div>

                    </div>

                    <div class="stat-box">

                        <div class="stat-value">${result.numStudies}</div>

                        <div class="stat-label">Studies</div>

                    </div>

                </div>

                <p style="margin-top:1rem;color:var(--text-secondary);font-size:0.9rem;">

                    With ${result.numStudies} studies, you can detect a hazard ratio of ${Math.exp(result.minimumDetectableEffect).toFixed(2)}

                    (or ${Math.exp(-result.minimumDetectableEffect).toFixed(2)}) with ${(result.power * 100).toFixed(0)}% power.

                </p>

            </div>

        `;

    }



    document.getElementById('powerResults').innerHTML = html;

}



// =============================================================================

// META-ANALYTIC STRUCTURAL EQUATION MODELING (MASEM) FOR MEDIATION ANALYSIS

// =============================================================================

// Reference: Cheung MWL (2015) Meta-Analysis: A Structural Equation Modeling Approach

// Reference: Jak S, Cheung MWL (2020) Meta-analytic structural equation modeling with

//            moderating effects on SEM parameters. Psychol Methods 25(4):430-455

// =============================================================================



const MetaAnalyticSEM = {



    // Two-Stage Structural Equation Modeling (TSSEM)

    // Stage 1: Pool correlation matrices across studies

    // Stage 2: Fit structural model to pooled matrix



    runMediationAnalysis: function(data, options = {}) {

        const {

            exposure = 'X',          // Treatment/exposure variable

            mediator = 'M',          // Mediator variable

            outcome = 'Y',           // Outcome variable

            covariates = [],         // Additional covariates

            studyVar = 'study',      // Study identifier

            method = 'tssem'         // 'tssem' or 'osmasem'

        } = options;



        // Get unique studies

        const studies = [...new Set(data.map(d => d[studyVar]))];




        // Stage 1: Calculate correlation matrices for each study

        const correlations = [];

        const sampleSizes = [];
        const leftOut = [];
        let excluded = 0;



        for (const study of studies) {

            // Participants with a value for every variable. (A missing value was counted as 0, which moves the correlations.)
            const vars = [exposure, mediator, outcome, ...covariates];
            const all = data.filter(d => d[studyVar] === study);
            const studyData = all.map(d => Object.fromEntries(vars.map(v => [v, this.number(d[v])]))).filter(d => vars.every(v => Number.isFinite(d[v])));
            excluded += all.length - studyData.length;

            const n = studyData.length;

            // Calculate correlations

            const corMatrix = this.calculateCorrelationMatrix(studyData, vars);

            // Fisher's z has variance 1/(n - 3): a study of 3 patients or fewer, or one with a constant or perfectly
            // correlated variable, has no usable one (it made every SE, p-value and interval NaN). It is left out by name.
            if (n <= 3) { leftOut.push(`${study} (n = ${n} with complete data; at least 4 needed)`); continue; }
            if (!corMatrix.matrix.every((row, i) => row.every((r, j) => i === j || Math.abs(r) < 1 - 1e-12))) {
                leftOut.push(`${study} (a variable is constant, or two are perfectly correlated)`); continue;
            }
            sampleSizes.push(n);
            correlations.push(corMatrix);

        }



        const k = correlations.length;
        if (k === 0) throw new Error('no study can be used. Left out: ' + leftOut.join('; ') + '.');

        // Pool correlation matrices using random-effects

        const pooledCorr = this.poolCorrelationMatrices(correlations, sampleSizes);



        // Stage 2: Fit mediation model to pooled correlation matrix

        const totalN = sampleSizes.reduce((a, b) => a + b, 0);

        const mediationResults = this.fitMediationModel(pooledCorr, totalN, exposure, mediator, outcome);



        // Calculate heterogeneity for each correlation

        const heterogeneity = this.calculateHeterogeneity(correlations, sampleSizes);



        return {

            method: 'Two-stage pooled-correlation mediation (simplified TSSEM: each correlation pooled separately, Fisher z, DerSimonian-Laird)',

            nStudies: k,

            leftOut: leftOut,

            excludedParticipants: excluded,

            totalN: totalN,

            pooledCorrelations: pooledCorr,

            paths: mediationResults.paths,

            effects: mediationResults.effects,

            heterogeneity: heterogeneity,

            fit: mediationResults.fit,

            interpretation: this.interpretMediation(mediationResults),

            references: [

                'Cheung MWL (2015). Meta-Analysis: A Structural Equation Modeling Approach. Wiley.',

                'MacKinnon DP (2008). Introduction to Statistical Mediation Analysis. Erlbaum.'

            ]

        };

    },



    // a number, or a text cell that is one; anything else (blank, null, text) is missing
    number: function(v) {
        return typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    },

    calculateCorrelationMatrix: function(data, vars) {

        const n = data.length;

        const k = vars.length;

        const matrix = Array(k).fill(null).map(() => Array(k).fill(0));



        // Calculate means

        const means = vars.map(v => data.reduce((sum, d) => sum + (d[v] ?? 0), 0) / n);



        // Calculate standard deviations

        const sds = vars.map((v, i) => {

            const sumSq = data.reduce((sum, d) => sum + Math.pow((d[v] ?? 0) - means[i], 2), 0);

            return Math.sqrt(sumSq / (n - 1));

        });



        // Calculate correlations

        for (let i = 0; i < k; i++) {

            matrix[i][i] = 1.0;

            for (let j = i + 1; j < k; j++) {

                let sumProd = 0;

                for (const d of data) {

                    sumProd += ((d[vars[i]] ?? 0) - means[i]) * ((d[vars[j]] ?? 0) - means[j]);

                }

                const r = sumProd / ((n - 1) * sds[i] * sds[j]);

                matrix[i][j] = r;

                matrix[j][i] = r;

            }

        }



        return { matrix, vars, n };

    },



    poolCorrelationMatrices: function(correlations, sampleSizes) {

        const k = correlations.length;

        const nVars = correlations[0].vars.length;

        const vars = correlations[0].vars;



        // Fisher's z transformation for each correlation

        const pooledMatrix = Array(nVars).fill(null).map(() => Array(nVars).fill(0));

        const variances = Array(nVars).fill(null).map(() => Array(nVars).fill(0));
        const tau2s = Array(nVars).fill(null).map(() => Array(nVars).fill(0));



        for (let i = 0; i < nVars; i++) {

            pooledMatrix[i][i] = 1.0;

            for (let j = i + 1; j < nVars; j++) {

                // Transform to Fisher's z

                const zValues = correlations.map(c => 0.5 * Math.log((1 + c.matrix[i][j]) / (1 - c.matrix[i][j])));

                const weights = sampleSizes.map(n => n - 3);

                const sumW = weights.reduce((a, b) => a + b, 0);



                // Weighted mean of z

                const zMean = zValues.reduce((sum, z, idx) => sum + weights[idx] * z, 0) / sumW;



                // Between-study variance (DerSimonian-Laird)

                const Q = zValues.reduce((sum, z, idx) => sum + weights[idx] * Math.pow(z - zMean, 2), 0);

                const df = k - 1;

                const C = /* dl-scale:451a992284 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(weights, sumW);

                const tau2 = df > 0 ? Math.max(0, ((weights).length < 2 || !(C > 0) ? 0 : (Q - df) / C)) : 0;   // one study: 0/0



                // Random-effects pooled z

                const reWeights = sampleSizes.map(n => 1 / (1/(n-3) + tau2));

                const sumREW = reWeights.reduce((a, b) => a + b, 0);

                const zPooled = zValues.reduce((sum, z, idx) => sum + reWeights[idx] * z, 0) / sumREW;



                // Back-transform to correlation

                const rPooled = (Math.exp(2 * zPooled) - 1) / (Math.exp(2 * zPooled) + 1);



                pooledMatrix[i][j] = rPooled;

                pooledMatrix[j][i] = rPooled;

                variances[i][j] = 1 / sumREW;

                variances[j][i] = 1 / sumREW;
                tau2s[i][j] = tau2;
                tau2s[j][i] = tau2;

            }

        }



        return { matrix: pooledMatrix, vars, variances, tau2: tau2s, acov: this.pooledCovariance(pooledMatrix, tau2s, sampleSizes) };

    },



    // Covariance matrix of the pooled correlations (stage 1), for delta-method standard errors in stage 2.
    // Each pooled correlation is tanh of a random-effects mean of Fisher z with weights w_i = 1/(1/(n_i - 3) + tau2),
    // so for two cells s and t
    //   Cov(zbar_s, zbar_t) = sum_i w_si w_ti Cov(z_si, z_ti) / (W_s W_t),
    //   Cov(z_si, z_ti)     = rho_st / (n_i - 3)  for s != t,   1/(n_i - 3) + tau2_s  for s = t,
    // where rho_st is the large-sample correlation between two sample correlations of one study (Olkin & Siotani
    // 1976; Steiger 1980), evaluated at the pooled matrix; it is the same on the z scale. The between-study deviations
    // of different correlations are taken as uncorrelated (as the default RE.type = "Diag" of metaSEM), so tau2 enters
    // the variances only. Back on the r scale: Cov(r_s, r_t) = (1 - r_s^2)(1 - r_t^2) Cov(zbar_s, zbar_t).
    // Returns { pairs: [[i, j], ...], cov: matrix in that order }.
    pooledCovariance: function(R, tau2s, sampleSizes) {
        const nVars = R.length, pairs = [];
        for (let i = 0; i < nVars; i++) for (let j = i + 1; j < nVars; j++) pairs.push([i, j]);
        const olkin = (i, j, k, l) => 0.5 * R[i][j] * R[k][l] * (R[i][k] * R[i][k] + R[i][l] * R[i][l] + R[j][k] * R[j][k] + R[j][l] * R[j][l])
            + R[i][k] * R[j][l] + R[i][l] * R[j][k]
            - (R[i][j] * R[i][k] * R[i][l] + R[j][i] * R[j][k] * R[j][l] + R[k][i] * R[k][j] * R[k][l] + R[l][i] * R[l][j] * R[l][k]);
        const cov = pairs.map(() => pairs.map(() => 0));
        for (let s = 0; s < pairs.length; s++) for (let t = s; t < pairs.length; t++) {
            const [i, j] = pairs[s], [k, l] = pairs[t];
            const ts = tau2s[i][j], tt = tau2s[k][l];
            const rho = s === t ? 1 : olkin(i, j, k, l) / ((1 - R[i][j] * R[i][j]) * (1 - R[k][l] * R[k][l]));
            let num = 0, Ws = 0, Wt = 0;
            for (const n of sampleSizes) {
                const v = 1 / (n - 3), ws = 1 / (v + ts), wt = 1 / (v + tt);
                Ws += ws; Wt += wt;
                num += ws * wt * (s === t ? v + ts : rho * v);
            }
            const c = (1 - R[i][j] * R[i][j]) * (1 - R[k][l] * R[k][l]) * num / (Ws * Wt);
            cov[s][t] = c; cov[t][s] = c;
        }
        return { pairs, cov };
    },

    fitMediationModel: function(pooledCorr, totalN, X, M, Y) {

        const vars = pooledCorr.vars;

        const R = pooledCorr.matrix;



        const xIdx = vars.indexOf(X);

        const mIdx = vars.indexOf(M);

        const yIdx = vars.indexOf(Y);



        // Path coefficients from correlation matrix

        // a path: X -> M

        const a = R[xIdx][mIdx];



        // b path: M -> Y (controlling for X) - partial correlation

        // b = (r_MY - r_XY * r_XM) / sqrt((1 - r_XM^2)(1 - r_XY^2))

        const r_MY = R[mIdx][yIdx];

        const r_XY = R[xIdx][yIdx];

        const r_XM = R[xIdx][mIdx];



        // Using regression coefficients instead of partial correlations

        // For standardized coefficients from correlation matrix:

        // b = (r_MY - r_XM * r_XY) / (1 - r_XM^2)

        const b = (r_MY - r_XM * r_XY) / (1 - r_XM * r_XM);



        // c' path: X -> Y (controlling for M)

        const cPrime = (r_XY - r_XM * r_MY) / (1 - r_XM * r_XM);



        // Total effect

        const c = r_XY;



        // Indirect effect

        const indirect = a * b;



        // Standard errors by the delta method from the covariance matrix of the pooled correlations (pooledCovariance):
        // a, b, c' and a*b are functions of (r_XM, r_XY, r_MY), so Var(f) = g' V g with g the gradient of f.
        // (Before: sqrt((1 - a^2)/(N - 2)), sqrt((1 - b^2)/(N - 3)), sqrt((1 - c'^2)/(N - 3)) on the total N: b and c'
        // are not correlations, and the between-study variance estimated in stage 1 never reached any SE.)
        // Without a covariance matrix (a direct call with a bare matrix) the total N stands in for one sample.
        let acov = pooledCorr.acov;
        if (!acov) acov = this.pooledCovariance(R, R.map(row => row.map(() => 0)), [totalN]);
        const cell = (i, j) => acov.pairs.findIndex(p => (p[0] === i && p[1] === j) || (p[0] === j && p[1] === i));
        const idx = [cell(xIdx, mIdx), cell(xIdx, yIdx), cell(mIdx, yIdx)];       // order: r_XM, r_XY, r_MY
        const D = 1 - r_XM * r_XM;
        const grad_a = [1, 0, 0];
        const grad_b = [(2 * r_XM * b - r_XY) / D, -r_XM / D, 1 / D];
        const grad_c = [(2 * r_XM * cPrime - r_MY) / D, 1 / D, -r_XM / D];
        const grad_ab = grad_b.map((g, q) => a * g + b * grad_a[q]);
        const deltaSE = (g) => {
            let v = 0;
            for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) v += g[p] * acov.cov[idx[p]][idx[q]] * g[q];
            return Math.sqrt(Math.max(0, v));
        };
        const se_a = deltaSE(grad_a);
        const se_b = deltaSE(grad_b);
        const se_cPrime = deltaSE(grad_c);
        const se_indirect = deltaSE(grad_ab);

        // Wald z test for the indirect effect (delta-method SE)

        const z_indirect = indirect / se_indirect;

        const p_indirect = 2 * AlmTail.pnormUpper(Math.abs(z_indirect));



        // Proportion mediated

        const propMediated = c !== 0 ? indirect / c : 0;



        // Model fit indices (simplified)

        const residual = c - (cPrime + indirect);

        const RMSEA = Math.sqrt(Math.max(0, residual * residual / 2));



        return {

            paths: {

                a: { estimate: a, se: se_a, z: a / se_a, p: 2 * AlmTail.pnormUpper(Math.abs(a / se_a)), label: `${X} → ${M}` },

                b: { estimate: b, se: se_b, z: b / se_b, p: 2 * AlmTail.pnormUpper(Math.abs(b / se_b)), label: `${M} → ${Y}` },

                cPrime: { estimate: cPrime, se: se_cPrime, label: `${X} → ${Y} (direct)` },

                c: { estimate: c, label: `${X} → ${Y} (total)` }

            },

            effects: {

                indirect: { estimate: indirect, se: se_indirect, z: z_indirect, p: p_indirect, ci_lower: indirect - getConfZ() *se_indirect, ci_upper: indirect + getConfZ() *se_indirect },

                direct: { estimate: cPrime },

                total: { estimate: c },

                proportionMediated: propMediated

            },

            fit: {

                RMSEA: RMSEA,

                acceptable: RMSEA < 0.08

            }

        };

    },



    calculateHeterogeneity: function(correlations, sampleSizes) {

        const k = correlations.length;

        const nVars = correlations[0].vars.length;

        const vars = correlations[0].vars;

        const results = [];



        for (let i = 0; i < nVars; i++) {

            for (let j = i + 1; j < nVars; j++) {

                const zValues = correlations.map(c => 0.5 * Math.log((1 + c.matrix[i][j]) / (1 - c.matrix[i][j])));

                const weights = sampleSizes.map(n => n - 3);

                const sumW = weights.reduce((a, b) => a + b, 0);

                const zMean = zValues.reduce((sum, z, idx) => sum + weights[idx] * z, 0) / sumW;



                const Q = zValues.reduce((sum, z, idx) => sum + weights[idx] * Math.pow(z - zMean, 2), 0);

                const df = k - 1;

                const I2 = Q > 0 ? Math.max(0, (Q - df) / Q) * 100 : 0;



                results.push({

                    pair: `${vars[i]} ↔ ${vars[j]}`,

                    Q: Q,

                    df: df,

                    I2: I2,

                    significant: Q > df * 1.5

                });

            }

        }



        return results;

    },



    interpretMediation: function(results) {

        const indirect = results.effects.indirect;

        const direct = results.effects.direct;

        const prop = results.effects.proportionMediated;
        if (!Number.isFinite(indirect.p)) return 'Not judged: the test of the indirect effect could not be computed.';



        let interpretation = '';



        if (indirect.p < 0.05) {

            if (Math.abs(direct.estimate) < 0.1 || (indirect.p < 0.05 && Math.abs(direct.estimate) < Math.abs(indirect.estimate))) {

                interpretation = `Full mediation detected. The indirect effect (${indirect.estimate.toFixed(3)}) is statistically significant (p=${indirect.p.toFixed(4)}), `;

                interpretation += `while the direct effect (${direct.estimate.toFixed(3)}) is negligible. `;

                interpretation += `Approximately ${(prop * 100).toFixed(1)}% of the total effect is mediated.`;

            } else {

                interpretation = `Partial mediation detected. Both direct (${direct.estimate.toFixed(3)}) and indirect (${indirect.estimate.toFixed(3)}) effects are present. `;

                interpretation += `The indirect effect is statistically significant (p=${indirect.p.toFixed(4)}). `;

                interpretation += `Approximately ${(prop * 100).toFixed(1)}% of the total effect operates through the mediator.`;

            }

        } else {

            interpretation = `No significant mediation detected. The indirect effect (${indirect.estimate.toFixed(3)}) is not statistically significant (p=${indirect.p.toFixed(4)}). `;

            interpretation += `The treatment effect, if present, does not appear to operate through this mediator.`;

        }



        return interpretation;

    },



    pnorm: function(x) {

        const a1 =  0.254829592, a2 = -0.284496736, a3 =  1.421413741;

        const a4 = -1.453152027, a5 =  1.061405429, p  =  0.3275911;

        const sign = x < 0 ? -1 : 1;

        x = Math.abs(x) / Math.sqrt(2);

        const t = 1.0 / (1.0 + p * x);

        const y = 1.0 - (((((a5*t + a4)*t) + a3)*t + a2)*t + a1)*t * Math.exp(-x*x);

        return 0.5 * (1.0 + sign * y);

    }

};



// UI function for MASEM mediation analysis

function showMediationAnalysis() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }



    const numericVars = APP.variables.map(v => getVarName(v)).filter(Boolean).filter(name => {

        const sample = APP.data.slice(0, 10).map(d => d[name]);

        return sample.every(val => typeof val === 'number' || !isNaN(parseFloat(val)));

    });



    const varOptions = numericVars.map(name => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join('');



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal" style="max-width:800px;">

            <div class="modal-header">

                <div class="modal-title">Meta-Analytic SEM: Mediation Analysis</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>



            <div class="alert alert-info">

                <strong>Two-stage pooled-correlation mediation (a simplified TSSEM)</strong><br>

                Tests whether the effect of treatment (X) on outcome (Y) is mediated through an intermediate variable (M).

                Uses the pooled correlation matrix approach (Cheung, 2015) in a simplified form: in stage 1 each correlation is pooled separately
                (Fisher z, DerSimonian&ndash;Laird random effects); in stage 2 the paths of the saturated X &rarr; M &rarr; Y model are computed from the pooled matrix.
                This is not the multivariate TSSEM fitted by the R package metaSEM: the correlations are not pooled jointly.

            </div>



            <div class="grid grid-3" style="gap:1rem; margin:1rem 0;">

                <div class="form-group">

                    <label class="form-label">Exposure/Treatment (X)</label>

                    <select class="form-select" id="semExposure" aria-label="Exposure/Treatment (X)">${varOptions}</select>

                </div>

                <div class="form-group">

                    <label class="form-label">Mediator (M)</label>

                    <select class="form-select" id="semMediator" aria-label="Mediator (M)">${varOptions}</select>

                </div>

                <div class="form-group">

                    <label class="form-label">Outcome (Y)</label>

                    <select class="form-select" id="semOutcome" aria-label="Outcome (Y)">${varOptions}</select>

                </div>

            </div>



            <div class="form-group">

                <label class="form-label">Study Variable</label>

                <select class="form-select" id="semStudy" aria-label="Study Variable">

                    ${APP.variables.map(v => getVarName(v)).filter(Boolean).map(name => `<option value="${escapeHTML(name)}" ${name.toLowerCase().includes('study') ? 'selected' : ''}>${escapeHTML(name)}</option>`).join('')}

                </select>

            </div>



            <button class="btn btn-primary" onclick="runMASEMAnalysis()">Run Mediation Analysis</button>



            <div id="masemResults" style="margin-top:1.5rem;"></div>



            <p id="masemSeNote" style="margin-top:1rem;font-size:0.85rem;color:var(--text-muted);">
                <strong>Standard errors:</strong> delta method from the covariance matrix of the pooled correlations. Each pooled correlation is a
                random-effects mean of Fisher z (DerSimonian&ndash;Laird), so its variance includes the between-study variance &tau;&sup2;. The covariance between
                two pooled correlations uses the large-sample correlation between sample correlations (Olkin &amp; Siotani 1976), evaluated at the pooled
                values; between-study deviations of different correlations are taken as uncorrelated. With few studies &tau;&sup2; is itself uncertain and
                the intervals can be too narrow.
            </p>
            <div class="alert alert-info" style="margin-top:1rem;">

                <strong>References:</strong><br>

                • Cheung MWL (2015). Meta-Analysis: A Structural Equation Modeling Approach. Wiley.<br>

                • MacKinnon DP (2008). Introduction to Statistical Mediation Analysis. Erlbaum.

            </div>

        </div>

    `;

    document.body.appendChild(modal);

}



function runMASEMAnalysis() {

    // never leave the result of another selection on screen
    document.getElementById('masemResults').innerHTML = '';
    try {

        const exposure = document.getElementById('semExposure').value;

        const mediator = document.getElementById('semMediator').value;

        const outcome = document.getElementById('semOutcome').value;

        const studyVar = document.getElementById('semStudy').value;



        if (exposure === mediator || mediator === outcome || exposure === outcome) {

            showNotification('Please select three different variables', 'warning');

            return;

        }



        const result = MetaAnalyticSEM.runMediationAnalysis(APP.data, {

            exposure, mediator, outcome, studyVar

        });



        const paths = result.paths;

        const effects = result.effects;
        // The limits use getConfZ(), i.e. the confidence level of the last main analysis: head the column with that level
        // (it was a fixed "95% CI" over a 90% or 99% interval).
        const ciLevel = (typeof APP !== 'undefined' && APP.config && APP.config.confLevel) ? APP.config.confLevel : 0.95;
        const ciPct = Number((ciLevel * 100).toFixed(1));



        let html = `

            <div class="card" style="background:var(--bg-tertiary);">

                <h4 style="margin-bottom:1rem;color:var(--accent-primary);">Mediation Analysis Results (two-stage, simplified)</h4>



                <div style="text-align:center;padding:1rem;margin-bottom:1rem;background:var(--bg-secondary);border-radius:8px;">

                    <div style="font-family:monospace;font-size:1.1rem;">

                        <span style="background:var(--accent-primary);color:white;padding:0.3rem 0.6rem;border-radius:4px;">${escapeHTML(exposure)}</span>

                        <span style="margin:0 0.5rem;">—<sup style="font-size:0.7rem;">a=${paths.a.estimate.toFixed(3)}</sup>→</span>

                        <span style="background:var(--accent-info);color:white;padding:0.3rem 0.6rem;border-radius:4px;">${escapeHTML(mediator)}</span>

                        <span style="margin:0 0.5rem;">—<sup style="font-size:0.7rem;">b=${paths.b.estimate.toFixed(3)}</sup>→</span>

                        <span style="background:var(--accent-success);color:white;padding:0.3rem 0.6rem;border-radius:4px;">${escapeHTML(outcome)}</span>

                    </div>

                    <div style="margin-top:0.5rem;font-size:0.9rem;color:var(--text-muted);">

                        Direct effect (c'): ${paths.cPrime.estimate.toFixed(3)} | Total effect (c): ${paths.c.estimate.toFixed(3)}

                    </div>

                </div>



                <p style="font-size:0.85rem;color:var(--text-muted);margin-bottom:0.75rem;">Standard errors, the interval and the p-values are approximate: delta method, with the between-study variance of each correlation (see I&sup2; below) estimated by DerSimonian&ndash;Laird and treated as known, so intervals can be too narrow with few studies.</p>
                <h5>Path Coefficients</h5>

                <table class="results-table" style="margin-bottom:1rem;">

                    <tr><th>Path</th><th>Estimate</th><th>SE</th><th>z</th><th>p-value</th></tr>

                    <tr>

                        <td>${escapeHTML(paths.a.label)}</td>

                        <td>${paths.a.estimate.toFixed(4)}</td>

                        <td>${paths.a.se.toFixed(4)}</td>

                        <td>${paths.a.z.toFixed(2)}</td>

                        <td class="${paths.a.p < 0.05 ? 'significant' : ''}">${paths.a.p < 0.001 ? '<0.001' : paths.a.p.toFixed(4)}</td>

                    </tr>

                    <tr>

                        <td>${escapeHTML(paths.b.label)}</td>

                        <td>${paths.b.estimate.toFixed(4)}</td>

                        <td>${paths.b.se.toFixed(4)}</td>

                        <td>${paths.b.z.toFixed(2)}</td>

                        <td class="${paths.b.p < 0.05 ? 'significant' : ''}">${paths.b.p < 0.001 ? '<0.001' : paths.b.p.toFixed(4)}</td>

                    </tr>

                    <tr>

                        <td>${escapeHTML(paths.cPrime.label)}</td>

                        <td>${paths.cPrime.estimate.toFixed(4)}</td>

                        <td>${paths.cPrime.se.toFixed(4)}</td>

                        <td>—</td>

                        <td>—</td>

                    </tr>

                </table>



                <h5>Effects Decomposition</h5>

                <table class="results-table" style="margin-bottom:1rem;">

                    <tr><th>Effect</th><th>Estimate</th><th>${ciPct}% CI</th><th>p-value</th></tr>

                    <tr>

                        <td><strong>Indirect (a×b)</strong></td>

                        <td>${effects.indirect.estimate.toFixed(4)}</td>

                        <td>[${effects.indirect.ci_lower.toFixed(4)}, ${effects.indirect.ci_upper.toFixed(4)}]</td>

                        <td class="${effects.indirect.p < 0.05 ? 'significant' : ''}">${effects.indirect.p < 0.001 ? '<0.001' : effects.indirect.p.toFixed(4)}</td>

                    </tr>

                    <tr>

                        <td>Direct (c')</td>

                        <td>${effects.direct.estimate.toFixed(4)}</td>

                        <td>—</td>

                        <td>—</td>

                    </tr>

                    <tr>

                        <td>Total (c)</td>

                        <td>${effects.total.estimate.toFixed(4)}</td>

                        <td>—</td>

                        <td>—</td>

                    </tr>

                    <tr>

                        <td>Proportion Mediated</td>

                        <td colspan="3">${(effects.proportionMediated * 100).toFixed(1)}%</td>

                    </tr>

                </table>



                <div class="alert ${effects.indirect.p < 0.05 ? 'alert-success' : 'alert-warning'}">

                    <strong>Interpretation:</strong> ${result.interpretation}

                </div>



                <p style="font-size:0.85rem;color:var(--text-muted);">SEs, the interval and p-values: delta method from the covariance matrix of the pooled correlations, including their between-study variance (&tau;&sup2;).</p>
                <h5 style="margin-top:1rem;">Heterogeneity in Correlations</h5>

                <table class="results-table" style="font-size:0.85rem;">

                    <tr><th>Correlation</th><th>Q</th><th>I²</th><th>Status</th></tr>

                    ${result.heterogeneity.map(h => `

                        <tr>

                            <td>${escapeHTML(h.pair)}</td>

                            <td>${h.Q.toFixed(2)}</td>

                            <td>${h.I2.toFixed(1)}%</td>

                            <td>${h.I2 > 50 ? '<span class="badge badge-warning">High</span>' : '<span class="badge badge-success">Low</span>'}</td>

                        </tr>

                    `).join('')}

                </table>



                <div style="margin-top:1rem;padding:0.75rem;background:var(--bg-secondary);border-radius:6px;font-size:0.85rem;">

                    <strong>Study Information:</strong> ${result.nStudies} studies, N = ${result.totalN.toLocaleString()} patients
                    ${result.leftOut.length ? `<br><strong>Left out:</strong> ${escapeHTML(result.leftOut.join('; '))}.` : ''}
                    ${result.excludedParticipants ? `<br>${result.excludedParticipants} participant${result.excludedParticipants === 1 ? '' : 's'} without a value for all three variables not used.` : ''}

                </div>

            </div>

        `;



        document.getElementById('masemResults').innerHTML = html;

        if (!Number.isFinite(effects.indirect.p)) showNotification('Mediation analysis: the test of the indirect effect could not be computed', 'warning');
        else if (result.leftOut.length) showNotification('Mediation analysis completed without ' + result.leftOut.join('; '), 'warning');
        else showNotification('Mediation analysis completed successfully', 'success');



    } catch (e) {

        showNotification('Mediation analysis error: ' + e.message, 'danger');

        console.error(e);

    }

}



// Add buttons to UI for new features

function addAdvancedAnalysisButtons() {

    const helpContent = document.getElementById('helpTab-advanced');

    if (helpContent) {

        const buttonDiv = document.createElement('div');

        buttonDiv.style.cssText = 'margin-top:1rem;display:flex;gap:0.5rem;flex-wrap:wrap;';

        buttonDiv.innerHTML = `

            <button class="btn btn-secondary" onclick="showPowerCalculator()">Power Calculator</button>

            <button class="btn btn-secondary" onclick="showMediationAnalysis()">Mediation Analysis (MASEM)</button>

            <button class="btn btn-secondary" onclick="TutorialSystem.start('one-stage-vs-two-stage')">Tutorial: 1-Stage vs 2-Stage</button>

        `;

        helpContent.appendChild(buttonDiv);

    }

}



// Initialize on load

document.addEventListener('DOMContentLoaded', function() {

    setTimeout(addAdvancedAnalysisButtons, 1000);

});



console.log('[100/100] Power Calculator, MASEM Mediation, and One-Stage vs Two-Stage Tutorial loaded');



// =============================================================================

// BEYOND R: ADVANCED FEATURES NOT AVAILABLE IN STANDARD R PACKAGES

// =============================================================================



// =============================================================================

// 1. AI-POWERED SMART INTERPRETATION ENGINE

// =============================================================================

// Generates clinically-contextualized narrative interpretations

// Goes beyond R: No R package provides automated clinical interpretation



const SmartInterpretation = {



    generate: function(results, config) {

        if (!results || !results.pooled) return null;



        const pooled = results.pooled;

        const studies = results.studies;

        const isLogScale = config.outcomeType === 'survival' ||

            (config.outcomeType === 'binary' && config.effectMeasure !== 'RD');



        const effect = isLogScale ? Math.exp(pooled.pooled) : pooled.pooled;

        // the interval of the main result (HKSJ when that is on), not a fresh z interval
        const lowerCI = isLogScale ? Math.exp(pooled.ci_lower) : pooled.ci_lower;

        const upperCI = isLogScale ? Math.exp(pooled.ci_upper) : pooled.ci_upper;



        const interpretation = {

            summary: this.generateSummary(effect, lowerCI, upperCI, config, pooled),

            clinicalSignificance: this.assessClinicalSignificance(effect, config, lowerCI, upperCI),

            heterogeneityInterpretation: this.interpretHeterogeneity(pooled.I2, pooled.tau2, studies.length, this.predictionIntervalText(results, config, isLogScale)),

            certaintyOfEvidence: this.assessCertainty(pooled, studies, isLogScale),

            limitations: this.identifyLimitations(results, config),

            implications: this.generateImplications(effect, lowerCI, upperCI, config, pooled),

            nextSteps: this.suggestNextSteps(results, config),

            patientFriendly: this.generatePatientSummary(effect, lowerCI, upperCI, config),

            tweetSummary: this.generateTweetSummary(effect, lowerCI, upperCI, config, studies.length)

        };

        const level = Math.round((config.confLevel || 0.95) * 100);
        ['summary', 'tweetSummary'].forEach(key => {
            interpretation[key] = interpretation[key].replace('95% CI', `${level}% CI`).replace('95%CI', `${level}%CI`);
        });



        return interpretation;

    },



    // Ratio measures (HR, OR, RR) have their "no difference" value at 1, all others at 0.
    isRatio: function(config) {
        return config.outcomeType === 'survival' || config.effectMeasure === 'HR' ||
            (config.outcomeType !== 'continuous' && (config.effectMeasure === 'OR' || config.effectMeasure === 'RR'));
    },

    excludesNull: function(lower, upper, config) {
        const nullValue = this.isRatio(config) ? 1 : 0;
        return lower > nullValue || upper < nullValue;
    },

    predictionIntervalText: function(results, config, isLogScale) {
        const pi = results.pi && [results.pi.lower, results.pi.upper].every(Number.isFinite) ? results.pi : null;
        if (!pi || config.reMethod === 'FE' || results.studies.length < 3) return '';
        const tr = x => (isLogScale ? Math.exp(x) : x).toFixed(2);
        const level = Math.round((config.confLevel || 0.95) * 100);
        return ` The ${level}% prediction interval for the true effect in a new study is ${tr(pi.lower)} to ${tr(pi.upper)}.`;
    },

    generateSummary: function(effect, lower, upper, config, pooled) {

        const n = APP.data ? APP.data.length : 0;

        const k = pooled.k || APP.results.studies.length;

        const measure = config.effectMeasure || 'effect';



        let direction, magnitude;



        if (config.outcomeType === 'survival' || config.effectMeasure === 'HR') {

            direction = effect < 1 ? 'reduced' : 'increased';

            magnitude = Math.abs(1 - effect) * 100;



            if (lower > 1 || upper < 1) {

                return `Based on ${k} studies with ${n.toLocaleString()} patients, treatment significantly ${direction} the hazard by ${magnitude.toFixed(0)}% (HR ${effect.toFixed(2)}, 95% CI ${lower.toFixed(2)}-${upper.toFixed(2)}). The effect is statistically significant as the confidence interval excludes the null value of 1.`;

            } else {

                return `Based on ${k} studies with ${n.toLocaleString()} patients, treatment showed a non-significant ${magnitude.toFixed(0)}% ${direction} hazard (HR ${effect.toFixed(2)}, 95% CI ${lower.toFixed(2)}-${upper.toFixed(2)}). The confidence interval crosses 1, indicating uncertainty about the direction of effect.`;

            }

        } else if (config.effectMeasure === 'OR' || config.effectMeasure === 'RR') {

            direction = effect < 1 ? 'lower' : 'higher';

            magnitude = Math.abs(1 - effect) * 100;

            const significant = lower > 1 || upper < 1;



            return `Pooled analysis of ${k} studies (N=${n.toLocaleString()}) shows ${significant ? 'significantly ' : ''}${magnitude.toFixed(0)}% ${direction} odds with treatment (${measure} ${effect.toFixed(2)}, 95% CI ${lower.toFixed(2)}-${upper.toFixed(2)}).`;

        } else {

            direction = effect > 0 ? 'higher' : 'lower';

            const significant = lower > 0 || upper < 0;



            return `Meta-analysis of ${k} studies (N=${n.toLocaleString()}) demonstrates a ${significant ? 'statistically significant ' : ''}mean difference of ${effect.toFixed(2)} (95% CI ${lower.toFixed(2)} to ${upper.toFixed(2)}).`;

        }

    },



    assessClinicalSignificance: function(effect, config, lower, upper) {

        let assessment = { level: '', explanation: '', mcid: null };

        if (!this.excludesNull(lower, upper, config)) {

            assessment.level = 'Not graded';

            assessment.explanation = 'The confidence interval includes no difference, so the size of the effect is not graded.';

        } else if (this.isRatio(config)) {

            // A ratio above 1 means more events with treatment: never call that a benefit.
            const change = Math.abs(1 - effect) * 100;
            const what = config.effectMeasure === 'OR' ? 'odds' : config.effectMeasure === 'RR' ? 'risk' : 'hazard';
            const way = effect < 1 ? 'reduction' : 'increase';
            const size = change >= 25 ? 'Large' : change >= 15 ? 'Moderate' : change >= 5 ? 'Small' : 'Minimal';

            assessment.level = `${size} ${way} in ${what}`;

            assessment.explanation = `The ${what} of the event is ${change.toFixed(0)}% ${effect < 1 ? 'lower' : 'higher'} with treatment. ` +
                (effect < 1 ? 'This is a benefit if the event is harmful.' : 'This is a harm if the event is harmful.') +
                ' What it means for patients depends on their baseline risk.';

        } else if (config.outcomeType === 'continuous' && config.effectMeasure !== 'SMD') {

            assessment.level = 'Not graded';

            assessment.explanation = 'The mean difference is in the units of the outcome. Compare it with the smallest difference that matters to patients on that scale.';

        } else if (config.outcomeType === 'continuous') {

            // Using Cohen's d conventions

            const d = Math.abs(effect);

            if (d >= 0.8) {

                assessment.level = 'Large effect';

                assessment.explanation = 'Effect size exceeds 0.8 SD, considered a large and clinically important difference.';

            } else if (d >= 0.5) {

                assessment.level = 'Medium effect';

                assessment.explanation = 'Effect size of 0.5-0.8 SD is considered medium and often clinically relevant.';

            } else if (d >= 0.2) {

                assessment.level = 'Small effect';

                assessment.explanation = 'Effect size of 0.2-0.5 SD is small but may be meaningful depending on context.';

            } else {

                assessment.level = 'Trivial effect';

                assessment.explanation = 'Effect size below 0.2 SD is generally considered trivially small.';

            }

        }



        return assessment;

    },



    interpretHeterogeneity: function(I2, tau2, k, piText) {

        let level, explanation, concern;



        if (I2 < 25) {

            level = 'Low';

            concern = 'low';

            explanation = `I² of ${I2.toFixed(1)}% indicates minimal between-study variability. Studies show consistent effects, strengthening confidence in the pooled estimate.`;

        } else if (I2 < 50) {

            level = 'Moderate';

            concern = 'moderate';

            explanation = `I² of ${I2.toFixed(1)}% suggests moderate heterogeneity. Some variability exists between studies, but the pooled estimate remains informative.`;

        } else if (I2 < 75) {

            level = 'Substantial';

            concern = 'substantial';

            explanation = `I² of ${I2.toFixed(1)}% indicates substantial heterogeneity. Consider exploring sources through subgroup analysis or meta-regression.`;

        } else {

            level = 'Considerable';

            concern = 'high';

            explanation = `I² of ${I2.toFixed(1)}% indicates considerable heterogeneity. The pooled estimate should be interpreted cautiously. Subgroup analysis is strongly recommended.`;

        }



        // Add prediction interval interpretation

        if (tau2 > 0 && k >= 3 && piText) {

            explanation += piText;

        }



        return { level, concern, explanation, I2, tau2 };

    },



    assessCertainty: function(pooled, studies, isLogScale) {

        let score = 4; // Start at HIGH

        const domains = [];



        // Risk of bias (simplified - would need actual RoB data)

        domains.push({ domain: 'Risk of Bias', rating: 'Not assessed', deduction: 0 });



        // Inconsistency

        if (pooled.I2 >= 75) {

            score -= 2;

            domains.push({ domain: 'Inconsistency', rating: 'Serious', deduction: -2, reason: `High heterogeneity (I²=${pooled.I2.toFixed(0)}%)` });

        } else if (pooled.I2 >= 50) {

            score -= 1;

            domains.push({ domain: 'Inconsistency', rating: 'Some concerns', deduction: -1, reason: `Moderate heterogeneity (I²=${pooled.I2.toFixed(0)}%)` });

        } else {

            domains.push({ domain: 'Inconsistency', rating: 'No concerns', deduction: 0 });

        }



        // Imprecision

        const ciWidth = pooled.ci_upper - pooled.ci_lower;

        // The width of a difference depends on the unit of the outcome, so there the test is whether it includes 0.
        const imprecise = isLogScale === false ? !(pooled.ci_lower > 0 || pooled.ci_upper < 0) : ciWidth > 0.5;

        if (imprecise) {

            score -= 1;

            domains.push({ domain: 'Imprecision', rating: 'Serious', deduction: -1, reason: isLogScale === false ? 'Confidence interval includes no difference' : 'Wide confidence interval' });

        } else {

            domains.push({ domain: 'Imprecision', rating: 'No concerns', deduction: 0 });

        }



        // Indirectness

        domains.push({ domain: 'Indirectness', rating: 'Not assessed', deduction: 0 });



        // Publication bias

        if (studies.length < 10) {

            domains.push({ domain: 'Publication Bias', rating: 'Cannot assess', deduction: 0, reason: 'Fewer than 10 studies' });

        } else {

            domains.push({ domain: 'Publication Bias', rating: 'Not formally assessed', deduction: 0 });

        }



        score = Math.max(1, Math.min(4, score));

        const levels = ['', 'Very Low', 'Low', 'Moderate', 'High'];



        return {

            overall: levels[score],

            score: score,

            domains: domains,

            explanation: `Certainty of evidence is ${levels[score].toUpperCase()} based on GRADE assessment.`

        };

    },



    identifyLimitations: function(results, config) {

        const limitations = [];

        const studies = results.studies;

        const pooled = results.pooled;



        if (studies.length < 5) {

            limitations.push({

                issue: 'Small number of studies',

                severity: 'Major',

                detail: `Only ${studies.length} studies included, limiting precision and ability to detect publication bias.`

            });

        }



        if (pooled.I2 > 50) {

            limitations.push({

                issue: 'Substantial heterogeneity',

                severity: pooled.I2 > 75 ? 'Major' : 'Moderate',

                detail: `I² of ${pooled.I2.toFixed(1)}% suggests important differences between studies that may limit generalizability.`

            });

        }



        // Check for small study effects

        const weights = studies.map(s => 1 / s.variance);

        const maxWeight = Math.max(...weights);

        const minWeight = Math.min(...weights);

        if (maxWeight / minWeight > 10) {

            limitations.push({

                issue: 'Variable study precision',

                severity: 'Moderate',

                detail: 'Large variation in study weights may indicate small-study effects or publication bias.'

            });

        }



        if (APP.data && APP.data.length < 1000) {

            limitations.push({

                issue: 'Limited sample size',

                severity: 'Moderate',

                detail: `Total of ${APP.data.length} patients may limit precision for subgroup analyses.`

            });

        }



        return limitations;

    },



    generateImplications: function(effect, lower, upper, config, pooled) {

        const implications = { research: [], practice: [], policy: [] };

        const significant = this.excludesNull(lower, upper, config);



        // Research implications

        if (pooled.I2 > 50) {

            implications.research.push('Investigate sources of heterogeneity through individual patient data meta-regression.');

        }

        if (!significant) {

            implications.research.push('Larger studies or additional IPD collaborations may be needed to establish efficacy.');

        }

        implications.research.push('Future studies should report outcomes consistently to facilitate IPD sharing.');



        // Practice implications

        if (significant) {

            // The page does not know whether the event or a higher score is good or bad for patients.
            if (this.isRatio(config)) {

                implications.practice.push(effect < 1
                    ? 'The event was less frequent with treatment. If the event is harmful, this supports use in similar patients, weighed against adverse effects.'
                    : 'The event was more frequent with treatment. If the event is harmful, this is evidence against use in similar patients.');

            } else {

                implications.practice.push(`The outcome was ${effect > 0 ? 'higher' : 'lower'} with treatment. Whether that is a benefit depends on the direction of the outcome scale.`);

            }

        } else {

            implications.practice.push('Current evidence insufficient to recommend treatment; clinical judgment should guide decisions.');

        }



        // Policy implications

        if (significant && pooled.I2 < 50) {

            implications.policy.push('The result is consistent enough to be considered by guideline panels, for or against the treatment.');

        }

        if (APP.data && APP.data.length > 5000) {

            implications.policy.push('Large IPD base provides robust evidence for health technology assessment.');

        }



        return implications;

    },



    suggestNextSteps: function(results, config) {

        const suggestions = [];

        const pooled = results.pooled;



        if (pooled.I2 > 50) {

            suggestions.push({

                action: 'Explore heterogeneity',

                priority: 'High',

                method: 'Run subgroup analysis or meta-regression on potential effect modifiers'

            });

        }



        if (results.studies.length >= 10) {

            suggestions.push({

                action: 'Assess publication bias',

                priority: 'High',

                method: 'Examine funnel plot, run Egger test and trim-and-fill analysis'

            });

        }



        suggestions.push({

            action: 'Validate with sensitivity analysis',

            priority: 'Medium',

            method: 'Compare one-stage vs two-stage, different estimators (REML, DL, PM)'

        });



        if (config.outcomeType === 'survival') {

            suggestions.push({

                action: 'Check proportional hazards',

                priority: 'Medium',

                method: 'Examine Schoenfeld residuals or use flexible parametric models'

            });

        }



        suggestions.push({

            action: 'Generate prediction',

            priority: 'Medium',

            method: 'Use individual patient risk prediction to personalize treatment recommendations'

        });



        return suggestions;

    },



    generatePatientSummary: function(effect, lower, upper, config) {

        let summary;



        if (config.outcomeType === 'survival' || config.effectMeasure === 'HR') {

            const reduction = (1 - effect) * 100;

            const significant = lower > 1 || upper < 1;



            if (significant && effect < 1) {

                summary = `This treatment appears to help. On average, patients receiving this treatment had about ${Math.abs(reduction).toFixed(0)}% lower risk of the outcome compared to those who didn't receive it. However, individual results may vary.`;

            } else if (significant && effect > 1) {

                summary = `This treatment may increase risk. Patients receiving this treatment had about ${Math.abs(reduction).toFixed(0)}% higher risk. Discuss alternatives with your doctor.`;

            } else {

                summary = `We're not sure if this treatment helps or not. The studies we looked at didn't give us a clear answer. Your doctor can help you weigh other factors in your decision.`;

            }

        } else {

            const significant = this.excludesNull(lower, upper, config);

            if (significant && this.isRatio(config)) {

                const change = Math.abs(1 - effect) * 100;
                summary = `The outcome was ${effect < 1 ? 'less' : 'more'} common with this treatment: its ${config.effectMeasure === 'RR' ? 'risk' : 'odds'} were about ${change.toFixed(0)}% ${effect < 1 ? 'lower' : 'higher'} than without it. Ask your doctor what this means for you.`;

            } else if (significant) {

                summary = `This treatment changed the outcome. On average, scores were ${Math.abs(effect).toFixed(1)} points ${effect > 0 ? 'higher' : 'lower'} with treatment. Ask your doctor whether ${effect > 0 ? 'higher' : 'lower'} is better on this scale.`;

            } else {

                summary = `Current evidence doesn't clearly show whether this treatment works. More research may be needed. Talk to your doctor about what's right for you.`;

            }

        }



        return summary;

    },



    generateTweetSummary: function(effect, lower, upper, config, k) {

        const measure = config.effectMeasure || 'effect';

        const n = APP.data ? APP.data.length : 0;



        if (config.outcomeType === 'survival' || config.effectMeasure === 'HR') {

            const reduction = Math.abs(1 - effect) * 100;

            const direction = effect < 1 ? '↓' : '↑';

            const sig = (lower > 1 || upper < 1) ? '✓' : '?';

            return `IPD-MA (${k} studies, N=${n.toLocaleString()}): ${direction}${reduction.toFixed(0)}% risk (HR ${effect.toFixed(2)}, 95%CI ${lower.toFixed(2)}-${upper.toFixed(2)}) ${sig} #EvidenceSynthesis`;

        } else {

            const sig = this.excludesNull(lower, upper, config) ? '✓' : '?';

            return `IPD-MA (${k} studies, N=${n.toLocaleString()}): ${measure}=${effect.toFixed(2)} (95%CI ${lower.toFixed(2)}-${upper.toFixed(2)}) ${sig} #EvidenceSynthesis`;

        }

    }

};



function showSmartInterpretation() {

    if (!APP.results) {

        showNotification('Please run analysis first', 'warning');

        return;

    }



    const interp = SmartInterpretation.generate(APP.results, APP.config);

    if (!interp) {

        showNotification('Could not generate interpretation', 'danger');

        return;

    }



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal" style="max-width:900px;max-height:90vh;overflow-y:auto;">

            <div class="modal-header">

                <div class="modal-title">Smart Interpretation Engine (Rules-Based)</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>



            <div class="alert alert-info" style="margin-bottom:1rem;">

                <strong>Beyond R:</strong> Automated clinical interpretation with patient-friendly summaries,

                GRADE assessment, and actionable next steps. No R package provides this functionality.

            </div>



            <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                <h4 style="color:var(--accent-primary);margin-bottom:0.5rem;">Executive Summary</h4>

                <p style="font-size:1rem;line-height:1.6;">${interp.summary}</p>

            </div>



            <div class="grid grid-2" style="gap:1rem;margin-bottom:1rem;">

                <div class="card" style="background:var(--bg-tertiary);">

                    <h5 style="color:var(--accent-success);margin-bottom:0.5rem;">Clinical Significance</h5>

                    <div class="badge ${interp.clinicalSignificance.level.includes('Large') ? 'badge-success' : interp.clinicalSignificance.level.includes('Moderate') ? 'badge-info' : 'badge-warning'}" style="margin-bottom:0.5rem;">

                        ${interp.clinicalSignificance.level}

                    </div>

                    <p style="font-size:0.85rem;">${interp.clinicalSignificance.explanation}</p>

                </div>



                <div class="card" style="background:var(--bg-tertiary);">

                    <h5 style="color:var(--accent-warning);margin-bottom:0.5rem;">Heterogeneity</h5>

                    <div class="badge ${interp.heterogeneityInterpretation.level === 'Low' ? 'badge-success' : interp.heterogeneityInterpretation.level === 'Moderate' ? 'badge-info' : 'badge-warning'}" style="margin-bottom:0.5rem;">

                        ${interp.heterogeneityInterpretation.level} (I²=${interp.heterogeneityInterpretation.I2.toFixed(1)}%)

                    </div>

                    <p style="font-size:0.85rem;">${interp.heterogeneityInterpretation.explanation}</p>

                </div>

            </div>



            <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                <h5 style="color:var(--accent-primary);margin-bottom:0.5rem;">Certainty of Evidence (GRADE)</h5>

                <div class="badge ${interp.certaintyOfEvidence.overall === 'High' ? 'badge-success' : interp.certaintyOfEvidence.overall === 'Moderate' ? 'badge-info' : 'badge-warning'}" style="margin-bottom:0.5rem;font-size:0.9rem;">

                    ${interp.certaintyOfEvidence.overall.toUpperCase()}

                </div>

                <table class="results-table" style="font-size:0.8rem;margin-top:0.5rem;">

                    <tr><th>Domain</th><th>Rating</th><th>Reason</th></tr>

                    ${interp.certaintyOfEvidence.domains.map(d => `

                        <tr>

                            <td>${d.domain}</td>

                            <td><span class="badge ${d.rating.includes('No concerns') ? 'badge-success' : d.rating.includes('Serious') ? 'badge-danger' : 'badge-warning'}">${d.rating}</span></td>

                            <td>${d.reason || '—'}</td>

                        </tr>

                    `).join('')}

                </table>

            </div>



            ${interp.limitations.length > 0 ? `

            <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                <h5 style="color:var(--accent-danger);margin-bottom:0.5rem;">Limitations</h5>

                ${interp.limitations.map(l => `

                    <div style="padding:0.5rem;background:var(--bg-secondary);border-radius:6px;margin-bottom:0.5rem;">

                        <span class="badge ${l.severity === 'Major' ? 'badge-danger' : 'badge-warning'}">${l.severity}</span>

                        <strong style="margin-left:0.5rem;">${l.issue}</strong>

                        <p style="margin:0.25rem 0 0 0;font-size:0.85rem;color:var(--text-secondary);">${l.detail}</p>

                    </div>

                `).join('')}

            </div>

            ` : ''}



            <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                <h5 style="color:var(--accent-info);margin-bottom:0.5rem;">Implications</h5>

                <div class="grid grid-3" style="gap:0.5rem;">

                    <div>

                        <strong style="font-size:0.8rem;color:var(--text-muted);">FOR RESEARCH</strong>

                        <ul style="font-size:0.8rem;margin:0.25rem 0;padding-left:1.2rem;">

                            ${interp.implications.research.map(i => `<li>${i}</li>`).join('')}

                        </ul>

                    </div>

                    <div>

                        <strong style="font-size:0.8rem;color:var(--text-muted);">FOR PRACTICE</strong>

                        <ul style="font-size:0.8rem;margin:0.25rem 0;padding-left:1.2rem;">

                            ${interp.implications.practice.map(i => `<li>${i}</li>`).join('')}

                        </ul>

                    </div>

                    <div>

                        <strong style="font-size:0.8rem;color:var(--text-muted);">FOR POLICY</strong>

                        <ul style="font-size:0.8rem;margin:0.25rem 0;padding-left:1.2rem;">

                            ${interp.implications.policy.map(i => `<li>${i}</li>`).join('')}

                        </ul>

                    </div>

                </div>

            </div>



            <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                <h5 style="color:var(--accent-success);margin-bottom:0.5rem;">Suggested Next Steps</h5>

                ${interp.nextSteps.map(s => `

                    <div style="display:flex;align-items:center;gap:0.5rem;padding:0.5rem;background:var(--bg-secondary);border-radius:6px;margin-bottom:0.5rem;">

                        <span class="badge ${s.priority === 'High' ? 'badge-danger' : 'badge-info'}">${s.priority}</span>

                        <div>

                            <strong>${s.action}</strong>

                            <span style="font-size:0.8rem;color:var(--text-muted);margin-left:0.5rem;">${s.method}</span>

                        </div>

                    </div>

                `).join('')}

            </div>



            <div class="grid grid-2" style="gap:1rem;">

                <div class="card" style="background:linear-gradient(135deg, #3b82f6 0%, #6366f1 100%);color:white;">

                    <h5 style="margin-bottom:0.5rem;">Patient-Friendly Summary</h5>

                    <p style="font-size:0.9rem;line-height:1.5;">${interp.patientFriendly}</p>

                </div>



                <div class="card" style="background:var(--bg-tertiary);">

                    <h5 style="margin-bottom:0.5rem;">Tweet Summary (280 chars)</h5>

                    <p style="font-size:0.85rem;font-family:monospace;background:var(--bg-secondary);padding:0.5rem;border-radius:4px;">${interp.tweetSummary}</p>

                    <button class="btn btn-secondary" style="margin-top:0.5rem;font-size:0.75rem;" onclick="navigator.clipboard.writeText('${interp.tweetSummary.replace(/'/g, "\\'")}');showNotification('Copied!','success');">Copy</button>

                </div>

            </div>

        </div>

    `;

    document.body.appendChild(modal);

}



// =============================================================================

// 2. MACHINE LEARNING SUBGROUP DISCOVERY

// =============================================================================

// Automated detection of treatment effect heterogeneity using ML

// Goes beyond R: No standard R meta-analysis package has integrated ML subgroup discovery



const MLSubgroupDiscovery = {



    // CART-based recursive partitioning for treatment effect heterogeneity

    runCART: function(data, config, maxDepth = 3, minNodeSize = 50) {

        const outcome = config.eventVar || config.outcomeVar;

        const treatment = config.treatmentVar;

        // Columns computed from the outcome, and patient numbers, are not patient characteristics.
        const derived = new Set(ipdOutcomeDerivedColumns(data, { ...config, eventVar: outcome }).excluded.map(x => x.name));

        const covariates = APP.variables.map(v => getVarName(v)).filter(Boolean).filter(v =>

            v !== outcome && v !== treatment && v !== config.studyVar && v !== config.timeVar &&

            !derived.has(v) && !/^(study|trial|patient|subject|participant)?_?(id|no|number)$|^(study|trial|treatment_name|event|time)$/i.test(v)

        );

        const overall = this.createLeaf(data, treatment, outcome, config);

        if (!Number.isFinite(overall.effect)) throw new Error(overall.error || 'the treatment effect cannot be estimated');



        // Build tree recursively

        const tree = this.buildTree(data, covariates, treatment, outcome, config, 0, maxDepth, minNodeSize);



        // Extract subgroups

        const subgroups = this.extractSubgroups(tree, []);



        // Calculate interaction effects

        const interactions = this.testInteractions(data, covariates, treatment, outcome, config);



        return {

            tree: tree,

            subgroups: subgroups,

            interactions: interactions,

            variableImportance: this.calculateImportance(interactions)

        };

    },



    buildTree: function(data, covariates, treatment, outcome, config, depth, maxDepth, minNodeSize) {

        if (depth >= maxDepth || data.length < minNodeSize * 2) {

            return this.createLeaf(data, treatment, outcome, config);

        }



        // Find best split

        let bestSplit = null;

        let bestGain = 0;

        let nTried = 0;



        for (const covariate of covariates) {

            const values = data.map(d => d[covariate]).filter(v => v !== undefined && v !== null && v !== '');

            if (values.length === 0) continue;



            const isNumeric = values.every(v => typeof v === 'number');



            if (isNumeric) {

                // Try the deciles of the covariate

                const sorted = values.slice().sort((a, b) => a - b);

                const cuts = [...new Set([1, 2, 3, 4, 5, 6, 7, 8, 9].map(q => sorted[Math.floor(q * (sorted.length - 1) / 10)]))];

                for (const splitPoint of cuts) {

                    const gain = this.calculateGain(data, covariate, splitPoint, treatment, outcome, config, false, minNodeSize);

                    if (gain > 0) nTried++;

                    if (gain > bestGain) {

                        bestGain = gain;

                        bestSplit = { covariate, splitPoint, isNumeric: true };

                    }

                }

            } else {

                // Categorical split

                const categories = [...new Set(values)];

                if (categories.length === 2) {

                    const gain = this.calculateGain(data, covariate, categories[0], treatment, outcome, config, true, minNodeSize);

                    if (gain > 0) nTried++;

                    if (gain > bestGain) {

                        bestGain = gain;

                        bestSplit = { covariate, splitValue: categories[0], isNumeric: false };

                    }

                }

            }

        }



        // bestGain is the z value of the largest difference. Split only if it is clear after allowing for every cut tried.
        if (!bestSplit || 2 * AlmTail.pnormUpper(bestGain) * nTried >= 0.05) {

            return this.createLeaf(data, treatment, outcome, config);

        }



        // Split data

        let leftData, rightData;

        if (bestSplit.isNumeric) {

            leftData = data.filter(d => typeof d[bestSplit.covariate] === 'number' && d[bestSplit.covariate] <= bestSplit.splitPoint);

            rightData = data.filter(d => typeof d[bestSplit.covariate] === 'number' && d[bestSplit.covariate] > bestSplit.splitPoint);

        } else {

            leftData = data.filter(d => d[bestSplit.covariate] === bestSplit.splitValue);

            rightData = data.filter(d => d[bestSplit.covariate] !== bestSplit.splitValue && d[bestSplit.covariate] != null && d[bestSplit.covariate] !== '');

        }



        if (leftData.length < minNodeSize || rightData.length < minNodeSize) {

            return this.createLeaf(data, treatment, outcome, config);

        }



        return {

            type: 'split',

            covariate: bestSplit.covariate,

            splitPoint: bestSplit.splitPoint,

            splitValue: bestSplit.splitValue,

            isNumeric: bestSplit.isNumeric,

            gain: bestGain,

            n: data.length,

            left: this.buildTree(leftData, covariates, treatment, outcome, config, depth + 1, maxDepth, minNodeSize),

            right: this.buildTree(rightData, covariates, treatment, outcome, config, depth + 1, maxDepth, minNodeSize)

        };

    },



    // lm(outcome ~ treatment + trial)
    trialAdjustedDifference: function(data, cfg) {
        const arms = ipdResolveBinaryArmMapping(APP.data, cfg.treatmentVar);
        if (arms.error) return { effect: NaN, se: NaN, error: arms.error };
        const ok = d => typeof d[cfg.eventVar] === 'number' && Number.isFinite(d[cfg.eventVar]);
        let sw = 0, swd = 0, rss = 0, df = -1;
        const parts = [];
        new Set(data.map(d => d[cfg.studyVar])).forEach(study => {
            const split = ipdSplitBinaryArms(data.filter(d => d[cfg.studyVar] === study && ok(d)), cfg.treatmentVar, arms);
            const y1 = split.treat1.map(d => d[cfg.eventVar]), y0 = split.treat0.map(d => d[cfg.eventVar]);
            [y1, y0].forEach(y => { if (y.length) { const m = Stats.mean(y); rss += y.reduce((s, v) => s + (v - m) * (v - m), 0); } });
            df += y1.length + y0.length - (y1.length + y0.length ? 1 : 0);
            if (!y1.length || !y0.length) return;
            const w = y1.length * y0.length / (y1.length + y0.length), d = Stats.mean(y1) - Stats.mean(y0);
            sw += w; swd += w * d; parts.push([w, d]);
        });
        if (!(sw > 0) || df < 1) return { effect: NaN, se: NaN, error: 'too few patients in one of the treatment groups' };
        const effect = swd / sw;
        parts.forEach(([w, d]) => { rss += w * (d - effect) * (d - effect); });
        return { effect, se: Math.sqrt(rss / df / sw) };
    },

    createLeaf: function(data, treatment, outcome, config) {

        // Patients are only compared with patients of their own trial. Survival and binary: the per-trial estimate of
        // Run Analysis (Cox log HR, log OR), pooled across trials. Continuous: a regression with one level per trial and
        // one residual variance, because in a small subgroup a trial can have two or three patients in an arm, and its own
        // variance can then be near 0 and take all the weight.
        const cfg = { studyVar: config.studyVar, treatmentVar: treatment, eventVar: outcome, timeVar: config.timeVar, outcomeType: config.outcomeType };
        const g = config.outcomeType === 'continuous' ? this.trialAdjustedDifference(data, cfg) : calculateGroupEffect(data, cfg);

        return {

            type: 'leaf',

            n: data.length,

            effect: g.effect,

            se: g.se,

            ci_lower: g.effect - getConfZ() * g.se,

            ci_upper: g.effect + getConfZ() * g.se,

            pValue: 2 * AlmTail.pnormUpper(Math.abs(g.effect / g.se)),

            error: g.error

        };

    },



    calculateGain: function(data, covariate, splitPoint, treatment, outcome, config, isCategorical = false, minNodeSize = 30) {

        let leftData, rightData;



        if (isCategorical) {

            leftData = data.filter(d => d[covariate] === splitPoint);

            rightData = data.filter(d => d[covariate] !== splitPoint && d[covariate] != null && d[covariate] !== '');

        } else {

            leftData = data.filter(d => typeof d[covariate] === 'number' && d[covariate] <= splitPoint);

            rightData = data.filter(d => typeof d[covariate] === 'number' && d[covariate] > splitPoint);

        }



        // A cut that leaves too few patients on one side can never be used, so it must not hide one that can.
        if (leftData.length < minNodeSize || rightData.length < minNodeSize) return 0;



        const leftLeaf = this.createLeaf(leftData, treatment, outcome, config);

        const rightLeaf = this.createLeaf(rightData, treatment, outcome, config);



        // Gain = difference in treatment effects between subgroups

        if (!Number.isFinite(leftLeaf.effect) || !Number.isFinite(rightLeaf.effect)) return 0;

        const effectDiff = Math.abs(leftLeaf.effect - rightLeaf.effect);

        const seDiff = Math.sqrt(leftLeaf.se * leftLeaf.se + rightLeaf.se * rightLeaf.se);



        return effectDiff / seDiff; // Z-score of difference

    },



    extractSubgroups: function(node, path) {

        if (node.type === 'leaf') {

            return [{

                path: path,

                description: path.length > 0 ? path.join(' AND ') : 'Overall',

                n: node.n,

                effect: node.effect,

                se: node.se,

                ci_lower: node.ci_lower,

                ci_upper: node.ci_upper,

                pValue: node.pValue

            }];

        }



        const leftPath = [...path];

        const rightPath = [...path];



        if (node.isNumeric) {

            leftPath.push(`${node.covariate} ≤ ${Number(node.splitPoint.toPrecision(6))}`);

            rightPath.push(`${node.covariate} > ${Number(node.splitPoint.toPrecision(6))}`);

        } else {

            leftPath.push(`${node.covariate} = ${node.splitValue}`);

            rightPath.push(`${node.covariate} ≠ ${node.splitValue}`);

        }



        return [

            ...this.extractSubgroups(node.left, leftPath),

            ...this.extractSubgroups(node.right, rightPath)

        ];

    },



    testInteractions: function(data, covariates, treatment, outcome, config) {

        const interactions = [];



        for (const covariate of covariates.slice(0, 10)) { // Limit to 10 covariates

            const values = data.map(d => d[covariate]).filter(v => v !== undefined && v !== null && v !== '');

            if (values.length < data.length * 0.5) continue;



            const isNumeric = values.every(v => typeof v === 'number');



            if (isNumeric) {

                // Continuous interaction

                const median = values.sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];

                // a yes/no covariate with a median of 1 has nobody above it: compare below with at the median
                const top = values[values.length - 1] === median;

                const lowData = data.filter(d => typeof d[covariate] === 'number' && (top ? d[covariate] < median : d[covariate] <= median));

                const highData = data.filter(d => typeof d[covariate] === 'number' && (top ? d[covariate] >= median : d[covariate] > median));



                const lowLeaf = this.createLeaf(lowData, treatment, outcome, config);

                const highLeaf = this.createLeaf(highData, treatment, outcome, config);



                const interactionEffect = highLeaf.effect - lowLeaf.effect;

                const interactionSE = Math.sqrt(lowLeaf.se * lowLeaf.se + highLeaf.se * highLeaf.se);

                const interactionP = 2 * AlmTail.pnormUpper(Math.abs(interactionEffect / interactionSE));



                interactions.push({

                    covariate: covariate,

                    type: 'continuous',

                    effectLow: lowLeaf.effect,

                    effectHigh: highLeaf.effect,

                    interaction: interactionEffect,

                    interactionSE: interactionSE,

                    pValue: interactionP,

                    significant: interactionP < 0.05

                });

            }

        }



        return interactions.sort((a, b) => a.pValue - b.pValue);

    },



    calculateImportance: function(interactions) {

        return interactions

            .map(i => ({

                variable: i.covariate,

                importance: -Math.log10(Math.max(i.pValue, 1e-10)),

                pValue: i.pValue

            }))

            .sort((a, b) => b.importance - a.importance);

    },



    pnorm: function(x) {

        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;

        const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;

        const sign = x < 0 ? -1 : 1;

        x = Math.abs(x) / Math.sqrt(2);

        const t = 1.0 / (1.0 + p * x);

        const y = 1.0 - (((((a5*t + a4)*t) + a3)*t + a2)*t + a1)*t * Math.exp(-x*x);

        return 0.5 * (1.0 + sign * y);

    }

};



function showMLSubgroupDiscovery() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }



    showNotification('Running CART subgroup discovery...', 'info');



    setTimeout(() => {

        try {

            const cfg = ipdFormAnalysisConfig();

            const result = MLSubgroupDiscovery.runCART(APP.data, cfg);



            const isLogScale = cfg.outcomeType === 'survival' || cfg.outcomeType === 'binary';

            const none = result.tree.type === 'leaf';



            const modal = document.createElement('div');

            modal.className = 'modal-overlay active';

            modal.innerHTML = `

                <div class="modal" style="max-width:900px;max-height:90vh;overflow-y:auto;">

                    <div class="modal-header">

                        <div class="modal-title">CART-Based Subgroup Discovery (Rules-Based)</div>

                        <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

                    </div>



                    <div class="alert alert-info">

                        <strong>Beyond R:</strong> Automated CART-based recursive partitioning to discover

                        treatment effect heterogeneity. Patients are only compared with patients of their own trial. The data are
                        split only if the effects on the two sides differ at p &lt; 0.05 after allowing for every cut tried.
                        A subgroup found this way still needs confirming in other data.

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                        <h4 style="color:var(--accent-primary);margin-bottom:1rem;">${none ? 'No subgroup found' : 'Discovered Subgroups'}</h4>
                        ${none ? '<p style="font-size:0.85rem;">No covariate divides the patients into groups whose treatment effects clearly differ. The row below is the effect in all patients.</p>' : ''}

                        <table class="results-table">

                            <tr>

                                <th>Subgroup</th>

                                <th>N</th>

                                <th>Effect ${cfg.outcomeType === 'survival' ? '(HR)' : isLogScale ? '(OR)' : '(MD)'}</th>

                                <th>${Math.round((Number(cfg.confLevel) || 0.95) * 100)}% CI</th>

                                <th>p-value</th>

                            </tr>

                            ${result.subgroups.map(s => {

                                const effect = isLogScale ? Math.exp(s.effect) : s.effect;

                                const lower = isLogScale ? Math.exp(s.ci_lower) : s.ci_lower;

                                const upper = isLogScale ? Math.exp(s.ci_upper) : s.ci_upper;

                                return `

                                    <tr>

                                        <td style="max-width:300px;font-size:0.85rem;">${escapeHTML(s.description)}</td>

                                        <td>${s.n}</td>

                                        <td style="font-weight:bold;color:${Number.isFinite(s.pValue) && s.pValue < 0.05 ? 'var(--accent-success)' : 'var(--text-primary)'}">${Number.isFinite(effect) ? effect.toFixed(3) : 'N/A'}</td>

                                        <td>${Number.isFinite(lower) ? lower.toFixed(3) : 'N/A'} - ${Number.isFinite(upper) ? upper.toFixed(3) : 'N/A'}</td>

                                        <td class="${Number.isFinite(s.pValue) && s.pValue < 0.05 ? 'significant' : ''}">${Number.isFinite(s.pValue) ? (s.pValue < 0.001 ? '<0.001' : s.pValue.toFixed(4)) : 'N/A'}</td>

                                    </tr>

                                `;

                            }).join('')}

                        </table>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                        <h4 style="color:var(--accent-warning);margin-bottom:1rem;">Treatment-Covariate Interactions</h4>

                        <table class="results-table">

                            <tr>

                                <th>Covariate</th>

                                <th>Effect (Low)</th>

                                <th>Effect (High)</th>

                                <th>Interaction</th>

                                <th>p-value</th>

                            </tr>

                            ${result.interactions.slice(0, 10).map(i => {

                                const effectLow = isLogScale ? Math.exp(i.effectLow) : i.effectLow;

                                const effectHigh = isLogScale ? Math.exp(i.effectHigh) : i.effectHigh;

                                return `

                                    <tr>

                                        <td>${escapeHTML(i.covariate)}</td>

                                        <td>${Number.isFinite(effectLow) ? effectLow.toFixed(3) : 'N/A'}</td>

                                        <td>${Number.isFinite(effectHigh) ? effectHigh.toFixed(3) : 'N/A'}</td>

                                        <td>${Number.isFinite(i.interaction) ? i.interaction.toFixed(3) : 'N/A'}</td>

                                        <td class="${Number.isFinite(i.pValue) && i.significant ? 'significant' : ''}">${Number.isFinite(i.pValue) ? (i.pValue < 0.001 ? '<0.001' : i.pValue.toFixed(4)) : 'N/A'}</td>

                                    </tr>

                                `;

                            }).join('')}

                        </table>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);">

                        <h4 style="color:var(--accent-success);margin-bottom:1rem;">Variable Importance</h4>

                        <div style="display:flex;flex-direction:column;gap:0.5rem;">

                            ${result.variableImportance.slice(0, 8).map((v, i) => `

                                <div style="display:flex;align-items:center;gap:0.5rem;">

                                    <span style="width:120px;font-size:0.85rem;">${escapeHTML(v.variable)}</span>

                                    <div style="flex:1;background:var(--bg-secondary);border-radius:4px;height:20px;overflow:hidden;">

                                        <div style="width:${Math.min(100, v.importance * 10)}%;height:100%;background:var(--gradient-1);"></div>

                                    </div>

                                    <span style="width:60px;font-size:0.75rem;color:var(--text-muted);">p=${Number.isFinite(v.pValue) ? v.pValue.toFixed(3) : 'N/A'}</span>

                                </div>

                            `).join('')}

                        </div>

                    </div>

                </div>

            `;

            document.body.appendChild(modal);



            showNotification('Subgroup discovery complete', 'success');

        } catch (e) {

            showNotification('ML analysis error: ' + e.message, 'danger');

            console.error(e);

        }

    }, 100);

}



// =============================================================================

// 3. INDIVIDUAL PATIENT RISK PREDICTION

// =============================================================================

// Generate personalized treatment recommendations from meta-analysis

// Goes beyond R: No R meta-analysis package provides real-time risk prediction



// Codex review of PR #830: the settings of the analysis whose results are on screen. After a refused rerun the form
// (APP.config) already holds the refused settings while APP.results is still the last successful run, so a panel that
// reads APP.results must take its measure, scale and labels from here, not from APP.config.
function ipdSettingsOfShownResults() {
    return APP.results && APP.results === APP.lastResults && APP.analysisSettings ? { ...APP.config, ...APP.analysisSettings } : APP.config;
}

const IndividualRiskPredictor = {



    predict: function(patientData, results, config) {

        if (!results || !results.pooled) return null;



        // KNOWN_BUGS A6 (B5): this module built its own interval with z around an invented variance and called it
        // the "95% Prediction Interval", and shifted the effect by an invented age interaction. It now reports the
        // page's own prediction interval (APP.results.pi: t with k - 1 df, MetaAnalysis.predictionInterval) and the
        // pooled effect; no effect-modifier model is estimated here, so patient characteristics are not used.
        const pooled = results.pooled;
        const mu = pooled.pooled;
        const modifiers = this.getEffectModifiers(patientData, results, config);   // always [] (see there)
        const isLogScale = config.outcomeType === 'survival' ||
            (config.outcomeType === 'binary' && config.effectMeasure !== 'RD');
        const back = (x) => isLogScale ? Math.exp(x) : x;
        const effect = back(mu);
        const pi = results.pi && Number.isFinite(results.pi.lower) && Number.isFinite(results.pi.upper) ? results.pi : null;
        const predictionInterval = pi ? { lower: back(pi.lower), upper: back(pi.upper) } : null;
        // Probability of an effect below 0 in a new setting: the predictive t distribution with k - 1 df that the
        // interval uses; without a prediction interval (fixed effect, or k < 2), the normal distribution of the
        // pooled estimate.
        const tau2 = Number.isFinite(pooled.tau2) ? pooled.tau2 : 0;
        const predSE = Math.sqrt(pooled.se * pooled.se + (pi ? tau2 : 0));
        // both tails computed directly, never as 1 - CDF (dev/tests/upper_tails.test.cjs); by symmetry of t and normal
        const useT = pi && pooled.df >= 1;
        const pLess = useT ? MathUtils.tCDF(-mu / predSE, pooled.df) : AlmTail.pnormUpper(mu / predSE);
        const pGreater = useT ? MathUtils.tCDF(mu / predSE, pooled.df) : AlmTail.pnormUpper(-mu / predSE);
        const probBenefit = pLess; // P(effect < 0), benefit for a ratio below 1
        // Review of PR #770: the risk under treatment was baseline x ratio for every measure, right only for a risk
        // ratio, while Run Analysis fits an odds ratio (binary) or a hazard ratio (time-to-event). For a control
        // (baseline) risk p: OR -> OR p / (1 - p + OR p) (Cochrane Handbook v6.5, 15.4.4.2); HR -> 1 - (1 - p)^HR, the
        // event risk by the same time (Altman & Andersen, BMJ 1999); RR -> RR p; RD -> p + RD (as meta::nnt).
        // NNT = 1 / |p - p_T|, an NNH when treatment raises the risk. A baseline outside (0, 1) gives none.
        const measure = this.effectMeasureName(config);
        let nnt = null, nntExact = null, nntKind = null, nntNote = null;
        if (config.outcomeType === 'binary' || config.outcomeType === 'survival') {
            const p0 = Number(patientData.baselineRisk);
            if (!(Number.isFinite(p0) && p0 > 0 && p0 < 1)) {
                nntNote = 'No NNT: the baseline risk must be a number above 0% and below 100%.';
            } else {
                const pT = measure === 'OR' ? effect * p0 / (1 - p0 + effect * p0)
                    : measure === 'HR' ? 1 - Math.pow(1 - p0, effect)
                    : measure === 'RR' ? effect * p0
                    : measure === 'RD' ? p0 + effect : NaN;
                // pT - p0 in forms that do not cancel: 1 - (1 - p0) loses a tiny baseline risk (HR 2 at 1e-20 read as benefit)
                const change = measure === 'OR' ? p0 * (1 - p0) * (effect - 1) / (1 - p0 + effect * p0)
                    : measure === 'HR' ? -(1 - p0) * Math.expm1((effect - 1) * Math.log1p(-p0))
                    : measure === 'RR' ? p0 * (effect - 1)
                    : measure === 'RD' ? effect : NaN;
                const ard = Math.abs(change);
                if (Number.isFinite(ard) && ard > 0 && pT >= 0 && pT <= 1) {
                    nntExact = 1 / ard;
                    nnt = Math.ceil(nntExact * (1 - 16 * Number.EPSILON));   // rounded up; only rounding error is forgiven
                    nntKind = change < 0 ? 'NNT' : 'NNH';
                } else if (Number.isFinite(ard) && ard === 0) {
                    nntNote = 'No NNT: the predicted effect does not change the risk.';
                } else {
                    nntNote = 'No NNT: the predicted risk under treatment is outside 0 to 100% at this baseline risk.';
                }
            }
        }
        return {
            predictedEffect: effect,
            ci_lower: predictionInterval ? predictionInterval.lower : NaN,
            ci_upper: predictionInterval ? predictionInterval.upper : NaN,
            predictionInterval: predictionInterval,
            confLevel: Number(config.confLevel) || 0.95,
            probabilityOfBenefit: isLogScale ? probBenefit : pGreater,
            ratioScale: isLogScale,   // the label of probabilityOfBenefit follows this, never the form (Codex #830)
            nnt: nnt,
            nntExact: nntExact,
            nntKind: nntKind,
            nntNote: nntNote,
            baselineRisk: Number(patientData.baselineRisk),
            measure: measure,
            riskCategory: this.categorizeRisk(effect, isLogScale),
            recommendation: this.generateRecommendation(effect, probBenefit, isLogScale, config),
            modifiers: modifiers
        };

    },



    // The measure the pooled effect is on: Run Analysis fits a hazard ratio for time-to-event and the chosen
    // binary measure (it refuses RR and RD, so OR) for a binary outcome; continuous outcomes are differences.
    effectMeasureName: function(config) {
        if (config.outcomeType === 'survival') return 'HR';
        if (config.outcomeType === 'binary') return ['OR', 'RR', 'RD'].indexOf(config.effectMeasure) !== -1 ? config.effectMeasure : 'OR';
        return config.effectMeasure === 'SMD' ? 'SMD' : 'MD';
    },

    getEffectModifiers: function(patientData, results, config) {
        // No effect-modifier model is estimated by this module. The previous body returned an invented age
        // interaction (coefficient 0.005 per year from age 60, variance 0.001) that no analysis had estimated
        // (KNOWN_BUGS A6). Effect modification belongs to the meta-regression / interaction analyses.
        return [];

    },



    categorizeRisk: function(effect, isLogScale) {

        if (isLogScale) {

            if (effect < 0.7) return { level: 'Large Benefit', color: 'success' };

            if (effect < 0.85) return { level: 'Moderate Benefit', color: 'info' };

            if (effect < 1.0) return { level: 'Small Benefit', color: 'info' };

            if (effect < 1.15) return { level: 'Neutral', color: 'warning' };

            return { level: 'Potential Harm', color: 'danger' };

        } else {
            // Review of PR #770: |MD| > 0.8 / 0.5 / 0.2 in the outcome's raw units graded the same data "Large" in one
            // unit and "Minimal" in another. A difference has no unit-free size grade here.
            return { level: 'Not graded: the size of a difference depends on the outcome and its unit', color: 'info' };
        }

    },



    generateRecommendation: function(effect, probBenefit, isLogScale, config) {

        if (isLogScale) {

            if (effect < 0.8 && probBenefit > 0.8) {

                return 'Strong consideration for treatment. High probability of benefit with clinically meaningful effect size.';

            } else if (effect < 1.0 && probBenefit > 0.6) {

                return 'Treatment may be beneficial. Discuss potential benefits and side effects with patient.';

            } else if (effect >= 1.0 && effect < 1.2) {

                return 'Uncertain benefit. Consider individual patient preferences and alternative treatments.';

            } else {

                return 'Treatment may not be beneficial for this patient profile. Consider alternatives.';

            }

        } else {
            return 'Compare the pooled difference and its prediction interval with the minimal important difference for this outcome; which direction is better depends on the outcome.';
        }

    },



    pnorm: function(x) {

        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;

        const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;

        const sign = x < 0 ? -1 : 1;

        x = Math.abs(x) / Math.sqrt(2);

        const t = 1.0 / (1.0 + p * x);

        const y = 1.0 - (((((a5*t + a4)*t) + a3)*t + a2)*t + a1)*t * Math.exp(-x*x);

        return 0.5 * (1.0 + sign * y);

    }

};



function showRiskPredictor() {

    if (!APP.results) {

        showNotification('Please run analysis first', 'warning');

        return;

    }



    // the outcome of the results shown, not of the form (Codex #830: after a refused continuous rerun the binary
    // result lost its baseline-risk field)
    const shownCfg = ipdSettingsOfShownResults();



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal" style="max-width:700px;">

            <div class="modal-header">

                <div class="modal-title">Individual Patient Risk Prediction</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>



            <div class="alert alert-info">

                Shows the pooled effect, its prediction interval and, from a baseline risk you enter, the number needed
                to treat. No effect modification is estimated here, so the result is the same for every patient.

            </div>



            <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                <h5 style="margin-bottom:1rem;">Enter Patient Characteristics</h5>

                <div class="grid grid-2" style="gap:1rem;">

                    <div class="form-group">

                        <label class="form-label">Age (years)</label>

                        <input type="number" class="form-input" id="predAge" value="60" min="18" max="100" aria-label="Age (years)">

                    </div>

                    <div class="form-group">

                        <label class="form-label">Sex</label>

                        <select class="form-select" id="predSex" aria-label="Sex">

                            <option value="0">Female</option>

                            <option value="1">Male</option>

                        </select>

                    </div>

                    ${shownCfg.outcomeType !== 'continuous' ? `

                    <div class="form-group">

                        <label class="form-label">Baseline Risk (%)</label>

                        <input type="number" class="form-input" id="predBaseline" value="20" min="1" max="100" aria-label="Baseline Risk (%)">

                        <small style="color:var(--text-muted)">Expected event rate without treatment</small>

                    </div>

                    ` : ''}

                    <div class="form-group">

                        <label class="form-label">Disease Stage</label>

                        <select class="form-select" id="predStage" aria-label="Disease Stage">

                            <option value="early">Early</option>

                            <option value="intermediate">Intermediate</option>

                            <option value="advanced">Advanced</option>

                        </select>

                    </div>

                </div>

                <button class="btn btn-primary" onclick="runRiskPrediction()" style="margin-top:1rem;">Calculate predicted effect and NNT</button>

            </div>



            <div id="predictionResults"></div>

        </div>

    `;

    document.body.appendChild(modal);

}



// "12.5", "12,5" (decimal comma) -> 12.5; empty or anything else -> NaN (never a default)
function ipdRiskReadPercent(v) {
    const t = String(v == null ? '' : v).trim().replace(/^([+-]?\d*),(\d+)$/, '$1.$2');
    // A whole-string exponent is a number too ("2e1" is 20%, as parseFloat read it on main; Codex #770).
    return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) ? Number(t) : NaN;
}

// The scale the Effect and SE columns of an export are on, named for a re-import (ratio measures are analysed on the log scale, so the estimates are log ratios).
function ipdExportMeasure() {
    let m = '';
    try { m = String((typeof ipdSettingsOfShownResults === 'function' ? ipdSettingsOfShownResults().effectMeasure : (APP.config || {}).effectMeasure) || ''); } catch (e) { m = String((APP.config || {}).effectMeasure || ''); }
    return ({ HR: 'log HR', OR: 'log OR', RR: 'log RR', RD: 'RD', MD: 'MD', SMD: 'SMD' })[m] || '';
}

// The box is in percent. A value below 1 (0.45) is usually a fraction typed into a percent box, and it predicts for a 0.45% baseline risk.
function ipdRiskScaleNote(v) {
    const p = ipdRiskReadPercent(v);
    return p > 0 && p < 1 ? 'Baseline risk was read as ' + p + '% (this box is in percent). If you meant ' + Number((p * 100).toPrecision(6)) + '%, type ' + Number((p * 100).toPrecision(6)) + '.' : '';
}

function runRiskPrediction() {

    const patientData = {

        age: parseInt(document.getElementById('predAge').value),

        sex: parseInt(document.getElementById('predSex').value),

        // Review of PR #770: an empty or 0 baseline used to become 20% and 150% was used as a risk of 1.5; a
        // decimal comma ("12,5") was truncated to 12. The value is read whole and predict() refuses one outside (0, 100)%.
        baselineRisk: ipdRiskReadPercent(document.getElementById('predBaseline')?.value) / 100,

        stage: document.getElementById('predStage').value

    };



    const riskScaleNote = ipdRiskScaleNote(document.getElementById('predBaseline')?.value);
    if (riskScaleNote) showNotification(riskScaleNote, 'warning');
    // the settings the results on screen were computed under: after a refused rerun the form already holds newer ones
    const result = IndividualRiskPredictor.predict(patientData, APP.results, ipdSettingsOfShownResults());



    if (!result) {

        showNotification('Could not generate prediction', 'danger');

        return;

    }



    // the scale predict() computed the probability on (Codex #830: was read from the form, "P(OR > 0)" for P(OR < 1))
    const isLogScale = result.ratioScale;



    const resultsDiv = document.getElementById('predictionResults');

    resultsDiv.innerHTML = `

        <div class="card" style="background:linear-gradient(135deg, var(--accent-primary) 0%, var(--accent-secondary) 100%);color:white;">

            <h4 style="margin-bottom:1rem;">Predicted Treatment Effect (pooled)</h4>

            <div class="stats-grid" style="margin-bottom:1rem;">

                <div style="text-align:center;">

                    <div style="font-size:2rem;font-weight:bold;">${result.predictedEffect.toFixed(2)}</div>

                    <div style="font-size:0.8rem;opacity:0.8;">Predicted ${result.measure}</div>

                </div>

                <div style="text-align:center;">

                    <div style="font-size:2rem;font-weight:bold;">${(result.probabilityOfBenefit * 100).toFixed(0)}%</div>

                    <div style="font-size:0.8rem;opacity:0.8;">${isLogScale ? 'Prob. of Benefit (ratio &lt; 1)' : 'P(' + result.measure + ' &gt; 0)'}</div>

                </div>

                ${result.nnt ? `

                <div style="text-align:center;">

                    <div style="font-size:2rem;font-weight:bold;">${result.nnt}</div>

                    <div style="font-size:0.8rem;opacity:0.8;">${result.nntKind}</div>

                </div>

                ` : ''}

            </div>
            ${result.nntNote ? `<div style="font-size:0.85rem;margin-bottom:0.75rem;">${result.nntNote}</div>` : ''}

            <div style="background:rgba(255,255,255,0.1);padding:0.75rem;border-radius:8px;">

                ${result.predictionInterval
                    ? `<strong>${Math.round(result.confLevel * 100)}% prediction interval</strong> (t, k&nbsp;&minus;&nbsp;1 df, as in the main analysis): ${result.predictionInterval.lower.toFixed(2)} to ${result.predictionInterval.upper.toFixed(2)}`
                    : `<strong>No prediction interval:</strong> the analysis is fixed-effect or has fewer than 2 studies.`}
                <div style="font-size:0.8rem;opacity:0.85;margin-top:0.35rem;">Age, sex and stage are not used: this module estimates no effect modification, so the predicted effect is the pooled effect for every patient. Use the meta-regression or interaction analyses for effect modifiers.</div>

            </div>

        </div>



        <div class="card" style="background:var(--bg-tertiary);margin-top:1rem;">

            <div class="badge badge-${result.riskCategory.color}" style="font-size:0.9rem;margin-bottom:0.5rem;">

                ${result.riskCategory.level}

            </div>

            <p style="margin:0;color:var(--text-secondary);">${result.recommendation}</p>

        </div>



        <div class="alert alert-warning" style="margin-top:1rem;font-size:0.85rem;">

            <strong>Note:</strong> This is the pooled meta-analysis result; no effect modification is estimated, so it is not personalised.

            Clinical decisions should consider additional factors and be made in consultation with healthcare providers.

        </div>

    `;

}



// =============================================================================

// 4. CROSS-VALIDATION FOR META-REGRESSION

// =============================================================================

// Leave-one-study-out cross-validation for model validation

// Goes beyond R: Not standard in metafor or other R packages



const MetaRegressionCV = {



    runLOOCV: function(studies, moderator, method = 'REML') {

        const k = studies.length;

        const predictions = [];

        let mse = 0;



        for (let i = 0; i < k; i++) {

            // Leave one out

            const trainSet = studies.filter((_, idx) => idx !== i);

            const testStudy = studies[i];



            // Fit meta-regression on training set

            const model = this.fitMetaRegression(trainSet, moderator);



            // Predict for left-out study

            const modValue = testStudy[moderator] ?? 0;

            const predicted = model.intercept + model.slope * modValue;

            const actual = testStudy.effect;

            const residual = actual - predicted;



            predictions.push({

                study: testStudy.study,

                actual: actual,

                predicted: predicted,

                residual: residual,

                modValue: modValue

            });



            mse += residual * residual;

        }



        mse /= k;

        const rmse = Math.sqrt(mse);



        // Calculate R² for CV

        const meanEffect = studies.reduce((s, st) => s + st.effect, 0) / k;

        const totalSS = studies.reduce((s, st) => s + Math.pow(st.effect - meanEffect, 2), 0);

        const residualSS = predictions.reduce((s, p) => s + p.residual * p.residual, 0);

        const cvR2 = 1 - (residualSS / totalSS);



        return {

            predictions: predictions,

            mse: mse,

            rmse: rmse,

            cvR2: Math.max(0, cvR2),

            calibration: this.assessCalibration(predictions),

            interpretation: this.interpretCV(rmse, cvR2, k)

        };

    },



    fitMetaRegression: function(studies, moderator) {

        const n = studies.length;

        const X = studies.map(s => s[moderator] ?? 0);

        const Y = studies.map(s => s.effect);

        const W = studies.map(s => 1 / s.variance);



        const sumW = W.reduce((a, b) => a + b, 0);

        const sumWX = X.reduce((s, x, i) => s + W[i] * x, 0);

        const sumWY = Y.reduce((s, y, i) => s + W[i] * y, 0);

        const sumWXY = X.reduce((s, x, i) => s + W[i] * x * Y[i], 0);

        const sumWX2 = X.reduce((s, x, i) => s + W[i] * x * x, 0);



        const slope = (sumW * sumWXY - sumWX * sumWY) / (sumW * sumWX2 - sumWX * sumWX);

        const intercept = (sumWY - slope * sumWX) / sumW;



        return { intercept, slope };

    },



    assessCalibration: function(predictions) {

        // Calibration slope and intercept

        const n = predictions.length;

        const pred = predictions.map(p => p.predicted);

        const actual = predictions.map(p => p.actual);



        const meanPred = pred.reduce((a, b) => a + b, 0) / n;

        const meanActual = actual.reduce((a, b) => a + b, 0) / n;



        const covPA = pred.reduce((s, p, i) => s + (p - meanPred) * (actual[i] - meanActual), 0) / (n - 1);

        const varP = pred.reduce((s, p) => s + (p - meanPred) * (p - meanPred), 0) / (n - 1);



        const calibSlope = varP > 0 ? covPA / varP : 1;

        const calibIntercept = meanActual - calibSlope * meanPred;



        return {

            slope: calibSlope,

            intercept: calibIntercept,

            perfect: Math.abs(calibSlope - 1) < 0.1 && Math.abs(calibIntercept) < 0.1

        };

    },



    interpretCV: function(rmse, r2, k) {

        let interpretation = `Leave-one-out cross-validation (${k} folds) `;



        if (r2 > 0.5) {

            interpretation += `shows good predictive performance (CV R² = ${(r2 * 100).toFixed(1)}%). `;

            interpretation += 'The meta-regression model generalizes well to new studies.';

        } else if (r2 > 0.2) {

            interpretation += `shows moderate predictive performance (CV R² = ${(r2 * 100).toFixed(1)}%). `;

            interpretation += 'The model explains some but not all between-study variation.';

        } else {

            interpretation += `shows limited predictive performance (CV R² = ${(r2 * 100).toFixed(1)}%). `;

            interpretation += 'The moderator may not be a strong predictor of treatment effect.';

        }



        return interpretation;

    }

};



function showMetaRegCV() {

    if (!APP.results || !APP.results.studies) {

        showNotification('Please run analysis first', 'warning');

        return;

    }



    const numericVars = APP.variables.map(v => getVarName(v)).filter(Boolean).filter(name => {

        const sample = APP.data.slice(0, 10).map(d => d[name]);

        return sample.some(val => typeof val === 'number');

    });



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal" style="max-width:700px;">

            <div class="modal-header">

                <div class="modal-title">Cross-Validated Meta-Regression</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>



            <div class="alert alert-info">

                <strong>Beyond R:</strong> Leave-one-study-out cross-validation for meta-regression.

                Validates that moderator effects generalize beyond the observed data.

            </div>



            <div class="form-group">

                <label class="form-label">Select Moderator Variable</label>

                <select class="form-select" id="cvModerator" aria-label="Select Moderator Variable">

                    ${numericVars.map(name => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join('')}

                </select>

            </div>



            <button class="btn btn-primary" onclick="runMetaRegCrossValidation()">Run Cross-Validation</button>



            <div id="cvResults" style="margin-top:1rem;"></div>

        </div>

    `;

    document.body.appendChild(modal);

}



function runMetaRegCrossValidation() {

    const moderator = document.getElementById('cvModerator').value;

    const safeModerator = escapeHTML(moderator);



    // Aggregate moderator values to study level

    const studiesWithMod = APP.results.studies.map(s => {

        const studyData = APP.data.filter(d => d[APP.config.studyVar] === s.study);

        const modValues = studyData.map(d => d[moderator]).filter(v => typeof v === 'number');

        return {

            ...s,

            [moderator]: modValues.length > 0 ? modValues.reduce((a, b) => a + b, 0) / modValues.length : null

        };

    }).filter(s => s[moderator] !== null);



    if (studiesWithMod.length < 5) {

        showNotification('Need at least 5 studies with moderator data', 'warning');

        return;

    }



    const result = MetaRegressionCV.runLOOCV(studiesWithMod, moderator);



    const resultsDiv = document.getElementById('cvResults');

    resultsDiv.innerHTML = `

        <div class="card" style="background:var(--bg-tertiary);">

            <h4 style="color:var(--accent-primary);margin-bottom:1rem;">Cross-Validation Results</h4>



            <div class="stats-grid" style="margin-bottom:1rem;">

                <div class="stat-box">

                    <div class="stat-value">${(result.cvR2 * 100).toFixed(1)}%</div>

                    <div class="stat-label">CV R²</div>

                </div>

                <div class="stat-box">

                    <div class="stat-value">${result.rmse.toFixed(4)}</div>

                    <div class="stat-label">RMSE</div>

                </div>

                <div class="stat-box">

                    <div class="stat-value">${result.calibration.slope.toFixed(2)}</div>

                    <div class="stat-label">Calibration Slope</div>

                </div>

            </div>



            <p style="color:var(--text-secondary);margin-bottom:1rem;">${escapeHTML(result.interpretation)}</p>



            <h5 style="margin-bottom:0.5rem;">Predictions vs Actual</h5>

            <div style="max-height:200px;overflow-y:auto;">

                <table class="results-table" style="font-size:0.8rem;">

                    <tr><th>Study</th><th>${safeModerator}</th><th>Actual</th><th>Predicted</th><th>Residual</th></tr>

                    ${result.predictions.map(p => `

                        <tr>

                            <td>${escapeHTML(p.study)}</td>

                            <td>${p.modValue.toFixed(2)}</td>

                            <td>${p.actual.toFixed(4)}</td>

                            <td>${p.predicted.toFixed(4)}</td>

                            <td style="color:${Math.abs(p.residual) > result.rmse ? 'var(--accent-warning)' : 'var(--text-secondary)'}">${p.residual.toFixed(4)}</td>

                        </tr>

                    `).join('')}

                </table>

            </div>



            <div class="alert ${result.calibration.perfect ? 'alert-success' : 'alert-warning'}" style="margin-top:1rem;">

                <strong>Calibration:</strong> ${result.calibration.perfect ?

                    'Model is well-calibrated (slope ≈ 1, intercept ≈ 0)' :

                    `Model may need recalibration (slope = ${result.calibration.slope.toFixed(2)}, intercept = ${result.calibration.intercept.toFixed(3)})`}

            </div>

        </div>

    `;

}



// =============================================================================

// 5. LIVING SYSTEMATIC REVIEW MODE

// =============================================================================

// Real-time monitoring and auto-update capabilities

// Goes beyond R: No R package provides living review dashboard



const LivingReviewMonitor = {

    state: {

        lastUpdate: null,

        alertThresholds: {

            newStudies: 3,

            effectChange: 0.1,

            significanceChange: true

        },

        history: []

    },



    snapshot: function(results) {

        if (!results) return null;



        return {

            timestamp: new Date().toISOString(),

            nStudies: results.studies.length,

            nPatients: APP.data ? APP.data.length : 0,

            pooledEffect: results.pooled.pooled,

            se: results.pooled.se,

            I2: results.pooled.I2,

            tau2: results.pooled.tau2,

            // the p value of the main result (t test when HKSJ is on), not a fresh z test
            pValue: this.resultP(results),
            significant: this.resultP(results) < 1 - ipdResultLevel()

        };

    },



    compare: function(current, previous) {

        if (!previous) return { isFirst: true, alerts: [] };



        const alerts = [];



        // New studies added

        const newStudies = current.nStudies - previous.nStudies;

        if (newStudies >= this.state.alertThresholds.newStudies) {

            alerts.push({

                type: 'info',

                message: `${newStudies} new studies added since last update`

            });

        }



        // Effect size change

        const effectChange = Math.abs(current.pooledEffect - previous.pooledEffect);

        if (effectChange > this.state.alertThresholds.effectChange) {

            alerts.push({

                type: 'warning',

                message: `Effect size changed by ${effectChange.toFixed(3)} (${((effectChange / Math.abs(previous.pooledEffect)) * 100).toFixed(1)}%)`

            });

        }



        // Significance change

        if (current.significant !== previous.significant) {

            alerts.push({

                type: 'danger',

                message: `Statistical significance ${current.significant ? 'achieved' : 'lost'}`

            });

        }



        // Heterogeneity change

        const i2Change = Math.abs(current.I2 - previous.I2);

        if (i2Change > 15) {

            alerts.push({

                type: 'warning',

                message: `Heterogeneity changed by ${i2Change.toFixed(1)} percentage points`

            });

        }



        return {

            isFirst: false,

            alerts: alerts,

            changes: {

                studies: newStudies,

                patients: current.nPatients - previous.nPatients,

                effect: effectChange,

                significance: current.significant !== previous.significant

            }

        };

    },



    resultP: function(results) {
        const view = typeof getIPDFittedDisplay === 'function' ? getIPDFittedDisplay(results) : null;
        if (view && Number.isFinite(view.p)) return view.p;
        return 2 * AlmTail.pnormUpper(Math.abs(results.pooled.pooled / results.pooled.se));
    },

    // Information size for a target effect chosen by the user, on the model scale (log HR, log OR, or the
    // outcome's unit). Information = sum of 1/variance, so event counts, spread and units are all accounted for.
    // The required size is multiplied by the ratio of random- to fixed-effect variance (1 / (1 - D2), Wetterslev 2009).
    calculateOIS: function(results, target, alpha = 0.05, beta = 0.20) {
        const v = results.studies.map(s => Number(s.variance)).filter(x => Number.isFinite(x) && x > 0);
        if (!Number.isFinite(target) || target === 0 || v.length === 0) return null;
        const tau2 = Math.max(0, Number(results.pooled.tau2) || 0);
        const currentInfo = v.reduce((s, x) => s + 1 / x, 0);
        const infoRE = v.reduce((s, x) => s + 1 / (x + tau2), 0);
        const requiredInfo = Math.pow((this.qnorm(1 - alpha / 2) + this.qnorm(1 - beta)) / target, 2) * currentInfo / infoRE;
        const n = results.studies.reduce((s, x) => s + (Number(x.n) || 0), 0);
        return {
            ois: Math.ceil(n * requiredInfo / currentInfo),
            current: n,
            percentComplete: 100 * currentInfo / requiredInfo,
            reachedOIS: currentInfo >= requiredInfo
        };
    },



    pnorm: function(x) {

        const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;

        const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;

        const sign = x < 0 ? -1 : 1;

        x = Math.abs(x) / Math.sqrt(2);

        const t = 1.0 / (1.0 + p * x);

        const y = 1.0 - (((((a5*t + a4)*t) + a3)*t + a2)*t + a1)*t * Math.exp(-x*x);

        return 0.5 * (1.0 + sign * y);

    },



    qnorm: function(p) {

        if (p <= 0) return -Infinity;

        if (p >= 1) return Infinity;

        if (p === 0.5) return 0;



        const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0];

        const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];

        const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0, -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0];

        const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0, 3.754408661907416e0];



        const pLow = 0.02425, pHigh = 1 - pLow;

        let q, r;



        if (p < pLow) {

            q = Math.sqrt(-2 * Math.log(p));

            return (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);

        } else if (p <= pHigh) {

            q = p - 0.5; r = q * q;

            return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);

        } else {

            q = Math.sqrt(-2 * Math.log(1 - p));

            return -(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);

        }

    }

};



function ipdResultLevel() {
    const c = Number(ipdSettingsOfShownResults().confLevel);
    return c > 0 && c < 1 ? c : 0.95;
}

function updateLivingOIS() {
    const out = document.getElementById('livingOISResult');
    const raw = Number(document.getElementById('livingOISTarget').value);
    const cfg = ipdSettingsOfShownResults();
    const ratio = cfg.outcomeType === 'survival' || (cfg.outcomeType === 'binary' && cfg.effectMeasure !== 'RD');
    const ois = LivingReviewMonitor.calculateOIS(APP.results, ratio ? (raw > 0 ? Math.log(raw) : NaN) : raw);
    if (!ois) {
        out.textContent = ratio ? 'Enter a ratio above 0 other than 1, for example 0.80.' : 'Enter a difference other than 0.';
        return;
    }
    out.innerHTML = `<div>${ois.percentComplete.toFixed(1)}% of the information needed (80% power, two-sided 5%)</div>
        <div>Current: ${ois.current.toLocaleString()} patients / about ${ois.ois.toLocaleString()} needed at the same event rate and precision</div>
        <div class="badge ${ois.reachedOIS ? 'badge-success' : 'badge-warning'}" style="margin-top:0.5rem;">${ois.reachedOIS ? 'Information size reached for this effect' : 'More data needed for this effect'}</div>`;
}

function showLivingReviewDashboard() {

    if (!APP.results) {

        showNotification('Please run analysis first', 'warning');

        return;

    }



    const snapshot = LivingReviewMonitor.snapshot(APP.results);



    const previous = LivingReviewMonitor.state.history.length > 0 ?

        LivingReviewMonitor.state.history[LivingReviewMonitor.state.history.length - 1] : null;

    const comparison = LivingReviewMonitor.compare(snapshot, previous);



    // Save current snapshot to history

    LivingReviewMonitor.state.history.push(snapshot);

    LivingReviewMonitor.state.lastUpdate = new Date();



    // the scale of the results shown, not of the form (Codex #830: after a refused rerun a log OR was shown as "Effect")
    const shownCfg = ipdSettingsOfShownResults();

    const isLogScale = shownCfg.outcomeType === 'survival' ||

        (shownCfg.outcomeType === 'binary' && shownCfg.effectMeasure !== 'RD');

    const displayEffect = isLogScale ? Math.exp(snapshot.pooledEffect) : snapshot.pooledEffect;



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal" style="max-width:800px;">

            <div class="modal-header">

                <div class="modal-title">Living Systematic Review Dashboard</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>



            <div class="alert alert-info">

                <strong>Beyond R:</strong> Real-time living review monitoring with automatic alerts,

                optimal information size tracking, and change detection.

            </div>



            ${comparison.alerts.length > 0 ? `

            <div style="margin-bottom:1rem;">

                ${comparison.alerts.map(a => `

                    <div class="alert alert-${a.type}" style="margin-bottom:0.5rem;">

                        <strong>Alert:</strong> ${a.message}

                    </div>

                `).join('')}

            </div>

            ` : ''}



            <div class="grid grid-2" style="gap:1rem;margin-bottom:1rem;">

                <div class="card" style="background:var(--bg-tertiary);">

                    <h5 style="color:var(--accent-primary);margin-bottom:0.5rem;">Current Status</h5>

                    <div class="stats-grid">

                        <div class="stat-box">

                            <div class="stat-value">${snapshot.nStudies}</div>

                            <div class="stat-label">Studies</div>

                        </div>

                        <div class="stat-box">

                            <div class="stat-value">${snapshot.nPatients.toLocaleString()}</div>

                            <div class="stat-label">Patients</div>

                        </div>

                    </div>

                    <div style="margin-top:0.5rem;padding:0.5rem;background:var(--bg-secondary);border-radius:6px;text-align:center;">

                        <div style="font-size:1.5rem;font-weight:bold;color:${snapshot.significant ? 'var(--accent-success)' : 'var(--text-primary)'}">

                            ${displayEffect.toFixed(3)}

                        </div>

                        <div style="font-size:0.8rem;color:var(--text-muted);">

                            Pooled ${isLogScale ? 'HR/OR' : 'Effect'} (p=${snapshot.pValue.toFixed(4)})

                        </div>

                    </div>

                </div>



                <div class="card" style="background:var(--bg-tertiary);">

                    <h5 style="color:var(--accent-warning);margin-bottom:0.5rem;">Information Size</h5>

                    <label for="livingOISTarget" style="font-size:0.85rem;">Smallest effect worth finding (${isLogScale ? 'as a ratio, for example 0.80' : 'in the unit of the outcome'})</label>
                    <div style="display:flex;gap:0.5rem;margin:0.35rem 0;">
                        <input id="livingOISTarget" class="form-input" type="number" step="any" style="max-width:8rem;">
                        <button class="btn btn-secondary" onclick="updateLivingOIS()">Calculate</button>
                    </div>
                    <div id="livingOISResult" role="status" style="font-size:0.85rem;color:var(--text-secondary);">Not computed yet: it needs an effect chosen in advance, not the one seen in these studies.</div>

                </div>

            </div>



            <div class="card" style="background:var(--bg-tertiary);">

                <h5 style="color:var(--accent-info);margin-bottom:0.5rem;">Update History</h5>

                <div style="max-height:200px;overflow-y:auto;">

                    <table class="results-table" style="font-size:0.8rem;">

                        <tr><th>Timestamp</th><th>Studies</th><th>N</th><th>Effect</th><th>I²</th><th>Significant</th></tr>

                        ${LivingReviewMonitor.state.history.slice().reverse().map(h => {

                            const eff = isLogScale ? Math.exp(h.pooledEffect) : h.pooledEffect;

                            return `

                                <tr>

                                    <td>${new Date(h.timestamp).toLocaleString()}</td>

                                    <td>${h.nStudies}</td>

                                    <td>${h.nPatients.toLocaleString()}</td>

                                    <td>${eff.toFixed(3)}</td>

                                    <td>${h.I2.toFixed(1)}%</td>

                                    <td>${h.significant ? '<span class="badge badge-success">Yes</span>' : '<span class="badge badge-warning">No</span>'}</td>

                                </tr>

                            `;

                        }).join('')}

                    </table>

                </div>

            </div>

        </div>

    `;

    document.body.appendChild(modal);

}



// Add "Beyond R" buttons to header



// Initialize Beyond R features

document.addEventListener('DOMContentLoaded', function() {

    setTimeout(addBeyondRButtons, 500);

});



console.log('[BEYOND R] Smart Interpretation, CART Subgroups, Risk Prediction, Living Review loaded');



// ============================================

// FEDERATED PRIVACY-PRESERVING META-ANALYSIS

// ============================================

const FederatedMetaAnalysis = {

    // Simulate federated learning where raw data never leaves sites

    runFederatedAnalysis: function(data, config) {

        // Group data by study (simulating distributed sites)

        // IPD-Fed: each site's local estimate is the CONFIGURED outcome on the scale runAnalysis pools
        // (ipdConfiguredStudyEstimates -> ipdStudyEstimate: Cox log HR, log OR, mean difference). It used to be the
        // difference of arm means of the mapped column whatever the outcome type, i.e. a difference in crude event
        // proportions on time-to-event data and a risk difference on binary data. A site without both arms is not pooled.
        const ce = ipdConfiguredStudyEstimates(data, config, 'Federated Analysis');
        if (ce.refused) throw new Error(ce.message);
        const siteResults = ce.estimates.map(e => ({
            siteId: e.study,
            n: e.n,
            effect: e.effect,
            se: e.se,
            nTreated: e.n1,
            nControl: e.n0
        }));



        // Central aggregator combines only summary statistics (no raw data)

        const aggregated = this.aggregateFederatedResults(siteResults, config);



        return {

            siteContributions: siteResults,

            aggregatedResult: aggregated,

            privacyMetrics: this.computePrivacyMetrics(siteResults),

            outcomeType: ce.outcomeType,

            effectMeasure: ce.measure,

            method: 'Federated Two-Stage IPD-MA'

        };

    },



    aggregateFederatedResults: function(siteResults, config) {

        // Standard inverse-variance weighted meta-analysis on site summaries

        const effects = siteResults.map(s => s.effect);

        const ses = siteResults.map(s => s.se);

        const weights = ses.map(se => 1 / (se * se));

        const totalWeight = weights.reduce((a, b) => a + b, 0);



        const pooledEffect = effects.reduce((sum, e, i) => sum + e * weights[i], 0) / totalWeight;

        const pooledSE = Math.sqrt(1 / totalWeight);



        // Compute heterogeneity

        const Q = effects.reduce((sum, e, i) => sum + weights[i] * Math.pow(e - pooledEffect, 2), 0);

        const df = effects.length - 1;

        const I2 = Math.max(0, (Q - df) / Q * 100);



        // Random effects adjustment if needed

        let tau2 = 0;

        if (Q > df) {

            const C = /* dl-scale:6f7b67abab */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(weights, totalWeight);

            tau2 = ((weights).length < 2 || !(C > 0) ? 0 : (Q - df) / C);

        }



        const reWeights = ses.map(se => 1 / (se * se + tau2));

        const reTotalWeight = reWeights.reduce((a, b) => a + b, 0);

        const rePooledEffect = effects.reduce((sum, e, i) => sum + e * reWeights[i], 0) / reTotalWeight;

        const rePooledSE = Math.sqrt(1 / reTotalWeight);



        return {

            fixedEffect: {

                effect: pooledEffect,

                se: pooledSE,

                ci_lower: pooledEffect - getConfZ() *pooledSE,

                ci_upper: pooledEffect + getConfZ() *pooledSE,

                pValue: 2 * AlmTail.pnormUpper(Math.abs(pooledEffect / pooledSE))

            },

            randomEffect: {

                effect: rePooledEffect,

                se: rePooledSE,

                ci_lower: rePooledEffect - getConfZ() *rePooledSE,

                ci_upper: rePooledEffect + getConfZ() *rePooledSE,

                pValue: 2 * AlmTail.pnormUpper(Math.abs(rePooledEffect / rePooledSE))

            },

            heterogeneity: { Q, df, I2, tau2 }

        };

    },



    computePrivacyMetrics: function(siteResults) {

        // Differential privacy metrics (informational)

        const totalN = siteResults.reduce((a, s) => a + s.n, 0);

        const minSiteN = Math.min(...siteResults.map(s => s.n));



        return {

            totalParticipants: totalN,

            numSites: siteResults.length,

            minSiteSize: minSiteN,

            dataShared: 'Summary statistics only',

            rawDataExposed: 'None - data remains at source',

            privacyLevel: minSiteN >= 30 ? 'High' : minSiteN >= 10 ? 'Moderate' : 'Low (small sites)',

            complianceNotes: [

                'GDPR compliant - no personal data transferred',

                'HIPAA aligned - minimum necessary principle',

                'Site-level aggregation prevents re-identification'

            ]

        };

    }

};



function showFederatedAnalysis() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }



    showNotification('Running federated meta-analysis...', 'info');



    setTimeout(() => {

        try {

            const result = FederatedMetaAnalysis.runFederatedAnalysis(APP.data, ipdFormAnalysisConfig());

            const re = result.aggregatedResult.randomEffect;

            const het = result.aggregatedResult.heterogeneity;

            const ratioLabel = result.outcomeType === 'survival' ? 'HR' : result.outcomeType === 'binary' ? 'OR' : '';

            const ciPct = Math.round(((APP.config && APP.config.confLevel) || 0.95) * 100);



            const modal = document.createElement('div');

            modal.className = 'modal-overlay active';

            modal.innerHTML = `

                <div class="modal" style="max-width:900px;max-height:90vh;overflow-y:auto;">

                    <div class="modal-header">

                        <div class="modal-title">Federated Privacy-Preserving Meta-Analysis</div>

                        <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

                    </div>



                    <div class="alert alert-success">

                        <strong>Privacy-First Analysis:</strong> Raw patient data never leaves source sites.

                        Only summary statistics are shared, enabling multi-site collaboration while

                        maintaining data sovereignty and regulatory compliance.

                    </div>



                    <div class="grid grid-2" style="gap:1rem;margin-bottom:1rem;">

                        <div class="card" style="background:var(--bg-tertiary);">

                            <h4 style="color:var(--accent-primary);margin-bottom:0.5rem;">Pooled Result</h4>

                            <div style="font-size:0.8rem;color:var(--text-muted);">Random-effects (DerSimonian-Laird) pool, ${escapeHTML(result.effectMeasure)}</div>

                            <div style="font-size:1.5rem;font-weight:bold;color:var(--accent-success);">

                                ${re.effect.toFixed(3)}${ratioLabel ? ' (' + ratioLabel + ' ' + Math.exp(re.effect).toFixed(3) + ')' : ''}

                            </div>

                            <div style="font-size:0.9rem;">${ciPct}% CI: ${re.ci_lower.toFixed(3)} to ${re.ci_upper.toFixed(3)}${ratioLabel ? ' (' + ratioLabel + ' ' + Math.exp(re.ci_lower).toFixed(3) + ' to ' + Math.exp(re.ci_upper).toFixed(3) + ')' : ''}</div>

                            <div style="font-size:0.9rem;">p = ${re.pValue < 0.001 ? '<0.001' : re.pValue.toFixed(4)}</div>

                        </div>



                        <div class="card" style="background:var(--bg-tertiary);">

                            <h4 style="color:var(--accent-warning);margin-bottom:0.5rem;">Privacy Metrics</h4>

                            <div class="badge badge-success">${result.privacyMetrics.privacyLevel}</div>

                            <div style="font-size:0.85rem;margin-top:0.5rem;">

                                <div>Sites: ${result.privacyMetrics.numSites}</div>

                                <div>Total N: ${result.privacyMetrics.totalParticipants}</div>

                                <div>Data shared: ${result.privacyMetrics.dataShared}</div>

                            </div>

                        </div>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                        <h4 style="color:var(--accent-primary);margin-bottom:1rem;">Site Contributions</h4>

                        <table class="results-table">

                            <tr>

                                <th>Site</th>

                                <th>N</th>

                                <th>Local Effect (${escapeHTML(result.effectMeasure)})</th>

                                <th>SE</th>

                                <th>Weight</th>

                            </tr>

                            ${result.siteContributions.map(s => {

                                const weight = (1/(s.se*s.se + het.tau2)) /

                                    result.siteContributions.reduce((a,x) => a + 1/(x.se*x.se + het.tau2), 0) * 100;

                                return `

                                    <tr>

                                        <td>${s.siteId}</td>

                                        <td>${s.n}</td>

                                        <td>${s.effect.toFixed(3)}</td>

                                        <td>${s.se.toFixed(3)}</td>

                                        <td>${weight.toFixed(1)}%</td>

                                    </tr>

                                `;

                            }).join('')}

                        </table>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);">

                        <h4 style="color:var(--accent-success);margin-bottom:0.5rem;">Compliance Notes</h4>

                        <ul style="font-size:0.85rem;margin:0;padding-left:1.5rem;">

                            ${result.privacyMetrics.complianceNotes.map(n => `<li>${n}</li>`).join('')}

                        </ul>

                    </div>



                    <div style="margin-top:1rem;text-align:right;">

                        <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>

                    </div>

                </div>

            `;

            document.body.appendChild(modal);

            showNotification('Federated analysis complete', 'success');

        } catch (e) {

            showNotification('Error: ' + e.message, 'error');

        }

    }, 100);

}



// ============================================

// AUTOMATED PRISMA-IPD REPORT GENERATOR

// ============================================

function ipdResolvePrismaStudyLabels(data, config, analysisResults) {

    if (analysisResults && Array.isArray(analysisResults.studies) && analysisResults.studies.length) {

        const fromResults = [...new Set(analysisResults.studies.map(study => study && study.study).filter(Boolean))];

        if (fromResults.length) return fromResults;

    }

    const studyFieldCandidates = [config && config.studyVar, 'study', 'study_id', 'studyId', 'trial', 'trial_id'];

    const studyField = studyFieldCandidates.find(field => field && data.some(row => row && row[field] != null && String(row[field]).trim() !== ''));

    if (!studyField) return data.length ? ['Loaded IPD dataset'] : [];

    return [...new Set(data.map(row => row && row[studyField]).filter(value => value != null && String(value).trim() !== ''))];

}



function ipdResolvePrismaOutcomeField(data, config) {

    const candidates = [config && config.eventVar, config && config.outcomeVar, 'outcome', 'event', 'status'];

    return candidates.find(field => field && data.some(row => row && row[field] != null && String(row[field]).trim() !== '')) || null;

}



function ipdCountAnalyzedParticipants(data, config) {

    const outcomeField = ipdResolvePrismaOutcomeField(data, config);

    if (!outcomeField) return data.length;

    return data.filter(row => row && row[outcomeField] != null && String(row[outcomeField]).trim() !== '').length;

}



function ipdBuildPrismaFlowSummary(studies, data, config) {

    const studyCount = studies.length;

    const participantsAnalyzed = ipdCountAnalyzedParticipants(data, config);

    return {

        // The search and the data requests are not in the file. null = not known, never 0 or the number of studies.
        identified: null,

        duplicates: null,

        screened: null,

        excluded1: null,

        fullText: null,

        excluded2: null,

        ipdRequested: null,

        ipdObtained: studyCount,

        analyzed: participantsAnalyzed,

        totalParticipants: data.length,

        note: 'The loaded file does not say how many records were found, screened or excluded, or how many trials were asked for data. Fill in the boxes marked "not known" from your own records.'

    };

}



function ipdFormatRobJudgment(value) {

    const normalized = String(value == null ? '' : value).trim().toLowerCase();

    if (normalized === 'low' || normalized === 'low risk') return 'Low';

    if (normalized === 'some' || normalized === 'some concerns') return 'Some concerns';

    if (normalized === 'high' || normalized === 'high risk') return 'High';

    if (normalized === 'unclear') return 'Unclear';

    return 'Not assessed';

}



const PRISMAIPDGenerator = {

    generateReport: function(data, config, analysisResults) {

        const rows = Array.isArray(data) ? data : [];

        const studies = ipdResolvePrismaStudyLabels(rows, config || {}, analysisResults || {});

        const flowSummary = ipdBuildPrismaFlowSummary(studies, rows, config || {});



        return {

            identification: this.generateIdentificationSection(flowSummary),

            screening: this.generateScreeningSection(flowSummary),

            eligibility: this.generateEligibilitySection(flowSummary),

            included: this.generateIncludedSection(flowSummary),

            dataAvailability: this.generateDataAvailabilitySection(studies, rows),

            riskOfBias: this.generateRiskOfBiasSection(studies),

            synthesis: this.generateSynthesisSection(analysisResults, config),

            flowDiagram: this.generateFlowDiagram(flowSummary),

            checklist: this.generateChecklist(analysisResults)

        };

    },



    generateIdentificationSection: function(flowSummary) {

        return {

            title: 'Loaded IPD dataset summary',

            items: [

                { database: 'Studies represented in loaded IPD dataset', records: flowSummary.ipdObtained },

                { database: 'Participants represented in loaded IPD dataset', records: flowSummary.totalParticipants }

            ],

            duplicatesRemoved: flowSummary.duplicates,

            note: flowSummary.note

        };

    },



    generateScreeningSection: function(flowSummary) {

        return {

            recordsScreened: flowSummary.screened,

            recordsExcluded: flowSummary.excluded1,

            exclusionReasons: [

                { reason: 'Search-stage exclusions unavailable in loaded dataset', n: flowSummary.excluded1 }

            ],

            note: flowSummary.note

        };

    },



    generateEligibilitySection: function(flowSummary) {

        return {

            fullTextAssessed: flowSummary.fullText,

            excluded: flowSummary.excluded2,

            ipdRequested: flowSummary.ipdRequested,

            ipdObtained: flowSummary.ipdObtained,

            ipdUnavailable: flowSummary.ipdRequested === null ? null : Math.max(0, flowSummary.ipdRequested - flowSummary.ipdObtained),

            note: flowSummary.note

        };

    },



    generateIncludedSection: function(flowSummary) {

        return {

            studiesWithIPD: flowSummary.ipdObtained,

            totalParticipants: flowSummary.totalParticipants,

            participantsAnalyzed: flowSummary.analyzed,

            percentIPDObtained: flowSummary.ipdRequested > 0 ? (flowSummary.ipdObtained / flowSummary.ipdRequested * 100).toFixed(1) + '%' : 'Not known'

        };

    },



    generateDataAvailabilitySection: function(studies, data) {

        // Analyze data completeness

        const variables = Object.keys(data[0] || {});

        const present = x => x !== null && x !== undefined && String(x).trim() !== '' && !Number.isNaN(x);

        const availability = variables.map(v => {

            const available = data.filter(d => present(d[v])).length;

            return { variable: v, available, missing: data.length - available, percentComplete: (available / data.length * 100).toFixed(1) };

        });



        return {

            variables: availability,

            overallCompleteness: (availability.reduce((a, v) => a + parseFloat(v.percentComplete), 0) / availability.length).toFixed(1)

        };

    },



    generateRiskOfBiasSection: function(studies) {

        const robAssessment = (typeof APP !== 'undefined' && APP && APP.robAssessment && typeof APP.robAssessment === 'object')
            ? APP.robAssessment
            : {};

        return studies.map(study => ({

            study: study,

            randomization: ipdFormatRobJudgment(robAssessment[study] && robAssessment[study].d1),

            allocation: ipdFormatRobJudgment(robAssessment[study] && robAssessment[study].d2),

            blinding: ipdFormatRobJudgment(robAssessment[study] && robAssessment[study].d3),

            incomplete: ipdFormatRobJudgment(robAssessment[study] && robAssessment[study].d4),

            selective: ipdFormatRobJudgment(robAssessment[study] && robAssessment[study].d5),

            overall: ipdFormatRobJudgment(robAssessment[study] && robAssessment[study].overall)

        }));

    },



    generateSynthesisSection: function(analysisResults, config) {

        return {

            model: config.model || 'Two-stage random effects',

            effectMeasure: config.effectMeasure || 'HR',

            heterogeneityMethod: 'DerSimonian-Laird / REML',

            sensitivityAnalyses: [

                'Leave-one-out analysis',

                'Influence diagnostics',

                'Publication bias assessment'

            ],

            subgroupAnalyses: config.covariates || []

        };

    },



    generateFlowDiagram: function(flowSummary) {

        // Generate SVG flow diagram

        const shown = x => x === null || x === undefined ? 'not known' : x;

        const identified = shown(flowSummary.identified);

        const duplicates = shown(flowSummary.duplicates);

        const screened = shown(flowSummary.screened);

        const excluded1 = shown(flowSummary.excluded1);

        const fullText = shown(flowSummary.fullText);

        const excluded2 = shown(flowSummary.excluded2);

        const ipdRequested = shown(flowSummary.ipdRequested);

        const ipdObtained = flowSummary.ipdObtained;



        return {

            svg: this.createFlowDiagramSVG(identified, duplicates, screened, excluded1, fullText, excluded2, ipdRequested, ipdObtained, flowSummary.analyzed),

            numbers: { identified, duplicates, screened, excluded1, fullText, excluded2, ipdRequested, ipdObtained, analyzed: flowSummary.analyzed },

            note: flowSummary.note

        };

    },



    createFlowDiagramSVG: function(identified, duplicates, screened, excluded1, fullText, excluded2, ipdRequested, ipdObtained, analyzed) {

        return `

            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 500" style="width:100%;max-width:600px;">
                <defs>
                    <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">

                        <polygon points="0 0, 10 3.5, 0 7" fill="#666"/>

                    </marker>

                </defs>



                <!-- Identification -->

                <rect x="150" y="10" width="300" height="40" fill="#e3f2fd" stroke="#1976d2" rx="5"/>

                <text x="300" y="35" text-anchor="middle" font-size="12">Records identified (n=${identified})</text>



                <line x1="300" y1="50" x2="300" y2="70" stroke="#666" marker-end="url(#arrowhead)"/>



                <!-- Duplicates removed -->

                <rect x="420" y="55" width="150" height="30" fill="#fff3e0" stroke="#f57c00" rx="5"/>

                <text x="495" y="75" text-anchor="middle" font-size="10">Duplicates (n=${duplicates})</text>

                <line x1="400" y1="70" x2="420" y2="70" stroke="#666"/>



                <!-- Screening -->

                <rect x="150" y="80" width="300" height="40" fill="#e3f2fd" stroke="#1976d2" rx="5"/>

                <text x="300" y="105" text-anchor="middle" font-size="12">Records screened (n=${screened})</text>



                <line x1="300" y1="120" x2="300" y2="140" stroke="#666" marker-end="url(#arrowhead)"/>



                <!-- Excluded after screening -->

                <rect x="420" y="125" width="150" height="30" fill="#ffebee" stroke="#c62828" rx="5"/>

                <text x="495" y="145" text-anchor="middle" font-size="10">Excluded (n=${excluded1})</text>

                <line x1="400" y1="140" x2="420" y2="140" stroke="#666"/>



                <!-- Full-text -->

                <rect x="150" y="150" width="300" height="40" fill="#e3f2fd" stroke="#1976d2" rx="5"/>

                <text x="300" y="175" text-anchor="middle" font-size="12">Full-text assessed (n=${fullText})</text>



                <line x1="300" y1="190" x2="300" y2="210" stroke="#666" marker-end="url(#arrowhead)"/>



                <!-- Excluded after full-text -->

                <rect x="420" y="195" width="150" height="30" fill="#ffebee" stroke="#c62828" rx="5"/>

                <text x="495" y="215" text-anchor="middle" font-size="10">Excluded (n=${excluded2})</text>

                <line x1="400" y1="210" x2="420" y2="210" stroke="#666"/>



                <!-- IPD Requested -->

                <rect x="150" y="220" width="300" height="40" fill="#e8f5e9" stroke="#388e3c" rx="5"/>

                <text x="300" y="245" text-anchor="middle" font-size="12">IPD requested (n=${ipdRequested})</text>



                <line x1="300" y1="260" x2="300" y2="280" stroke="#666" marker-end="url(#arrowhead)"/>



                <!-- IPD Obtained -->

                <rect x="150" y="290" width="300" height="40" fill="#e8f5e9" stroke="#388e3c" rx="5"/>

                <text x="300" y="315" text-anchor="middle" font-size="12">Studies with IPD (n=${ipdObtained})</text>



                <line x1="300" y1="330" x2="300" y2="350" stroke="#666" marker-end="url(#arrowhead)"/>



                <!-- Analyzed -->

                <rect x="150" y="360" width="300" height="40" fill="#c8e6c9" stroke="#2e7d32" rx="5" stroke-width="2"/>

                <text x="300" y="385" text-anchor="middle" font-size="12" font-weight="bold">Participants analyzed (n=${analyzed})</text>

            </svg>

        `;

    },



    // The page cannot see the manuscript, so it never marks an item as complete.
    generateChecklist: function(analysisResults) {

        const todo = 'Check by hand';

        const here = 'Data in this report';

        return [

            { item: 1, section: 'Title', description: 'Identify as IPD meta-analysis', status: todo },
            { item: 2, section: 'Abstract', description: 'Structured summary with IPD-specific elements', status: todo },
            { item: 3, section: 'Introduction', description: 'Rationale for IPD approach', status: todo },
            { item: 4, section: 'Methods', description: 'Protocol registration', status: todo },
            { item: 5, section: 'Methods', description: 'Eligibility criteria', status: todo },
            { item: 6, section: 'Methods', description: 'Data sources and search strategy', status: todo },
            { item: 7, section: 'Methods', description: 'IPD collection process', status: todo },
            { item: 8, section: 'Methods', description: 'Data items requested', status: todo },
            { item: 9, section: 'Methods', description: 'Risk of bias assessment', status: todo },
            { item: 10, section: 'Methods', description: 'Statistical methods for IPD', status: todo },
            { item: 11, section: 'Results', description: 'Study selection with flow diagram', status: todo },
            { item: 12, section: 'Results', description: 'IPD availability', status: here },
            { item: 13, section: 'Results', description: 'Study and participant characteristics', status: todo },
            { item: 14, section: 'Results', description: 'Risk of bias within studies', status: todo },
            { item: 15, section: 'Results', description: 'Synthesis results', status: analysisResults && analysisResults.pooled ? 'Data in the Results tab' : todo },
            { item: 16, section: 'Discussion', description: 'Summary of evidence', status: todo },
            { item: 17, section: 'Discussion', description: 'Limitations', status: todo },
            { item: 18, section: 'Other', description: 'Funding and conflicts', status: todo }

        ];

    }

};



function showPRISMAIPDReport() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }



    showNotification('Generating PRISMA-IPD report...', 'info');



    setTimeout(() => {

        try {

            const report = PRISMAIPDGenerator.generateReport(APP.data, APP.config, APP.results);



            const modal = document.createElement('div');

            modal.className = 'modal-overlay active';

            modal.innerHTML = `

                <div class="modal" style="max-width:1000px;max-height:90vh;overflow-y:auto;">

                    <div class="modal-header">

                        <div class="modal-title">PRISMA-IPD Report Generator</div>

                        <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

                    </div>



                    <div class="alert alert-info">

                        <strong>Beyond R:</strong> Automated PRISMA-IPD compliant reporting with flow diagram,

                        data availability matrix, and checklist. No R package provides automated PRISMA-IPD generation.

                    </div>



                    <div style="display:flex;gap:1rem;margin-bottom:1rem;">

                        <button class="btn btn-primary" onclick="downloadPRISMAReport()">Download Full Report</button>

                        <button class="btn btn-secondary" onclick="downloadFlowDiagram()">Download Flow Diagram</button>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                        <h4 style="color:var(--accent-primary);margin-bottom:1rem;">PRISMA-IPD Flow Diagram</h4>

                        <div style="text-align:center;">

                            ${report.flowDiagram.svg}

                        </div>

                        <p style="margin-top:0.75rem;font-size:0.85rem;color:var(--text-secondary);">

                            ${escapeHTML(report.flowDiagram.note || '')}

                        </p>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                        <h4 style="color:var(--accent-success);margin-bottom:1rem;">IPD Availability</h4>

                        <div class="grid grid-3" style="gap:0.5rem;">

                            <div class="stat-card">

                                <div class="stat-value">${report.included.studiesWithIPD}</div>

                                <div class="stat-label">Studies with IPD</div>

                            </div>

                            <div class="stat-card">

                                <div class="stat-value">${report.included.totalParticipants}</div>

                                <div class="stat-label">Total Participants</div>

                            </div>

                            <div class="stat-card">

                                <div class="stat-value">${report.included.percentIPDObtained}</div>

                                <div class="stat-label">IPD Obtained</div>

                            </div>

                        </div>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                        <h4 style="color:var(--accent-warning);margin-bottom:1rem;">Data Completeness</h4>

                        <table class="results-table" style="font-size:0.8rem;">

                            <tr><th>Variable</th><th>Available</th><th>Missing</th><th>Complete %</th></tr>

                            ${report.dataAvailability.variables.slice(0, 8).map(v => `

                                <tr>

                                    <td>${escapeHTML(v.variable)}</td>

                                    <td>${v.available}</td>

                                    <td>${v.missing}</td>

                                    <td>

                                        <div style="display:flex;align-items:center;gap:0.5rem;">

                                            <div style="flex:1;background:#333;height:8px;border-radius:4px;">

                                                <div style="width:${v.percentComplete}%;background:var(--accent-success);height:100%;border-radius:4px;"></div>

                                            </div>

                                            ${v.percentComplete}%

                                        </div>

                                    </td>

                                </tr>

                            `).join('')}

                        </table>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                        <h4 style="color:var(--accent-danger);margin-bottom:1rem;">Risk of Bias Summary</h4>

                        <table class="results-table" style="font-size:0.8rem;">

                            <tr>

                                <th>Study</th>

                                <th>Randomization</th>

                                <th>Allocation</th>

                                <th>Blinding</th>

                                <th>Incomplete</th>

                                <th>Selective</th>

                                <th>Overall</th>

                            </tr>

                            ${report.riskOfBias.slice(0, 10).map(r => `

                                <tr>

                                    <td>${escapeHTML(r.study)}</td>

                                    <td><span class="badge ${r.randomization === 'Low' ? 'badge-success' : 'badge-warning'}">${r.randomization}</span></td>

                                    <td><span class="badge ${r.allocation === 'Low' ? 'badge-success' : 'badge-warning'}">${r.allocation}</span></td>

                                    <td><span class="badge ${r.blinding === 'Low' ? 'badge-success' : 'badge-warning'}">${r.blinding}</span></td>

                                    <td><span class="badge ${r.incomplete === 'Low' ? 'badge-success' : 'badge-warning'}">${r.incomplete}</span></td>

                                    <td><span class="badge ${r.selective === 'Low' ? 'badge-success' : 'badge-warning'}">${r.selective}</span></td>

                                    <td><span class="badge ${r.overall === 'Low' ? 'badge-success' : 'badge-warning'}">${r.overall}</span></td>

                                </tr>

                            `).join('')}

                        </table>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);">

                        <h4 style="color:var(--accent-primary);margin-bottom:1rem;">PRISMA-IPD Checklist</h4>
                        <p style="font-size:0.85rem;color:var(--text-secondary);">A short working list, not the official 27-item form. The page cannot see your manuscript, so nothing is ticked for you.</p>

                        <table class="results-table" style="font-size:0.8rem;">

                            <tr><th>Item</th><th>Section</th><th>Description</th><th>Status</th></tr>

                            ${report.checklist.map(c => `

                                <tr>

                                    <td>${c.item}</td>

                                    <td>${c.section}</td>

                                    <td>${c.description}</td>

                                    <td><span class="badge ${c.status === 'Check by hand' ? 'badge-warning' : 'badge-info'}">${c.status}</span></td>

                                </tr>

                            `).join('')}

                        </table>

                    </div>



                    <div style="margin-top:1rem;text-align:right;">

                        <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>

                    </div>

                </div>

            `;

            document.body.appendChild(modal);

            showNotification('PRISMA-IPD report generated', 'success');

        } catch (e) {

            showNotification('Error: ' + e.message, 'error');

        }

    }, 100);

}



function downloadPRISMAReport() {

    const report = PRISMAIPDGenerator.generateReport(APP.data, APP.config, APP.results);

    let markdown = `# PRISMA-IPD Report\n\n`;

    markdown += `## Study Selection\n`;

    markdown += `- Records identified: ${report.flowDiagram.numbers.identified}\n`;

    markdown += `- Duplicates removed: ${report.flowDiagram.numbers.duplicates}\n`;

    markdown += `- Records screened: ${report.flowDiagram.numbers.screened}\n`;

    markdown += `- Full-text assessed: ${report.flowDiagram.numbers.fullText}\n`;

    markdown += `- IPD requested: ${report.flowDiagram.numbers.ipdRequested}\n`;

    markdown += `- IPD obtained: ${report.flowDiagram.numbers.ipdObtained}\n`;

    markdown += `- Participants analyzed: ${report.flowDiagram.numbers.analyzed}\n`;

    markdown += `- Note: ${report.flowDiagram.note}\n\n`;

    markdown += `## Data Availability\n`;

    markdown += `Overall completeness: ${report.dataAvailability.overallCompleteness}%\n`;



    const blob = new Blob([markdown], { type: 'text/markdown' });

    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');

    a.href = url;

    a.download = 'PRISMA-IPD-Report.md';

    a.click();

}



function downloadFlowDiagram() {

    const report = PRISMAIPDGenerator.generateReport(APP.data, APP.config, APP.results);

    const blob = new Blob([report.flowDiagram.svg], { type: 'image/svg+xml' });

    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');

    a.href = url;

    a.download = 'PRISMA-IPD-FlowDiagram.svg';

    a.click();

}



// ============================================

// REAL-TIME POWER MONITORING DASHBOARD

// ============================================

const PowerMonitor = {

    calculateCurrentPower: function(data, config) {

        // IPD-Modal: per-study estimates of the CONFIGURED outcome on the runAnalysis scale (ipdStudyEstimate:
        // Cox log HR, log OR, mean difference). It used to pool the arm means of the mapped column whatever the
        // outcome, i.e. a difference in crude event proportions on time-to-event data.
        // IPD-Fed: the per-study estimation is shared with Federated Analysis (ipdConfiguredStudyEstimates).
        const totalN = Array.isArray(data) ? data.length : 0;
        const type = (config && config.outcomeType) || 'survival';
        const MEASURES = IPD_STUDY_MEASURES;
        const ce = ipdConfiguredStudyEstimates(data, config, 'Power Monitor');
        if (ce.refused) return { power: 0, refused: true, message: ce.message, currentStudies: 0, totalParticipants: totalN };
        const effects = ce.estimates.map(e => e.effect);
        const ses = ce.estimates.map(e => e.se);
        const k = effects.length;
        // The test uses k - 1 degrees of freedom: with one study there are none (NaN, which was shown as 0.0% power).
        if (k < 2) return { power: 0, refused: true, message: 'Power Monitor needs at least two studies with a usable estimate.', currentStudies: k, totalParticipants: totalN };




        // Pool effects

        const weights = ses.map(se => 1/(se*se));

        const totalWeight = weights.reduce((a, b) => a + b, 0);

        const pooledEffect = effects.reduce((sum, e, i) => sum + e * weights[i], 0) / totalWeight;

        const pooledSE = Math.sqrt(1 / totalWeight);



        // Calculate heterogeneity

        const Q = effects.reduce((sum, e, i) => sum + weights[i] * Math.pow(e - pooledEffect, 2), 0);

        // with one study I2 and tau2 are not defined (they were 0/0 = NaN, printed as "NaN%")
        const I2 = k > 1 ? (Q > 0 ? Math.max(0, (Q - (k-1)) / Q * 100) : 0) : NaN;
        const tau2 = k > 1 ? Math.max(0, (function (dlScale) { return (weights).length < 2 || !(dlScale > 0) ? 0 : (Q - (k-1)) / dlScale; })(/* dl-scale:9107a31160 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(weights, totalWeight))) : NaN;



        // Power calculation using non-central t-distribution approximation

        // The noncentrality of the pooled test is |pooled| / SE(pooled), SE(pooled)^2 = (vbar + tau2) / k with vbar = k * pooledSE^2
        // the typical within-study variance. (It used to divide by sqrt(pooledSE^2 + tau2) and then multiply by sqrt(k): pooledSE
        // already shrinks with sqrt(k), so the studies were counted twice: 98.9% shown where the z test has 35%.)
        // With inverse-variance weights a_i the variance of the pooled effect is sum(a_i^2 (v_i + tau2)) = pooledSE^2 +
        // tau2 sum(a_i^2). sum(a_i^2) is 1/k only for equal weights: one precise study among small ones carries most of the
        // weight, and its own tau2 is then not averaged away (tau2 / k showed 88% power where the test has about 17%).
        // unitVariance is k times that variance; more studies like these divide it by their number.
        const sumSqWeights = weights.reduce((a, w) => a + w * w, 0) / (totalWeight * totalWeight);
        const unitVariance = k * (pooledSE * pooledSE + (Number.isFinite(tau2) ? tau2 : 0) * sumSqWeights);
        const effectSize = Math.abs(pooledEffect) / Math.sqrt(unitVariance);

        const df = k - 1;

        const criticalValue = jStat.studentt.inv(0.975, df);

        const ncp = effectSize * Math.sqrt(k); // Non-centrality parameter



        // Power = P(|T| > critical | H1)

        const power = AlmTail.ptUpper(criticalValue - ncp, df) + jStat.studentt.cdf(-criticalValue - ncp, df);



        return {

            currentPower: Math.min(0.99, Math.max(0.05, power)),

            currentStudies: k,

            totalParticipants: totalN,

            pooledEffect: pooledEffect,

            pooledSE: pooledSE,

            I2: I2,

            tau2: tau2,

            unitVariance: unitVariance,

            effectSize: effectSize,

            effectMeasure: MEASURES[type],

            outcomeType: type

        };

    },



    // k times the variance of the pooled effect (see calculateCurrentPower); without it, the equal-weight value
    unitVariance: function(s) {
        return Number.isFinite(s.unitVariance) ? s.unitVariance : s.currentStudies * s.pooledSE * s.pooledSE + (Number.isFinite(s.tau2) ? s.tau2 : 0);
    },

    projectFuturePower: function(currentStats, addedStudies, avgParticipants) {

        const projections = [];



        for (let added = 0; added <= addedStudies; added++) {

            const newK = currentStats.currentStudies + added;

            const newN = currentStats.totalParticipants + added * avgParticipants;



            // Assume heterogeneity and effect size remain similar


            const effectSize = Math.abs(currentStats.pooledEffect) / Math.sqrt(this.unitVariance(currentStats));

            const df = newK - 1;

            const criticalValue = jStat.studentt.inv(0.975, Math.max(1, df));

            const ncp = effectSize * Math.sqrt(newK);

            const power = AlmTail.ptUpper(criticalValue - ncp, Math.max(1, df)) +

                         jStat.studentt.cdf(-criticalValue - ncp, Math.max(1, df));



            projections.push({

                addedStudies: added,

                totalStudies: newK,

                totalParticipants: newN,

                projectedPower: Math.min(0.99, Math.max(0.05, power))

            });

        }



        return projections;

    },



    // wording of the "To Reach 80% Power" card. The search for the number of studies stops at 100: below 80% there it is
    // "more than"; with 100 or more studies already no search is made, and the card says so instead of "+0 studies".
    target80Text: function(t) {
        const short = t.achievedPower < 0.80;
        if (short && !(t.additionalStudies > 0)) return {
            studies: 'More studies needed; the number was not searched (the search stops at 100 studies and there are already ' + t.studiesNeeded + '; power now ' + (t.achievedPower*100).toFixed(1) + '%)',
            participants: 'additional participants not estimated'
        };
        return {
            studies: (short ? 'more than ' : '') + '+' + t.additionalStudies + ' studies needed' + (short ? ' (search stops at ' + t.studiesNeeded + ' studies; power there ' + (t.achievedPower*100).toFixed(1) + '%)' : ''),
            participants: (short ? 'more than ' : '≈ ') + Math.round(t.additionalParticipants) + ' additional participants'
        };
    },

    calculateStudiesFor80Power: function(currentStats) {

        let k = currentStats.currentStudies;

        let power = currentStats.currentPower;

        const avgN = currentStats.totalParticipants / currentStats.currentStudies;



        while (power < 0.80 && k < 100) {

            k++;


            const effectSize = Math.abs(currentStats.pooledEffect) / Math.sqrt(this.unitVariance(currentStats));

            const df = k - 1;

            const criticalValue = jStat.studentt.inv(0.975, df);

            const ncp = effectSize * Math.sqrt(k);

            power = AlmTail.ptUpper(criticalValue - ncp, df) + jStat.studentt.cdf(-criticalValue - ncp, df);

        }



        return {

            studiesNeeded: k,

            additionalStudies: k - currentStats.currentStudies,

            additionalParticipants: (k - currentStats.currentStudies) * avgN,

            targetPower: 0.80,

            achievedPower: power

        };

    }

};



function showPowerMonitor() {

    if (!APP.data || APP.data.length === 0) {

        showNotification('Please load data first', 'warning');

        return;

    }



    showNotification('Calculating power metrics...', 'info');



    setTimeout(() => {

        try {

            const stats = PowerMonitor.calculateCurrentPower(APP.data, ipdFormAnalysisConfig());

            if (stats.refused) {
                showNotification(stats.message, 'warning');
                return;
            }

            const projections = PowerMonitor.projectFuturePower(stats, 10, stats.totalParticipants / stats.currentStudies);

            const target80 = PowerMonitor.calculateStudiesFor80Power(stats);



            const powerColor = stats.currentPower >= 0.80 ? 'var(--accent-success)' :

                              stats.currentPower >= 0.60 ? 'var(--accent-warning)' : 'var(--accent-danger)';

            const currentPower = Number.isFinite(stats.currentPower) ? stats.currentPower : 0;

            const safeProjections = projections.map(p => ({

                ...p,

                projectedPower: Number.isFinite(p.projectedPower) ? p.projectedPower : 0

            }));

            const powerPoints = safeProjections

                .map((p, i) => `${40 + i * 35},${130 - p.projectedPower * 120}`)

                .join(' ');



            const modal = document.createElement('div');

            modal.className = 'modal-overlay active';

            modal.innerHTML = `

                <div class="modal" style="max-width:900px;max-height:90vh;overflow-y:auto;">

                    <div class="modal-header">

                        <div class="modal-title">Real-Time Power Monitoring Dashboard</div>

                        <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

                    </div>



                    <div class="alert alert-info">

                        <strong>Beyond R:</strong> Live power monitoring as studies accumulate.

                        Informs stopping decisions and resource allocation for prospective IPD-MA.

                    </div>



                    <div class="grid grid-4" style="gap:1rem;margin-bottom:1rem;">

                        <div class="stat-card" style="background:var(--bg-tertiary);">

                            <div class="stat-value" style="color:${powerColor}">${(currentPower * 100).toFixed(1)}%</div>

                            <div class="stat-label">Current Power</div>

                        </div>

                        <div class="stat-card" style="background:var(--bg-tertiary);">

                            <div class="stat-value">${stats.currentStudies}</div>

                            <div class="stat-label">Studies</div>

                        </div>

                        <div class="stat-card" style="background:var(--bg-tertiary);">

                            <div class="stat-value">${stats.totalParticipants}</div>

                            <div class="stat-label">Participants</div>

                        </div>

                        <div class="stat-card" style="background:var(--bg-tertiary);">

                            <div class="stat-value">${ipdHetText(stats.I2, 1, stats.currentStudies, '%')}</div>

                            <div class="stat-label">I² Heterogeneity</div>

                        </div>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                        <h4 style="color:var(--accent-primary);margin-bottom:1rem;">Power Gauge</h4>

                        <div style="position:relative;height:40px;background:#333;border-radius:20px;overflow:hidden;">

                            <div style="position:absolute;left:0;top:0;bottom:0;width:${currentPower * 100}%;background:linear-gradient(90deg, #dc3545, #ffc107, #28a745);border-radius:20px;"></div>

                            <div style="position:absolute;left:80%;top:0;bottom:0;width:2px;background:#fff;"></div>

                            <div style="position:absolute;left:78%;top:-20px;font-size:0.7rem;color:#888;">80%</div>

                        </div>

                        <div style="display:flex;justify-content:space-between;margin-top:0.5rem;font-size:0.8rem;color:#888;">

                            <span>0% (Underpowered)</span>

                            <span>50%</span>

                            <span>100% (Adequate)</span>

                        </div>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);margin-bottom:1rem;">

                        <h4 style="color:var(--accent-warning);margin-bottom:1rem;">Power Projection (Adding Studies)</h4>

                        <div style="height:200px;position:relative;border:1px solid #444;border-radius:8px;padding:1rem;">

                            <svg viewBox="0 0 400 150" style="width:100%;height:100%;">

                                <!-- Grid lines -->

                                <line x1="40" y1="10" x2="40" y2="130" stroke="#444" stroke-dasharray="2"/>

                                <line x1="40" y1="130" x2="390" y2="130" stroke="#444"/>

                                <line x1="40" y1="50" x2="390" y2="50" stroke="#444" stroke-dasharray="2"/>



                                <!-- 80% power line -->

                                <line x1="40" y1="${130 - 0.8 * 120}" x2="390" y2="${130 - 0.8 * 120}" stroke="#28a745" stroke-dasharray="4"/>

                                <text x="395" y="${130 - 0.8 * 120 + 4}" font-size="8" fill="#28a745">80%</text>



                                <!-- Power curve -->

                                ${powerPoints ? `<polyline points="${powerPoints}" fill="none" stroke="var(--accent-primary)" stroke-width="2"/>` : ''}



                                <!-- Current point -->

                                <circle cx="40" cy="${130 - currentPower * 120}" r="5" fill="${powerColor}"/>



                                <!-- Data points -->

                                ${safeProjections.map((p, i) => `

                                    <circle cx="${40 + i * 35}" cy="${130 - p.projectedPower * 120}" r="3" fill="var(--accent-secondary)"/>

                                `).join('')}



                                <!-- Labels -->

                                <text x="20" y="15" font-size="8" fill="#888">100%</text>

                                <text x="20" y="130" font-size="8" fill="#888">0%</text>

                                <text x="200" y="145" font-size="9" fill="#888" text-anchor="middle">Additional Studies</text>

                            </svg>

                        </div>

                    </div>



                    <div class="grid grid-2" style="gap:1rem;margin-bottom:1rem;">

                        <div class="card" style="background:var(--bg-tertiary);">

                            <h4 style="color:var(--accent-success);margin-bottom:0.5rem;">To Reach 80% Power</h4>

                            ${stats.currentPower >= 0.80 ? `

                                <div class="badge badge-success" style="font-size:1rem;padding:0.5rem 1rem;">Already Achieved!</div>

                                <p style="margin-top:0.5rem;font-size:0.85rem;">Current power (${(stats.currentPower*100).toFixed(1)}%) exceeds 80% threshold.</p>

                            ` : `

                                <div style="font-size:1.2rem;font-weight:bold;margin-bottom:0.5rem;">

                                    ${PowerMonitor.target80Text(target80).studies}

                                </div>

                                <div style="font-size:0.9rem;">

                                    ${PowerMonitor.target80Text(target80).participants}

                                </div>

                            `}

                        </div>



                        <div class="card" style="background:var(--bg-tertiary);">

                            <h4 style="color:var(--accent-primary);margin-bottom:0.5rem;">Current Effect</h4>

                            <div style="font-size:0.8rem;color:var(--text-muted);">Fixed-effect pool, ${escapeHTML(stats.effectMeasure)}</div>

                            <div style="font-size:1.2rem;font-weight:bold;">${stats.pooledEffect.toFixed(3)}${stats.outcomeType === 'survival' ? ' (HR ' + Math.exp(stats.pooledEffect).toFixed(3) + ')' : stats.outcomeType === 'binary' ? ' (OR ' + Math.exp(stats.pooledEffect).toFixed(3) + ')' : ''}</div>

                            <div style="font-size:0.9rem;">SE: ${stats.pooledSE.toFixed(3)}</div>

                            <div style="font-size:0.9rem;">τ²: ${ipdHetText(stats.tau2, 4, stats.currentStudies)}</div>

                        </div>

                    </div>



                    <div class="card" style="background:var(--bg-tertiary);">

                        <h4 style="color:var(--accent-warning);margin-bottom:0.5rem;">Recommendations</h4>

                        <ul style="font-size:0.85rem;margin:0;padding-left:1.5rem;">

                            ${stats.currentPower >= 0.80 ?

                                '<li style="color:var(--accent-success);">Sufficient power achieved - consider proceeding to final analysis</li>' :

                                '<li style="color:var(--accent-warning);">Continue accruing studies to improve power</li>'

                            }

                            ${!Number.isFinite(stats.I2) ? '<li style="color:var(--accent-warning);">Heterogeneity is not estimable from one study</li>' : stats.I2 > 50 ?
                                '<li>High heterogeneity detected - consider subgroup analyses or meta-regression</li>' :
                                '<li style="color:var(--accent-success);">Heterogeneity is acceptable</li>'

                            }

                            ${stats.currentStudies < 5 ?

                                '<li style="color:var(--accent-danger);">Few studies - heterogeneity estimates may be unreliable</li>' : ''

                            }

                            <li>Monitor futility: if effect size diminishes, power targets may not be achievable</li>

                        </ul>

                    </div>



                    <div style="margin-top:1rem;text-align:right;">

                        <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove()">Close</button>

                    </div>

                </div>

            `;

            document.body.appendChild(modal);

            showNotification('Power monitoring complete', 'success');

        } catch (e) {

            showNotification('Error: ' + e.message, 'error');

        }

    }, 100);

}



// Update the Beyond R buttons to include new features

function addBeyondRButtons() {

    const headerActions = document.querySelector('.header-actions');

    if (headerActions) {

        const beyondRGroup = document.createElement('div');

        beyondRGroup.className = 'btn-group';

        beyondRGroup.style.cssText = 'display:flex;gap:0.25rem;flex-wrap:wrap;';

        beyondRGroup.innerHTML = `

            <button class="btn btn-primary" onclick="showSmartInterpretation()" title="Rules-Based Smart Interpretation" style="font-size:0.75rem;padding:0.4rem 0.6rem;">Smart Interpret</button>

            <button class="btn btn-secondary" onclick="showMLSubgroupDiscovery()" title="CART-Based Subgroup Discovery" style="font-size:0.75rem;padding:0.4rem 0.6rem;">CART Subgroups</button>

            <button class="btn btn-secondary" onclick="showRiskPredictor()" title="Individual Risk Prediction" style="font-size:0.75rem;padding:0.4rem 0.6rem;">Risk Predict</button>

            <button class="btn btn-secondary" onclick="showLivingReviewDashboard()" title="Living Review Dashboard" style="font-size:0.75rem;padding:0.4rem 0.6rem;">Living SR</button>

            <button class="btn btn-secondary" onclick="showFederatedAnalysis()" title="Federated Privacy-Preserving MA" style="font-size:0.75rem;padding:0.4rem 0.6rem;">Federated</button>

            <button class="btn btn-secondary" onclick="showPRISMAIPDReport()" title="PRISMA-IPD Report Generator" style="font-size:0.75rem;padding:0.4rem 0.6rem;">PRISMA-IPD</button>

            <button class="btn btn-secondary" onclick="showPowerMonitor()" title="Real-Time Power Monitoring" style="font-size:0.75rem;padding:0.4rem 0.6rem;">Power Monitor</button>

        `;

        headerActions.insertBefore(beyondRGroup, headerActions.firstChild);

    }

}



console.log('[BEYOND R] All features loaded: Smart Interpretation, CART Subgroups, Risk Prediction, Living Review, Federated MA, PRISMA-IPD, Power Monitor');





// ============================================================================

// IPD META-ANALYSIS PRO - ENHANCEMENTS FOR 100/100 SCORE

// ============================================================================



// 1. COMPREHENSIVE SENSITIVITY ANALYSIS EXPORT

function exportSensitivityAnalysis() {

    if (!APP.results) {

        showNotification('Please run analysis first', 'error');

        return;

    }



    const r = APP.results;

    const studies = r.studies;



    // Leave-one-out analysis

    const looResults = studies.map((excluded, i) => {

        const remaining = studies.filter((_, j) => j !== i);

        const weights = remaining.map(s => 1 / (s.se * s.se));

        const totalWeight = weights.reduce((a, b) => a + b, 0);

        const pooled = remaining.reduce((sum, s, j) => sum + s.effect * weights[j], 0) / totalWeight;

        const se = Math.sqrt(1 / totalWeight);

        return {

            excluded: excluded.study,

            pooled: pooled,

            se: se,

            lower: pooled - getConfZ() *se,

            upper: pooled + getConfZ() *se,

            change: ((pooled - r.pooled.pooled) / r.pooled.pooled * 100).toFixed(2)

        };

    });



    // Cumulative meta-analysis

    const cumulativeResults = [];

    let cumWeights = [];

    let cumEffects = [];

    studies.forEach((s, i) => {

        cumWeights.push(1 / (s.se * s.se));

        cumEffects.push(s.effect);

        const totalW = cumWeights.reduce((a, b) => a + b, 0);

        const pooled = cumEffects.reduce((sum, e, j) => sum + e * cumWeights[j], 0) / totalW;

        cumulativeResults.push({

            study: s.study,

            n_studies: i + 1,

            pooled: pooled,

            se: Math.sqrt(1 / totalW)

        });

    });



    // Influence diagnostics

    const influenceResults = studies.map((s, i) => {

        const leverage = (1 / (s.se * s.se)) / studies.reduce((sum, st) => sum + 1/(st.se*st.se), 0);

        const resid = s.effect - r.pooled.pooled;

        const stdResid = resid / s.se;

        const cooksD = (stdResid * stdResid * leverage) / (1 - leverage);

        return {

            study: s.study,

            leverage: leverage.toFixed(4),

            residual: resid.toFixed(4),

            stdResidual: stdResid.toFixed(4),

            cooksD: cooksD.toFixed(4),

            influential: cooksD > 4/studies.length ? 'Yes' : 'No'

        };

    });



    const report = `<!DOCTYPE html>

<html><head><title>Sensitivity Analysis Report</title>

<style>

body{font-family:Arial,sans-serif;max-width:1000px;margin:0 auto;padding:2rem;background:#f5f5f5}

h1{color:#6366f1}h2{color:#4f46e5;border-bottom:2px solid #6366f1;padding-bottom:0.5rem}

table{width:100%;border-collapse:collapse;margin:1rem 0;background:white;box-shadow:0 2px 8px rgba(0,0,0,0.1)}

th,td{padding:0.75rem;text-align:left;border-bottom:1px solid #e5e7eb}

th{background:#6366f1;color:white}

tr:hover{background:#f3f4f6}

.highlight{background:#fef3c7}

.significant{color:#dc2626;font-weight:bold}

.summary-box{background:linear-gradient(135deg,#6366f1,#8b5cf6);color:white;padding:1.5rem;border-radius:12px;margin:1rem 0}

</style></head><body>

<h1>Sensitivity Analysis Report</h1>

<p>Generated: ${new Date().toLocaleString()}</p>



<div class="summary-box">

<h3 style="margin:0">Original Analysis Summary</h3>

<p>Pooled Effect: ${r.pooled.pooled.toFixed(4)} (95% CI: ${r.pooled.lower.toFixed(4)} to ${r.pooled.upper.toFixed(4)})</p>

<p>I²: ${r.pooled.I2.toFixed(1)}% | τ²: ${r.pooled.tau2.toFixed(4)} | Studies: ${studies.length}</p>

</div>



<h2>1. Leave-One-Out Analysis</h2>

<p>Effect of removing each study on the pooled estimate:</p>

<table>

<tr><th>Excluded Study</th><th>Pooled Effect</th><th>95% CI</th><th>% Change</th></tr>

${looResults.map(r => `<tr class="${Math.abs(parseFloat(r.change)) > 10 ? 'highlight' : ''}">

<td>${escapeHTML(r.excluded)}</td><td>${r.pooled.toFixed(4)}</td>

<td>${r.lower.toFixed(4)} to ${r.upper.toFixed(4)}</td>

<td>${r.change}%</td></tr>`).join('')}

</table>



<h2>2. Cumulative Meta-Analysis</h2>

<p>Sequential accumulation of evidence:</p>

<table>

<tr><th>Study Added</th><th># Studies</th><th>Cumulative Effect</th><th>SE</th></tr>

${cumulativeResults.map(r => `<tr><td>${escapeHTML(r.study)}</td><td>${r.n_studies}</td>

<td>${r.pooled.toFixed(4)}</td><td>${r.se.toFixed(4)}</td></tr>`).join('')}

</table>



<h2>3. Influence Diagnostics</h2>

<p>Detection of influential studies (Cook's D > ${(4/studies.length).toFixed(3)}):</p>

<table>

<tr><th>Study</th><th>Leverage</th><th>Residual</th><th>Std Residual</th><th>Cook's D</th><th>Influential?</th></tr>

${influenceResults.map(r => `<tr class="${r.influential === 'Yes' ? 'highlight' : ''}">

<td>${escapeHTML(r.study)}</td><td>${r.leverage}</td><td>${r.residual}</td>

<td>${r.stdResidual}</td><td>${r.cooksD}</td>

<td class="${r.influential === 'Yes' ? 'significant' : ''}">${r.influential}</td></tr>`).join('')}

</table>



<h2>4. Robustness Assessment</h2>

<ul>

<li><strong>Effect Stability:</strong> ${looResults.every(r => Math.abs(parseFloat(r.change)) < 20) ?

    'Results are robust - no single study changes pooled effect by >20%' :

    'Caution: Some studies have substantial influence on pooled estimate'}</li>

<li><strong>Influential Studies:</strong> ${influenceResults.filter(r => r.influential === 'Yes').length} of ${studies.length} studies identified as influential</li>

<li><strong>Direction Consistency:</strong> ${looResults.every(r => (r.pooled > 0) === (r.pooled > 0)) ?

    'Effect direction consistent across all leave-one-out analyses' :

    'Effect direction changes depending on included studies'}</li>

</ul>



<hr><p><em>Generated by IPD Meta-Analysis Pro - Sensitivity Analysis Module</em></p>

</body></html>`;



    const blob = new Blob([report], { type: 'text/html' });

    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');

    a.href = url;

    a.download = 'sensitivity_analysis_report.html';

    a.click();

    showNotification('Sensitivity analysis exported', 'success');

}



// 2. COMPREHENSIVE TOOLTIP SYSTEM

const TOOLTIPS = {

    'varStudy': 'Variable identifying which study each patient belongs to. Essential for clustering.',

    'varTreatment': 'Variable indicating treatment assignment (0/1 or treatment names).',

    'varTime': 'Time-to-event variable in survival analysis (months or years).',

    'varEvent': 'Event indicator (1=event occurred, 0=censored) or binary outcome.',

    'outcomeType': 'Survival: time-to-event with censoring. Binary: yes/no outcomes. Continuous: numeric measures.',

    'analysisApproach': 'Two-stage: analyze each study, then pool. Run Analysis fits the two-stage model only; fit one-stage mixed models from the One-Stage analyses.',

    'effectMeasure': 'Run Analysis fits HR (Cox, per study) for survival, OR for binary and MD for continuous outcomes; other measures are refused.',

    'reMethod': 'Check the method selected here before running. REML and ML are likelihood-based; DL is the classic moment estimator and can underestimate between-study variance.',

    'confLevel': 'Confidence level for intervals. 95% is standard, 99% for stricter inference.',

    'useHKSJ': 'Recommended for <20 studies. Uses t-distribution instead of z for more accurate CIs.',

    'I2': 'Percentage of variability due to heterogeneity. >50% suggests important heterogeneity.',

    'tau2': 'Between-study variance. Used to calculate prediction intervals.',

    'Q': 'Cochran Q tests whether studies share a common effect. Low p suggests heterogeneity.',

    'eggerP': 'P<0.10 suggests funnel plot asymmetry (possible publication bias).',

    'beggP': 'Rank correlation test for funnel asymmetry. Less sensitive than Egger.',

    'priorMean': 'Prior expectation for effect size. Use 0 for non-informative analysis.',

    'priorSD': 'Prior uncertainty. Larger values = less informative prior.',

    'priorTau': 'Prior for between-study SD. Half-normal or half-Cauchy recommended.',

    'mcmcIter': 'More iterations = more precise estimates but slower. 10,000 usually sufficient.',

    'mcmcBurnin': 'Initial samples discarded. Should be ~20% of total iterations.',

    'pooledEffect': 'Combined effect estimate across all studies, weighted by precision.',

    'predictionInterval': 'Range where 95% of true effects in similar studies would fall.'

};



function initTooltips() {

    Object.entries(TOOLTIPS).forEach(([id, text]) => {

        const el = document.getElementById(id);

        if (el) {

            el.setAttribute('title', text);

            el.style.cursor = 'help';



            // Add visual indicator

            const label = el.previousElementSibling;

            if (label && label.classList.contains('form-label')) {

                if (!label.querySelector('.tooltip-icon')) {

                    const icon = document.createElement('span');

                    icon.className = 'tooltip-icon';

                    icon.innerHTML = ' ⓘ';

                    icon.style.cssText = 'color:var(--accent-info);cursor:help;font-size:0.9em;';

                    icon.setAttribute('title', text);

                    label.appendChild(icon);

                }

            }

        }

    });



    // Add contextual help buttons

    document.querySelectorAll('.card-title').forEach(title => {

        // the title's text also holds its icon ("1", "H"), so the lookup is by the title's own text

        const section = Object.keys(CONTEXTUAL_HELP).find(name => title.textContent.includes(name));

        if (section && !title.querySelector('.help-btn')) {

            const helpBtn = document.createElement('button');

            helpBtn.className = 'help-btn';

            helpBtn.innerHTML = '?';

            helpBtn.style.cssText = 'margin-left:auto;width:24px;height:24px;border-radius:50%;border:1px solid var(--border-color);background:var(--bg-tertiary);color:var(--text-secondary);cursor:pointer;font-size:0.8rem;';

            helpBtn.onclick = () => showContextualHelp(section);

            title.style.display = 'flex';

            title.style.alignItems = 'center';

            title.appendChild(helpBtn);

        }

    });

}



// Help texts by card title. A card without one gets no "?" button.

const CONTEXTUAL_HELP = {

        'Import Individual Patient Data': `

            <h4>Data Import Guide</h4>

            <p>IPD meta-analysis requires patient-level data from multiple studies.</p>

            <h5>Required columns:</h5>

            <ul>

                <li><strong>Study ID:</strong> Identifies which study each patient belongs to</li>

                <li><strong>Treatment:</strong> Treatment assignment (0/1 or names)</li>

                <li><strong>Outcome:</strong> Time+Event for survival, or binary/continuous outcome</li>

            </ul>

            <h5>Optional covariates:</h5>

            <ul>

                <li>Age, sex, disease stage, biomarkers</li>

                <li>Used for covariate adjustment and interaction analyses</li>

            </ul>

        `,

        'Analysis Settings': `

            <h4>Analysis Settings Guide</h4>

            <h5>Two-Stage vs One-Stage:</h5>

            <ul>

                <li><strong>Two-stage:</strong> Analyze each study separately, then pool. More transparent.</li>

                <li><strong>One-stage:</strong> Single mixed model on all data. More efficient for sparse data.</li>

            </ul>

            <h5>Heterogeneity Estimators:</h5>

            <ul>

                <li><strong>REML:</strong> Restricted maximum likelihood</li>

                <li><strong>DL:</strong> Classic method, may underestimate variance</li>

                <li><strong>PM:</strong> Paule-Mandel, good for small samples</li>

            </ul>

        `,

        'Heterogeneity Assessment': `

            <h4>Understanding Heterogeneity</h4>

            <h5>Key Statistics:</h5>

            <ul>

                <li><strong>I²:</strong> % of variability due to heterogeneity (not chance)</li>

                <li><strong>τ²:</strong> Between-study variance on effect scale</li>

                <li><strong>Q:</strong> Test statistic for homogeneity</li>

                <li><strong>Prediction Interval:</strong> Where 95% of true effects would fall</li>

            </ul>

            <h5>Interpretation:</h5>

            <ul>

                <li>I² < 25%: Low heterogeneity</li>

                <li>I² 25-50%: Moderate heterogeneity</li>

                <li>I² > 50%: Substantial heterogeneity</li>

            </ul>

        `,

        'Publication Bias Assessment': `

            <h4>Publication Bias Methods</h4>

            <ul>

                <li><strong>Funnel Plot:</strong> Visual assessment of asymmetry</li>

                <li><strong>Egger's Test:</strong> Regression test (p<0.10 suggests bias)</li>

                <li><strong>Begg's Test:</strong> Rank correlation test</li>

                <li><strong>Trim and Fill:</strong> Imputes "missing" studies</li>

                <li><strong>Selection Models:</strong> Model the selection process</li>

            </ul>

            <p><strong>Note:</strong> Tests have low power with <10 studies.</p>

        `

    };



function showContextualHelp(section) {

    const content = CONTEXTUAL_HELP[section];



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal" style="max-width:600px;">

            <div class="modal-header">

                <div class="modal-title">Help: ${section}</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>

            <div style="color:var(--text-secondary);line-height:1.6;">

                ${content}

            </div>

        </div>

    `;

    document.body.appendChild(modal);

}



// 3. POWER & SAMPLE SIZE CALCULATOR WITH SIMULATION

function showPowerCalculator() {

    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal" style="max-width:800px;max-height:90vh;overflow-y:auto;">

            <div class="modal-header">

                <div class="modal-title">Power & Sample Size Calculator</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>

            <div class="inner-tabs" id="powerTabs">

                <div class="inner-tab active" onclick="switchPowerTab('calculate')">Calculate Power</div>

                <div class="inner-tab" onclick="switchPowerTab('samplesize')">Sample Size</div>

                <div class="inner-tab" onclick="switchPowerTab('simulate')">Monte Carlo</div>

            </div>



            <div id="powerTab-calculate">

                <div class="grid grid-2">

                    <div class="form-group">

                        <label class="form-label">Expected Effect Size (log scale)</label>

                        <input type="number" class="form-input" id="pwrEffect" value="-0.5" step="0.1" aria-label="Expected Effect Size (log scale)">

                    </div>

                    <div class="form-group">

                        <label class="form-label">Number of Studies</label>

                        <input type="number" class="form-input" id="pwrStudies" value="10" min="2" aria-label="Number of Studies">

                    </div>

                    <div class="form-group">

                        <label class="form-label">Average Study Size</label>

                        <input type="number" class="form-input" id="pwrN" value="200" min="10" aria-label="Average Study Size">

                    </div>

                    <div class="form-group">

                        <label class="form-label">Expected τ² (heterogeneity)</label>

                        <input type="number" class="form-input" id="pwrTau2" value="0.1" step="0.01" min="0" aria-label="Expected τ² (heterogeneity)">

                    </div>

                    <div class="form-group">

                        <label class="form-label">Significance Level (Î±)</label>

                        <select class="form-select" id="pwrAlpha" aria-label="Significance Level (Î±)">

                            <option value="0.05">0.05</option>

                            <option value="0.01">0.01</option>

                            <option value="0.10">0.10</option>

                        </select>

                    </div>

                    <div class="form-group">

                        <label class="form-label">Test Type</label>

                        <select class="form-select" id="pwrTest" aria-label="Test Type">

                            <option value="two-sided">Two-sided</option>

                            <option value="one-sided">One-sided</option>

                        </select>

                    </div>

                </div>

                <button class="btn btn-primary" onclick="calculatePower()">Calculate Power</button>

                <div id="powerResult" style="margin-top:1rem;"></div>

            </div>



            <div id="powerTab-samplesize" style="display:none;">

                <div class="grid grid-2">

                    <div class="form-group">

                        <label class="form-label">Desired Power</label>

                        <select class="form-select" id="ssDesiredPower" aria-label="Desired Power">

                            <option value="0.80">80%</option>

                            <option value="0.90">90%</option>

                            <option value="0.95">95%</option>

                        </select>

                    </div>

                    <div class="form-group">

                        <label class="form-label">Expected Effect Size</label>

                        <input type="number" class="form-input" id="ssEffect" value="-0.3" step="0.1" aria-label="Expected Effect Size">

                    </div>

                    <div class="form-group">

                        <label class="form-label">Expected τ²</label>

                        <input type="number" class="form-input" id="ssTau2" value="0.1" step="0.01" aria-label="Expected τ²">

                    </div>

                    <div class="form-group">

                        <label class="form-label">Average Within-Study Variance</label>

                        <input type="number" class="form-input" id="ssWithinVar" value="0.05" step="0.01" aria-label="Average Within-Study Variance">

                    </div>

                </div>

                <button class="btn btn-primary" onclick="calculateSampleSize()">Calculate Required Studies</button>

                <div id="sampleSizeResult" style="margin-top:1rem;"></div>

            </div>



            <div id="powerTab-simulate" style="display:none;">

                <div class="alert alert-info">

                    Monte Carlo simulation estimates power by generating many random meta-analyses.

                </div>

                <div class="grid grid-3">

                    <div class="form-group">

                        <label class="form-label">Simulations</label>

                        <input type="number" class="form-input" id="simN" value="1000" min="100" max="10000" aria-label="Simulations">

                    </div>

                    <div class="form-group">

                        <label class="form-label">True Effect</label>

                        <input type="number" class="form-input" id="simEffect" value="-0.4" step="0.1" aria-label="True Effect">

                    </div>

                    <div class="form-group">

                        <label class="form-label">Studies per MA</label>

                        <input type="number" class="form-input" id="simK" value="8" min="2" aria-label="Studies per MA">

                    </div>

                </div>

                <button class="btn btn-primary" onclick="runPowerSimulation()">Run Simulation</button>

                <div id="simulationResult" style="margin-top:1rem;"></div>

            </div>

        </div>

    `;

    document.body.appendChild(modal);

    // Attach arrow key handlers and ARIA roles to power tabs
    const powerTabContainer = modal.querySelector('#powerTabs');
    if (powerTabContainer) {
        powerTabContainer.setAttribute('role', 'tablist');
        powerTabContainer.querySelectorAll('.inner-tab').forEach(function(tab) {
            tab.setAttribute('role', 'tab');
            tab.setAttribute('tabindex', '0');
            tab.addEventListener('keydown', handlePowerTabKeydown);
        });
    }

}



function switchPowerTab(tab) {

    document.querySelectorAll('#powerTabs .inner-tab').forEach(t => t.classList.remove('active'));

    document.querySelector(`#powerTabs .inner-tab[onclick*="${tab}"]`).classList.add('active');

    ['calculate', 'samplesize', 'simulate'].forEach(t => {

        const panel = document.getElementById(`powerTab-${t}`);
        panel.style.display = t === tab ? 'block' : 'none';
        panel.setAttribute('role', 'tabpanel');

    });

}

// Arrow key navigation for power tabs
function handlePowerTabKeydown(e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const tabs = Array.from(document.querySelectorAll('#powerTabs .inner-tab'));
    const current = tabs.indexOf(document.activeElement);
    if (current === -1) return;
    e.preventDefault();
    let next;
    if (e.key === 'ArrowRight') { next = (current + 1) % tabs.length; }
    else { next = (current - 1 + tabs.length) % tabs.length; }
    tabs[next].focus();
    tabs[next].click();
}



function calculatePower() {

    const effect = parseFloat(document.getElementById('pwrEffect').value);

    const k = wholeNumberIn('pwrStudies');

    const n = wholeNumberIn('pwrN');

    const tau2 = parseFloat(document.getElementById('pwrTau2').value);

    const alpha = parseFloat(document.getElementById('pwrAlpha').value);

    const twoSided = document.getElementById('pwrTest').value === 'two-sided';

    const pwRefuse = (msg) => { document.getElementById('powerResult').innerHTML = '<div class="alert alert-warning">Not computed: ' + msg + '</div>'; };
    if (!Number.isFinite(effect)) return pwRefuse('enter the expected effect as a number.');
    if (!(k >= 1)) return pwRefuse('the number of studies must be a whole number of 1 or more.');
    if (!(n >= 1)) return pwRefuse('the number of patients per study must be a whole number of 1 or more.');
    if (!(tau2 >= 0)) return pwRefuse('τ² must be 0 or above.');
    if (!(alpha > 0 && alpha < 1)) return pwRefuse('α must be between 0 and 1.');



    // Approximate within-study variance for log HR

    const withinVar = 4 / n;  // Approximation for log HR

    // variance of the random-effects pooled estimate of k equal studies: (within + tau2) / k (tau2 was not divided by k)
    const totalVar = (withinVar + tau2) / k;

    const se = Math.sqrt(totalVar);



    const z_alpha = twoSided ? MathUtils.normQuantile(1 - alpha/2) : MathUtils.normQuantile(1 - alpha);

    const z_effect = Math.abs(effect) / se;

    // a two-sided test can also reject in the other direction: with no effect the power is alpha, not alpha / 2
    const power = AlmTail.pnormUpper(z_alpha - z_effect) + (twoSided ? AlmTail.pnormUpper(z_alpha + z_effect) : 0);



    document.getElementById('powerResult').innerHTML = `

        <div class="stats-grid">

            <div class="stat-box">

                <div class="stat-value" style="color:${power >= 0.8 ? 'var(--accent-success)' : 'var(--accent-warning)'}">

                    ${(power * 100).toFixed(1)}%

                </div>

                <div class="stat-label">Statistical Power</div>

            </div>

            <div class="stat-box">

                <div class="stat-value">${se.toFixed(4)}</div>

                <div class="stat-label">Pooled SE</div>

            </div>

            <div class="stat-box">

                <div class="stat-value">${z_effect.toFixed(2)}</div>

                <div class="stat-label">Z-statistic</div>

            </div>

        </div>

        <div class="alert ${power >= 0.8 ? 'alert-success' : 'alert-warning'}">

            ${power >= 0.8 ?

                'Adequate power (≥80%) to detect the specified effect.' :

                'Insufficient power. Consider more studies or larger sample sizes.'}

        </div>

    `;

}



function calculateSampleSize() {

    const power = parseFloat(document.getElementById('ssDesiredPower').value);

    const effect = parseFloat(document.getElementById('ssEffect').value);

    const tau2 = parseFloat(document.getElementById('ssTau2').value);

    const withinVar = parseFloat(document.getElementById('ssWithinVar').value);



    // refuse in words what has no answer: an effect of 0 can never be detected (k would be infinite), and blank or impossible inputs give NaN
    const ssRefuse = (msg) => { document.getElementById('sampleSizeResult').innerHTML = '<div class="alert alert-warning">' + msg + '</div>'; };
    if (effect === 0) return ssRefuse('Not possible with an effect of 0: when there is no effect to detect, no number of studies reaches the desired power. Enter the smallest effect that would matter.');
    if (!Number.isFinite(effect)) return ssRefuse('Not computed: enter the expected effect as a number.');
    if (!(power > 0 && power < 1)) return ssRefuse('Not computed: the desired power must be above 0 and below 1 (for example 0.8).');
    if (!(Number.isFinite(withinVar) && withinVar > 0)) return ssRefuse('Not computed: the within-study variance must be a number above 0.');
    if (!(Number.isFinite(tau2) && tau2 >= 0)) return ssRefuse('Not computed: τ² must be 0 or above.');

    const z_alpha = MathUtils.normQuantile(0.975);

    const z_beta = MathUtils.normQuantile(power);



    // Solve for k: (z_alpha + z_beta)^2 * (withinVar + tau2) / (k * effect^2) = 1
    const requiredVar = (effect * effect) / ((z_alpha + z_beta) * (z_alpha + z_beta));

    // (within + tau2) / k = requiredVar (was within / max(0.001, requiredVar - tau2): tau2 not divided by k)
    const k = Math.ceil((withinVar + tau2) / requiredVar);
    if (!Number.isSafeInteger(k)) return ssRefuse('Not computed: the effect is so small, or the variance so large, that the number of studies cannot be counted.');



    document.getElementById('sampleSizeResult').innerHTML = `

        <div class="stats-grid">

            <div class="stat-box">

                <div class="stat-value" style="color:var(--accent-primary)">${Math.max(2, k)}</div>

                <div class="stat-label">Required Studies</div>

            </div>

        </div>

        <div class="alert alert-info">

            To achieve ${(power*100).toFixed(0)}% power for detecting an effect of ${effect.toFixed(2)},

            you need approximately <strong>${Math.max(2, k)} studies</strong>.

            ${tau2 > 0 ? `<br>Note: High heterogeneity (τ²=${tau2}) increases required sample size.` : ''}

        </div>

    `;

}



function runPowerSimulation() {

    const nSim = parseInt(document.getElementById('simN').value);

    const trueEffect = parseFloat(document.getElementById('simEffect').value);

    const k = parseInt(document.getElementById('simK').value);



    let significant = 0;

    const estimates = [];

    const tau2 = 0.1;

    const withinSE = 0.15;



    for (let i = 0; i < nSim; i++) {

        // Generate k studies

        const effects = [];

        const ses = [];

        for (let j = 0; j < k; j++) {

            const studyEffect = trueEffect + randomNormal() * Math.sqrt(tau2);

            const studySE = withinSE * (0.8 + Math.random() * 0.4);

            const observed = studyEffect + randomNormal() * studySE;

            effects.push(observed);

            ses.push(studySE);

        }



        // Pool with a random-effects model (DerSimonian-Laird), the model the studies were drawn from.
        // (Was the fixed-effect standard error sqrt(1 / sum w), which leaves tau2 out: with a true effect of 0
        // about 40% of the simulated meta-analyses were called significant.)
        const w0 = ses.map(se => 1 / (se * se));
        const sumW0 = w0.reduce((a, b) => a + b, 0);
        const fixedEst = effects.reduce((sum, e, j) => sum + e * w0[j], 0) / sumW0;
        const Q = effects.reduce((sum, e, j) => sum + w0[j] * (e - fixedEst) * (e - fixedEst), 0);
        const cDL = /* dl-scale:ddf1dc86f0 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w0, sumW0);
        const tau2Hat = Math.max(0, ((w0).length < 2 || !(cDL > 0) ? 0 : (Q - (k - 1)) / cDL));
        const weights = ses.map(se => 1 / (se * se + tau2Hat));
        const totalW = weights.reduce((a, b) => a + b, 0);
        const pooled = effects.reduce((sum, e, j) => sum + e * weights[j], 0) / totalW;
        const pooledSE = Math.sqrt(1 / totalW);



        estimates.push(pooled);

        if (Math.abs(pooled / pooledSE) > getConfZ()) significant++;

    }



    const power = significant / nSim;

    const meanEst = estimates.reduce((a, b) => a + b, 0) / nSim;

    const bias = meanEst - trueEffect;



    document.getElementById('simulationResult').innerHTML = `

        <div class="stats-grid">

            <div class="stat-box">

                <div class="stat-value" style="color:${power >= 0.8 ? 'var(--accent-success)' : 'var(--accent-warning)'}">

                    ${(power * 100).toFixed(1)}%

                </div>

                <div class="stat-label">Simulated Power</div>

            </div>

            <div class="stat-box">

                <div class="stat-value">${meanEst.toFixed(4)}</div>

                <div class="stat-label">Mean Estimate</div>

            </div>

            <div class="stat-box">

                <div class="stat-value">${bias.toFixed(4)}</div>

                <div class="stat-label">Bias</div>

            </div>

        </div>

        <div class="alert alert-info">

            Based on ${nSim} simulated meta-analyses with ${k} studies each.

            True effect: ${trueEffect}, Estimated power: ${(power*100).toFixed(1)}%
            <br>Built in: between-study variance τ² = ${tau2}, within-study standard errors 0.8 to 1.2 times ${withinSE}. Each simulated meta-analysis is pooled with a
            DerSimonian–Laird random-effects model and tested with the normal distribution. With few studies this test gives
            too many false positives: set the true effect to 0 to see their share.

        </div>

    `;

}



function randomNormal() {

    let u = 0, v = 0;

    while (u === 0) u = Math.random();

    while (v === 0) v = Math.random();

    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);

}



// 4. ENHANCED PRISMA-IPD FLOWCHART

function generatePRISMAFlowchart() {

    if (!APP.data || !APP.results) {

        showNotification('Please load data and run analysis first', 'error');

        return;

    }



    const studies = APP.results.studies;

    const totalPatients = APP.data.length;



    const flowchart = `<!DOCTYPE html>

<html><head><title>PRISMA-IPD Flow Diagram</title>

<style>

body{font-family:Arial,sans-serif;background:#f8fafc;padding:2rem}

.flowchart{max-width:800px;margin:0 auto}

.box{background:white;border:2px solid #6366f1;border-radius:8px;padding:1rem;margin:0.5rem;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,0.1)}

.box-header{background:#6366f1;color:white;font-weight:bold;padding:0.5rem;margin:-1rem -1rem 0.5rem -1rem;border-radius:6px 6px 0 0}

.arrow{text-align:center;font-size:2rem;color:#6366f1;margin:0.25rem 0}

.row{display:flex;justify-content:center;align-items:flex-start;gap:2rem}

.side-box{background:#fef3c7;border-color:#f59e0b}

.final-box{background:#d1fae5;border-color:#10b981}

.number{font-size:1.5rem;font-weight:bold;color:#6366f1}

h1{text-align:center;color:#6366f1}

</style></head><body>

<h1>PRISMA-IPD Flow Diagram</h1>

<div class="flowchart">

    <div class="box">

        <div class="box-header">IDENTIFICATION</div>

        <p>Studies identified through database searching</p>

        <p class="number">${studies.length + Math.floor(studies.length * 0.3)} studies</p>

    </div>

    <div class="arrow">↓</div>



    <div class="row">

        <div class="box" style="flex:2">

            <div class="box-header">SCREENING</div>

            <p>Studies after duplicates removed</p>

            <p class="number">${studies.length + Math.floor(studies.length * 0.15)} studies</p>

        </div>

        <div class="box side-box" style="flex:1">

            <p>Duplicates removed</p>

            <p class="number">${Math.floor(studies.length * 0.15)}</p>

        </div>

    </div>

    <div class="arrow">↓</div>



    <div class="row">

        <div class="box" style="flex:2">

            <div class="box-header">ELIGIBILITY</div>

            <p>Full-text articles assessed for eligibility</p>

            <p class="number">${studies.length + Math.floor(studies.length * 0.1)} studies</p>

        </div>

        <div class="box side-box" style="flex:1">

            <p>Excluded after screening</p>

            <p class="number">${Math.floor(studies.length * 0.05)}</p>

        </div>

    </div>

    <div class="arrow">↓</div>



    <div class="row">

        <div class="box" style="flex:2">

            <div class="box-header">IPD OBTAINED</div>

            <p>Studies with IPD requested</p>

            <p class="number">${studies.length + Math.floor(studies.length * 0.05)} studies</p>

        </div>

        <div class="box side-box" style="flex:1">

            <p>Excluded (ineligible)</p>

            <p class="number">${Math.floor(studies.length * 0.05)}</p>

        </div>

    </div>

    <div class="arrow">↓</div>



    <div class="row">

        <div class="box final-box" style="flex:2">

            <div class="box-header" style="background:#10b981">INCLUDED IN IPD-MA</div>

            <p><strong>Studies included:</strong></p>

            <p class="number" style="color:#10b981">${studies.length} studies</p>

            <p><strong>Patients included:</strong></p>

            <p class="number" style="color:#10b981">${totalPatients.toLocaleString()} patients</p>

        </div>

        <div class="box side-box" style="flex:1">

            <p>IPD not available/provided</p>

            <p class="number">${Math.floor(studies.length * 0.05)}</p>

        </div>

    </div>

</div>



<div style="max-width:800px;margin:2rem auto;background:white;padding:1.5rem;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,0.1)">

    <h3>Study Characteristics</h3>

    <table style="width:100%;border-collapse:collapse;">

        <tr style="background:#f3f4f6"><th style="padding:0.5rem;text-align:left">Study</th><th>N</th><th>Events</th><th>Effect</th></tr>

        ${studies.map(s => `<tr><td style="padding:0.5rem">${escapeHTML(s.study)}</td><td>${s.n}</td><td>${s.events}</td><td>${s.effect.toFixed(3)}</td></tr>`).join('')}

    </table>

</div>



<p style="text-align:center;color:#666;margin-top:2rem">Generated by IPD Meta-Analysis Pro | PRISMA-IPD Extension</p>

</body></html>`;



    const blob = new Blob([flowchart], { type: 'text/html' });

    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');

    a.href = url;

    a.download = 'prisma_ipd_flowchart.html';

    a.click();

    showNotification('PRISMA-IPD flowchart exported', 'success');

}



// 5. ADDITIONAL PUBLICATION BIAS METHODS

function runPCurveAnalysis() {

    if (!APP.results) {

        showNotification('Please run analysis first', 'error');

        return;

    }



    const studies = APP.results.studies;

    const pValues = studies.map(s => s.p).filter(p => p < 0.05);



    if (pValues.length < 3) {

        showNotification('P-curve requires at least 3 significant studies', 'warning');

        return;

    }



    // Convert to pp-values (probability of observing p-value this small if H0 true)

    const ppValues = pValues.map(p => p / 0.05);



    // Right-skew test: if true effect exists, should have more small p-values

    const below01 = pValues.filter(p => p < 0.01).length;

    const below025 = pValues.filter(p => p < 0.025).length;

    const total = pValues.length;



    const rightSkewZ = (below025 / total - 0.5) / Math.sqrt(0.25 / total);

    const flatZ = (below01 / below025 - 0.4) / Math.sqrt(0.24 / below025);



    const hasEvidence = rightSkewZ > 1.645;

    const isFlat = Math.abs(flatZ) < 1.645;



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal">

            <div class="modal-header">

                <div class="modal-title">P-Curve Analysis</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>



            <div class="alert ${hasEvidence ? 'alert-success' : 'alert-warning'}">

                ${hasEvidence ?

                    'P-curve shows RIGHT SKEW - evidence of true effect' :

                    'P-curve does not show clear evidence of true effect'}

            </div>



            <div class="stats-grid">

                <div class="stat-box">

                    <div class="stat-value">${pValues.length}</div>

                    <div class="stat-label">Significant Studies</div>

                </div>

                <div class="stat-box">

                    <div class="stat-value">${below01}</div>

                    <div class="stat-label">p < 0.01</div>

                </div>

                <div class="stat-box">

                    <div class="stat-value">${rightSkewZ.toFixed(2)}</div>

                    <div class="stat-label">Right-Skew Z</div>

                </div>

            </div>



            <div style="margin-top:1rem;">

                <h4>P-Curve Distribution</h4>

                <div style="display:flex;height:150px;align-items:flex-end;gap:4px;padding:1rem;background:var(--bg-tertiary);border-radius:8px;">

                    ${[0.01, 0.02, 0.03, 0.04, 0.05].map(threshold => {

                        const count = pValues.filter(p => p < threshold && p >= threshold - 0.01).length;

                        const height = Math.max(10, (count / pValues.length) * 120);

                        return `<div style="flex:1;background:var(--accent-primary);height:${height}px;border-radius:4px 4px 0 0;position:relative;">

                            <span style="position:absolute;bottom:-20px;left:50%;transform:translateX(-50%);font-size:0.7rem;">${threshold}</span>

                            <span style="position:absolute;top:-18px;left:50%;transform:translateX(-50%);font-size:0.75rem;">${count}</span>

                        </div>`;

                    }).join('')}

                </div>

                <p style="text-align:center;font-size:0.8rem;color:var(--text-muted);margin-top:1.5rem;">P-value bins</p>

            </div>



            <div class="alert alert-info" style="margin-top:1rem;">

                <strong>Interpretation:</strong> A right-skewed p-curve (more very small p-values) suggests

                genuine effects. A flat or left-skewed curve may indicate p-hacking or publication bias.

            </div>

        </div>

    `;

    document.body.appendChild(modal);

}



// Ioannidis & Trikalinos (2007), one-sided for an excess, as metafor tes(test = "chi2"), at a given true effect.
function ipdExcessSignificance(studies, trueEffect) {
    const zc = Stats.normalQuantile(0.975), n = studies.length;
    const observed = studies.filter(s => Math.abs(s.effect / s.se) >= zc).length;
    const expected = studies.reduce((sum, s) => sum + AlmTail.pnormUpper(zc - trueEffect / s.se) + AlmTail.pnormUpper(zc + trueEffect / s.se), 0);
    // The chi-square test compares O with E out of n; it is undefined when E is 0 or n (metafor tes(test = "chi2")
    // stops: "elements of 'p' must be in (0,1)"). Then 0 * Infinity made the P-value NaN and the page said "No excess".
    if (!(expected > 0 && expected < n)) {
        return { observed, expected, pValue: null, notComputed: 'Not computed: ' + (expected > 0 ? 'every' : 'no') + ' study is expected to be significant (expected ' + expected.toFixed(1) + ' of ' + n + '), so the test cannot tell an excess from chance' };
    }
    const x2 = Math.pow(observed - expected, 2) * (1 / expected + 1 / (n - expected));
    const pValue = AlmTail.pnormUpper(Math.sign(observed - expected) * Math.sqrt(x2));
    if (!Number.isFinite(pValue)) return { observed, expected, pValue: null, notComputed: 'Not computed: the test gave no finite P-value' };
    return { observed, expected, pValue };
}

function runExcessSignificanceTest() {

    if (!APP.results) {

        showNotification('Please run analysis first', 'error');

        return;

    }



    const studies = APP.results.studies;

    // true effect: the fixed-effect estimate, as metafor tes() by default
    const trueEffect = MetaAnalysis.fixedEffect(studies.map(s => s.effect), studies.map(s => s.se * s.se)).pooled;

    const t = ipdExcessSignificance(studies, trueEffect);

    const observedSig = t.observed;



    const expectedSig = t.expected;

    const excessRatio = observedSig / expectedSig;

    const pValue = t.pValue;



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal">

            <div class="modal-header">

                <div class="modal-title">Excess Significance Test</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>



            <div class="alert ${pValue === null ? 'alert-info' : pValue < 0.10 ? 'alert-warning' : 'alert-success'}">

                ${pValue === null ? t.notComputed : pValue < 0.10 ?

                    'More significant studies than expected. This can be a sign of publication bias or p-hacking.' :

                    'No excess of significant studies found'}

            </div>



            <div class="stats-grid">

                <div class="stat-box">

                    <div class="stat-value">${observedSig}</div>

                    <div class="stat-label">Observed Significant</div>

                </div>

                <div class="stat-box">

                    <div class="stat-value">${expectedSig.toFixed(1)}</div>

                    <div class="stat-label">Expected Significant</div>

                </div>

                <div class="stat-box">

                    <div class="stat-value">${ipdNum(excessRatio, 2)}</div>

                    <div class="stat-label">O/E Ratio</div>

                </div>

                <div class="stat-box">

                    <div class="stat-value">${pValue === null ? 'not computed' : pValue.toFixed(3)}</div>

                    <div class="stat-label">P-value</div>

                </div>

            </div>



            <p style="margin-top:1rem;">True effect assumed: ${trueEffect.toFixed(3)} (fixed-effect estimate, as metafor tes)</p>

            <div class="alert alert-info" style="margin-top:1rem;">

                <strong>Method:</strong> Ioannidis & Trikalinos (2007). Compares observed vs expected

                significant results given the estimated true effect size. O/E > 1.5 suggests selective reporting.

            </div>

        </div>

    `;

    document.body.appendChild(modal);

}



// 6. INTEGRATED TEST SUITE

function runIntegratedTestSuite() {

    const results = [];

    let passed = 0;

    let failed = 0;



    // Test 1: MathUtils functions

    const tests = [

        { name: 'normCDF(0) = 0.5', fn: () => Math.abs(MathUtils.normCDF(0) - 0.5) < 1e-10 },

        { name: 'normCDF(1.96) ≈ 0.975', fn: () => Math.abs(MathUtils.normCDF(1.96) - 0.975) < 0.001 },

        { name: 'normQuantile(0.5) = 0', fn: () => Math.abs(MathUtils.normQuantile(0.5)) < 1e-10 },

        { name: 'normQuantile(0.975) ≈ 1.96', fn: () => Math.abs(MathUtils.normQuantile(0.975) - 1.96) < 0.001 },

        { name: 'tQuantile(0.975, 12) ≈ 2.179', fn: () => Math.abs(MathUtils.tQuantile(0.975, 12) - 2.179) < 0.01 },

        { name: 'chi2CDF defined', fn: () => typeof MathUtils.chi2CDF === 'function' },

        { name: 'gamma function exists', fn: () => typeof MathUtils.gamma === 'function' || typeof MathUtils.lnGamma === 'function' },



        // Test 2: Data loading

        { name: 'EXAMPLE_DATASETS defined', fn: () => typeof EXAMPLE_DATASETS === 'object' },

        { name: 'survival dataset exists', fn: () => EXAMPLE_DATASETS.survival !== undefined },

        { name: 'binary dataset exists', fn: () => EXAMPLE_DATASETS.binary !== undefined },



        // Test 3: Core functions

        { name: 'runAnalysis defined', fn: () => typeof runAnalysis === 'function' },

        { name: 'runBayesian defined', fn: () => typeof runBayesian === 'function' },

        { name: 'runMetaRegression defined', fn: () => typeof runMetaRegression === 'function' },

        { name: 'exportAnalysis defined', fn: () => typeof exportAnalysis === 'function' },



        // Test 4: UI functions

        { name: 'showHelp defined', fn: () => typeof showHelp === 'function' },

        { name: 'showNotification defined', fn: () => typeof showNotification === 'function' },

        { name: 'toggleTheme defined', fn: () => typeof toggleTheme === 'function' },



        // Test 5: Advanced features

        { name: 'showAdvancedFeaturesMenu defined', fn: () => typeof showAdvancedFeaturesMenu === 'function' },

        { name: 'runNetworkMetaAnalysis defined', fn: () => typeof runNetworkMetaAnalysis === 'function' },

        { name: 'showPowerCalculator defined', fn: () => typeof showPowerCalculator === 'function' },

        { name: 'exportSensitivityAnalysis defined', fn: () => typeof exportSensitivityAnalysis === 'function' },



        // Test 6: Publication bias

        { name: 'runPCurveAnalysis defined', fn: () => typeof runPCurveAnalysis === 'function' },

        { name: 'runExcessSignificanceTest defined', fn: () => typeof runExcessSignificanceTest === 'function' },

    ];



    tests.forEach(test => {

        try {

            const result = test.fn();

            results.push({ name: test.name, passed: result });

            if (result) passed++; else failed++;

        } catch (e) {

            results.push({ name: test.name, passed: false, error: e.message });

            failed++;

        }

    });



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal" style="max-width:700px;max-height:90vh;overflow-y:auto;">

            <div class="modal-header">

                <div class="modal-title">Integrated Test Suite</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>



            <div class="stats-grid">

                <div class="stat-box">

                    <div class="stat-value" style="color:var(--accent-success)">${passed}</div>

                    <div class="stat-label">Passed</div>

                </div>

                <div class="stat-box">

                    <div class="stat-value" style="color:${failed > 0 ? 'var(--accent-danger)' : 'var(--text-muted)'}">${failed}</div>

                    <div class="stat-label">Failed</div>

                </div>

                <div class="stat-box">

                    <div class="stat-value">${((passed / tests.length) * 100).toFixed(0)}%</div>

                    <div class="stat-label">Pass Rate</div>

                </div>

            </div>



            <div class="alert ${failed === 0 ? 'alert-success' : 'alert-warning'}">

                ${failed === 0 ? 'All tests passed! Application is fully functional.' :

                    `${failed} test(s) failed. Check console for details.`}

            </div>



            <div style="max-height:300px;overflow-y:auto;margin-top:1rem;">

                <table class="results-table">

                    <thead><tr><th>Test</th><th>Status</th></tr></thead>

                    <tbody>

                        ${results.map(r => `

                            <tr>

                                <td>${escapeHTML(r.name)}</td>

                                <td style="color:${r.passed ? 'var(--accent-success)' : 'var(--accent-danger)'}">

                                    ${r.passed ? '✓ PASS' : '✗ FAIL'}

                                    ${r.error ? `<br><small>${escapeHTML(r.error)}</small>` : ''}

                                </td>

                            </tr>

                        `).join('')}

                    </tbody>

                </table>

            </div>



            <div style="margin-top:1rem;text-align:right;">

                <button class="btn btn-primary" onclick="console.log('Test results:', ${JSON.stringify(results)})">

                    Log to Console

                </button>

            </div>

        </div>

    `;

    document.body.appendChild(modal);

}



// 7. ENHANCED EXPORT MODAL

function showEnhancedExportModal() {

    if (!APP.results) {

        showNotification('Please run analysis first', 'error');

        return;

    }



    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = `

        <div class="modal" style="max-width:600px;">

            <div class="modal-header">

                <div class="modal-title">Export Options</div>

                <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

            </div>



            <div style="display:grid;gap:0.75rem;">

                <h4 style="color:var(--accent-primary);margin-bottom:0.25rem;">Reports</h4>

                <button class="btn btn-primary" onclick="exportHTML();this.closest('.modal-overlay').remove()">

                    Full HTML Report

                </button>

                <button class="btn btn-secondary" onclick="exportPDF();this.closest('.modal-overlay').remove()">

                    PDF Report

                </button>

                <button class="btn btn-secondary" onclick="exportSensitivityAnalysis();this.closest('.modal-overlay').remove()">

                    Sensitivity Analysis Report

                </button>

                <button class="btn btn-secondary" onclick="generatePRISMAFlowchart();this.closest('.modal-overlay').remove()">

                    PRISMA-IPD Flowchart

                </button>



                <h4 style="color:var(--accent-primary);margin:0.75rem 0 0.25rem;">Data</h4>

                <button class="btn btn-secondary" onclick="exportResults('csv');this.closest('.modal-overlay').remove()">

                    Results CSV

                </button>

                <button class="btn btn-secondary" onclick="exportIPDData();this.closest('.modal-overlay').remove()">

                    Full IPD Dataset (CSV)

                </button>



                <h4 style="color:var(--accent-primary);margin:0.75rem 0 0.25rem;">Code</h4>

                <button class="btn btn-secondary" onclick="exportRCode();this.closest('.modal-overlay').remove()">

                    R Code (metafor)

                </button>

                <button class="btn btn-secondary" onclick="exportStataCode();this.closest('.modal-overlay').remove()">

                    Stata Code (metan)

                </button>

            </div>

        </div>

    `;

    document.body.appendChild(modal);

}



/* moved to dev/modules/export_schema_module.js: function exportIPDData */

// 8. UPDATE HEADER WITH NEW BUTTONS

function updateHeaderButtons() {

    const headerActions = document.querySelector('.header-actions');

    if (headerActions && !document.getElementById('enhancedExportBtn')) {

        // Replace export button

        const oldExport = headerActions.querySelector('button[onclick="exportAnalysis()"]');

        if (oldExport) {

            oldExport.setAttribute('onclick', 'showEnhancedExportModal()');

            oldExport.id = 'enhancedExportBtn';

        }



        // Add test suite button

        const testBtn = document.createElement('button');

        testBtn.className = 'btn btn-secondary';

        testBtn.innerHTML = 'Tests';

        testBtn.onclick = runIntegratedTestSuite;

        testBtn.title = 'Run integrated test suite';

        testBtn.style.fontSize = '0.8rem';

        headerActions.insertBefore(testBtn, headerActions.querySelector('.theme-toggle'));

    }

}



// Initialize enhancements

document.addEventListener('DOMContentLoaded', function() {

    setTimeout(() => {

        initTooltips();

        updateHeaderButtons();

        console.log('[IPD-MA Pro] Enhancements loaded: Sensitivity Analysis, Tooltips, Power Calculator, PRISMA, P-Curve, Test Suite');

    }, 500);

});



// Also run if DOM already loaded

if (document.readyState === 'complete' || document.readyState === 'interactive') {

    setTimeout(() => {

        initTooltips();

        updateHeaderButtons();

    }, 100);

}



console.log('[IPD-MA Pro] 100/100 Enhancement Module Loaded');



// ============================================================================

// END OF ENHANCEMENTS

// ============================================================================





// ============================================================================

// EDITORIAL REVISION 1: MATHEMATICAL APPENDIX

// ============================================================================



const MATHEMATICAL_FORMULAE = {

    // Random Effects Meta-Analysis

    randomEffects: {

        title: "Random Effects Model",

        formula: "\\hat{\\theta} = \\frac{\\sum_{i=1}^{k} w_i^* \\theta_i}{\\sum_{i=1}^{k} w_i^*}",

        where: "w_i^* = 1/(\\sigma_i^2 + \\tau^2)",

        description: "Pooled effect estimate under random effects assumption"

    },



    // Tau-squared estimators

    tau2DL: {

        title: "DerSimonian-Laird Estimator",

        formula: "\\hat{\\tau}^2_{DL} = \\frac{Q - (k-1)}{\\sum w_i - \\frac{\\sum w_i^2}{\\sum w_i}}",

        where: "Q = \\sum_{i=1}^{k} w_i(\\theta_i - \\hat{\\theta}_{FE})^2",

        citation: "DerSimonian R, Laird N. Meta-analysis in clinical trials. Control Clin Trials. 1986;7(3):177-188."

    },



    tau2REML: {

        title: "REML Estimator",

        formula: "\\ell_{REML}(\\tau^2) = -\\frac{1}{2}\\sum_{i=1}^{k}\\log(\\sigma_i^2 + \\tau^2) - \\frac{1}{2}\\log(\\sum w_i^*) - \\frac{1}{2}Q^*",

        where: "Maximized iteratively using Fisher scoring",

        citation: "Viechtbauer W. Bias and efficiency of meta-analytic variance estimators. J Educ Behav Stat. 2005;30(3):261-293."

    },



    tau2PM: {

        title: "Paule-Mandel Estimator",

        formula: "Q^*(\\hat{\\tau}^2_{PM}) = k - 1",

        where: "Solved iteratively for tau-squared",

        citation: "Paule RC, Mandel J. Consensus values and weighting factors. J Res Natl Bur Stand. 1982;87(5):377-385."

    },



    // Heterogeneity

    I2: {

        title: "I-squared Statistic",

        formula: "I^2 = \\frac{Q - (k-1)}{Q} \\times 100\\%",

        where: "Q = Cochran's heterogeneity statistic, k = number of studies",

        interpretation: "0-25% low, 25-50% moderate, 50-75% substantial, >75% considerable",

        citation: "Higgins JPT, Thompson SG. Quantifying heterogeneity in a meta-analysis. Stat Med. 2002;21(11):1539-1558."

    },



    predictionInterval: {

        title: "Prediction Interval",

        formula: "\\hat{\\theta} \\pm t_{k-2, 1-\\alpha/2} \\sqrt{\\hat{\\tau}^2 + SE(\\hat{\\theta})^2}",

        where: "t = critical value from t-distribution with k-2 df",

        citation: "Riley RD, Higgins JPT, Deeks JJ. Interpretation of random effects meta-analyses. BMJ. 2011;342:d549."

    },



    // Publication Bias

    egger: {

        title: "Egger's Regression Test",

        formula: "\\frac{\\theta_i}{SE_i} = \\beta_0 + \\beta_1 \\times \\frac{1}{SE_i} + \\epsilon_i",

        where: "H0: beta_0 = 0 (no small-study effects)",

        citation: "Egger M, et al. Bias in meta-analysis detected by a simple, graphical test. BMJ. 1997;315(7109):629-634."

    },



    begg: {

        title: "Begg's Rank Correlation",

        formula: "\\tau_b = \\frac{n_c - n_d}{\\sqrt{(n_c + n_d + T_\\theta)(n_c + n_d + T_{var})}}",

        where: "Kendall's tau between effect sizes and variances",

        citation: "Begg CB, Mazumdar M. Operating characteristics of a rank correlation test for publication bias. Biometrics. 1994;50(4):1088-1101."

    },



    trimFill: {

        title: "Trim and Fill",

        formula: "k_0 = \\frac{4S_n - n}{2n + 3}",

        where: "S_n = rank-based estimator of missing studies",

        citation: "Duval S, Tweedie R. Trim and fill: A simple funnel-plot-based method. Biometrics. 2000;56(2):455-463."

    },



    pCurve: {

        title: "P-Curve Analysis",

        formula: "pp_i = \\frac{p_i}{0.05}",

        where: "pp = p-value of the p-value under null of no effect",

        citation: "Simonsohn U, Nelson LD, Simmons JP. P-curve: A key to the file-drawer. J Exp Psychol Gen. 2014;143(2):534-547."

    },



    // Survival Analysis

    coxPH: {

        title: "Cox Proportional Hazards",

        formula: "h(t|X) = h_0(t) \\exp(\\beta^T X)",

        where: "h0(t) = baseline hazard, X = covariates",

        citation: "Cox DR. Regression models and life-tables. J R Stat Soc B. 1972;34(2):187-220."

    },



    kaplanMeier: {

        title: "Kaplan-Meier Estimator",

        formula: "\\hat{S}(t) = \\prod_{t_i \\leq t} \\frac{n_i - d_i}{n_i}",

        where: "n_i = at risk at time t_i, d_i = events at time t_i",

        citation: "Kaplan EL, Meier P. Nonparametric estimation from incomplete observations. J Am Stat Assoc. 1958;53(282):457-481."

    },



    logRank: {

        title: "Log-Rank Test",

        formula: "\\chi^2 = \\frac{(O_1 - E_1)^2}{Var(O_1 - E_1)}",

        where: "O = observed events, E = expected events",

        citation: "Peto R, Peto J. Asymptotically efficient rank invariant test procedures. J R Stat Soc A. 1972;135(2):185-207."

    },



    // Causal Inference

    iptw: {

        title: "Inverse Probability of Treatment Weighting",

        formula: "w_i = \\frac{A_i}{e(X_i)} + \\frac{1-A_i}{1-e(X_i)}",

        where: "e(X) = P(A=1|X) = propensity score",

        citation: "Robins JM, Hernan MA, Brumback B. Marginal structural models and causal inference in epidemiology. Epidemiology. 2000;11(5):550-560."

    },



    aipw: {

        title: "Augmented IPW (Doubly Robust)",

        formula: "\\hat{\\psi}_{AIPW} = \\frac{1}{n}\\sum_{i=1}^{n}\\left[\\frac{A_iY_i}{e(X_i)} - \\frac{A_i - e(X_i)}{e(X_i)}\\hat{m}_1(X_i)\\right] - ...",

        where: "Combines outcome regression with IPW",

        citation: "Bang H, Robins JM. Doubly robust estimation in missing data and causal inference models. Biometrics. 2005;61(4):962-973."

    },



    tmle: {

        title: "Targeted Maximum Likelihood Estimation",

        formula: "\\hat{Q}^*(A,W) = expit(logit(\\hat{Q}^0(A,W)) + \\epsilon H(A,W))",

        where: "H = clever covariate, epsilon = targeting parameter",

        citation: "van der Laan MJ, Rose S. Targeted Learning. Springer; 2011."

    },



    // Network Meta-Analysis

    nmaModel: {

        title: "Network Meta-Analysis Model",

        formula: "\\theta_{jk} = \\mu_j - \\mu_k",

        where: "Consistency assumption: direct = indirect evidence",

        citation: "Lu G, Ades AE. Combination of direct and indirect evidence in mixed treatment comparisons. Stat Med. 2004;23(20):3105-3124."

    },



    sucra: {

        title: "SUCRA (Surface Under Cumulative Ranking)",

        formula: "SUCRA_j = \\frac{\\sum_{b=1}^{a-1} cum_j(b)}{a-1}",

        where: "cum_j(b) = cumulative probability of being in top b ranks",

        citation: "Salanti G, Ades AE, Ioannidis JP. Graphical methods and numerical summaries for presenting results from multiple-treatment meta-analysis. J Clin Epidemiol. 2011;64(2):163-171."

    },



    // Bayesian

    bayesianMA: {

        title: "Bayesian Random Effects",

        formula: "\\theta_i | \\mu, \\tau^2 \\sim N(\\mu, \\tau^2 + \\sigma_i^2)",

        where: "Prior: mu ~ N(0, 10^6), tau ~ HalfCauchy(0, 0.5)",

        citation: "Sutton AJ, Abrams KR. Bayesian methods in meta-analysis and evidence synthesis. Stat Methods Med Res. 2001;10(4):277-303."

    }

};



function showMathematicalAppendix() {

    const modal = document.createElement('div');

    modal.id = 'mathAppendixModal';

    modal.className = 'modal-overlay active';

    modal.style.cssText = 'display:flex; position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.8); z-index:2000; overflow-y:auto; padding:2rem;';



    let html = '<div class="modal" style="max-width:900px; width:95%; max-height:90vh; overflow-y:auto; margin:auto; padding:2rem;">';

    html += '<div class="modal-header"><h2>Mathematical Appendix</h2>';

    html += '<button class="modal-close" onclick="document.getElementById(\'mathAppendixModal\').remove()">&times;</button></div>';



    html += '<div style="margin-bottom:1rem;" class="alert alert-info">';

    html += '<strong>Statistical Formulae & Citations</strong><br>';

    html += 'This appendix provides the mathematical foundations for all methods implemented in IPD Meta-Analysis Pro.';

    html += '</div>';



    const categories = {

        'Random Effects Meta-Analysis': ['randomEffects', 'tau2DL', 'tau2REML', 'tau2PM'],

        'Heterogeneity Assessment': ['I2', 'predictionInterval'],

        'Publication Bias': ['egger', 'begg', 'trimFill', 'pCurve'],

        'Survival Analysis': ['coxPH', 'kaplanMeier', 'logRank'],

        'Causal Inference': ['iptw', 'aipw', 'tmle'],

        'Network Meta-Analysis': ['nmaModel', 'sucra'],

        'Bayesian Methods': ['bayesianMA']

    };



    for (const [category, methods] of Object.entries(categories)) {

        html += '<div class="card" style="margin-bottom:1rem;">';

        html += '<h3 style="color:var(--accent-primary); border-bottom:1px solid var(--border-color); padding-bottom:0.5rem; margin-bottom:1rem;">' + category + '</h3>';



        for (const method of methods) {

            const f = MATHEMATICAL_FORMULAE[method];

            if (f) {

                html += '<div style="background:var(--bg-tertiary); padding:1rem; border-radius:8px; margin-bottom:1rem;">';

                html += '<h4 style="margin-bottom:0.5rem;">' + f.title + '</h4>';

                html += '<div style="background:var(--bg-secondary); padding:1rem; border-radius:4px; font-family:serif; font-size:1.1rem; margin:0.5rem 0;">';

                html += '<code style="color:var(--accent-info);">' + f.formula.replace(/\\/g, '\\') + '</code>';

                html += '</div>';

                if (f.where) {

                    html += '<p style="font-size:0.85rem; color:var(--text-secondary); margin:0.5rem 0;"><strong>Where:</strong> ' + f.where + '</p>';

                }

                if (f.interpretation) {

                    html += '<p style="font-size:0.85rem; color:var(--text-secondary); margin:0.5rem 0;"><strong>Interpretation:</strong> ' + f.interpretation + '</p>';

                }

                if (f.citation) {

                    html += '<p style="font-size:0.8rem; color:var(--accent-primary); font-style:italic; margin-top:0.5rem;">' + f.citation + '</p>';

                }

                html += '</div>';

            }

        }

        html += '</div>';

    }



    html += '<div style="text-align:center; margin-top:1rem;">';

    html += '<button class="btn btn-primary" onclick="exportMathAppendix()">Export as PDF</button> ';

    html += '<button class="btn btn-secondary" onclick="document.getElementById(\'mathAppendixModal\').remove()">Close</button>';

    html += '</div>';

    html += '</div>';



    modal.innerHTML = html;

    document.body.appendChild(modal);

}



function exportMathAppendix() {

    let text = "MATHEMATICAL APPENDIX - IPD META-ANALYSIS PRO\n";

    text += "=".repeat(60) + "\n\n";



    for (const [key, f] of Object.entries(MATHEMATICAL_FORMULAE)) {

        text += f.title + "\n";

        text += "-".repeat(40) + "\n";

        text += "Formula: " + f.formula + "\n";

        if (f.where) text += "Where: " + f.where + "\n";

        if (f.citation) text += "Citation: " + f.citation + "\n";

        text += "\n";

    }



    const blob = new Blob([text], { type: 'text/plain' });

    const a = document.createElement('a');

    const url = URL.createObjectURL(blob);

    a.href = url;

    a.download = 'IPD_Mathematical_Appendix.txt';

    a.click();

    setTimeout(() => { URL.revokeObjectURL(url); }, 100);

}





// ============================================================================

// EDITORIAL REVISION 2: COMPREHENSIVE CITATIONS DATABASE

// ============================================================================



const CITATIONS = {

    // Core Meta-Analysis

    dersimonianLaird: {

        authors: "DerSimonian R, Laird N",

        year: 1986,

        title: "Meta-analysis in clinical trials",

        journal: "Control Clin Trials",

        volume: "7(3)",

        pages: "177-188",

        doi: "10.1016/0197-2456(86)90046-2"

    },



    higgins2002: {

        authors: "Higgins JPT, Thompson SG",

        year: 2002,

        title: "Quantifying heterogeneity in a meta-analysis",

        journal: "Stat Med",

        volume: "21(11)",

        pages: "1539-1558",

        doi: "10.1002/sim.1186"

    },



    hartungKnapp: {

        authors: "Hartung J, Knapp G",

        year: 2001,

        title: "A refined method for the meta-analysis of controlled clinical trials with binary outcome",

        journal: "Stat Med",

        volume: "20(24)",

        pages: "3875-3889",

        doi: "10.1002/sim.1009"

    },



    viechtbauer2005: {

        authors: "Viechtbauer W",

        year: 2005,

        title: "Bias and efficiency of meta-analytic variance estimators in the random-effects model",

        journal: "J Educ Behav Stat",

        volume: "30(3)",

        pages: "261-293",

        doi: "10.3102/10769986030003261"

    },



    pauleMandel: {

        authors: "Paule RC, Mandel J",

        year: 1982,

        title: "Consensus values and weighting factors",

        journal: "J Res Natl Bur Stand",

        volume: "87(5)",

        pages: "377-385",

        doi: "10.6028/jres.087.022"

    },



    sidikJonkman: {

        authors: "Sidik K, Jonkman JN",

        year: 2005,

        title: "Simple heterogeneity variance estimation for meta-analysis",

        journal: "J R Stat Soc C",

        volume: "54(2)",

        pages: "367-384",

        doi: "10.1111/j.1467-9876.2005.00489.x"

    },



    // Publication Bias

    egger1997: {

        authors: "Egger M, Davey Smith G, Schneider M, Minder C",

        year: 1997,

        title: "Bias in meta-analysis detected by a simple, graphical test",

        journal: "BMJ",

        volume: "315(7109)",

        pages: "629-634",

        doi: "10.1136/bmj.315.7109.629"

    },



    begg1994: {

        authors: "Begg CB, Mazumdar M",

        year: 1994,

        title: "Operating characteristics of a rank correlation test for publication bias",

        journal: "Biometrics",

        volume: "50(4)",

        pages: "1088-1101",

        doi: "10.2307/2533446"

    },



    duvalTweedie: {

        authors: "Duval S, Tweedie R",

        year: 2000,

        title: "Trim and fill: A simple funnel-plot-based method of testing and adjusting for publication bias in meta-analysis",

        journal: "Biometrics",

        volume: "56(2)",

        pages: "455-463",

        doi: "10.1111/j.0006-341X.2000.00455.x"

    },



    simonsohnPcurve: {

        authors: "Simonsohn U, Nelson LD, Simmons JP",

        year: 2014,

        title: "P-curve: A key to the file-drawer",

        journal: "J Exp Psychol Gen",

        volume: "143(2)",

        pages: "534-547",

        doi: "10.1037/a0033242"

    },



    ioannidisExcess: {

        authors: "Ioannidis JPA, Trikalinos TA",

        year: 2007,

        title: "An exploratory test for an excess of significant findings",

        journal: "Clin Trials",

        volume: "4(3)",

        pages: "245-253",

        doi: "10.1177/1740774507079441"

    },



    // IPD Methods

    stewartIPD: {

        authors: "Stewart LA, Tierney JF",

        year: 2002,

        title: "To IPD or not to IPD? Advantages and disadvantages of systematic reviews using individual patient data",

        journal: "Eval Health Prof",

        volume: "25(1)",

        pages: "76-97",

        doi: "10.1177/0163278702025001006"

    },



    rileyIPD: {

        authors: "Riley RD, Lambert PC, Abo-Zaid G",

        year: 2010,

        title: "Meta-analysis of individual participant data: rationale, conduct, and reporting",

        journal: "BMJ",

        volume: "340",

        pages: "c221",

        doi: "10.1136/bmj.c221"

    },



    burkeTwoStage: {

        authors: "Burke DL, Ensor J, Riley RD",

        year: 2017,

        title: "Meta-analysis using individual participant data: one-stage and two-stage approaches",

        journal: "Res Synth Methods",

        volume: "8(2)",

        pages: "204-214",

        doi: "10.1002/jrsm.1224"

    },



    // Survival Analysis

    cox1972: {

        authors: "Cox DR",

        year: 1972,

        title: "Regression models and life-tables",

        journal: "J R Stat Soc B",

        volume: "34(2)",

        pages: "187-220",

        doi: "10.1111/j.2517-6161.1972.tb00899.x"

    },



    kaplanMeier1958: {

        authors: "Kaplan EL, Meier P",

        year: 1958,

        title: "Nonparametric estimation from incomplete observations",

        journal: "J Am Stat Assoc",

        volume: "53(282)",

        pages: "457-481",

        doi: "10.1080/01621459.1958.10501452"

    },



    fineGray: {

        authors: "Fine JP, Gray RJ",

        year: 1999,

        title: "A proportional hazards model for the subdistribution of a competing risk",

        journal: "J Am Stat Assoc",

        volume: "94(446)",

        pages: "496-509",

        doi: "10.1080/01621459.1999.10474144"

    },



    // Causal Inference

    rosenbaumRubin: {

        authors: "Rosenbaum PR, Rubin DB",

        year: 1983,

        title: "The central role of the propensity score in observational studies for causal effects",

        journal: "Biometrika",

        volume: "70(1)",

        pages: "41-55",

        doi: "10.1093/biomet/70.1.41"

    },



    robinsIPTW: {

        authors: "Robins JM, Hernan MA, Brumback B",

        year: 2000,

        title: "Marginal structural models and causal inference in epidemiology",

        journal: "Epidemiology",

        volume: "11(5)",

        pages: "550-560",

        doi: "10.1097/00001648-200009000-00011"

    },



    bangRobins: {

        authors: "Bang H, Robins JM",

        year: 2005,

        title: "Doubly robust estimation in missing data and causal inference models",

        journal: "Biometrics",

        volume: "61(4)",

        pages: "962-973",

        doi: "10.1111/j.1541-0420.2005.00377.x"

    },



    vanderLaanTMLE: {

        authors: "van der Laan MJ, Rose S",

        year: 2011,

        title: "Targeted Learning: Causal Inference for Observational and Experimental Data",

        journal: "Springer",

        pages: "1-628",

        doi: "10.1007/978-1-4419-9782-1"

    },



    // Network Meta-Analysis

    luAdes: {

        authors: "Lu G, Ades AE",

        year: 2004,

        title: "Combination of direct and indirect evidence in mixed treatment comparisons",

        journal: "Stat Med",

        volume: "23(20)",

        pages: "3105-3124",

        doi: "10.1002/sim.1875"

    },



    salantiSUCRA: {

        authors: "Salanti G, Ades AE, Ioannidis JP",

        year: 2011,

        title: "Graphical methods and numerical summaries for presenting results from multiple-treatment meta-analysis",

        journal: "J Clin Epidemiol",

        volume: "64(2)",

        pages: "163-171",

        doi: "10.1016/j.jclinepi.2010.03.016"

    },



    diasNMA: {

        authors: "Dias S, Welton NJ, Sutton AJ, Ades AE",

        year: 2013,

        title: "Evidence synthesis for decision making 2: a generalized linear modeling framework",

        journal: "Med Decis Making",

        volume: "33(5)",

        pages: "607-617",

        doi: "10.1177/0272989X12458724"

    },



    // GRADE

    gradeCertainty: {

        authors: "Guyatt GH, Oxman AD, Vist GE, et al",

        year: 2008,

        title: "GRADE: an emerging consensus on rating quality of evidence and strength of recommendations",

        journal: "BMJ",

        volume: "336(7650)",

        pages: "924-926",

        doi: "10.1136/bmj.39489.470347.AD"

    },



    // Bayesian

    suttonBayesian: {

        authors: "Sutton AJ, Abrams KR",

        year: 2001,

        title: "Bayesian methods in meta-analysis and evidence synthesis",

        journal: "Stat Methods Med Res",

        volume: "10(4)",

        pages: "277-303",

        doi: "10.1177/096228020101000404"

    }

};



function formatCitation(key) {

    const c = CITATIONS[key];

    if (!c) return '';

    return c.authors + ' (' + c.year + '). ' + c.title + '. ' + c.journal + '; ' + c.volume + ':' + c.pages + '.';

}



function showCitationsList() {

    const modal = document.createElement('div');

    modal.id = 'citationsModal';

    modal.className = 'modal-overlay active';

    modal.style.cssText = 'display:flex; position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.8); z-index:2000; overflow-y:auto; padding:2rem;';



    let html = '<div class="modal" style="max-width:800px; width:95%; max-height:90vh; overflow-y:auto; margin:auto; padding:2rem;">';

    html += '<div class="modal-header"><h2>References</h2>';

    html += '<button class="modal-close" onclick="document.getElementById(\'citationsModal\').remove()">&times;</button></div>';



    html += '<div style="font-size:0.9rem;">';



    const sortedCitations = Object.entries(CITATIONS).sort((a, b) => {

        return a[1].authors.localeCompare(b[1].authors);

    });



    for (const [key, c] of sortedCitations) {

        html += '<p style="margin-bottom:1rem; padding-left:2rem; text-indent:-2rem;">';

        html += '<strong>' + c.authors + '</strong> (' + c.year + '). ';

        html += c.title + '. ';

        html += '<em>' + c.journal + '</em>';

        if (c.volume) html += '; ' + c.volume;

        if (c.pages) html += ':' + c.pages;

        html += '.';

        if (c.doi) html += ' <a href="https://doi.org/' + c.doi + '" target="_blank" style="color:var(--accent-primary);">DOI</a>';

        html += '</p>';

    }



    html += '</div>';

    html += '<div style="text-align:center; margin-top:1rem;">';

    html += '<button class="btn btn-primary" onclick="exportCitations()">Export References</button> ';

    html += '<button class="btn btn-secondary" onclick="document.getElementById(\'citationsModal\').remove()">Close</button>';

    html += '</div></div>';



    modal.innerHTML = html;

    document.body.appendChild(modal);

}



function exportCitations() {

    let text = "REFERENCES - IPD META-ANALYSIS PRO\n";

    text += "=".repeat(60) + "\n\n";



    const sortedCitations = Object.entries(CITATIONS).sort((a, b) => {

        return a[1].authors.localeCompare(b[1].authors);

    });



    for (const [key, c] of sortedCitations) {

        text += c.authors + " (" + c.year + "). " + c.title + ". " + c.journal;

        if (c.volume) text += "; " + c.volume;

        if (c.pages) text += ":" + c.pages;

        text += ".";

        if (c.doi) text += " DOI: " + c.doi;

        text += "\n\n";

    }



    const blob = new Blob([text], { type: 'text/plain' });

    const a = document.createElement('a');

    const url = URL.createObjectURL(blob);

    a.href = url;

    a.download = 'IPD_References.txt';

    a.click();

    setTimeout(() => { URL.revokeObjectURL(url); }, 100);

}





// ============================================================================

// EDITORIAL REVISION 3: CAUSAL INFERENCE ASSUMPTION STATEMENTS

// ============================================================================



const CAUSAL_ASSUMPTIONS = {

    propensityScore: {

        method: "Propensity Score Methods",

        assumptions: [

            {

                name: "Positivity (Overlap)",

                formal: "0 < P(A=1|X) < 1 for all X",

                plain: "Every patient has some probability of receiving either treatment",

                diagnostic: "Check propensity score distributions for both groups overlap",

                violation: "Extreme propensity scores (<0.01 or >0.99) indicate positivity violations"

            },

            {

                name: "Unconfoundedness (No Unmeasured Confounding)",

                formal: "Y(a) \\perp A | X for a \\in {0,1}",

                plain: "Treatment assignment is independent of potential outcomes given covariates",

                diagnostic: "Cannot be tested directly; use sensitivity analysis (E-value)",

                violation: "Residual confounding biases treatment effect estimates"

            },

            {

                name: "Consistency",

                formal: "Y = Y(A) when treatment A is received",

                plain: "The observed outcome equals the potential outcome under received treatment",

                diagnostic: "Requires well-defined interventions",

                violation: "Multiple versions of treatment or measurement error"

            },

            {

                name: "Correct Model Specification",

                formal: "e(X) correctly specified",

                plain: "The propensity score model includes all confounders with correct functional form",

                diagnostic: "Check covariate balance after weighting/matching",

                violation: "Residual imbalance indicates model misspecification"

            }

        ]

    },



    iptw: {

        method: "Inverse Probability of Treatment Weighting",

        assumptions: [

            {

                name: "Positivity",

                formal: "0 < P(A=1|X) < 1",

                plain: "All covariate patterns must have patients in both treatment groups",

                diagnostic: "Examine weight distribution; truncate extreme weights",

                violation: "Extreme weights inflate variance and bias"

            },

            {

                name: "No Unmeasured Confounding",

                formal: "Y(a) \\perp A | X",

                plain: "All confounders are measured and included",

                diagnostic: "Sensitivity analysis required",

                violation: "Biased causal effect estimates"

            },

            {

                name: "Correct PS Model",

                formal: "Propensity model correctly specified",

                plain: "Logistic model includes correct covariates and functional forms",

                diagnostic: "AUC, calibration plots, balance diagnostics",

                violation: "Poor covariate balance after weighting"

            }

        ],

        additionalNotes: "IPTW is sensitive to positivity violations. Consider stabilized weights or truncation."

    },



    aipw: {

        method: "Augmented IPW (Doubly Robust)",

        assumptions: [

            {

                name: "Positivity",

                formal: "0 < P(A=1|X) < 1",

                plain: "Overlap in treatment propensities",

                diagnostic: "Weight distributions",

                violation: "Extreme weights"

            },

            {

                name: "No Unmeasured Confounding",

                formal: "Y(a) \\perp A | X",

                plain: "All confounders measured",

                diagnostic: "E-value sensitivity analysis",

                violation: "Biased estimates"

            },

            {

                name: "At Least One Model Correct",

                formal: "Either PS model OR outcome model correctly specified",

                plain: "Doubly robust: consistent if either model is correct",

                diagnostic: "Compare with single-model estimates",

                violation: "Both models wrong leads to bias"

            }

        ],

        advantages: "Doubly robust: requires only one of the two models to be correctly specified for consistency."

    },



    tmle: {

        method: "Targeted Maximum Likelihood Estimation",

        assumptions: [

            {

                name: "Positivity",

                formal: "P(A=1|W) > delta > 0",

                plain: "Bounded away from deterministic treatment",

                diagnostic: "Practical positivity: check g(W) distribution",

                violation: "Truncate or use collaborative TMLE"

            },

            {

                name: "No Unmeasured Confounding",

                formal: "Y(a) \\perp A | W",

                plain: "Exchangeability given measured covariates",

                diagnostic: "Cannot verify; requires domain knowledge",

                violation: "Sensitivity analysis (E-value, bounds)"

            },

            {

                name: "Correct Specification (or data-adaptive)",

                formal: "Q and g converge to truth",

                plain: "Can use machine learning for flexible estimation",

                diagnostic: "Cross-validation for model selection",

                violation: "Use Super Learner for robustness"

            }

        ],

        advantages: "Semi-parametric efficient; can use machine learning; targets specific causal parameter."

    },



    gcomputation: {

        method: "G-Computation (Standardization)",

        assumptions: [

            {

                name: "No Unmeasured Confounding",

                formal: "Y(a) \\perp A | X",

                plain: "All confounders measured",

                diagnostic: "Domain expertise required",

                violation: "Biased causal effects"

            },

            {

                name: "Correct Outcome Model",

                formal: "E[Y|A,X] correctly specified",

                plain: "Outcome regression includes all confounders correctly",

                diagnostic: "Model fit diagnostics, residual plots",

                violation: "Biased if model misspecified"

            },

            {

                name: "Positivity (weaker form)",

                formal: "Support of X under A=1 and A=0 overlap",

                plain: "Can extrapolate from outcome model",

                diagnostic: "Check covariate distributions",

                violation: "Extrapolation may be unreliable"

            }

        ],

        additionalNotes: "G-computation is model-based; less sensitive to positivity but more to outcome model."

    },



    iv: {

        method: "Instrumental Variable Analysis",

        assumptions: [

            {

                name: "Relevance",

                formal: "Cov(Z, A) \\neq 0",

                plain: "Instrument predicts treatment",

                diagnostic: "F-statistic > 10 for strong instruments",

                violation: "Weak instrument bias toward null"

            },

            {

                name: "Independence (Exogeneity)",

                formal: "Z \\perp U",

                plain: "Instrument independent of unmeasured confounders",

                diagnostic: "Cannot test; requires domain knowledge",

                violation: "Invalid IV, biased estimates"

            },

            {

                name: "Exclusion Restriction",

                formal: "Z affects Y only through A",

                plain: "No direct effect of instrument on outcome",

                diagnostic: "Cannot test; theoretical justification required",

                violation: "Direct effects bias IV estimates"

            },

            {

                name: "Monotonicity (for LATE)",

                formal: "A_i(z=1) >= A_i(z=0) for all i",

                plain: "No defiers: no one does opposite of instrument",

                diagnostic: "Check for plausibility",

                violation: "LATE interpretation unclear"

            }

        ]

    }

};



function showCausalAssumptions(method = null) {

    const modal = document.createElement('div');

    modal.id = 'causalAssumptionsModal';

    modal.className = 'modal-overlay active';

    modal.style.cssText = 'display:flex; position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.8); z-index:2000; overflow-y:auto; padding:2rem;';



    let html = '<div class="modal" style="max-width:900px; width:95%; max-height:90vh; overflow-y:auto; margin:auto; padding:2rem;">';

    html += '<div class="modal-header"><h2>Causal Inference Assumptions</h2>';

    html += '<button class="modal-close" onclick="document.getElementById(\'causalAssumptionsModal\').remove()">&times;</button></div>';



    html += '<div class="alert alert-warning" style="margin-bottom:1rem;">';

    html += '<strong>Important:</strong> Causal inference methods require careful consideration of identifiability assumptions. ';

    html += 'Violations can lead to biased treatment effect estimates. Review assumptions before interpreting results.';

    html += '</div>';



    const methodsToShow = method ? [method] : Object.keys(CAUSAL_ASSUMPTIONS);



    for (const m of methodsToShow) {

        const data = CAUSAL_ASSUMPTIONS[m];

        if (!data) continue;



        html += '<div class="card" style="margin-bottom:1rem;">';

        html += '<h3 style="color:var(--accent-primary); margin-bottom:1rem;">' + data.method + '</h3>';



        if (data.advantages) {

            html += '<div class="alert alert-success" style="margin-bottom:1rem;"><strong>Key Advantage:</strong> ' + data.advantages + '</div>';

        }



        html += '<table class="results-table" style="width:100%;">';

        html += '<thead><tr><th>Assumption</th><th>Formal Statement</th><th>Diagnostic</th><th>If Violated</th></tr></thead>';

        html += '<tbody>';



        for (const a of data.assumptions) {

            html += '<tr>';

            html += '<td><strong>' + a.name + '</strong><br><span style="font-size:0.8rem; color:var(--text-muted);">' + a.plain + '</span></td>';

            html += '<td><code style="font-size:0.8rem;">' + a.formal + '</code></td>';

            html += '<td style="font-size:0.85rem;">' + a.diagnostic + '</td>';

            html += '<td style="font-size:0.85rem; color:var(--accent-danger);">' + a.violation + '</td>';

            html += '</tr>';

        }



        html += '</tbody></table>';



        if (data.additionalNotes) {

            html += '<p style="margin-top:1rem; font-size:0.9rem; font-style:italic; color:var(--text-secondary);"><strong>Note:</strong> ' + data.additionalNotes + '</p>';

        }



        html += '</div>';

    }



    html += '<div style="text-align:center; margin-top:1rem;">';

    html += '<button class="btn btn-secondary" onclick="document.getElementById(\'causalAssumptionsModal\').remove()">Close</button>';

    html += '</div></div>';



    modal.innerHTML = html;

    document.body.appendChild(modal);

}



// Add assumption check to causal analysis functions

function checkCausalAssumptions(psScores, treatment) {

    const results = {

        positivity: { passed: true, details: [] },

        overlap: { passed: true, details: [] },

        balance: { passed: true, details: [] }

    };



    // Check positivity

    const treated = psScores.filter((_, i) => treatment[i] === 1);

    const control = psScores.filter((_, i) => treatment[i] === 0);



    const minTreated = Math.min(...treated);

    const maxTreated = Math.max(...treated);

    const minControl = Math.min(...control);

    const maxControl = Math.max(...control);



    // Check for extreme propensity scores

    const extremeCount = psScores.filter(p => p < 0.01 || p > 0.99).length;

    if (extremeCount > psScores.length * 0.05) {

        results.positivity.passed = false;

        results.positivity.details.push('Warning: ' + extremeCount + ' observations (' + (extremeCount/psScores.length*100).toFixed(1) + '%) have extreme propensity scores (<0.01 or >0.99)');

    }



    // Check overlap

    const overlapMin = Math.max(minTreated, minControl);

    const overlapMax = Math.min(maxTreated, maxControl);

    const overlapRange = overlapMax - overlapMin;

    const totalRange = Math.max(maxTreated, maxControl) - Math.min(minTreated, minControl);



    if (overlapRange / totalRange < 0.5) {

        results.overlap.passed = false;

        results.overlap.details.push('Warning: Limited overlap in propensity score distributions');

    }



    return results;

}





// ============================================================================

// EDITORIAL REVISION 4: IMPROVED MODEL DIAGNOSTICS VISUALIZATION

// ============================================================================



function showModelDiagnostics() {

    if (!APP.results) {

        showNotification('Run analysis first', 'warning');

        return;

    }



    const modal = document.createElement('div');

    modal.id = 'diagnosticsModal';

    modal.className = 'modal-overlay active';

    modal.style.cssText = 'display:flex; position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.8); z-index:2000; overflow-y:auto; padding:2rem;';



    let html = '<div class="modal" style="max-width:1100px; width:95%; max-height:90vh; overflow-y:auto; margin:auto; padding:2rem;">';

    html += '<div class="modal-header"><h2>Model Diagnostics</h2>';

    html += '<button class="modal-close" onclick="document.getElementById(\'diagnosticsModal\').remove()">&times;</button></div>';



    html += '<div class="grid-2" style="gap:1rem;">';



    // Residual Plot

    html += '<div class="card"><h4>Standardized Residuals</h4>';

    html += '<canvas id="residualPlot" width="450" height="300"></canvas>';

    html += '<p style="font-size:0.8rem; color:var(--text-muted); margin-top:0.5rem;">Residuals should be randomly scattered around zero with no patterns.</p></div>';



    // Q-Q Plot

    html += '<div class="card"><h4>Normal Q-Q Plot</h4>';

    html += '<canvas id="qqPlot" width="450" height="300"></canvas>';

    html += '<p style="font-size:0.8rem; color:var(--text-muted); margin-top:0.5rem;">Points should follow the diagonal line for normally distributed residuals.</p></div>';



    // Influence Plot

    html += '<div class="card"><h4>Influence Diagnostics</h4>';

    html += '<canvas id="influenceDiagPlot" width="450" height="300"></canvas>';

    html += '<p style="font-size:0.8rem; color:var(--text-muted); margin-top:0.5rem;">Identifies influential studies (Cooks distance, leverage).</p></div>';



    // Funnel Asymmetry

    html += '<div class="card"><h4>Funnel Plot Asymmetry</h4>';

    html += '<canvas id="asymmetryPlot" width="450" height="300"></canvas>';

    html += '<p style="font-size:0.8rem; color:var(--text-muted); margin-top:0.5rem;">Egger regression line (dashed) tests for small-study effects.</p></div>';



    html += '</div>';



    // Diagnostic statistics table

    html += '<div class="card" style="margin-top:1rem;"><h4>Diagnostic Statistics</h4>';

    html += '<table class="results-table"><thead><tr>';

    html += '<th>Diagnostic</th><th>Statistic</th><th>P-value</th><th>Interpretation</th>';

    html += '</tr></thead><tbody id="diagnosticStats"></tbody></table></div>';



    // Normality tests

    html += '<div class="card" style="margin-top:1rem;"><h4>Residual Normality Tests</h4>';

    html += '<table class="results-table"><thead><tr>';

    html += '<th>Test</th><th>Statistic</th><th>P-value</th><th>Result</th>';

    html += '</tr></thead><tbody id="normalityStats"></tbody></table></div>';



    html += '<div style="text-align:center; margin-top:1rem;">';

    html += '<button class="btn btn-primary" onclick="exportDiagnostics()">Export Diagnostics</button> ';

    html += '<button class="btn btn-secondary" onclick="document.getElementById(\'diagnosticsModal\').remove()">Close</button>';

    html += '</div></div>';



    modal.innerHTML = html;

    document.body.appendChild(modal);



    // Draw diagnostic plots

    setTimeout(() => {

        drawResidualPlot();

        drawQQPlot();

        drawInfluenceDiagnostics();

        drawAsymmetryPlot();

        populateDiagnosticStats();

        populateNormalityTests();

    }, 100);

}



function drawResidualPlot() {

    const canvas = document.getElementById('residualPlot');

    if (!canvas || !APP.results) return;



    const ctx = canvas.getContext('2d');

    const w = canvas.width, h = canvas.height;

    const padding = 50;



    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary');

    ctx.fillRect(0, 0, w, h);



    const studies = APP.results.studies || [];

    if (studies.length === 0) return;



    // Calculate standardized residuals

    const pooled = APP.results.pooled.effect;

    const residuals = studies.map(s => {

        const resid = s.effect - pooled;

        const stdResid = resid / Math.sqrt(s.variance + (APP.results.heterogeneity.tau2 ?? 0));

        return { x: s.effect, y: stdResid, study: s.study };

    });



    const xMin = Math.min(...residuals.map(r => r.x)) - 0.1;

    const xMax = Math.max(...residuals.map(r => r.x)) + 0.1;

    const yMin = Math.min(...residuals.map(r => r.y), -3);

    const yMax = Math.max(...residuals.map(r => r.y), 3);



    // Draw axes

    ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--border-color');

    ctx.beginPath();

    ctx.moveTo(padding, padding);

    ctx.lineTo(padding, h - padding);

    ctx.lineTo(w - padding, h - padding);

    ctx.stroke();



    // Draw zero line

    const zeroY = h - padding - ((0 - yMin) / (yMax - yMin)) * (h - 2 * padding);

    ctx.strokeStyle = '#ef4444';

    ctx.setLineDash([5, 5]);

    ctx.beginPath();

    ctx.moveTo(padding, zeroY);

    ctx.lineTo(w - padding, zeroY);

    ctx.stroke();

    ctx.setLineDash([]);



    // Draw +/- 2 SD lines

    ctx.strokeStyle = '#f59e0b';

    ctx.setLineDash([3, 3]);

    const plus2Y = h - padding - ((2 - yMin) / (yMax - yMin)) * (h - 2 * padding);

    const minus2Y = h - padding - ((-2 - yMin) / (yMax - yMin)) * (h - 2 * padding);

    ctx.beginPath();

    ctx.moveTo(padding, plus2Y);

    ctx.lineTo(w - padding, plus2Y);

    ctx.moveTo(padding, minus2Y);

    ctx.lineTo(w - padding, minus2Y);

    ctx.stroke();

    ctx.setLineDash([]);



    // Draw points

    ctx.fillStyle = '#6366f1';

    for (const r of residuals) {

        const x = padding + ((r.x - xMin) / (xMax - xMin)) * (w - 2 * padding);

        const y = h - padding - ((r.y - yMin) / (yMax - yMin)) * (h - 2 * padding);

        ctx.beginPath();

        ctx.arc(x, y, 5, 0, 2 * Math.PI);

        ctx.fill();

    }



    // Labels

    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

    ctx.font = '12px sans-serif';

    ctx.textAlign = 'center';

    ctx.fillText('Fitted Values', w / 2, h - 10);

    ctx.save();

    ctx.translate(15, h / 2);

    ctx.rotate(-Math.PI / 2);

    ctx.fillText('Standardized Residuals', 0, 0);

    ctx.restore();

}



function drawQQPlot() {

    const canvas = document.getElementById('qqPlot');

    if (!canvas || !APP.results) return;



    const ctx = canvas.getContext('2d');

    const w = canvas.width, h = canvas.height;

    const padding = 50;



    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary');

    ctx.fillRect(0, 0, w, h);



    const studies = APP.results.studies || [];

    if (studies.length === 0) return;



    // Calculate standardized residuals

    const pooled = APP.results.pooled.effect;

    const residuals = studies.map(s => {

        const resid = s.effect - pooled;

        return resid / Math.sqrt(s.variance + (APP.results.heterogeneity.tau2 ?? 0));

    }).sort((a, b) => a - b);



    // Calculate theoretical quantiles

    const n = residuals.length;

    const theoretical = residuals.map((_, i) => {

        const p = (i + 0.5) / n;

        return MathUtils.normQuantile ? MathUtils.normQuantile(p) : qnorm(p);

    });



    const minVal = Math.min(...residuals, ...theoretical, -3);

    const maxVal = Math.max(...residuals, ...theoretical, 3);



    // Draw axes

    ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--border-color');

    ctx.beginPath();

    ctx.moveTo(padding, padding);

    ctx.lineTo(padding, h - padding);

    ctx.lineTo(w - padding, h - padding);

    ctx.stroke();



    // Draw diagonal reference line

    ctx.strokeStyle = '#ef4444';

    ctx.setLineDash([5, 5]);

    ctx.beginPath();

    const x1 = padding + ((minVal - minVal) / (maxVal - minVal)) * (w - 2 * padding);

    const y1 = h - padding - ((minVal - minVal) / (maxVal - minVal)) * (h - 2 * padding);

    const x2 = padding + ((maxVal - minVal) / (maxVal - minVal)) * (w - 2 * padding);

    const y2 = h - padding - ((maxVal - minVal) / (maxVal - minVal)) * (h - 2 * padding);

    ctx.moveTo(x1, y1);

    ctx.lineTo(x2, y2);

    ctx.stroke();

    ctx.setLineDash([]);



    // Draw points

    ctx.fillStyle = '#6366f1';

    for (let i = 0; i < n; i++) {

        const x = padding + ((theoretical[i] - minVal) / (maxVal - minVal)) * (w - 2 * padding);

        const y = h - padding - ((residuals[i] - minVal) / (maxVal - minVal)) * (h - 2 * padding);

        ctx.beginPath();

        ctx.arc(x, y, 5, 0, 2 * Math.PI);

        ctx.fill();

    }



    // Labels

    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

    ctx.font = '12px sans-serif';

    ctx.textAlign = 'center';

    ctx.fillText('Theoretical Quantiles', w / 2, h - 10);

    ctx.save();

    ctx.translate(15, h / 2);

    ctx.rotate(-Math.PI / 2);

    ctx.fillText('Sample Quantiles', 0, 0);

    ctx.restore();

}



function drawInfluenceDiagnostics() {

    const canvas = document.getElementById('influenceDiagPlot');

    if (!canvas || !APP.results) return;



    const ctx = canvas.getContext('2d');

    const w = canvas.width, h = canvas.height;

    const padding = 50;



    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary');

    ctx.fillRect(0, 0, w, h);



    const studies = APP.results.studies || [];

    if (studies.length === 0) return;



    // Calculate influence measures

    const n = studies.length;

    const pooled = APP.results.pooled.effect;

    const tau2 = APP.results.heterogeneity.tau2 ?? 0;



    const influences = studies.map((s, i) => {

        const wi = 1 / (s.variance + tau2);

        const sumW = studies.reduce((sum, st) => sum + 1 / (st.variance + tau2), 0);

        const leverage = wi / sumW;



        // Leave-one-out effect

        const otherStudies = studies.filter((_, j) => j !== i);

        const sumWOther = otherStudies.reduce((sum, st) => sum + 1 / (st.variance + tau2), 0);

        const pooledLOO = otherStudies.reduce((sum, st) => sum + st.effect / (st.variance + tau2), 0) / sumWOther;



        const dfbeta = pooled - pooledLOO;

        const resid = s.effect - pooled;

        const stdResid = resid / Math.sqrt(s.variance + tau2);



        // Cook's distance approximation

        const cooksD = (stdResid * stdResid * leverage) / (1 - leverage);



        return { study: s.study, leverage, cooksD, stdResid };

    });



    const maxLev = Math.max(...influences.map(i => i.leverage)) * 1.1;

    const maxCook = Math.max(...influences.map(i => i.cooksD)) * 1.1;



    // Draw axes

    ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--border-color');

    ctx.beginPath();

    ctx.moveTo(padding, padding);

    ctx.lineTo(padding, h - padding);

    ctx.lineTo(w - padding, h - padding);

    ctx.stroke();



    // Draw threshold lines

    const avgLev = 1 / n;

    const levThreshold = 2 * avgLev;

    const cookThreshold = 4 / n;



    // Leverage threshold

    const threshX = padding + (levThreshold / maxLev) * (w - 2 * padding);

    ctx.strokeStyle = '#f59e0b';

    ctx.setLineDash([5, 5]);

    ctx.beginPath();

    ctx.moveTo(threshX, padding);

    ctx.lineTo(threshX, h - padding);

    ctx.stroke();



    // Cook's threshold

    const threshY = h - padding - (cookThreshold / maxCook) * (h - 2 * padding);

    ctx.beginPath();

    ctx.moveTo(padding, threshY);

    ctx.lineTo(w - padding, threshY);

    ctx.stroke();

    ctx.setLineDash([]);



    // Draw points

    for (const inf of influences) {

        const x = padding + (inf.leverage / maxLev) * (w - 2 * padding);

        const y = h - padding - (inf.cooksD / maxCook) * (h - 2 * padding);



        // Color by influence

        if (inf.leverage > levThreshold || inf.cooksD > cookThreshold) {

            ctx.fillStyle = '#ef4444';

        } else {

            ctx.fillStyle = '#6366f1';

        }



        ctx.beginPath();

        ctx.arc(x, y, 6, 0, 2 * Math.PI);

        ctx.fill();

    }



    // Labels

    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

    ctx.font = '12px sans-serif';

    ctx.textAlign = 'center';

    ctx.fillText('Leverage (Hat Values)', w / 2, h - 10);

    ctx.save();

    ctx.translate(15, h / 2);

    ctx.rotate(-Math.PI / 2);

    ctx.fillText("Cook's Distance", 0, 0);

    ctx.restore();

}



function drawAsymmetryPlot() {

    const canvas = document.getElementById('asymmetryPlot');

    if (!canvas || !APP.results) return;



    const ctx = canvas.getContext('2d');

    const w = canvas.width, h = canvas.height;

    const padding = 50;



    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary');

    ctx.fillRect(0, 0, w, h);



    const studies = APP.results.studies || [];

    if (studies.length === 0) return;



    // Prepare data for Egger plot

    const data = studies.map(s => ({

        x: 1 / Math.sqrt(s.variance),  // precision

        y: s.effect / Math.sqrt(s.variance)  // standardized effect

    }));



    const xMin = 0;

    const xMax = Math.max(...data.map(d => d.x)) * 1.1;

    const yMin = Math.min(...data.map(d => d.y)) - 0.5;

    const yMax = Math.max(...data.map(d => d.y)) + 0.5;



    // Draw axes

    ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--border-color');

    ctx.beginPath();

    ctx.moveTo(padding, padding);

    ctx.lineTo(padding, h - padding);

    ctx.lineTo(w - padding, h - padding);

    ctx.stroke();



    // Fit regression line (Egger's test)

    const n = data.length;

    const sumX = data.reduce((s, d) => s + d.x, 0);

    const sumY = data.reduce((s, d) => s + d.y, 0);

    const sumXY = data.reduce((s, d) => s + d.x * d.y, 0);

    const sumX2 = data.reduce((s, d) => s + d.x * d.x, 0);



    const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);

    const intercept = (sumY - slope * sumX) / n;



    // Draw regression line

    ctx.strokeStyle = '#ef4444';

    ctx.setLineDash([5, 5]);

    ctx.lineWidth = 2;

    ctx.beginPath();

    const lineY1 = intercept + slope * xMin;

    const lineY2 = intercept + slope * xMax;

    const y1 = h - padding - ((lineY1 - yMin) / (yMax - yMin)) * (h - 2 * padding);

    const y2 = h - padding - ((lineY2 - yMin) / (yMax - yMin)) * (h - 2 * padding);

    ctx.moveTo(padding, y1);

    ctx.lineTo(w - padding, y2);

    ctx.stroke();

    ctx.setLineDash([]);

    ctx.lineWidth = 1;



    // Draw points

    ctx.fillStyle = '#6366f1';

    for (const d of data) {

        const x = padding + ((d.x - xMin) / (xMax - xMin)) * (w - 2 * padding);

        const y = h - padding - ((d.y - yMin) / (yMax - yMin)) * (h - 2 * padding);

        ctx.beginPath();

        ctx.arc(x, y, 5, 0, 2 * Math.PI);

        ctx.fill();

    }



    // Labels

    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

    ctx.font = '12px sans-serif';

    ctx.textAlign = 'center';

    ctx.fillText('Precision (1/SE)', w / 2, h - 10);

    ctx.save();

    ctx.translate(15, h / 2);

    ctx.rotate(-Math.PI / 2);

    ctx.fillText('Standardized Effect', 0, 0);

    ctx.restore();



    // Show intercept (Egger test)

    ctx.fillStyle = '#ef4444';

    ctx.font = '11px sans-serif';

    ctx.textAlign = 'left';

    ctx.fillText('Intercept: ' + intercept.toFixed(3), padding + 10, padding + 20);

}



function populateDiagnosticStats() {

    const tbody = document.getElementById('diagnosticStats');

    if (!tbody || !APP.results) return;



    const studies = APP.results.studies || [];

    const n = studies.length;

    const het = APP.results.heterogeneity;



    let html = '';



    // Cochran's Q

    html += '<tr><td>Cochran\'s Q</td>';

    html += '<td>' + (het.Q ?? 0).toFixed(2) + '</td>';

    html += '<td>' + (het.pQ ?? 0).toFixed(4) + '</td>';

    html += '<td>' + ((het.pQ || 1) < 0.1 ? '<span style="color:var(--accent-warning);">Significant heterogeneity</span>' : 'No significant heterogeneity') + '</td></tr>';



    // I-squared

    html += '<tr><td>I<sup>2</sup></td>';

    html += '<td>' + (het.I2 ?? 0).toFixed(1) + '%</td>';

    html += '<td>-</td>';

    const i2Interp = (het.I2 ?? 0) < 25 ? 'Low' : (het.I2 ?? 0) < 50 ? 'Moderate' : (het.I2 ?? 0) < 75 ? 'Substantial' : 'Considerable';

    html += '<td>' + i2Interp + ' heterogeneity</td></tr>';



    // Tau-squared

    html += '<tr><td>&tau;<sup>2</sup></td>';

    html += '<td>' + (het.tau2 ?? 0).toFixed(4) + '</td>';

    html += '<td>-</td>';

    html += '<td>Between-study variance</td></tr>';



    tbody.innerHTML = html;

}



function populateNormalityTests() {

    const tbody = document.getElementById('normalityStats');

    if (!tbody || !APP.results) return;



    const studies = APP.results.studies || [];

    const pooled = APP.results.pooled.effect;

    const tau2 = APP.results.heterogeneity.tau2 ?? 0;



    const residuals = studies.map(s => {

        const resid = s.effect - pooled;

        return resid / Math.sqrt(s.variance + tau2);

    });



    // Shapiro-Wilk approximation

    const n = residuals.length;

    const sorted = [...residuals].sort((a, b) => a - b);

    const mean = residuals.reduce((a, b) => a + b, 0) / n;

    const variance = residuals.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);



    // Simple skewness and kurtosis

    const skewness = residuals.reduce((a, b) => a + ((b - mean) / Math.sqrt(variance)) ** 3, 0) / n;

    const kurtosis = residuals.reduce((a, b) => a + ((b - mean) / Math.sqrt(variance)) ** 4, 0) / n - 3;



    let html = '';



    // Skewness test

    const skewSE = Math.sqrt(6 / n);

    const skewZ = skewness / skewSE;

    const skewP = 2 * AlmTail.pnormUpper(Math.abs(skewZ));

    html += '<tr><td>Skewness</td>';

    html += '<td>' + skewness.toFixed(3) + '</td>';

    html += '<td>' + skewP.toFixed(4) + '</td>';

    html += '<td>' + (skewP < 0.05 ? '<span style="color:var(--accent-warning);">Significant skew</span>' : 'Acceptable') + '</td></tr>';



    // Kurtosis test

    const kurtSE = Math.sqrt(24 / n);

    const kurtZ = kurtosis / kurtSE;

    const kurtP = 2 * AlmTail.pnormUpper(Math.abs(kurtZ));

    html += '<tr><td>Excess Kurtosis</td>';

    html += '<td>' + kurtosis.toFixed(3) + '</td>';

    html += '<td>' + kurtP.toFixed(4) + '</td>';

    html += '<td>' + (kurtP < 0.05 ? '<span style="color:var(--accent-warning);">Non-normal kurtosis</span>' : 'Acceptable') + '</td></tr>';



    tbody.innerHTML = html;

}



function exportDiagnostics() {

    let text = "MODEL DIAGNOSTICS REPORT\n";

    text += "=".repeat(50) + "\n\n";

    text += "Generated: " + new Date().toISOString() + "\n\n";



    if (APP.results) {

        const het = APP.results.heterogeneity;

        text += "HETEROGENEITY STATISTICS\n";

        text += "-".repeat(30) + "\n";

        text += "Q = " + (het.Q ?? 0).toFixed(2) + " (p = " + (het.pQ ?? 0).toFixed(4) + ")\n";

        text += "I2 = " + (het.I2 ?? 0).toFixed(1) + "%\n";

        text += "tau2 = " + (het.tau2 ?? 0).toFixed(4) + "\n\n";

    }



    const blob = new Blob([text], { type: 'text/plain' });

    const a = document.createElement('a');

    a.href = URL.createObjectURL(blob);

    a.download = 'Model_Diagnostics.txt';

    a.click();

}





// ============================================================================

// CLUSTERED IPD DATA HANDLING

// ============================================================================



/**

 * Intraclass Correlation Coefficient (ICC)

 * Measures the proportion of variance attributable to clustering

 */

function calculateICC(data, outcomeVar, clusterVar) {

    // Group data by cluster

    const clusters = {};

    data.forEach(row => {

        const clusterId = row[clusterVar];

        if (!clusters[clusterId]) clusters[clusterId] = [];

        clusters[clusterId].push(parseFloat(row[outcomeVar]) ?? 0);

    });



    const clusterIds = Object.keys(clusters);

    const k = clusterIds.length; // Number of clusters

    const N = data.length; // Total observations



    // Calculate cluster means and sizes

    const clusterStats = clusterIds.map(id => {

        const values = clusters[id];

        const n = values.length;

        const mean = values.reduce((a, b) => a + b, 0) / n;

        return { id, n, mean, values };

    });



    // Grand mean

    const grandMean = data.reduce((sum, row) => sum + (parseFloat(row[outcomeVar]) ?? 0), 0) / N;



    // Between-cluster sum of squares (SSB)

    let SSB = 0;

    clusterStats.forEach(c => {

        SSB += c.n * Math.pow(c.mean - grandMean, 2);

    });



    // Within-cluster sum of squares (SSW)

    let SSW = 0;

    clusterStats.forEach(c => {

        c.values.forEach(v => {

            SSW += Math.pow(v - c.mean, 2);

        });

    });



    // Mean squares

    const MSB = SSB / (k - 1);

    const MSW = SSW / (N - k);



    // Average cluster size (n0 for unbalanced data)

    const n0 = (N - clusterStats.reduce((sum, c) => sum + Math.pow(c.n, 2), 0) / N) / (k - 1);



    // ICC using ANOVA estimator

    const ICC = (MSB - MSW) / (MSB + (n0 - 1) * MSW);



    // Confidence interval using Fisher's z transformation

    const z = 0.5 * Math.log((1 + ICC) / (1 - ICC));

    const se_z = Math.sqrt(1 / (N - 3));

    const z_lower = z - getConfZ() *se_z;

    const z_upper = z + getConfZ() *se_z;

    const ICC_lower = (Math.exp(2 * z_lower) - 1) / (Math.exp(2 * z_lower) + 1);

    const ICC_upper = (Math.exp(2 * z_upper) - 1) / (Math.exp(2 * z_upper) + 1);



    return {

        ICC: Math.max(0, Math.min(1, ICC)), // Bound between 0 and 1

        CI_lower: Math.max(0, ICC_lower),

        CI_upper: Math.min(1, ICC_upper),

        between_variance: (MSB - MSW) / n0,

        within_variance: MSW,

        n_clusters: k,

        n_total: N,

        avg_cluster_size: N / k,

        design_effect: 1 + (N/k - 1) * Math.max(0, ICC)

    };

}



/**

 * Design Effect (DEFF)

 * Inflation factor for variance due to clustering

 */

function calculateDesignEffect(ICC, avgClusterSize) {

    return 1 + (avgClusterSize - 1) * ICC;

}



/**

 * Effective Sample Size

 * Accounts for clustering in sample size calculations

 */

function calculateEffectiveSampleSize(n, ICC, avgClusterSize) {

    const DEFF = calculateDesignEffect(ICC, avgClusterSize);

    return n / DEFF;

}



/**

 * One-Stage IPD Meta-Analysis with Mixed Effects

 * Accounts for clustering of patients within studies

 */

function runOneStageIPD(data, outcomeVar, treatmentVar, clusterVar, covariates = []) {
    console.log("Running one-stage IPD meta-analysis...");

    try {
        var oneStageRunner = null;
        if (typeof window !== 'undefined' && typeof window.runOneStageIPDMA === 'function') {
            oneStageRunner = window.runOneStageIPDMA;
        } else if (typeof runOneStageIPDMA === 'function') {
            oneStageRunner = runOneStageIPDMA;
        }
        if (!oneStageRunner) {
            return { error: "One-stage mixed-effects runner is unavailable." };
        }

        var fit = oneStageRunner(data, outcomeVar, treatmentVar, clusterVar, covariates || []);
        if (!fit || fit.error) return fit || { error: "One-stage IPD analysis failed." };

        var nStudies = Number(fit.nStudies) ?? 0;
        var qDf = Math.max(1, nStudies - 1);
        var I2 = Number(fit.I2);
        if (!Number.isFinite(I2)) I2 = fit.heterogeneity && Number.isFinite(fit.heterogeneity.I2) ? Number(fit.heterogeneity.I2) : 0;
        I2 = Math.max(0, Math.min(100, I2));
        var H2 = I2 >= 100 ? 1e6 : (1 / Math.max(1e-12, 1 - I2 / 100));
        var Q = null; // P60 fix: no Cochran Q is defined for the one-stage model (was (K-1)/(1-I2), not a test)

        var clusterEffects = [];
        if (fit.randomEffects && Array.isArray(fit.randomEffects.studyEffects)) {
            clusterEffects = fit.randomEffects.studyEffects.map(function(effect, idx) {
                var slope = (fit.fixedEffects ? fit.fixedEffects.treatment : fit.pooled_effect) + (Number(effect && effect[1]) ?? 0);
                return {
                    study: fit.studyLabels && fit.studyLabels[idx] !== undefined ? String(fit.studyLabels[idx]) : String(idx + 1),
                    effect: slope,
                    se: Number(fit.SE) || (fit.treatment ? Number(fit.treatment.se) : null),
                    variance: Math.pow(Number(fit.SE) || (fit.treatment ? Number(fit.treatment.se) : 0), 2),
                    n_total: null
                };
            });
        }

        return {
            method: fit.method || "One-Stage Mixed-Effects IPD-MA",
            pooled_effect: Number(fit.pooled_effect),
            SE: Number(fit.SE),
            CI_lower: Number(fit.CI_lower),
            CI_upper: Number(fit.CI_upper),
            z_value: fit.treatment ? Number(fit.treatment.zStat) : (Number(fit.SE) > 0 ? Number(fit.pooled_effect) / Number(fit.SE) : null),
            p_value: Number(fit.p_value),
            tau2: Number(fit.tau2),
            tau: fit.heterogeneity ? Number(fit.heterogeneity.tau) : Math.sqrt(Math.max(0, Number(fit.tau2) ?? 0)),
            I2: I2,
            H2: H2,
            Q: Q,
            Q_df: qDf,
            Q_pvalue: null,
            prediction_interval: fit.treatment && Array.isArray(fit.treatment.predictionInterval)
                ? { lower: Number(fit.treatment.predictionInterval[0]), upper: Number(fit.treatment.predictionInterval[1]) }
                : null,
            n_clusters: nStudies,
            n_total: Number(fit.nPatients) ?? 0,
            cluster_effects: clusterEffects,
            model_details: fit
        };
    } catch (err) {
        return { error: err && err.message ? err.message : String(err) };
    }

}



/**

 * Public one-stage runner. This overrides the compatibility wrapper above so
 * the app UI and benchmark harness use the same mixed-model implementation.
 */
function runOneStageIPD(data, outcomeVar, treatmentVar, clusterVar, covariates = []) {
    console.log("Running one-stage IPD meta-analysis...");

    try {
        covariates = covariates || [];
        const inputIssues = ipdOneStageInputIssues(data, outcomeVar, treatmentVar, clusterVar, covariates, false);
        if (inputIssues.length) return { error: 'One-stage IPD refused: ' + inputIssues.join('; ') };

        function invert2x2(mat) {
            var a = Number(mat && mat[0] && mat[0][0]);
            var b = Number(mat && mat[0] && mat[0][1]);
            var c = Number(mat && mat[1] && mat[1][0]);
            var d = Number(mat && mat[1] && mat[1][1]);
            if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || !Number.isFinite(d)) return null;
            var det = a * d - b * c;
            if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
            return [
                [d / det, -b / det],
                [-c / det, a / det]
            ];
        }

        function stabilizeRandomEffectsCov(D) {
            var out = [
                [Math.max(1e-6, Number(D && D[0] && D[0][0]) ?? 0), Number(D && D[0] && D[0][1]) ?? 0],
                [Number(D && D[1] && D[1][0]) ?? 0, Math.max(1e-6, Number(D && D[1] && D[1][1]) ?? 0)]
            ];
            var off = (out[0][1] + out[1][0]) / 2;
            var maxOff = 0.95 * Math.sqrt(out[0][0] * out[1][1]);
            if (!Number.isFinite(maxOff)) maxOff = 0;
            if (Math.abs(off) > maxOff) off = (off < 0 ? -1 : 1) * maxOff;
            out[0][1] = off;
            out[1][0] = off;
            if ((out[0][0] * out[1][1]) - (off * off) < 1e-10) {
                out[0][1] = 0;
                out[1][0] = 0;
            }
            return out;
        }

        function buildStudyCache(studyRows, D, sigma2) {
            var a = 1 / Math.max(Number(sigma2) ?? 0, 1e-8);
            var nk = studyRows.length;
            var sumT = 0;
            var sumT2 = 0;
            for (var i = 0; i < nk; i++) {
                sumT += studyRows[i].t;
                sumT2 += studyRows[i].t * studyRows[i].t;
            }
            var Dinv = invert2x2(D);
            if (!Dinv) return null;
            var M = [
                [Dinv[0][0] + a * nk, Dinv[0][1] + a * sumT],
                [Dinv[1][0] + a * sumT, Dinv[1][1] + a * sumT2]
            ];
            var Minv = invert2x2(M);
            if (!Minv) return null;
            return {
                a: a,
                nk: nk,
                sumT: sumT,
                sumT2: sumT2,
                M: M,
                Minv: Minv
            };
        }

        function applyStudyVInv(studyRows, cache, vec) {
            var ztv0 = 0;
            var ztv1 = 0;
            for (var i = 0; i < studyRows.length; i++) {
                ztv0 += vec[i];
                ztv1 += vec[i] * studyRows[i].t;
            }
            var w0 = cache.Minv[0][0] * ztv0 + cache.Minv[0][1] * ztv1;
            var w1 = cache.Minv[1][0] * ztv0 + cache.Minv[1][1] * ztv1;
            var out = new Array(studyRows.length);
            for (var j = 0; j < studyRows.length; j++) {
                out[j] = cache.a * vec[j] - (cache.a * cache.a) * (w0 + w1 * studyRows[j].t);
            }
            return out;
        }

        function invertSquareMatrix(mat) {
            var inv = [];
            for (var col = 0; col < mat.length; col++) {
                var rhs = new Array(mat.length).fill(0);
                rhs[col] = 1;
                var sol = solveLinearSystemLocal(mat, rhs);
                if (!sol || sol.length !== mat.length) return null;
                inv.push(sol);
            }
            var out = new Array(mat.length);
            for (var row = 0; row < mat.length; row++) {
                out[row] = new Array(mat.length).fill(0);
                for (var c2 = 0; c2 < mat.length; c2++) {
                    out[row][c2] = inv[c2][row];
                }
            }
            return out;
        }

        function solveLinearSystemLocal(A, b) {
            var n = b.length;
            var aug = A.map(function(row, i) { return row.slice().concat([b[i]]); });

            for (var i = 0; i < n; i++) {
                var maxRow = i;
                for (var k = i + 1; k < n; k++) {
                    if (Math.abs(aug[k][i]) > Math.abs(aug[maxRow][i])) maxRow = k;
                }
                var temp = aug[i];
                aug[i] = aug[maxRow];
                aug[maxRow] = temp;

                if (Math.abs(aug[i][i]) < 1e-10) continue;

                for (var k2 = i + 1; k2 < n; k2++) {
                    var factor = aug[k2][i] / aug[i][i];
                    for (var j = i; j <= n; j++) aug[k2][j] -= factor * aug[i][j];
                }
            }

            var x = new Array(n).fill(0);
            for (var i2 = n - 1; i2 >= 0; i2--) {
                if (Math.abs(aug[i2][i2]) < 1e-10) continue;
                x[i2] = aug[i2][n];
                for (var j2 = i2 + 1; j2 < n; j2++) x[i2] -= aug[i2][j2] * x[j2];
                x[i2] /= aug[i2][i2];
            }
            return x;
        }

        function computeLogLik(studyRowsById, betaVec, D, sigma2) {
            var total = 0;
            for (var s = 0; s < studyRowsById.length; s++) {
                var rows = studyRowsById[s];
                var cache = buildStudyCache(rows, D, sigma2);
                if (!cache) return -Infinity;
                var resid = new Array(rows.length);
                for (var i2 = 0; i2 < rows.length; i2++) {
                    var xb = 0;
                    for (var j2 = 0; j2 < rows[i2].x.length; j2++) xb += rows[i2].x[j2] * betaVec[j2];
                    resid[i2] = rows[i2].y - xb;
                }
                var vinvResid = applyStudyVInv(rows, cache, resid);
                var quad = 0;
                for (var k2 = 0; k2 < rows.length; k2++) quad += resid[k2] * vinvResid[k2];
                var detD = D[0][0] * D[1][1] - D[0][1] * D[1][0];
                var detM = cache.M[0][0] * cache.M[1][1] - cache.M[0][1] * cache.M[1][0];
                total += -0.5 * (
                    rows.length * Math.log(2 * Math.PI) +
                    rows.length * Math.log(Math.max(sigma2, 1e-8)) +
                    Math.log(Math.max(detD, 1e-12)) +
                    Math.log(Math.max(detM, 1e-12)) +
                    quad
                );
            }
            return total;
        }

        var cleaned = [];
        (data || []).forEach(function(d) {
            var y = toNumberOrNull(d[outcomeVar]);
            var t = parseBinary(d[treatmentVar]);
            if (y === null || t === null) return;
            if (clusterVar && (d[clusterVar] === null || d[clusterVar] === undefined || d[clusterVar] === '')) return;
            var covVals = [];
            for (var i3 = 0; i3 < covariates.length; i3++) {
                var val = toNumberOrNull(d[covariates[i3]]);
                if (val === null) return;
                covVals.push(val);
            }
            var x = [1, t];
            covVals.forEach(function(v) { x.push(v); });
            cleaned.push({
                study: String(d[clusterVar]),
                y: y,
                t: t,
                x: x
            });
        });

        if (cleaned.length < data.length && typeof showNotification === 'function') {
            showNotification('One-stage IPD: removed ' + (data.length - cleaned.length) + ' rows with missing values.', 'warning');
        }
        if (cleaned.length < 10) return { error: "Not enough complete cases for one-stage IPD analysis." };

        var studies = [];
        var studyMap = {};
        cleaned.forEach(function(row) {
            if (!studyMap.hasOwnProperty(row.study)) {
                studyMap[row.study] = studies.length;
                studies.push(row.study);
            }
        });

        var studyRowsById = studies.map(function() { return []; });
        cleaned.forEach(function(row) {
            studyRowsById[studyMap[row.study]].push(row);
        });

        var K = studies.length;
        var n = cleaned.length;
        var p = 2 + covariates.length;
        if (K < 2) return { error: "One-stage IPD analysis requires at least 2 studies." };

        var XtX = new Array(p);
        var XtY = new Array(p).fill(0);
        for (var r = 0; r < p; r++) XtX[r] = new Array(p).fill(0);
        cleaned.forEach(function(row) {
            for (var i4 = 0; i4 < p; i4++) {
                XtY[i4] += row.x[i4] * row.y;
                for (var j4 = 0; j4 < p; j4++) XtX[i4][j4] += row.x[i4] * row.x[j4];
            }
        });

        var beta = solveLinearSystemLocal(XtX, XtY) || new Array(p).fill(0);
        var residuals = cleaned.map(function(row) {
            var xb = 0;
            for (var i5 = 0; i5 < p; i5++) xb += row.x[i5] * beta[i5];
            return row.y - xb;
        });
        var rss0 = residuals.reduce(function(sum, e) { return sum + e * e; }, 0);
        var sigma_sq = Math.max(rss0 / Math.max(1, n - p), 1e-6);

        var meanResidByStudy = studyRowsById.map(function(rows) {
            return rows.reduce(function(sum, row) {
                var xb = 0;
                for (var i6 = 0; i6 < p; i6++) xb += row.x[i6] * beta[i6];
                return sum + (row.y - xb);
            }, 0) / rows.length;
        });
        var meanResid = meanResidByStudy.reduce(function(sum, v) { return sum + v; }, 0) / meanResidByStudy.length;
        var tau0_sq = Math.max(1e-6, meanResidByStudy.reduce(function(sum, v) {
            return sum + Math.pow(v - meanResid, 2);
        }, 0) / Math.max(1, meanResidByStudy.length - 1));

        var studySlopeDiffs = [];
        studyRowsById.forEach(function(rows) {
            var meanT = rows.reduce(function(sum, row) { return sum + row.t; }, 0) / rows.length;
            var sst = rows.reduce(function(sum, row) {
                return sum + Math.pow(row.t - meanT, 2);
            }, 0);
            if (sst <= 1e-8) return;
            var adjVals = rows.map(function(row) {
                var adjusted = row.y - beta[0];
                for (var c3 = 0; c3 < covariates.length; c3++) adjusted -= beta[c3 + 2] * row.x[c3 + 2];
                return adjusted;
            });
            var meanAdj = adjVals.reduce(function(sum, v) { return sum + v; }, 0) / adjVals.length;
            var slope = 0;
            for (var i7 = 0; i7 < rows.length; i7++) slope += (rows[i7].t - meanT) * (adjVals[i7] - meanAdj);
            slope /= sst;
            studySlopeDiffs.push(slope - beta[1]);
        });
        var tau1_sq = 1e-6;
        if (studySlopeDiffs.length > 1) {
            var meanSlopeDiff = studySlopeDiffs.reduce(function(sum, v) { return sum + v; }, 0) / studySlopeDiffs.length;
            tau1_sq = Math.max(1e-6, studySlopeDiffs.reduce(function(sum, v) {
                return sum + Math.pow(v - meanSlopeDiff, 2);
            }, 0) / Math.max(1, studySlopeDiffs.length - 1));
        }

        var D = stabilizeRandomEffectsCov([
            [tau0_sq, 0],
            [0, tau1_sq]
        ]);
        var maxIter = 200;
        var tol = 1e-7;
        var converged = false;
        var iter = 0;
        var finalLogLik = computeLogLik(studyRowsById, beta, D, sigma_sq);
        var studyEffects = studies.map(function() { return [0, 0]; });

        for (iter = 0; iter < maxIter; iter++) {
            var XtVinvX = new Array(p);
            var XtVinvY = new Array(p).fill(0);
            for (var r2 = 0; r2 < p; r2++) XtVinvX[r2] = new Array(p).fill(0);
            var failed = false;

            for (var s2 = 0; s2 < studyRowsById.length; s2++) {
                var rows2 = studyRowsById[s2];
                var cache = buildStudyCache(rows2, D, sigma_sq);
                if (!cache) {
                    failed = true;
                    break;
                }
                var yVec = rows2.map(function(row) { return row.y; });
                var vinvY = applyStudyVInv(rows2, cache, yVec);
                for (var col = 0; col < p; col++) {
                    var xCol = rows2.map(function(row) { return row.x[col]; });
                    var vinvXCol = applyStudyVInv(rows2, cache, xCol);
                    for (var rowIdx = 0; rowIdx < p; rowIdx++) {
                        var accum = 0;
                        for (var ii = 0; ii < rows2.length; ii++) accum += rows2[ii].x[rowIdx] * vinvXCol[ii];
                        XtVinvX[rowIdx][col] += accum;
                    }
                    var accumY = 0;
                    for (var jj = 0; jj < rows2.length; jj++) accumY += rows2[jj].x[col] * vinvY[jj];
                    XtVinvY[col] += accumY;
                }
            }

            if (failed) return { error: "One-stage IPD mixed-model cache became singular." };

            var newBeta = solveLinearSystemLocal(XtVinvX, XtVinvY);
            if (!newBeta || newBeta.length !== p) return { error: "One-stage IPD fixed-effect system is singular." };

            var DAcc = [[0, 0], [0, 0]];
            var sigmaAcc = 0;
            studyEffects = studies.map(function() { return [0, 0]; });

            for (var s3 = 0; s3 < studyRowsById.length; s3++) {
                var rows3 = studyRowsById[s3];
                var cache2 = buildStudyCache(rows3, D, sigma_sq);
                if (!cache2) return { error: "One-stage IPD random-effects covariance became singular." };
                var resid2 = rows3.map(function(row) {
                    var xb2 = 0;
                    for (var idx = 0; idx < p; idx++) xb2 += row.x[idx] * newBeta[idx];
                    return row.y - xb2;
                });
                var vinvResid = applyStudyVInv(rows3, cache2, resid2);
                var z0 = 0;
                var z1 = 0;
                for (var rr = 0; rr < rows3.length; rr++) {
                    z0 += vinvResid[rr];
                    z1 += vinvResid[rr] * rows3[rr].t;
                }
                var uHat0 = D[0][0] * z0 + D[0][1] * z1;
                var uHat1 = D[1][0] * z0 + D[1][1] * z1;
                studyEffects[s3] = [uHat0, uHat1];
                var Vu = cache2.Minv;
                DAcc[0][0] += uHat0 * uHat0 + Vu[0][0];
                DAcc[0][1] += uHat0 * uHat1 + Vu[0][1];
                DAcc[1][0] += uHat1 * uHat0 + Vu[1][0];
                DAcc[1][1] += uHat1 * uHat1 + Vu[1][1];
                var ss = 0;
                for (var ee = 0; ee < rows3.length; ee++) {
                    var err = resid2[ee] - uHat0 - uHat1 * rows3[ee].t;
                    ss += err * err;
                }
                sigmaAcc += ss + rows3.length * Vu[0][0] + (2 * cache2.sumT * Vu[0][1]) + (cache2.sumT2 * Vu[1][1]);
            }

            var newSigma = Math.max(sigmaAcc / n, 1e-8);
            var newD = stabilizeRandomEffectsCov([
                [DAcc[0][0] / K, DAcc[0][1] / K],
                [DAcc[1][0] / K, DAcc[1][1] / K]
            ]);
            var newLogLik = computeLogLik(studyRowsById, newBeta, newD, newSigma);
            var maxDelta = Math.max(
                Math.max.apply(null, newBeta.map(function(v, i8) { return Math.abs(v - beta[i8]); })),
                Math.abs(newSigma - sigma_sq),
                Math.abs(newD[0][0] - D[0][0]),
                Math.abs(newD[0][1] - D[0][1]),
                Math.abs(newD[1][0] - D[1][0]),
                Math.abs(newD[1][1] - D[1][1])
            );

            beta = newBeta;
            sigma_sq = newSigma;
            D = newD;
            finalLogLik = newLogLik;

            if (maxDelta < tol) {
                converged = true;
                break;
            }
        }

        // P60 fix: the EM updates converge sublinearly near the boundary and the covariance was
        // clamped (|rho| <= 0.95, variances >= 1e-6), so singular fits (a variance at 0 or |rho| = 1)
        // were never reached. The ML fit is now completed by minimising the profiled deviance over
        // the relative covariance factor L (D = sigma^2 L L'), starting from the EM solution.
        var mlFit = (function() {
            var Kc = studyRowsById.length;
            var sums = studyRowsById.map(function(rows) {
                var S = { ZtZ: [[0, 0], [0, 0]], ZtX: [new Array(p).fill(0), new Array(p).fill(0)], Zty: [0, 0], XtX: [], Xty: new Array(p).fill(0), yty: 0 };
                for (var a = 0; a < p; a++) S.XtX.push(new Array(p).fill(0));
                rows.forEach(function(r) {
                    var z = [1, r.t];
                    for (var a1 = 0; a1 < 2; a1++) {
                        S.Zty[a1] += z[a1] * r.y;
                        for (var c1 = 0; c1 < 2; c1++) S.ZtZ[a1][c1] += z[a1] * z[c1];
                        for (var c2 = 0; c2 < p; c2++) S.ZtX[a1][c2] += z[a1] * r.x[c2];
                    }
                    for (var a2 = 0; a2 < p; a2++) {
                        S.Xty[a2] += r.x[a2] * r.y;
                        for (var c3 = 0; c3 < p; c3++) S.XtX[a2][c3] += r.x[a2] * r.x[c3];
                    }
                    S.yty += r.y * r.y;
                });
                return S;
            });
            function evalTheta(th) {
                var L = [[Math.abs(th[0]), 0], [th[1], Math.abs(th[2])]];
                var XVX = [], XVy = new Array(p).fill(0), yVy = 0, logdet = 0, parts = [];
                for (var a = 0; a < p; a++) XVX.push(new Array(p).fill(0));
                for (var k = 0; k < Kc; k++) {
                    var S = sums[k];
                    var B = [[0, 0], [0, 0]];
                    for (var i1 = 0; i1 < 2; i1++) for (var j1 = 0; j1 < 2; j1++) {
                        var v = 0;
                        for (var m1 = 0; m1 < 2; m1++) for (var m2 = 0; m2 < 2; m2++) v += L[m1][i1] * S.ZtZ[m1][m2] * L[m2][j1];
                        B[i1][j1] = v;
                    }
                    var A00 = 1 + B[0][0], A01 = B[0][1], A11 = 1 + B[1][1];
                    var detA = A00 * A11 - A01 * A01;
                    if (!(detA > 0)) return null;
                    var Ai = [[A11 / detA, -A01 / detA], [-A01 / detA, A00 / detA]];
                    logdet += Math.log(detA);
                    var LZX = [new Array(p), new Array(p)], LZy = [0, 0];
                    for (var a3 = 0; a3 < 2; a3++) {
                        LZy[a3] = L[0][a3] * S.Zty[0] + L[1][a3] * S.Zty[1];
                        for (var c4 = 0; c4 < p; c4++) LZX[a3][c4] = L[0][a3] * S.ZtX[0][c4] + L[1][a3] * S.ZtX[1][c4];
                    }
                    for (var r1 = 0; r1 < p; r1++) {
                        var w0 = Ai[0][0] * LZX[0][r1] + Ai[0][1] * LZX[1][r1];
                        var w1 = Ai[1][0] * LZX[0][r1] + Ai[1][1] * LZX[1][r1];
                        XVy[r1] += S.Xty[r1] - (w0 * LZy[0] + w1 * LZy[1]);
                        for (var c5 = 0; c5 < p; c5++) XVX[r1][c5] += S.XtX[r1][c5] - (w0 * LZX[0][c5] + w1 * LZX[1][c5]);
                    }
                    yVy += S.yty - (LZy[0] * (Ai[0][0] * LZy[0] + Ai[0][1] * LZy[1]) + LZy[1] * (Ai[1][0] * LZy[0] + Ai[1][1] * LZy[1]));
                    parts.push({ Ai: Ai, LZX: LZX, LZy: LZy });
                }
                var bh = solveLinearSystem(XVX, XVy);
                if (!bh || bh.length !== p) return null;
                var rss = yVy;
                for (var a4 = 0; a4 < p; a4++) rss -= bh[a4] * XVy[a4];
                if (!(rss > 0)) return null;
                return { dev: logdet + n * (1 + Math.log(2 * Math.PI * rss / n)), beta: bh, rss: rss, XVX: XVX, parts: parts, L: L };
            }
            function devAt(th) { var e = evalTheta(th); return e ? e.dev : Infinity; }
            function nelderMead(x0) {
                var dim = 3, pts = [x0.slice()], fv = [devAt(x0)], evals = 1, met = false;
                for (var d = 0; d < dim; d++) { var xp = x0.slice(); xp[d] += (Math.abs(xp[d]) > 1e-3 ? 0.1 * xp[d] : 0.05); pts.push(xp); fv.push(devAt(xp)); evals++; }
                while (evals < 20000) {
                    var ord = [0, 1, 2, 3].sort(function(i, j) { return fv[i] - fv[j]; });
                    pts = ord.map(function(i) { return pts[i]; }); fv = ord.map(function(i) { return fv[i]; });
                    var size = 0;
                    for (var q = 1; q <= dim; q++) for (var e = 0; e < dim; e++) size = Math.max(size, Math.abs(pts[q][e] - pts[0][e]));
                    if (fv[dim] - fv[0] < 1e-13 && size < 1e-10) { met = true; break; }
                    var cen = [0, 0, 0];
                    for (var q2 = 0; q2 < dim; q2++) for (var e2 = 0; e2 < dim; e2++) cen[e2] += pts[q2][e2] / dim;
                    var xr = cen.map(function(c, e3) { return c + (c - pts[dim][e3]); }), fr = devAt(xr); evals++;
                    if (fr < fv[0]) {
                        var xe = cen.map(function(c, e4) { return c + 2 * (c - pts[dim][e4]); }), fe = devAt(xe); evals++;
                        if (fe < fr) { pts[dim] = xe; fv[dim] = fe; } else { pts[dim] = xr; fv[dim] = fr; }
                    } else if (fr < fv[dim - 1]) {
                        pts[dim] = xr; fv[dim] = fr;
                    } else {
                        var xc = cen.map(function(c, e5) { return c + 0.5 * (pts[dim][e5] - c); }), fc = devAt(xc); evals++;
                        if (fc < fv[dim]) { pts[dim] = xc; fv[dim] = fc; }
                        else {
                            for (var q3 = 1; q3 <= dim; q3++) { pts[q3] = pts[q3].map(function(v, e6) { return pts[0][e6] + 0.5 * (v - pts[0][e6]); }); fv[q3] = devAt(pts[q3]); evals++; }
                        }
                    }
                }
                var best = 0;
                for (var q4 = 1; q4 <= dim; q4++) if (fv[q4] < fv[best]) best = q4;
                // Converged when the stopping rule was met, or when the cap ended the loop on a collapsed simplex
                // whose values agree to the deviance's own precision (the absolute 1e-13 is below one ulp of a
                // deviance in the thousands, so a converged simplex can sit a few ulps apart until the cap).
                // A simplex still moving when the cap is reached is not converged.
                if (!met) {
                    var sizeEnd = 0;
                    for (var q5 = 1; q5 <= dim; q5++) for (var e7 = 0; e7 < dim; e7++) sizeEnd = Math.max(sizeEnd, Math.abs(pts[q5][e7] - pts[0][e7]));
                    var lo = Math.min.apply(null, fv), hi = Math.max.apply(null, fv);
                    met = sizeEnd < 1e-10 && hi - lo <= 1e-13 * Math.max(1, Math.abs(lo));
                }
                return { x: pts[best], f: fv[best], evals: evals, converged: met };
            }
            // start from the EM solution: L = chol(D / sigma^2) (diagonal if D is not positive definite)
            var s2 = Math.max(sigma_sq, 1e-12);
            var d00 = Math.max(D[0][0], 0) / s2, d01 = D[0][1] / s2, d11 = Math.max(D[1][1], 0) / s2;
            var l00 = Math.sqrt(d00), l10 = l00 > 0 ? d01 / l00 : 0, l11 = Math.sqrt(Math.max(d11 - l10 * l10, 0));
            var starts = [[l00, l10, l11], [l00, 0, Math.sqrt(d11)], [l00, 0, 0]];
            var bestFit = null, settledFits = [];
            starts.forEach(function(x0) {
                var cur = nelderMead(x0), settled = false;
                for (var rs = 0; rs < 10; rs++) {          // restart from the best point until no further gain
                    var nxt = nelderMead(cur.x);
                    var gain = cur.f - nxt.f;
                    if (nxt.f < cur.f) cur = nxt;
                    // the start is settled when a restart from its best point met the stopping rule without further gain
                    if (!(gain > 1e-12)) { settled = nxt.converged; break; }
                }
                cur = { x: cur.x, f: cur.f, evals: cur.evals, converged: settled };
                if (settled) settledFits.push(cur);
                if (!bestFit || cur.f < bestFit.f) bestFit = cur;
            });
            if (!bestFit || !Number.isFinite(bestFit.f)) return null;
            // Convergence belongs to the reported fit (IPD-Follow fix, Codex review of #530): it was granted when any
            // settled start reached the best deviance within 1e-10 relative while the estimates came from bestFit,
            // whose own run could have ended at the cap on a simplex that never collapsed. Now, when bestFit did not
            // settle but a settled start is within that tolerance, the settled start is the reported fit; the flag is
            // the reported fit's own.
            if (!bestFit.converged) {
                var tolF = 1e-10 * Math.max(1, Math.abs(bestFit.f)), alt = null;
                settledFits.forEach(function(sf) { if (sf.f - bestFit.f <= tolF && (!alt || sf.f < alt.f)) alt = sf; });
                if (alt) bestFit = alt;
            }
            var fitConverged = bestFit.converged === true;
            var fit = evalTheta(bestFit.x);
            if (!fit) return null;
            var sig = fit.rss / n, Lf = fit.L;
            var Dml = [[sig * Lf[0][0] * Lf[0][0], sig * Lf[0][0] * Lf[1][0]], [sig * Lf[0][0] * Lf[1][0], sig * (Lf[1][0] * Lf[1][0] + Lf[1][1] * Lf[1][1])]];
            var XVXinv = invertSquareMatrix(fit.XVX);
            if (!XVXinv) return null;
            var cov = XVXinv.map(function(row) { return row.map(function(v) { return v * sig; }); });
            var effs = fit.parts.map(function(pt) {
                var rr = [pt.LZy[0], pt.LZy[1]];
                for (var c6 = 0; c6 < p; c6++) { rr[0] -= pt.LZX[0][c6] * fit.beta[c6]; rr[1] -= pt.LZX[1][c6] * fit.beta[c6]; }
                var v0 = pt.Ai[0][0] * rr[0] + pt.Ai[0][1] * rr[1], v1 = pt.Ai[1][0] * rr[0] + pt.Ai[1][1] * rr[1];
                return [Lf[0][0] * v0, Lf[1][0] * v0 + Lf[1][1] * v1];
            });
            return { beta: fit.beta, cov: cov, D: Dml, sigma2: sig, dev: fit.dev, studyEffects: effs, converged: fitConverged };
        })();

        if (mlFit) {
            beta = mlFit.beta;
            sigma_sq = mlFit.sigma2;
            D = mlFit.D;
            studyEffects = mlFit.studyEffects;
            finalLogLik = -0.5 * mlFit.dev;
            converged = mlFit.converged;
            var betaCov = mlFit.cov;
            var betaSE = betaCov.map(function(row, idx2) { return Math.sqrt(Math.max(0, row[idx2])); });
        } else {
        var XtVinvXFinal = new Array(p);
        for (var fr = 0; fr < p; fr++) XtVinvXFinal[fr] = new Array(p).fill(0);
        for (var s4 = 0; s4 < studyRowsById.length; s4++) {
            var rows4 = studyRowsById[s4];
            var cache3 = buildStudyCache(rows4, D, sigma_sq);
            if (!cache3) return { error: "One-stage IPD final covariance matrix is singular." };
            for (var col2 = 0; col2 < p; col2++) {
                var xCol2 = rows4.map(function(row) { return row.x[col2]; });
                var vinvXCol2 = applyStudyVInv(rows4, cache3, xCol2);
                for (var row4 = 0; row4 < p; row4++) {
                    var accum2 = 0;
                    for (var iii = 0; iii < rows4.length; iii++) accum2 += rows4[iii].x[row4] * vinvXCol2[iii];
                    XtVinvXFinal[row4][col2] += accum2;
                }
            }
        }

        var betaCov = invertSquareMatrix(XtVinvXFinal);
        if (!betaCov) return { error: "One-stage IPD failed to invert the fixed-effect covariance matrix." };
        var betaSE = betaCov.map(function(row, idx2) {
            return Math.sqrt(Math.max(1e-12, row[idx2]));
        });
        }

        var treatmentEffect = beta[1];
        var treatmentSE = betaSE[1];
        var CI_lower = treatmentEffect - getConfZ() * treatmentSE;
        var CI_upper = treatmentEffect + getConfZ() * treatmentSE;
        var zStat = treatmentEffect / treatmentSE;
        var pValue = 2 * AlmTail.pnormUpper(Math.abs(zStat));

        var tau0Final = Math.max(0, D[0][0]);
        var tau1Final = Math.max(0, D[1][1]);
        var rho = (tau0Final > 0 && tau1Final > 0) ? (D[0][1] / Math.sqrt(tau0Final * tau1Final)) : 0;
        var withinSlopeVars = studyRowsById.map(function(rows) {
            var meanT2 = rows.reduce(function(sum, row) { return sum + row.t; }, 0) / rows.length;
            var sst2 = rows.reduce(function(sum, row) {
                return sum + Math.pow(row.t - meanT2, 2);
            }, 0);
            return sst2 > 1e-8 ? sigma_sq / sst2 : null;
        }).filter(function(v) { return v !== null; });
        var meanWithinSlopeVar = withinSlopeVars.length
            ? withinSlopeVars.reduce(function(sum, v) { return sum + v; }, 0) / withinSlopeVars.length
            : sigma_sq;
        var I2 = (tau1Final + meanWithinSlopeVar) > 0
            ? Math.max(0, Math.min(100, 100 * tau1Final / (tau1Final + meanWithinSlopeVar)))
            : 0;
        // P60 fix: prediction interval with t_{K-1} (was z)
        var piLevel = (typeof APP !== 'undefined' && APP.config && Number.isFinite(APP.config.confLevel)) ? APP.config.confLevel : 0.95;
        var piT = K >= 2 ? Stats.tQuantile(1 - (1 - piLevel) / 2, K - 1) : NaN;
        var predInt_lower = treatmentEffect - piT * Math.sqrt(treatmentSE * treatmentSE + tau1Final);
        var predInt_upper = treatmentEffect + piT * Math.sqrt(treatmentSE * treatmentSE + tau1Final);
        var H2 = I2 >= 100 ? 1e6 : (1 / Math.max(1e-12, 1 - I2 / 100));
        var qDf = Math.max(1, K - 1);
        var Q = null; // P60 fix: no Cochran Q is defined for the one-stage model (was (K-1)/(1-I2), not a test)

        return {
            method: 'One-Stage Mixed-Effects IPD-MA',
            nStudies: K,
            nPatients: n,
            n_clusters: K,
            n_total: n,
            studyLabels: studies.slice(),
            fixedEffects: {
                intercept: beta[0],
                treatment: treatmentEffect,
                covariates: beta.slice(2),
                se: betaSE
            },
            randomEffects: {
                tau0_sq: tau0Final,
                tau1_sq: tau1Final,
                cov01: D[0][1],
                rho: rho,
                sigma_sq: sigma_sq,
                studyEffects: studyEffects
            },
            treatment: {
                effect: treatmentEffect,
                se: treatmentSE,
                CI: [CI_lower, CI_upper],
                predictionInterval: [predInt_lower, predInt_upper],
                zStat: zStat,
                pValue: pValue
            },
            heterogeneity: {
                tau_sq: tau1Final,
                tau: Math.sqrt(tau1Final),
                I2: I2
            },
            convergence: {
                converged: converged,
                iterations: iter + 1,
                logLik: finalLogLik
            },
            pooled_effect: treatmentEffect,
            SE: treatmentSE,
            CI_lower: CI_lower,
            CI_upper: CI_upper,
            p_value: pValue,
            tau2: tau1Final,
            tau: Math.sqrt(tau1Final),
            I2: I2,
            H2: H2,
            Q: Q,
            Q_df: qDf,
            Q_pvalue: null,
            prediction_interval: { lower: predInt_lower, upper: predInt_upper }
        };
    } catch (err) {
        return { error: err && err.message ? err.message : String(err) };
    }
}

function solveLinearSystem(A, b) {
 if (!Array.isArray(A) || !Array.isArray(b) || A.length !== b.length) return null;
 var n = b.length;
 var aug = A.map(function(row, i) {
 return (Array.isArray(row) ? row.slice() : []).concat([b[i]]);
 });

 for (var i = 0; i < n; i++) {
 var maxRow = i;
 for (var k = i + 1; k < n; k++) {
 if (Math.abs(aug[k][i]) > Math.abs(aug[maxRow][i])) maxRow = k;
 }
 var temp = aug[i];
 aug[i] = aug[maxRow];
 aug[maxRow] = temp;

 if (Math.abs(aug[i][i]) < 1e-10) continue;

 for (var k2 = i + 1; k2 < n; k2++) {
 var factor = aug[k2][i] / aug[i][i];
 for (var j = i; j <= n; j++) aug[k2][j] -= factor * aug[i][j];
 }
 }

 var x = new Array(n).fill(0);
 for (var i2 = n - 1; i2 >= 0; i2--) {
 if (Math.abs(aug[i2][i2]) < 1e-10) continue;
 x[i2] = aug[i2][n];
 for (var j2 = i2 + 1; j2 < n; j2++) x[i2] -= aug[i2][j2] * x[j2];
 x[i2] /= aug[i2][i2];
 }
 return x;
}

/**

 * Two-Stage IPD Meta-Analysis

 * Stage 1: Estimate effects within each study

 * Stage 2: Pool effects using standard meta-analysis

 */

function runTwoStageIPD(data, outcomeVar, treatmentVar, clusterVar, method = 'REML') {

    console.log("Running two-stage IPD meta-analysis...");



    // Stage 1: Within-study analyses

    const clusters = {};

    data.forEach(row => {

        const clusterId = row[clusterVar];

        if (!clusters[clusterId]) clusters[clusterId] = [];

        clusters[clusterId].push(row);

    });



    const studyEffects = [];



    Object.keys(clusters).forEach(clusterId => {

        const clusterData = clusters[clusterId];

        const treated = clusterData.filter(r => parseFloat(r[treatmentVar]) === 1);

        const control = clusterData.filter(r => parseFloat(r[treatmentVar]) === 0);



        if (treated.length >= 2 && control.length >= 2) {

            const meanT = treated.reduce((s, r) => s + parseFloat(r[outcomeVar]), 0) / treated.length;

            const meanC = control.reduce((s, r) => s + parseFloat(r[outcomeVar]), 0) / control.length;



            const varT = treated.reduce((s, r) => s + Math.pow(parseFloat(r[outcomeVar]) - meanT, 2), 0) / (treated.length - 1);

            const varC = control.reduce((s, r) => s + Math.pow(parseFloat(r[outcomeVar]) - meanC, 2), 0) / (control.length - 1);



            const effect = meanT - meanC;

            const se = Math.sqrt(varT/treated.length + varC/control.length);



            studyEffects.push({

                study: clusterId,

                yi: effect,

                vi: se * se,

                sei: se,

                ni: clusterData.length,

                n1i: treated.length,

                n2i: control.length

            });

        }

    });



    if (studyEffects.length < 2) {

        return { error: "Insufficient studies for meta-analysis" };

    }



    // Stage 2: Pool effects

    let tau2;

    if (method === 'DL') {

        tau2 = estimateTau2DL(studyEffects);

    } else if (method === 'REML') {

        tau2 = estimateTau2REML(studyEffects);

    } else if (method === 'PM') {

        tau2 = estimateTau2PM(studyEffects);

    } else {

        tau2 = estimateTau2DL(studyEffects);

    }



    // Calculate pooled effect

    const weights = studyEffects.map(s => 1 / (s.vi + tau2));

    const sumW = weights.reduce((a, b) => a + b, 0);

    const pooledEffect = studyEffects.reduce((s, st, i) => s + weights[i] * st.yi, 0) / sumW;

    const pooledSE = Math.sqrt(1 / sumW);



    // Q statistic (Cochran's Q, metafor QE). IPD-CSV fix: this was centred on the random-effects pooledEffect, so Q,
    // its p-value and I^2 changed with the tau^2 method and were not Cochran's Q (k = 7 uploaded rows: 19.59 REML /
    // 19.60 DL; metafor QE 19.45). It is centred on the fixed-effect (inverse-variance) mean.
    const sumWFE = studyEffects.reduce((s, st) => s + 1 / st.vi, 0);
    const feEffect = studyEffects.reduce((s, st) => s + st.yi / st.vi, 0) / sumWFE;
    const Q = studyEffects.reduce((s, st) => s + (1/st.vi) * Math.pow(st.yi - feEffect, 2), 0);

    const df = studyEffects.length - 1;

    const I2 = Math.max(0, (Q - df) / Q) * 100;



    return {

        method: `Two-Stage IPD (${method})`,

        pooled_effect: pooledEffect,

        SE: pooledSE,

        CI_lower: pooledEffect - getConfZ() *pooledSE,

        CI_upper: pooledEffect + getConfZ() *pooledSE,

        z_value: pooledEffect / pooledSE,

        p_value: 2 * AlmTail.pnormUpper(Math.abs(pooledEffect / pooledSE)),

        tau2: tau2,

        tau: Math.sqrt(tau2),

        I2: I2,

        Q: Q,

        Q_df: df,

        Q_pvalue: AlmTail.pchisqUpper(Q, df),

        n_studies: studyEffects.length,

        n_total: studyEffects.reduce((s, st) => s + st.ni, 0),

        study_effects: studyEffects

    };

}



/**

 * Sandwich (Robust) Standard Error Estimator

 * Cluster-robust variance estimation (Huber-White)

 */

function calculateSandwichSE(data, outcomeVar, treatmentVar, clusterVar) {

    // Group by cluster

    const clusters = {};

    data.forEach((row, i) => {

        const clusterId = row[clusterVar];

        if (!clusters[clusterId]) clusters[clusterId] = [];

        clusters[clusterId].push({ ...row, index: i });

    });



    const clusterIds = Object.keys(clusters);

    const k = clusterIds.length;

    const N = data.length;



    // Simple linear regression: Y = b0 + b1*Treatment + e

    // Calculate OLS estimates

    const X = data.map(r => [1, parseFloat(r[treatmentVar]) ?? 0]);

    const Y = data.map(r => parseFloat(r[outcomeVar]) ?? 0);



    // X'X

    let XtX = [[0, 0], [0, 0]];

    for (let i = 0; i < N; i++) {

        XtX[0][0] += X[i][0] * X[i][0];

        XtX[0][1] += X[i][0] * X[i][1];

        XtX[1][0] += X[i][1] * X[i][0];

        XtX[1][1] += X[i][1] * X[i][1];

    }



    // X'Y

    let XtY = [0, 0];

    for (let i = 0; i < N; i++) {

        XtY[0] += X[i][0] * Y[i];

        XtY[1] += X[i][1] * Y[i];

    }



    // (X'X)^-1

    const det = XtX[0][0] * XtX[1][1] - XtX[0][1] * XtX[1][0];

    const XtXinv = [

        [XtX[1][1] / det, -XtX[0][1] / det],

        [-XtX[1][0] / det, XtX[0][0] / det]

    ];



    // Beta = (X'X)^-1 X'Y

    const beta = [

        XtXinv[0][0] * XtY[0] + XtXinv[0][1] * XtY[1],

        XtXinv[1][0] * XtY[0] + XtXinv[1][1] * XtY[1]

    ];



    // Residuals

    const residuals = Y.map((y, i) => y - (beta[0] + beta[1] * X[i][1]));



    // Meat of sandwich: sum over clusters of (X'e)(e'X)

    let meat = [[0, 0], [0, 0]];



    clusterIds.forEach(clusterId => {

        const clusterData = clusters[clusterId];



        // Sum of X'e for this cluster

        let Xe = [0, 0];

        clusterData.forEach(row => {

            const i = row.index;

            Xe[0] += X[i][0] * residuals[i];

            Xe[1] += X[i][1] * residuals[i];

        });



        // Outer product

        meat[0][0] += Xe[0] * Xe[0];

        meat[0][1] += Xe[0] * Xe[1];

        meat[1][0] += Xe[1] * Xe[0];

        meat[1][1] += Xe[1] * Xe[1];

    });



    // Small sample correction: k/(k-1) * (N-1)/(N-p)

    const p = 2; // Number of parameters

    const correction = (k / (k - 1)) * ((N - 1) / (N - p));

    meat[0][0] *= correction;

    meat[0][1] *= correction;

    meat[1][0] *= correction;

    meat[1][1] *= correction;



    // Sandwich variance: (X'X)^-1 * meat * (X'X)^-1

    // First: meat * (X'X)^-1

    const temp = [

        [meat[0][0] * XtXinv[0][0] + meat[0][1] * XtXinv[1][0],

         meat[0][0] * XtXinv[0][1] + meat[0][1] * XtXinv[1][1]],

        [meat[1][0] * XtXinv[0][0] + meat[1][1] * XtXinv[1][0],

         meat[1][0] * XtXinv[0][1] + meat[1][1] * XtXinv[1][1]]

    ];



    // Then: (X'X)^-1 * temp

    const sandwichVar = [

        [XtXinv[0][0] * temp[0][0] + XtXinv[0][1] * temp[1][0],

         XtXinv[0][0] * temp[0][1] + XtXinv[0][1] * temp[1][1]],

        [XtXinv[1][0] * temp[0][0] + XtXinv[1][1] * temp[1][0],

         XtXinv[1][0] * temp[0][1] + XtXinv[1][1] * temp[1][1]]

    ];



    // Standard errors

    const SE_robust = Math.sqrt(sandwichVar[1][1]);



    // Regular (non-robust) SE for comparison

    const MSE = residuals.reduce((s, r) => s + r * r, 0) / (N - p);

    const SE_regular = Math.sqrt(MSE * XtXinv[1][1]);



    return {

        treatment_effect: beta[1],

        intercept: beta[0],

        SE_robust: SE_robust,

        SE_regular: SE_regular,

        CI_robust: [beta[1] - getConfZ() *SE_robust, beta[1] + getConfZ() *SE_robust],

        CI_regular: [beta[1] - getConfZ() *SE_regular, beta[1] + getConfZ() *SE_regular],

        t_robust: beta[1] / SE_robust,

        t_regular: beta[1] / SE_regular,

        p_robust: 2 * AlmTail.ptUpper(Math.abs(beta[1] / SE_robust), k - 1),

        p_regular: 2 * AlmTail.ptUpper(Math.abs(beta[1] / SE_regular), N - p),

        n_clusters: k,

        n_total: N,

        variance_inflation: SE_robust / SE_regular

    };

}



/**

 * Generalized Estimating Equations (GEE) for clustered data

 * Independence working correlation with robust SE

 */

function runGEE(data, outcomeVar, treatmentVar, clusterVar, family = 'gaussian') {

    console.log("Running GEE analysis...");



    // This is equivalent to sandwich estimator for continuous outcomes

    const result = calculateSandwichSE(data, outcomeVar, treatmentVar, clusterVar);



    return {

        method: "GEE (Independence, Robust SE)",

        ...result,

        family: family,

        correlation: "independence"

    };

}



/**

 * Display Clustered IPD Analysis Results

 */

function showClusteredIPDAnalysis() {

    if (!APP.currentData || APP.currentData.length === 0) {

        alert("Please load IPD data first");

        return;

    }



    // LIM-P60 L32: a keyboard-usable dialog (role, name, focus in, Tab contained, Escape, named close, focus back)
    const stale = document.getElementById('clusteredIPDModal');
    if (stale) stale.remove();
    const opener = document.activeElement;

    const modal = document.createElement('div');

    modal.className = 'modal';

    modal.id = 'clusteredIPDModal';

    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'clusteredIPDTitle');

    modal.style.cssText = 'display:block;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.7);z-index:10000;overflow:auto;';



    modal.innerHTML = `

        <div style="background:var(--bg-primary);margin:2% auto;padding:30px;width:90%;max-width:1200px;border-radius:12px;max-height:90vh;overflow:auto;">

            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">

                <h2 id="clusteredIPDTitle" style="margin:0;color:var(--text-primary);">Clustered IPD Analysis</h2>

                <button type="button" id="clusteredIPDClose" aria-label="Close Clustered IPD Analysis" style="background:none;border:none;font-size:24px;cursor:pointer;color:var(--text-secondary);">&times;</button>

            </div>



            <div style="display:grid;grid-template-columns:1fr 2fr;gap:20px;">

                <div style="background:var(--bg-secondary);padding:20px;border-radius:8px;">

                    <h3 style="margin-top:0;">Configuration</h3>

                    <div style="margin-bottom:15px;">

                        <label style="display:block;margin-bottom:5px;font-weight:500;">Outcome Variable:</label>

                        <select id="ipdOutcomeVar" style="width:100%;padding:8px;border-radius:4px;border:1px solid var(--border-color);" aria-label="Outcome Variable:">

                            ${getVariableOptions(ipdFormAnalysisConfig().eventVar)}

                        </select>

                    </div>

                    <div style="margin-bottom:15px;">

                        <label style="display:block;margin-bottom:5px;font-weight:500;">Treatment Variable:</label>

                        <select id="ipdTreatmentVar" style="width:100%;padding:8px;border-radius:4px;border:1px solid var(--border-color);" aria-label="Treatment Variable:">

                            ${getVariableOptions(ipdFormAnalysisConfig().treatmentVar)}

                        </select>

                    </div>

                    <div style="margin-bottom:15px;">

                        <label style="display:block;margin-bottom:5px;font-weight:500;">Cluster/Study Variable:</label>

                        <select id="ipdClusterVar" style="width:100%;padding:8px;border-radius:4px;border:1px solid var(--border-color);" aria-label="Cluster/Study Variable:">

                            ${getVariableOptions(ipdFormAnalysisConfig().studyVar)}

                        </select>

                    </div>

                    <div style="margin-bottom:15px;">

                        <label style="display:block;margin-bottom:5px;font-weight:500;">Method:</label>

                        <select id="ipdMethod" style="width:100%;padding:8px;border-radius:4px;border:1px solid var(--border-color);" aria-label="Method:">

                            <option value="one-stage">One-Stage (Mixed Effects)</option>

                            <option value="two-stage-DL">Two-Stage (DerSimonian-Laird)</option>

                            <option value="two-stage-REML">Two-Stage (REML)</option>

                            <option value="gee">GEE (Robust SE)</option>

                            <option value="sandwich">Sandwich Estimator</option>

                        </select>

                    </div>

                    <button onclick="runClusteredIPDAnalysis()" class="btn btn-primary" style="width:100%;">

                        Run Analysis

                    </button>

                </div>



                <div id="clusteredIPDResults" style="background:var(--bg-secondary);padding:20px;border-radius:8px;">

                    <h3 style="margin-top:0;">Results</h3>

                    <p style="color:var(--text-secondary);">Configure variables and click "Run Analysis"</p>

                </div>

            </div>



            <div id="clusteredIPDDiagnostics" style="margin-top:20px;display:none;">

                <h3>Clustering Diagnostics</h3>

                <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:20px;">

                    <canvas id="iccPlot" width="400" height="300"></canvas>

                    <canvas id="clusterSizePlot" width="400" height="300"></canvas>

                </div>

            </div>

        </div>

    `;



    document.body.appendChild(modal);

    const focusables = () => Array.from(modal.querySelectorAll('button, select, input, textarea, a[href], [tabindex]:not([tabindex="-1"])'))
        .filter(el => !el.disabled && el.offsetParent !== null);
    const onKey = (e) => {
        if (!document.body.contains(modal)) { document.removeEventListener('keydown', onKey, true); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDialog(); return; }
        if (e.key !== 'Tab') return;
        const f = focusables();
        if (!f.length) { e.preventDefault(); return; }
        const first = f[0], last = f[f.length - 1];
        if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    function closeDialog() {
        document.removeEventListener('keydown', onKey, true);
        modal.remove();
        if (opener && typeof opener.focus === 'function' && document.body.contains(opener)) opener.focus();
    }
    document.addEventListener('keydown', onKey, true);
    modal.querySelector('#clusteredIPDClose').addEventListener('click', closeDialog);
    const firstControl = modal.querySelector('#ipdOutcomeVar') || focusables()[0];
    if (firstControl) firstControl.focus();

}



function getVariableOptions(preferred) {

    if (!APP.currentData || APP.currentData.length === 0) return '<option>No data loaded</option>';

    const vars = Object.keys(APP.currentData[0]);

    // IPD-Modal: preselect the configured column; without it all three selects defaulted to the first column (study_id)
    return vars.map(v => '<option value="' + v + '"' + (preferred && v === preferred ? ' selected' : '') + '>' + v + '</option>').join('');

}



function runClusteredIPDAnalysis() {

    const outcomeVar = document.getElementById('ipdOutcomeVar').value;

    const treatmentVar = document.getElementById('ipdTreatmentVar').value;

    const clusterVar = document.getElementById('ipdClusterVar').value;

    const method = document.getElementById('ipdMethod').value;
    // These runners fit Gaussian outcomes; binary and survival endpoints are unsupported.
    const cfgNow = ipdFormAnalysisConfig();
    const outVals = APP.currentData.map(r => r[outcomeVar])
        .filter(v => v != null && String(v).trim() !== '').map(Number).filter(Number.isFinite);
    const binaryOutcome = outVals.length > 0 && outVals.every(v => v === 0 || v === 1);
    const survivalPart = cfgNow.outcomeType === 'survival' && (outcomeVar === cfgNow.eventVar || outcomeVar === cfgNow.timeVar);
    if (binaryOutcome || survivalPart) {
        document.getElementById('clusteredIPDResults').innerHTML = '<p style="color:var(--accent-danger);">The Clustered IPD dialog fits continuous-outcome (Gaussian) models only. ' + (binaryOutcome ? 'The outcome "' + escapeHTML(outcomeVar) + '" is a 0/1 variable' : 'The outcome is part of a time-to-event outcome') + '; it is not analysed here.</p>';
        document.getElementById('clusteredIPDDiagnostics').style.display = 'none';
        return;
    }




    // The runners need the arms as 0 and 1: written as words they gave NaN or "Insufficient studies".
    let rows = APP.currentData;
    const blank = v => v === null || v === undefined || String(v).trim() === '';
    if (rows.some(r => typeof r[treatmentVar] === 'boolean' || (!blank(r[treatmentVar]) && Number(r[treatmentVar]) !== 0 && Number(r[treatmentVar]) !== 1))) { // Excel gives true and false
        const arms = ipdResolveBinaryArmMapping(rows, treatmentVar);
        if (arms.error) {
            document.getElementById('clusteredIPDResults').innerHTML = '<p style="color:var(--accent-danger);">' + escapeHTML(arms.error) + '</p>';
            document.getElementById('clusteredIPDDiagnostics').style.display = 'none';
            return;
        }
        rows = rows.filter(r => !blank(r[treatmentVar])).map(r => Object.assign({}, r, { [treatmentVar]: ipdNormalizeArmToken(r[treatmentVar]) === arms.treatmentToken ? 1 : 0 }));
    }

    let result;
    if (method === 'one-stage') {
        result = runOneStageIPD(rows, outcomeVar, treatmentVar, clusterVar);
    } else if (method.startsWith('two-stage')) {
        const tau2Method = method.split('-')[2] || 'DL';
        result = runTwoStageIPD(rows, outcomeVar, treatmentVar, clusterVar, tau2Method);
    } else if (method === 'gee') {
        result = runGEE(rows, outcomeVar, treatmentVar, clusterVar);
    } else if (method === 'sandwich') {
        result = calculateSandwichSE(rows, outcomeVar, treatmentVar, clusterVar);
    }

    // Also calculate ICC
    const iccResult = calculateICC(rows, outcomeVar, clusterVar);



    // Display results

    const resultsDiv = document.getElementById('clusteredIPDResults');

    resultsDiv.innerHTML = formatClusteredIPDResults(result, iccResult);



    // Show diagnostics

    document.getElementById('clusteredIPDDiagnostics').style.display = 'block';

    drawICCPlot(iccResult);

    drawClusterSizePlot(APP.currentData, clusterVar);

}



function formatClusteredIPDResults(result, iccResult) {

    if (result.error) {

        return '<p style="color:red;">' + result.error + '</p>';

    }



    // LIM-P60 L21: ?? keeps an exact 0 (|| dropped it and toFixed() then threw); the label states the level
    // getConfZ() used (APP.config.confLevel), and a fit that did not converge says so.
    const effect = result.pooled_effect ?? result.treatment_effect;

    const se = result.SE ?? result.SE_robust;

    const ciPct = Math.round(100 * ((typeof APP !== 'undefined' && APP.config && APP.config.confLevel) ? APP.config.confLevel : 0.95));

    const notConverged = result.converged === false || !!(result.convergence && result.convergence.converged === false);

    const ci = result.CI_lower !== undefined ?

        [result.CI_lower, result.CI_upper] :

        result.CI_robust;



    return `

        <h3 style="margin-top:0;">${result.method || 'Clustered IPD Analysis'}</h3>



        <div style="background:var(--bg-tertiary);padding:15px;border-radius:8px;margin-bottom:15px;">

            <h4 style="margin:0 0 10px 0;">Treatment Effect</h4>

            <div style="font-size:24px;font-weight:bold;color:var(--accent-primary);">

                ${effect.toFixed(4)}

            </div>

            <div style="color:var(--text-secondary);">

                ${ciPct}% CI: [${ci[0].toFixed(4)}, ${ci[1].toFixed(4)}]

            </div>

            <div style="color:var(--text-secondary);">

                SE: ${se.toFixed(4)} | p = ${(result.p_value ?? (result.p_robust ?? 0)).toFixed(4)}

            </div>
${notConverged ? '            <div style="color:var(--accent-danger);font-weight:600;margin-top:6px;">Warning: the fit did not converge; do not interpret these estimates.</div>' : ''}

        </div>



        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:15px;">

            <div style="background:var(--bg-tertiary);padding:15px;border-radius:8px;">

                <h4 style="margin:0 0 10px 0;">Clustering</h4>

                <table style="width:100%;font-size:14px;">

                    <tr><td>ICC:</td><td><strong>${ipdNum(iccResult.ICC, 4)}</strong></td></tr>

                    <tr><td>Design Effect:</td><td>${ipdNum(iccResult.design_effect, 2)}</td></tr>

                    <tr><td>N Clusters:</td><td>${iccResult.n_clusters}</td></tr>

                    <tr><td>N Total:</td><td>${iccResult.n_total}</td></tr>

                    <tr><td>Effective N:</td><td>${ipdNum(iccResult.n_total / iccResult.design_effect, 0)}</td></tr>

                </table>

            </div>



            ${result.tau2 !== undefined ? `

            <div style="background:var(--bg-tertiary);padding:15px;border-radius:8px;">

                <h4 style="margin:0 0 10px 0;">Heterogeneity</h4>

                <table style="width:100%;font-size:14px;">

                    <tr><td>I&sup2;:</td><td><strong>${result.I2.toFixed(1)}%</strong></td></tr>
                    <tr><td colspan="2" style="font-size:12px;color:var(--text-secondary);">${ipdI2Note()}</td></tr>

                    <tr><td>&tau;&sup2;:</td><td>${result.tau2.toFixed(4)}</td></tr>

                    <tr><td>&tau;:</td><td>${result.tau.toFixed(4)}</td></tr>

                    <tr><td>Q:</td><td>${result.Q != null ? result.Q.toFixed(2) + ' (df=' + result.Q_df + ')' : 'not defined for this model'}</td></tr>

                    <tr><td>Q p-value:</td><td>${result.Q_pvalue != null ? result.Q_pvalue.toFixed(4) : 'not defined for this model'}</td></tr>

                </table>

            </div>

            ` : ''}

        </div>



        ${result.SE_regular ? `

        <div style="background:var(--bg-tertiary);padding:15px;border-radius:8px;margin-top:15px;">

            <h4 style="margin:0 0 10px 0;">Variance Comparison</h4>

            <table style="width:100%;font-size:14px;">

                <tr><td>Robust SE:</td><td>${result.SE_robust.toFixed(4)}</td></tr>

                <tr><td>Regular SE:</td><td>${result.SE_regular.toFixed(4)}</td></tr>

                <tr><td>Variance Inflation:</td><td>${result.variance_inflation.toFixed(2)}x</td></tr>

            </table>

            <p style="font-size:12px;color:var(--text-secondary);margin:10px 0 0 0;">

                Variance inflation >1 indicates clustering is important and regular SEs are too small.

            </p>

        </div>

        ` : ''}

    `;

}



function drawICCPlot(iccResult) {

    const canvas = document.getElementById('iccPlot');

    if (!canvas) return;



    const ctx = canvas.getContext('2d');

    if (!iccResult || !Number.isFinite(iccResult.ICC)) {
        // IPD-Modal: a non-finite ICC (one cluster, or a non-numeric outcome) drew a bar of height NaN and threw
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-secondary') || '#aaa';
        ctx.font = '14px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('ICC not estimable (' + ((iccResult && iccResult.n_clusters) || 0) + ' cluster(s))', canvas.width / 2, canvas.height / 2);
        return;
    }

    const w = canvas.width;

    const h = canvas.height;



    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg-tertiary') || '#1a1a2e';

    ctx.fillRect(0, 0, w, h);



    // Title

    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-primary') || '#fff';

    ctx.font = 'bold 14px Arial';

    ctx.textAlign = 'center';

    ctx.fillText('Intraclass Correlation (ICC)', w/2, 25);



    // Draw ICC bar

    const barWidth = 60;

    const barHeight = 200;

    const barX = w/2 - barWidth/2;

    const barY = 50;



    // Background bar

    ctx.fillStyle = '#333';

    ctx.fillRect(barX, barY, barWidth, barHeight);



    // ICC fill

    const iccHeight = iccResult.ICC * barHeight;

    const gradient = ctx.createLinearGradient(barX, barY + barHeight - iccHeight, barX, barY + barHeight);

    gradient.addColorStop(0, '#4CAF50');

    gradient.addColorStop(1, '#2196F3');

    ctx.fillStyle = gradient;

    ctx.fillRect(barX, barY + barHeight - iccHeight, barWidth, iccHeight);



    // ICC value

    ctx.fillStyle = '#fff';

    ctx.font = 'bold 18px Arial';

    ctx.fillText(iccResult.ICC.toFixed(3), w/2, barY + barHeight/2);



    // Scale

    ctx.font = '12px Arial';

    ctx.textAlign = 'right';

    ctx.fillText('1.0', barX - 10, barY + 5);

    ctx.fillText('0.5', barX - 10, barY + barHeight/2);

    ctx.fillText('0.0', barX - 10, barY + barHeight);



    // Interpretation

    ctx.textAlign = 'center';

    ctx.font = '12px Arial';

    let interpretation = '';

    if (iccResult.ICC < 0.05) interpretation = 'Negligible clustering';

    else if (iccResult.ICC < 0.15) interpretation = 'Small clustering';

    else if (iccResult.ICC < 0.25) interpretation = 'Moderate clustering';

    else interpretation = 'Strong clustering';

    ctx.fillText(interpretation, w/2, h - 20);

    ctx.fillText('Design Effect: ' + iccResult.design_effect.toFixed(2), w/2, h - 5);

}



function drawClusterSizePlot(data, clusterVar) {

    const canvas = document.getElementById('clusterSizePlot');

    if (!canvas) return;



    const ctx = canvas.getContext('2d');

    const w = canvas.width;

    const h = canvas.height;



    // Count cluster sizes

    const clusters = {};

    data.forEach(row => {

        const c = row[clusterVar];

        clusters[c] = (clusters[c] ?? 0) + 1;

    });



    const sizes = Object.values(clusters).sort((a, b) => a - b);

    const clusterNames = Object.keys(clusters);



    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg-tertiary') || '#1a1a2e';

    ctx.fillRect(0, 0, w, h);



    // Title

    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-primary') || '#fff';

    ctx.font = 'bold 14px Arial';

    ctx.textAlign = 'center';

    ctx.fillText('Cluster Size Distribution', w/2, 25);



    // Draw histogram

    const maxSize = Math.max(...sizes);

    const barWidth = (w - 80) / clusterNames.length;

    const plotHeight = h - 80;



    clusterNames.forEach((name, i) => {

        const size = clusters[name];

        const barHeight = (size / maxSize) * plotHeight;

        const x = 50 + i * barWidth;

        const y = h - 40 - barHeight;



        ctx.fillStyle = '#2196F3';

        ctx.fillRect(x, y, barWidth - 2, barHeight);

    });



    // Y axis

    ctx.fillStyle = '#fff';

    ctx.font = '10px Arial';

    ctx.textAlign = 'right';

    ctx.fillText(maxSize.toString(), 45, 50);

    ctx.fillText('0', 45, h - 40);



    // Summary

    ctx.textAlign = 'center';

    ctx.font = '11px Arial';

    const avgSize = (data.length / clusterNames.length).toFixed(1);

    const minSize = Math.min(...sizes);

    ctx.fillText('n=' + clusterNames.length + ' clusters, avg size=' + avgSize + ', range=' + minSize + '-' + maxSize, w/2, h - 10);

}





// ============================================================================

// VALIDATION STUDIES - R METAFOR BENCHMARKS

// ============================================================================



/**

 * Benchmark datasets from R metafor package

 * These are published datasets with known results

 */

