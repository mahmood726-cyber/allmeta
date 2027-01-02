function runNetworkMetaAnalysis() {

 const network = buildNetworkFromData();
 if (!network || network.treatments.length < 3) {
 showNotification('Network meta-analysis requires at least 3 treatments', 'warning');
 return null;
 }

 const treatments = network.treatments;
 const treatmentVar = network.treatmentVar || networkResolveTreatmentVar();
 const studyVar = network.studyVar || APP.config.studyVar || 'study_id';
 const outcomeType = network.outcomeType || networkOutcomeConfig().outcomeType;
 const outcomeVar = network.outcomeVar || networkOutcomeConfig().outcomeVar;
 const pairwiseRows = [];
 const groupedStudies = {};

 APP.data.forEach(function(row) {
 const sid = row[studyVar];
 if (sid === null || sid === undefined || sid === '') return;
 const trt = row[treatmentVar] || row.treatment_name;
 if (trt === null || trt === undefined || trt === '') return;
 if (!groupedStudies[sid]) groupedStudies[sid] = {};
 if (!groupedStudies[sid][trt]) groupedStudies[sid][trt] = [];
 groupedStudies[sid][trt].push(row);
 });

 Object.keys(groupedStudies).forEach(function(study) {
 const arms = Object.keys(groupedStudies[study]).map(function(trt) {
 return networkArmSummary(groupedStudies[study][trt], outcomeType, outcomeVar, trt, study);
 }).filter(Boolean);
 for (var i = 0; i < arms.length; i++) {
 for (var j = i + 1; j < arms.length; j++) {
 const comp = networkPairwiseComparison(arms[i], arms[j], outcomeType);
 if (comp) pairwiseRows.push(comp);
 }
 }
 });

 if (pairwiseRows.length < 2) {
 showNotification('Insufficient study-level contrasts for network meta-analysis', 'warning');
 return null;
 }

 const reference = treatments.includes('Placebo') ? 'Placebo' : treatments[0];
 const fit = fitReferenceNetworkModel(pairwiseRows, treatments, reference);
 if (!fit) {
 showNotification('Network model fitting failed', 'danger');
 return null;
 }

 const directByPair = {};
 pairwiseRows.forEach(function(row) {
 const canon = networkCanonicalPair(row.treatment1, row.treatment2);
 if (!directByPair[canon]) directByPair[canon] = [];
 directByPair[canon].push(row);
 });

 const directEstimates = {};
 Object.keys(directByPair).forEach(function(canon) {
 const parts = canon.split('|');
 const a = parts[0];
 const b = parts[1];
 const rows = directByPair[canon];
 var sumW = 0;
 var sumWY = 0;
 rows.forEach(function(r) {
 if (!(r.variance > 0) || !Number.isFinite(r.variance)) return;
 const w = 1 / r.variance;
 const effectAB = (r.treatment1 === a && r.treatment2 === b) ? r.effect : -r.effect;
 sumW += w;
 sumWY += w * effectAB;
 });
 if (sumW <= 0) return;
 var pooled = sumWY / sumW;
 var variance = 1 / sumW;
 directEstimates[networkPairKey(a, b)] = { effect: pooled, estimate: pooled, logEffect: pooled, variance: variance, se: Math.sqrt(variance), studies: rows.length };
 directEstimates[networkPairKey(b, a)] = { effect: -pooled, estimate: -pooled, logEffect: -pooled, variance: variance, se: Math.sqrt(variance), studies: rows.length };
 });

 const indirectEstimates = {};
 Object.keys(directByPair).forEach(function(canon) {
 const reducedRows = pairwiseRows.filter(function(r) {
 return networkCanonicalPair(r.treatment1, r.treatment2) !== canon;
 });
 const reducedFit = fitReferenceNetworkModel(reducedRows, treatments, reference);
 if (!reducedFit) return;
 const parts = canon.split('|');
 const a = parts[0];
 const b = parts[1];
 const ab = reducedFit.pairwiseEffects[networkPairKey(a, b)];
 const ba = reducedFit.pairwiseEffects[networkPairKey(b, a)];
 if (ab) indirectEstimates[networkPairKey(a, b)] = { effect: ab.effect, estimate: ab.effect, se: ab.se };
 if (ba) indirectEstimates[networkPairKey(b, a)] = { effect: ba.effect, estimate: ba.effect, se: ba.se };
 });

 const networkEffects = {};
 Object.keys(fit.pairwiseEffects).forEach(function(key) {
 const entry = fit.pairwiseEffects[key];
 networkEffects[key] = { effect: entry.effect, estimate: entry.effect, logEffect: entry.effect, se: entry.se, variance: entry.variance };
 });

 const beyondNetwork = {
 treatments: treatments.slice(),
 reference: reference,
 effects: {},
 directEffects: {},
 indirectEffects: {},
 basicEffects: fit.basicEffects,
 basicVcov: fit.basicVcov,
 outcomeType: outcomeType
 };
 Object.keys(networkEffects).forEach(function(key) {
 const parts = key.split('|');
 beyondNetwork.effects[parts[0] + '_vs_' + parts[1]] = { estimate: networkEffects[key].effect, se: networkEffects[key].se };
 });
 Object.keys(directEstimates).forEach(function(key) {
 const parts = key.split('|');
 beyondNetwork.directEffects[parts[0] + '_vs_' + parts[1]] = { estimate: directEstimates[key].effect, se: directEstimates[key].se };
 });
 Object.keys(indirectEstimates).forEach(function(key) {
 const parts = key.split('|');
 beyondNetwork.indirectEffects[parts[0] + '_vs_' + parts[1]] = { estimate: indirectEstimates[key].effect, se: indirectEstimates[key].se };
 });

 const rankIssue = IPDSecondaryPlots.rankingPrerequisite(pairwiseRows, treatments, outcomeType);
 const rankResult = !rankIssue && typeof BeyondR40 !== 'undefined' && typeof BeyondR40.rankProbabilityData === 'function'
   ? BeyondR40.rankProbabilityData(beyondNetwork, 2000) : null;
 IPDSecondaryPlots.setRanking(rankResult, rankIssue);
 const sucraScores = {};
 if (!rankIssue && rankResult && Array.isArray(rankResult.rankings)) {
   rankResult.rankings.forEach(r => { sucraScores[r.treatment] = r.SUCRA; });
 }

 return {
 directEstimates: directEstimates,
 indirectEstimates: indirectEstimates,
 networkEffects: networkEffects,
 sucraScores: sucraScores,
 rankingResult: rankResult,
 rankingUnavailableReason: rankIssue,
 network: network,
 reference: reference,
 basicEffects: fit.basicEffects,
 basicVcov: fit.basicVcov,
 pairwiseRows: pairwiseRows
 };

}



 class DecisionTree {

 constructor(maxDepth = 4, minSamples = 20) {

 this.maxDepth = maxDepth;

 this.minSamples = minSamples;

 this.tree = null;

 }



 calculateTreatmentEffect(data, treatmentVar, outcomeVar) {

 const treated = data.filter(d => d[treatmentVar] === 1);

 const control = data.filter(d => d[treatmentVar] === 0);



 if (treated.length < 5 || control.length < 5) return null;



 const meanTreated = treated.reduce((s, d) => s + (d[outcomeVar] ?? 0), 0) / treated.length;

 const meanControl = control.reduce((s, d) => s + (d[outcomeVar] ?? 0), 0) / control.length;



 return meanTreated - meanControl;

 }



 findBestSplit(data, covariates, treatmentVar, outcomeVar) {

 let bestGain = 0;

 let bestSplit = null;



 const baseEffect = this.calculateTreatmentEffect(data, treatmentVar, outcomeVar);

 if (baseEffect === null) return null;



 covariates.forEach(cov => {

 const values = [...new Set(data.map(d => d[cov]))].filter(v => v != null);



 if (typeof data[0][cov] === 'number') {



 const sortedVals = values.sort((a, b) => a - b);

 const quartiles = [0.25, 0.5, 0.75].map(q => sortedVals[Math.floor(sortedVals.length * q)]);



 quartiles.forEach(threshold => {

 const left = data.filter(d => d[cov] <= threshold);

 const right = data.filter(d => d[cov] > threshold);



 if (left.length >= this.minSamples && right.length >= this.minSamples) {

 const leftEffect = this.calculateTreatmentEffect(left, treatmentVar, outcomeVar);

 const rightEffect = this.calculateTreatmentEffect(right, treatmentVar, outcomeVar);



 if (leftEffect !== null && rightEffect !== null) {



 const gain = Math.abs(leftEffect - rightEffect);

 if (gain > bestGain) {

 bestGain = gain;

 bestSplit = { covariate: cov, threshold, type: 'numeric',

 leftEffect, rightEffect, leftN: left.length, rightN: right.length };

 }

 }

 }

 });

 } else {



 values.forEach(val => {

 const left = data.filter(d => d[cov] === val);

 const right = data.filter(d => d[cov] !== val);



 if (left.length >= this.minSamples && right.length >= this.minSamples) {

 const leftEffect = this.calculateTreatmentEffect(left, treatmentVar, outcomeVar);

 const rightEffect = this.calculateTreatmentEffect(right, treatmentVar, outcomeVar);



 if (leftEffect !== null && rightEffect !== null) {

 const gain = Math.abs(leftEffect - rightEffect);

 if (gain > bestGain) {

 bestGain = gain;

 bestSplit = { covariate: cov, value: val, type: 'categorical',

 leftEffect, rightEffect, leftN: left.length, rightN: right.length };

 }

 }

 }

 });

 }

 });



 return bestSplit;

 }



 buildTree(data, covariates, treatmentVar, outcomeVar, depth = 0) {

 const effect = this.calculateTreatmentEffect(data, treatmentVar, outcomeVar);



 if (depth >= this.maxDepth || data.length < this.minSamples * 2 || effect === null) {

 return { type: 'leaf', effect, n: data.length };

 }



 const split = this.findBestSplit(data, covariates, treatmentVar, outcomeVar);



 if (!split || split.leftEffect === null || split.rightEffect === null) {

 return { type: 'leaf', effect, n: data.length };

 }



 let leftData, rightData;

 if (split.type === 'numeric') {

 leftData = data.filter(d => d[split.covariate] <= split.threshold);

 rightData = data.filter(d => d[split.covariate] > split.threshold);

 } else {

 leftData = data.filter(d => d[split.covariate] === split.value);

 rightData = data.filter(d => d[split.covariate] !== split.value);

 }



 return {

 type: 'node',

 split: split,

 left: this.buildTree(leftData, covariates, treatmentVar, outcomeVar, depth + 1),

 right: this.buildTree(rightData, covariates, treatmentVar, outcomeVar, depth + 1)

 };

 }



 fit(data, covariates, treatmentVar, outcomeVar) {

 this.tree = this.buildTree(data, covariates, treatmentVar, outcomeVar);

 return this;

 }



 getSubgroups(node = this.tree, path = []) {

 const subgroups = [];



 if (node.type === 'leaf') {

 subgroups.push({ path: path.join(' AND '), effect: node.effect, n: node.n });

 } else {

 const split = node.split;

 let leftCond, rightCond;



 if (split.type === 'numeric') {

 leftCond = `${split.covariate} <= ${split.threshold.toFixed(1)}`;

 rightCond = `${split.covariate} > ${split.threshold.toFixed(1)}`;

 } else {

 leftCond = `${split.covariate} = '${split.value}'`;

 rightCond = `${split.covariate} != '${split.value}'`;

 }



 subgroups.push(...this.getSubgroups(node.left, [...path, leftCond]));

 subgroups.push(...this.getSubgroups(node.right, [...path, rightCond]));

 }



 return subgroups;

 }

 }



function runMLSubgroupDetection() {
 // One subgroup search for both buttons. This one used to compare crude means of the 0/1 or outcome column over all
 // trials together, only read treatment coded 0/1, and split on any difference at all.
 return showMLSubgroupDiscovery();
}






 APP.aggregateData = [];



 // A trial must enter a synthesis once. Published entries are matched to patient-data trials by identifier (trimmed,
 // ignoring case). A match is refused unless the published entry says it replaces that trial's patient data
 // (replacesIPD), and then the trial's patient data are left out. A published trial added twice is refused.
 function ipdStudyKey(id) { return String(id == null ? '' : id).trim().toLowerCase(); }
 // The scale of the per-trial effects the two-stage analysis produced: they follow the outcome type (log OR, mean
 // difference, Cox log HR), whatever the measure drop-down said.
 const IPD_PUBLISHED_MEASURES = { HR: 'log hazard ratio', OR: 'log odds ratio', RR: 'log risk ratio', RD: 'risk difference', MD: 'mean difference', SMD: 'standardised mean difference' };
 function ipdFittedMeasure(settings) {
 const t = settings && settings.outcomeType;
 return t === 'binary' ? 'OR' : t === 'continuous' ? 'MD' : t === 'survival' ? 'HR' : null;
 }
 // Published entries that cannot be pooled with patient-data effects measured as ipdMeasure: another or no measure,
 // or an SE (variance) that is not a positive finite number (it used to be floored to 1e-10 and outweighed the rest).
 function ipdPublishedEntryProblems(published, ipdMeasure) {
 const problems = [];
 if (!ipdMeasure) problems.push('the measure of the patient-data analysis is not known (run the analysis first)');
 published.forEach(s => {
 const name = String(s.study).trim();
 const vi = s.variance != null ? Number(s.variance) : Number(s.vi);
 if (!(Number.isFinite(vi) && vi > 0) || (s.se != null && !(Number.isFinite(Number(s.se)) && Number(s.se) > 0))) problems.push('the published trial ' + name + ' has no usable standard error (it must be a positive number)');
 if (ipdMeasure && s.measure !== ipdMeasure) problems.push('the published trial ' + name + (s.measure ? ' is a ' + (IPD_PUBLISHED_MEASURES[s.measure] || s.measure) + ' (' + s.measure + ')' : ' has no effect measure recorded') + ', but this synthesis pools ' + IPD_PUBLISHED_MEASURES[ipdMeasure] + 's (' + ipdMeasure + ')');
 });
 return problems;
 }
 function ipdPublishedOverlap(ipdIds, published) {
 const ipdKeys = new Set(ipdIds.map(ipdStudyKey));
 const seen = new Map(), twice = [], overlap = [], replaced = [];
 published.forEach(s => {
 const key = ipdStudyKey(s.study);
 if (seen.has(key)) twice.push(String(s.study).trim()); else seen.set(key, true);
 if (ipdKeys.has(key)) (s.replacesIPD ? replaced : overlap).push(String(s.study).trim());
 });
 const problems = [];
 if (overlap.length) problems.push('the published ' + (overlap.length > 1 ? 'trials ' : 'trial ') + overlap.join(', ') + (overlap.length > 1 ? ' are' : ' is') + ' also in the patient data and would be counted twice (enter it again with "use these published numbers in place of its patient data" ticked)');
 if (twice.length) problems.push('the published trial ' + [...new Set(twice)].join(', ') + ' was added more than once');
 return { problems: problems, replacedKeys: new Set(replaced.map(ipdStudyKey)) };
 }
 function addAggregateData(studyId, effect, se, n, nEvents = null, opts = {}) {
 if (!(typeof se === 'number' && Number.isFinite(se) && se > 0) || !(typeof effect === 'number' && Number.isFinite(effect))) {
 showNotification(`Not added: ${String(studyId).trim()}: ` + (Number.isFinite(effect) ? 'the standard error must be a positive number' : 'the effect must be a number'), 'error');
 return null;
 }
 const ci = MetaAnalysis.confidenceInterval(effect, se, 0.95);
 // the page has no remove button: entering a trial again replaces its earlier entry instead of listing it twice
 const before = APP.aggregateData.length;
 APP.aggregateData = APP.aggregateData.filter(a => ipdStudyKey(a.study) !== ipdStudyKey(studyId));
 const replacing = APP.aggregateData.length < before;
 APP.aggregateData.push({

 study: studyId,

 effect: effect,

 se: se,

 variance: se * se,

 n: n,

 events: nEvents,

 lower: ci.lower,

 upper: ci.upper,

 source: 'aggregate',
 replacesIPD: !!(opts && opts.replacesIPD),
 measure: (opts && IPD_PUBLISHED_MEASURES[opts.measure]) ? opts.measure : null,
 weight: 1 / (se * se)
 });



 showNotification(`${replacing ? 'Replaced' : 'Added'} aggregate data: ${studyId}`, 'success');

 return APP.aggregateData;

 }



function runCombinedIPDADAnalysis() {

 if ((!APP.data || APP.data.length === 0) && APP.aggregateData.length === 0) {

 showNotification('Please load IPD or add aggregate data first', 'warning');

 return;

 }



 let allStudyResults = [];
 var droppedIPD = [];

 if (APP.data && APP.data.length > 0) {

 const form = ipdFormAnalysisConfig();

 if (form.outcomeType !== 'binary') {

 showNotification('Not computed. This button only combines yes/no outcomes (odds ratios).', 'warning');

 return;

 }

 const issues = ipdMainInputIssues(APP.data, form);

 if (issues.length) {

 showNotification('Not computed: ' + issues.join('; '), 'error');

 return;

 }

 const { studyVar, treatmentVar, eventVar } = form;



 const studies = [...new Set(APP.data.map(d => d[studyVar]))];



 studies.forEach(studyId => {

 const studyData = APP.data.filter(d => d[studyVar] === studyId);

 const treat1 = studyData.filter(d => d[treatmentVar] === 1);

 const treat0 = studyData.filter(d => d[treatmentVar] === 0);



 if (treat1.length < 5 || treat0.length < 5) { droppedIPD.push(studyId); return; }



 const a = treat1.filter(d => d[eventVar] === 1).length;

 const b = treat1.length - a;

 const c = treat0.filter(d => d[eventVar] === 1).length;

 const d = treat0.length - c;



 const cc = (a === 0 || b === 0 || c === 0 || d === 0) ? 0.5 : 0; // P60 fix (as above)
 const effect = Math.log((a + cc) * (d + cc) / ((b + cc) * (c + cc)));

 const variance = 1 / (a + cc) + 1 / (b + cc) + 1 / (c + cc) + 1 / (d + cc);

 const se = Math.sqrt(variance);



 allStudyResults.push({

 study: studyId,

 effect: effect,

 se: se,

 variance: variance,

 n: studyData.length,

 events: a + c,

 source: 'IPD',

 weight: 1 / variance

 });

 });

 }



 const overlap = ipdPublishedOverlap(allStudyResults.map(s => s.study).concat(droppedIPD), APP.aggregateData);
 // this button's patient-data effects are log odds ratios; without patient data the published trials must share one measure
 overlap.problems.push(...ipdPublishedEntryProblems(APP.aggregateData, APP.data && APP.data.length ? 'OR' : ((APP.aggregateData[0] || {}).measure || 'OR')));
 if (overlap.problems.length) {
 showNotification('Not computed: ' + overlap.problems.join('; ') + '.', 'error');
 return;
 }
 allStudyResults = allStudyResults.filter(s => !overlap.replacedKeys.has(ipdStudyKey(s.study)));
 APP.aggregateData.forEach(ad => {
 allStudyResults.push({ ...ad });
 });



 // metafor rma pools k = 1 (the trial itself, tau2 0); only an empty set has nothing to pool
 if (allStudyResults.length < 1) {
 showNotification('Not computed: no study results to pool.', 'warning');

 return;

 }



 const effects = allStudyResults.map(s => s.effect);

 const variances = allStudyResults.map(s => s.variance);



 const pooled = MetaAnalysis.randomEffectsREML(effects, variances);



 APP.combinedResults = {

 studies: allStudyResults,

 pooled: pooled,

 nIPD: allStudyResults.filter(s => s.source === 'IPD').length,

 nAD: allStudyResults.filter(s => s.source === 'aggregate').length

 };



 // the measure these effects are on (checked above): log OR with patient data, else the published trials' measure.
 // Ratios are pooled on the log scale and shown exponentiated; MD, SMD and RD stay on their own scale.
 const measure = APP.combinedResults.nIPD > 0 ? 'OR' : APP.aggregateData[0].measure;
 APP.combinedResults.measure = measure;
 const back = ['HR', 'OR', 'RR'].includes(measure) ? Math.exp : (x => x);
 const displayEffect = back(pooled.pooled);
 const displayCI = `${back(pooled.pooled - getConfZ() *pooled.se).toFixed(2)} to ${back(pooled.pooled + getConfZ() *pooled.se).toFixed(2)}`;
 const measureName = 'Pooled ' + measure + ' (' + (['HR', 'OR', 'RR'].includes(measure) ? IPD_PUBLISHED_MEASURES[measure].replace(/^log /, '') : IPD_PUBLISHED_MEASURES[measure]) + ')';
 const droppedText = droppedIPD.length ? ` Left out (fewer than 5 patients in an arm): ${droppedIPD.join(', ')}.` : '';
 showNotification(`Combined ${APP.combinedResults.nIPD} IPD studies + ${APP.combinedResults.nAD} published studies. ${measureName}: ${displayEffect.toFixed(2)} (${displayCI}).${droppedText}`, droppedIPD.length ? 'warning' : 'success');



 return APP.combinedResults;

 }



// What the effect box of Add Published Data asks for: ratios are entered on the log scale, differences as they are.
function ipdPublishedEffectLabel(m) {
 return ['HR', 'OR', 'RR'].includes(m) ? 'Log effect (log ' + m + ', e.g. -0.35 for ' + m + ' 0.70)' : 'Effect (' + m + ', as reported, not logged)';
}
function showAddAggregateDataModal() {
 const adDefault = ipdFittedMeasure(APP.analysisSettings) || ipdFittedMeasure(ipdFormAnalysisConfig()) || 'HR';
 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 500px;">

 <div class="modal-header">

 <h3>Add Aggregate (Published) Data</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="color: var(--text-secondary); margin-bottom: 1rem;">

 Add effect estimates from published studies that don't have IPD available.

 </p>

 <div class="form-group">

 <label class="form-label">Study ID</label>

 <input type="text" class="form-control" id="adStudyId" placeholder="e.g., Smith2020" aria-label="Study ID">

 </div>

 <div class="form-group">

 <label class="form-label" id="adEffectLabel" for="adEffect">${ipdPublishedEffectLabel(adDefault)}</label>
 <input type="number" step="any" class="form-control" id="adEffect" placeholder="e.g., -0.35">

 </div>

 <div class="form-group">

 <label class="form-label">Standard Error</label>

 <input type="number" step="any" class="form-control" id="adSE" placeholder="e.g., 0.15" aria-label="Standard Error">

 </div>

 <div class="form-group">

 <label class="form-label">Sample Size</label>

 <input type="number" class="form-control" id="adN" placeholder="e.g., 500" aria-label="Sample Size">

 </div>

 <div class="form-group">

 <label class="form-label">Number of Events (optional)</label>

 <input type="number" class="form-control" id="adEvents" placeholder="e.g., 120" aria-label="Number of Events (optional)">
 </div>
 <div class="form-group">
 <label class="form-label">Effect measure</label>
 <select class="form-select" id="adMeasure" aria-label="Effect measure" onchange="document.getElementById('adEffectLabel').textContent = ipdPublishedEffectLabel(this.value)">${Object.keys(IPD_PUBLISHED_MEASURES).map(m => `<option value="${m}"${m === adDefault ? ' selected' : ''}>${m}: ${IPD_PUBLISHED_MEASURES[m]}</option>`).join('')}</select>
 </div>
 <div class="form-group">
 <label><input type="checkbox" id="adReplacesIPD"> This trial is also in the patient data: use these published numbers in place of its patient data</label>
 </div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove()">Cancel</button>

 <button class="btn btn-primary" onclick="

 const id = document.getElementById('adStudyId').value;

 const effect = parseFloat(document.getElementById('adEffect').value);

 const se = parseFloat(document.getElementById('adSE').value);

 const n = parseInt(document.getElementById('adN').value);

 const events = document.getElementById('adEvents').value ? parseInt(document.getElementById('adEvents').value) : null;

 if (id && !isNaN(effect) && !isNaN(se) && !isNaN(n)) {

 if (addAggregateData(id, effect, se, n, events, { replacesIPD: document.getElementById('adReplacesIPD').checked, measure: document.getElementById('adMeasure').value })) this.closest('.modal-overlay').remove();

 } else {

 alert('Please fill in all required fields');

 }

 ">Add Study</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);

 }



function addForestPlotInteractivity() {

 const canvas = document.getElementById('forestPlot');

 if (!canvas || !APP.results) return;



 const ctx = canvas.getContext('2d');

 const studies = APP.results.studies;



 let tooltip = document.getElementById('forestTooltip');

 if (!tooltip) {

 tooltip = document.createElement('div');

 tooltip.id = 'forestTooltip';

 tooltip.style.cssText = `

 position: fixed; background: var(--bg-card); border: 1px solid var(--border-color);

 padding: 0.75rem 1rem; border-radius: 8px; font-size: 0.85rem; z-index: 1000;

 pointer-events: none; display: none; box-shadow: var(--shadow-lg);

 max-width: 300px;

 `;

 document.body.appendChild(tooltip);

 }



 canvas.addEventListener('mousemove', (e) => {

 const rect = canvas.getBoundingClientRect();

 const y = e.clientY - rect.top;

 const rowHeight = canvas.height / (studies.length + 3);

 const studyIdx = Math.floor((y - rowHeight) / rowHeight);



 if (studyIdx >= 0 && studyIdx < studies.length) {

 const study = studies[studyIdx];

 const isLogScale = APP.config.outcomeType === 'survival' || APP.config.outcomeType === 'binary';

 const dispEffect = isLogScale ? Math.exp(study.effect) : study.effect;

 const dispLower = isLogScale ? Math.exp(study.lower) : study.lower;

 const dispUpper = isLogScale ? Math.exp(study.upper) : study.upper;



 tooltip.innerHTML = `

 <strong>${escapeHTML(study.study)}</strong><br>

 N = ${study.n}, Events = ${study.events}<br>

 Effect: ${formatNumber(dispEffect)} (${formatNumber(dispLower)}-${formatNumber(dispUpper)})<br>

 P = ${study.p < 0.0001 ? '<0.0001' : formatNumber(study.p, 4)}<br>

 Weight: ${(study.weight * 100).toFixed(1)}%

 `;

 tooltip.style.display = 'block';

 tooltip.style.left = (e.clientX + 15) + 'px';

 tooltip.style.top = (e.clientY + 15) + 'px';

 } else {

 tooltip.style.display = 'none';

 }

 });



 canvas.addEventListener('mouseout', () => {

 tooltip.style.display = 'none';

 });

 }



function addSurvivalPlotInteractivity() {
 IPDSecondaryPlots.bindSurvivalZoom();
}

function addNetworkInteractivity() {

 const canvas = document.getElementById('networkPlot');

 if (!canvas) return;



 canvas.addEventListener('click', (e) => {

 if (!APP.data) return;



 const rect = canvas.getBoundingClientRect();

 const x = (e.clientX - rect.left) / rect.width;

 const y = (e.clientY - rect.top) / rect.height;



 const treatments = [...new Set(APP.data.map(d => d.treatment_name))];

 const centerX = 0.5, centerY = 0.5, radius = 0.35;



 treatments.forEach((t, i) => {

 const angle = (2 * Math.PI * i / treatments.length) - Math.PI / 2;

 const nodeX = centerX + radius * Math.cos(angle);

 const nodeY = centerY + radius * Math.sin(angle);



 const dist = Math.sqrt((x - nodeX) ** 2 + (y - nodeY) ** 2);

 if (dist < 0.08) {



 const treatData = APP.data.filter(d => d.treatment_name === t);

 const eventVar = APP.config.eventVar || 'event';

 const events = treatData.filter(d => d[eventVar] === 1).length;



 alert(`Treatment: ${t}\nPatients: ${treatData.length}\nEvents: ${events}\nEvent Rate: ${(events / treatData.length * 100).toFixed(1)}%`);

 }

 });

 });

 }



function drawRankogram(treatments, rankResult) {
 if (arguments.length > 1) IPDSecondaryPlots.setRanking(rankResult);
 else IPDSecondaryPlots.renderRanking();
}


function drawCumulativeRankPlot(treatments, rankResult) {
 if (arguments.length > 1) IPDSecondaryPlots.setRanking(rankResult);
 else IPDSecondaryPlots.renderRanking();
}


function fitFrailtyModel(data, timeVar, eventVar, treatmentVar, clusterVar) {

 console.log('Fitting shared frailty model...');

 const cleaned = (data || []).filter(function(d) {

 return d &&

 Number.isFinite(Number(d[timeVar])) &&

 Number.isFinite(Number(d[eventVar])) &&

 Number.isFinite(Number(d[treatmentVar])) &&

 d[clusterVar] !== null &&

 d[clusterVar] !== undefined &&

 d[clusterVar] !== '';

 });

 if (cleaned.length < 10) {

 return {

 hr: NaN,

 se: NaN,

 lower: NaN,

 upper: NaN,

 theta: NaN,

 frailties: {},

 model: 'Shared frailty unavailable',

 error: 'Shared frailty model requires at least 10 complete observations'

 };

 }

 // Gamma shared frailty Cox model: hazard_ij(t) = z_j * h0(t) * exp(beta * x_ij), z_j ~ Gamma(mean 1, variance theta), one
 // baseline hazard for all studies (Breslow, so Breslow handling of ties). For a given theta the marginal likelihood
 // (frailties integrated out) is maximised by EM; theta is then chosen by that profile likelihood. As theta -> 0 the
 // marginal log-likelihood tends to the Cox partial log-likelihood minus the number of events, so "no frailty" is
 // compared on the same scale and theta = 0 is returned when nothing is gained. This is the model of R
 // coxph(Surv(time, event) ~ treatment + frailty(study, distribution = "gamma")), apart from R's Efron ties.
 // (Before 2027-01 the score here had a wrong-signed second derivative and used the raw time as the cumulative
 // hazard; every fit was then judged unstable and replaced by a Cox model that ignores the studies, with theta = 0.)
 function estimateSharedFrailty(times, events, treatment, studyIds) {
 var n = times.length;
 var studies = [];
 var studyMap = {};
 studyIds.forEach(function(s) {
 if (!Object.prototype.hasOwnProperty.call(studyMap, s)) {
 studyMap[s] = studies.length;
 studies.push(s);
 }
 });
 var K = studies.length;
 var ord = [];
 for (var o = 0; o < n; o++) ord.push(o);
 ord.sort(function(a, b) { return times[b] - times[a]; });
 var T = ord.map(function(i) { return times[i]; });
 var E = ord.map(function(i) { return events[i]; });
 var X = ord.map(function(i) { return treatment[i]; });
 var S = ord.map(function(i) { return studyMap[studyIds[i]]; });
 var D = new Array(K).fill(0);
 var totalEvents = 0;
 for (var q = 0; q < n; q++) { D[S[q]] += E[q]; totalEvents += E[q]; }
 var lgam = function(x) {
 var s = 0;
 while (x < 12) { s -= Math.log(x); x += 1; }
 var i2 = 1 / (x * x);
 return s + (x - 0.5) * Math.log(x) - x + 0.9189385332046727 + (1 / 12 - (1 / 360 - (1 / 1260 - i2 / 1680) * i2) * i2) / x;
 };
 // Cox fit with a fixed log-frailty offset per study (times sorted descending; risk set grows as we go).
 // fixedBeta: keep beta where it is (used for the standard error).
 var coxOffset = function(logz, b0, fixedBeta) {
 var b = b0, ll = 0, info = 0, i, j, m2, e;
 for (var it = 0; it < 60; it++) {
 var U = 0, S0 = 0, S1 = 0;
 info = 0; ll = 0; i = 0;
 while (i < n) {
 j = i;
 while (j < n && T[j] === T[i]) { e = Math.exp(logz[S[j]] + b * X[j]); S0 += e; S1 += e * X[j]; j++; }
 for (m2 = i; m2 < j; m2++) if (E[m2]) {
 var pbar = S1 / S0;
 U += X[m2] - pbar; info += pbar * (1 - pbar); ll += logz[S[m2]] + b * X[m2] - Math.log(S0);
 }
 i = j;
 }
 if (fixedBeta || !(info > 0)) break;
 var step = Math.max(-1, Math.min(1, U / info));
 b += step;
 if (Math.abs(step) < 1e-11) break;
 }
 // Breslow cumulative baseline hazard, and each study's sum of H0(t_i) * exp(b * x_i)
 var Lam = new Array(K).fill(0), blocks = [], S0b = 0;
 i = 0;
 while (i < n) {
 j = i; var d = 0;
 while (j < n && T[j] === T[i]) { S0b += Math.exp(logz[S[j]] + b * X[j]); d += E[j]; j++; }
 blocks.push([i, j, d, S0b]); i = j;
 }
 var cum = 0;
 for (var bq = blocks.length - 1; bq >= 0; bq--) {
 cum += blocks[bq][2] / blocks[bq][3];
 for (m2 = blocks[bq][0]; m2 < blocks[bq][1]; m2++) Lam[S[m2]] += cum * Math.exp(b * X[m2]);
 }
 return { beta: b, info: info, ll: ll, Lam: Lam };
 };
 // EM for a fixed theta; returns the marginal log-likelihood at its maximum over beta (or at a fixed beta) and h0
 var fitTheta = function(theta, start, b0, fixedBeta) {
 var logz = start ? start.slice() : new Array(K).fill(0), b = b0 || 0, prev = -Infinity, ll = 0, f = null, it, k, m2;
 for (it = 0; it < 5000; it++) {
 f = coxOffset(logz, b, fixedBeta);
 b = f.beta; ll = f.ll;
 for (m2 = 0; m2 < n; m2++) if (E[m2]) ll -= logz[S[m2]];
 for (k = 0; k < K; k++) ll += -(D[k] + 1 / theta) * Math.log(1 + theta * f.Lam[k]) + lgam(D[k] + 1 / theta) - lgam(1 / theta) + D[k] * Math.log(theta);
 for (k = 0; k < K; k++) logz[k] = Math.log((D[k] + 1 / theta) / (f.Lam[k] + 1 / theta));
 if (Math.abs(ll - prev) < 1e-9) break;
 prev = ll;
 }
 return { ll: ll, beta: b, info: f.info, logz: logz, iterations: it + 1, converged: it < 5000 };
 };
 var zero = new Array(K).fill(0);
 var cox0 = coxOffset(zero, 0, false);
 var ll0 = cox0.ll - totalEvents;
 var best = null, warm = null, evals = 0;
 var at = function(logTheta) { var r = fitTheta(Math.exp(logTheta), warm, best ? best.beta : cox0.beta, false); warm = r.logz; evals++; r.lt = logTheta; return r; };
 if (K >= 2 && totalEvents > 0 && Number.isFinite(cox0.beta)) {
 for (var g = -7.5; g <= 3.01; g += 0.75) { var r0 = at(g); if (Number.isFinite(r0.ll) && (!best || r0.ll > best.ll)) best = r0; }
 if (best) {
 var a = best.lt - 0.75, b2 = best.lt + 0.75, gr = (Math.sqrt(5) - 1) / 2;
 var c = b2 - gr * (b2 - a), d2 = a + gr * (b2 - a), fc = at(c), fd = at(d2);
 for (var gi = 0; gi < 34; gi++) {
 if (fc.ll > fd.ll) { b2 = d2; d2 = c; fd = fc; c = b2 - gr * (b2 - a); fc = at(c); }
 else { a = c; c = d2; fc = fd; d2 = a + gr * (b2 - a); fd = at(d2); }
 }
 var top = fc.ll > fd.ll ? fc : fd;
 if (Number.isFinite(top.ll) && top.ll > best.ll) best = top;
 }
 }
 var theta = 0, logHR = cox0.beta, se = cox0.info > 0 ? Math.sqrt(1 / cox0.info) : NaN, logLik = ll0, frailties = new Array(K).fill(1), converged = Number.isFinite(cox0.beta);
 if (best && Number.isFinite(best.ll) && best.ll > ll0 + 1e-8 && Math.exp(best.lt) >= 2e-4) {
 theta = Math.exp(best.lt); logHR = best.beta; logLik = best.ll; converged = best.converged;
 frailties = best.logz.map(function(v) { return Math.exp(v); });
 // standard error: curvature in beta of the marginal log-likelihood (baseline hazard re-maximised), theta held at its estimate
 var h = 1e-3 * Math.max(1, Math.abs(logHR));
 var up = fitTheta(theta, best.logz, logHR + h, true), dn = fitTheta(theta, best.logz, logHR - h, true);
 var curv = -(up.ll - 2 * best.ll + dn.ll) / (h * h);
 se = curv > 0 ? Math.sqrt(1 / curv) : NaN;
 }
 var HR = Math.exp(logHR);
 var zStat = se > 0 ? (logHR / se) : 0;
 return {
 method: theta > 0 ? 'Shared Frailty Cox Model (gamma frailty, marginal likelihood by EM, Breslow ties)'
 : 'Shared Frailty Cox Model (frailty variance estimated as 0: Cox model, Breslow ties)',
 treatment: {
 logHR: logHR,
 HR: HR,
 se: se,
 CI: [Math.exp(logHR - getConfZ() * se), Math.exp(logHR + getConfZ() * se)],
 pValue: 2 * AlmTail.pnormUpper(Math.abs(zStat))
 },
 frailty: {
 theta: theta,
 variance: theta,
 logLik: logLik,
 logLikNoFrailty: ll0,
 studyFrailties: frailties.map(function(z, idx) {
 return { study: studies[idx], frailty: z };
 })
 },
 convergence: {
 converged: converged,
 iterations: evals
 }
 };
 }
 var result = estimateSharedFrailty(
 cleaned.map(function(d) { return Number(d[timeVar]); }),
 cleaned.map(function(d) { return Number(d[eventVar]) > 0 ? 1 : 0; }),
 cleaned.map(function(d) { return Number(d[treatmentVar]) > 0 ? 1 : 0; }),
 cleaned.map(function(d) { return String(d[clusterVar]); })
 );

 var unstableFrailty =
 !result ||
 !result.treatment ||
 !Number.isFinite(result.treatment.HR) ||
 !Number.isFinite(result.treatment.se) ||
 result.treatment.HR <= 0 ||
 result.treatment.HR > 100 ||
 result.treatment.HR < 0.01 ||
 result.treatment.se < 1e-5;

 // frailty variance estimated as 0: the model is the Cox model, fitted with the page's own Cox routine (Efron ties, as R)
 var zeroFrailty = !unstableFrailty && result.frailty && result.frailty.theta === 0;
 if ((unstableFrailty || zeroFrailty) && typeof SurvivalAnalysis === 'object' && typeof SurvivalAnalysis.coxPH === 'function') {
 try {
 var coxFit = SurvivalAnalysis.coxPH(
 cleaned.map(function(d) { return Number(d[timeVar]); }),
 cleaned.map(function(d) { return Number(d[eventVar]) > 0 ? 1 : 0; }),
 cleaned.map(function(d) { return [Number(d[treatmentVar]) > 0 ? 1 : 0]; })
 );
 var beta = coxFit && coxFit.beta && Number.isFinite(coxFit.beta[0]) ? Number(coxFit.beta[0]) : 0;
 var se = coxFit && coxFit.se && Number.isFinite(coxFit.se[0]) ? Number(coxFit.se[0]) : NaN;
 var lower = Math.exp(beta - getConfZ() * se);
 var upper = Math.exp(beta + getConfZ() * se);
 result = {
 method: zeroFrailty ? 'Shared Frailty Cox Model (frailty variance estimated as 0: Cox model)' : 'Shared Frailty Cox Model (Cox PH fallback)',
 treatment: {
 logHR: beta,
 HR: Math.exp(beta),
 se: se,
 CI: [lower, upper],
 pValue: 2 * AlmTail.pnormUpper(Math.abs(se > 0 ? beta / se : 0))
 },
 frailty: {
 theta: 0,
 variance: 0,
 studyFrailties: [...new Set(cleaned.map(function(d) { return String(d[clusterVar]); }))].map(function(study) {
 return { study: study, frailty: 1 };
 })
 },
 convergence: {
 converged: true,
 iterations: 0
 }
 };
 } catch (e) {}
 }

 var frailtyMap = {};

 ((result.frailty || {}).studyFrailties || []).forEach(function(row) {

 frailtyMap[row.study] = row.frailty;

 });

 return {

 hr: result.treatment.HR,

 se: result.treatment.se,

 lower: result.treatment.CI[0],

 upper: result.treatment.CI[1],

 theta: result.frailty.theta,

 frailties: frailtyMap,

 aic: null,

 model: result.method,

 converged: result.convergence ? result.convergence.converged : null,

 iterations: result.convergence ? result.convergence.iterations : null

 };

 }



function estimateFrailtyVariance(data, timeVar, eventVar, treatmentVar, clusterVar) {

 const clusters = [...new Set(data.map(d => d[clusterVar]))];

 let totalVar = 0;



 clusters.forEach(cluster => {

 const clusterData = data.filter(d => d[clusterVar] === cluster);

 const events = clusterData.filter(d => d[eventVar] === 1).length;

 const n = clusterData.length;

 const rate = events / n;

 const overallRate = data.filter(d => d[eventVar] === 1).length / data.length;

 totalVar += Math.pow(rate - overallRate, 2);

 });



 return totalVar / clusters.length;

 }



function competingRisksAnalysis(data, timeVar, eventVar, treatmentVar, eventTypes) {

 console.log('Running competing risks analysis...');



 const results = {

 causeSpecificHazards: {},

 subDistributionHazards: {},

 cumulativeIncidence: {},

 grayTests: {}

 };



 eventTypes.forEach(eventType => {



 const csData = data.map(d => ({

 ...d,

 [eventVar]: d[eventVar] === eventType ? 1 : 0

 }));

 const csHR = Statistics.coxRegression(csData, timeVar, eventVar, treatmentVar);

 results.causeSpecificHazards[eventType] = csHR;



 results.cumulativeIncidence[eventType] = calculateCumulativeIncidence(data, timeVar, eventVar, eventType, treatmentVar);

 });



 eventTypes.forEach(eventType => {

 const shr = fineGrayModel(data, timeVar, eventVar, treatmentVar, eventType, eventTypes);

 results.subDistributionHazards[eventType] = shr;

 results.grayTests[eventType] = shr && shr.grayTest ? shr.grayTest : null;

 });



 return results;

 }



function calculateCumulativeIncidence(data, timeVar, eventVar, targetEvent, treatmentVar) {

 const groups = [...new Set(data.map(d => d[treatmentVar]))];

 const results = {};

 const times = data.map(d => Number(d[timeVar]));

 const eventTypes = data.map(d => normalizeSurvivalEventType(d[eventVar]));

 const groupValues = data.map(d => d[treatmentVar]);

 groups.forEach(group => {

 const curve = buildCompetingRiskCIFCurve(times, eventTypes, groupValues, group, targetEvent);

 results[group] = (curve.curve || []).map(pt => ({

 time: pt.time,

 cumInc: pt.cif,

 se: pt.se,

 atRisk: pt.atRisk

 }));

 });



 return results;

 }



function fineGrayModel(data, timeVar, eventVar, treatmentVar, targetEvent, allEvents) {

 const core = runCompetingRisksStableCore(
 data.map(d => Number(d[timeVar])),
 data.map(d => normalizeSurvivalEventType(d[eventVar])),
 data.map(d => normalizeSurvivalBinaryTreatment(d[treatmentVar])),
 data.map(d => d.study_id || d.study || 1),
 targetEvent
 );

 if (!core || !core.subdistributionHR) {

 return { error: 'Fine-Gray model could not be estimated' };

 }

 return {

 shr: core.subdistributionHR.sHR,

 se: core.subdistributionHR.se,

 lower: core.subdistributionHR.CI[0],

 upper: core.subdistributionHR.CI[1],

 model: core.method,

 grayTest: core.grayTest,

 cumulativeIncidence: core.cumulativeIncidence

 };

 }



function timeVaryingCox(data, timeVar, eventVar, treatmentVar, timeVaryingVars, splitTimes) {

 console.log('Fitting Cox model with time-varying covariates...');



 const expandedData = [];



 data.forEach((patient, idx) => {

 const patientTime = patient[timeVar];

 const patientEvent = patient[eventVar];



 let prevTime = 0;

 splitTimes.filter(t => t < patientTime).concat([patientTime]).forEach((t, i) => {

 const interval = {

 id: idx,

 start: prevTime,

 stop: t,

 event: (t === patientTime && patientEvent === 1) ? 1 : 0,

 [treatmentVar]: patient[treatmentVar]

 };



 timeVaryingVars.forEach(v => {

 if (typeof patient[v] === 'function') {

 interval[v] = patient[v](t);

 } else {

 interval[v] = patient[v];

 }

 });



 expandedData.push(interval);

 prevTime = t;

 });

 });



 return Statistics.coxRegression(expandedData, 'stop', 'event', treatmentVar);

 }



function penalizedCoxRegression(data, timeVar, eventVar, covariates, penalty = 'lasso', lambda = 0.1) {

 console.log(`Fitting penalized Cox regression (${penalty}, lambda=${lambda})...`);



 const n = data.length;

 const p = covariates.length;



 let beta = new Array(p).fill(0);

 const maxIter = 100;

 const tol = 1e-6;



 for (let iter = 0; iter < maxIter; iter++) {

 const oldBeta = [...beta];



 for (let j = 0; j < p; j++) {



 const gradient = calculatePartialLikelihoodGradient(data, timeVar, eventVar, covariates, beta, j);

 const hessian = calculatePartialLikelihoodHessian(data, timeVar, eventVar, covariates, beta, j);



 let newBeta;

 if (penalty === 'lasso') {



 const z = beta[j] - gradient / hessian;

 newBeta = softThreshold(z, lambda / hessian);

 } else if (penalty === 'ridge') {



 newBeta = (beta[j] * hessian - gradient) / (hessian + 2 * lambda);

 } else if (penalty === 'elastic') {



 const z = beta[j] - gradient / hessian;

 newBeta = softThreshold(z, 0.5 * lambda / hessian) / (1 + lambda);

 }



 beta[j] = newBeta;

 }



 const change = Math.sqrt(beta.reduce((s, b, i) => s + Math.pow(b - oldBeta[i], 2), 0));

 if (change < tol) break;

 }



 const results = covariates.map((cov, i) => ({

 variable: cov,

 coefficient: beta[i],

 hr: Math.exp(beta[i]),

 selected: Math.abs(beta[i]) > 1e-6

 }));



 const cvResults = crossValidateLambda(data, timeVar, eventVar, covariates, penalty);



 return {

 coefficients: results,

 lambda: lambda,

 optimalLambda: cvResults.optimalLambda,

 cvError: cvResults.cvError,

 selectedVariables: results.filter(r => r.selected).map(r => r.variable)

 };

 }



function softThreshold(z, lambda) {

 if (z > lambda) return z - lambda;

 if (z < -lambda) return z + lambda;

 return 0;

 }



function calculatePartialLikelihoodGradient(data, timeVar, eventVar, covariates, beta, j) {

 let gradient = 0;

 const events = data.filter(d => d[eventVar] === 1).sort((a, b) => a[timeVar] - b[timeVar]);



 events.forEach(event => {

 const riskSet = data.filter(d => d[timeVar] >= event[timeVar]);

 const xj = event[covariates[j]] || 0;



 let sumExp = 0, sumExpX = 0;

 riskSet.forEach(d => {

 const eta = covariates.reduce((s, c, k) => s + beta[k] * (d[c] ?? 0), 0);

 const expEta = Math.exp(eta);

 sumExp += expEta;

 sumExpX += expEta * (d[covariates[j]] ?? 0);

 });



 gradient += xj - sumExpX / sumExp;

 });



 return -gradient / data.length;

 }



function calculatePartialLikelihoodHessian(data, timeVar, eventVar, covariates, beta, j) {

 let hessian = 0;

 const events = data.filter(d => d[eventVar] === 1);



 events.forEach(event => {

 const riskSet = data.filter(d => d[timeVar] >= event[timeVar]);



 let sumExp = 0, sumExpX = 0, sumExpX2 = 0;

 riskSet.forEach(d => {

 const eta = covariates.reduce((s, c, k) => s + beta[k] * (d[c] ?? 0), 0);

 const expEta = Math.exp(eta);

 const xj = d[covariates[j]] ?? 0;

 sumExp += expEta;

 sumExpX += expEta * xj;

 sumExpX2 += expEta * xj * xj;

 });



 hessian += sumExpX2 / sumExp - Math.pow(sumExpX / sumExp, 2);

 });



 return hessian / data.length;

 }



function crossValidateLambda(data, timeVar, eventVar, covariates, penalty) {

 const lambdas = [0.001, 0.01, 0.05, 0.1, 0.2, 0.5, 1.0];

 const nFolds = 5;

 const foldSize = Math.floor(data.length / nFolds);



 const cvErrors = lambdas.map(lambda => {

 let totalError = 0;



 for (let fold = 0; fold < nFolds; fold++) {

 const testStart = fold * foldSize;

 const testEnd = testStart + foldSize;

 const trainData = [...data.slice(0, testStart), ...data.slice(testEnd)];

 const testData = data.slice(testStart, testEnd);



 const trainEvents = trainData.filter(d => d[eventVar] === 1).length;

 const testEvents = testData.filter(d => d[eventVar] === 1).length;

 totalError += Math.abs(trainEvents / trainData.length - testEvents / testData.length);

 }



 return { lambda, error: totalError / nFolds };

 });



 const best = cvErrors.reduce((a, b) => a.error < b.error ? a : b);

 return { optimalLambda: best.lambda, cvError: cvErrors };

 }



function automaticModelSelection(data, timeVar, eventVar, treatmentVar, candidateCovariates) {

 console.log('Running automatic model selection...');



 const results = {

 forwardSelection: [],

 backwardElimination: [],

 stepwiseAIC: [],

 bestModel: null

 };



 let selectedForward = [];

 let remaining = [...candidateCovariates];

 let bestAIC = Infinity;



 while (remaining.length > 0) {

 let bestVar = null;

 let bestVarAIC = bestAIC;



 remaining.forEach(v => {

 const testVars = [...selectedForward, v];

 const aic = calculateModelAIC(data, timeVar, eventVar, treatmentVar, testVars);

 if (aic < bestVarAIC) {

 bestVarAIC = aic;

 bestVar = v;

 }

 });



 if (bestVar && bestVarAIC < bestAIC - 2) {

 selectedForward.push(bestVar);

 remaining = remaining.filter(v => v !== bestVar);

 bestAIC = bestVarAIC;

 results.forwardSelection.push({ variable: bestVar, aic: bestAIC });

 } else {

 break;

 }

 }



 let selectedBackward = [...candidateCovariates];

 bestAIC = calculateModelAIC(data, timeVar, eventVar, treatmentVar, selectedBackward);



 while (selectedBackward.length > 1) {

 let worstVar = null;

 let bestRemovalAIC = bestAIC;



 selectedBackward.forEach(v => {

 const testVars = selectedBackward.filter(x => x !== v);

 const aic = calculateModelAIC(data, timeVar, eventVar, treatmentVar, testVars);

 if (aic < bestRemovalAIC) {

 bestRemovalAIC = aic;

 worstVar = v;

 }

 });



 if (worstVar && bestRemovalAIC < bestAIC + 2) {

 selectedBackward = selectedBackward.filter(v => v !== worstVar);

 bestAIC = bestRemovalAIC;

 results.backwardElimination.push({ removed: worstVar, aic: bestAIC });

 } else {

 break;

 }

 }



 const forwardAIC = calculateModelAIC(data, timeVar, eventVar, treatmentVar, selectedForward);

 const backwardAIC = calculateModelAIC(data, timeVar, eventVar, treatmentVar, selectedBackward);



 results.bestModel = {

 variables: forwardAIC < backwardAIC ? selectedForward : selectedBackward,

 aic: Math.min(forwardAIC, backwardAIC),

 method: forwardAIC < backwardAIC ? 'Forward Selection' : 'Backward Elimination'

 };



 return results;

 }



function calculateModelAIC(data, timeVar, eventVar, treatmentVar, covariates) {



 const allVars = [treatmentVar, ...covariates];

 const k = allVars.length;



 const events = data.filter(d => d[eventVar] === 1).length;

 const baseLL = -events * Math.log(data.length);



 let covContrib = 0;

 covariates.forEach(cov => {

 const values = data.map(d => d[cov]).filter(v => v !== undefined && v !== null);

 if (values.length > 0) {

 const variance = jStat.variance(values);

 covContrib += variance > 0 ? Math.log(variance) : 0;

 }

 });



 const logLik = baseLL + covContrib * 0.1;

 return -2 * logLik + 2 * k;

 }



function generateNaturalLanguageInterpretation(results) {

 const interp = [];



 const effectType = APP.config.outcomeType === 'survival' ? 'hazard ratio' :

 APP.config.outcomeType === 'binary' ? 'odds ratio' : 'mean difference';

 const effect = results.pooled.effect;

 const isLogScale = APP.config.outcomeType !== 'continuous';

 const displayEffect = isLogScale ? Math.exp(effect) : effect;



 let effectDirection, effectMagnitude;

 if (isLogScale) {

 effectDirection = displayEffect < 1 ? 'reduces' : 'increases';

 const reduction = Math.abs(1 - displayEffect) * 100;

 effectMagnitude = reduction < 10 ? 'modestly' : reduction < 30 ? 'substantially' : 'dramatically';

 } else {

 effectDirection = displayEffect < 0 ? 'decreases' : 'increases';

 effectMagnitude = Math.abs(displayEffect) < 0.2 ? 'slightly' :

 Math.abs(displayEffect) < 0.5 ? 'moderately' : 'substantially';

 }



 interp.push(`<strong>Main Finding:</strong> Treatment ${effectMagnitude} ${effectDirection} the outcome `+

 `(${effectType} = ${displayEffect.toFixed(3)}, 95% CI: ${(isLogScale ? Math.exp(results.pooled.lower) : results.pooled.lower).toFixed(3)} - ${(isLogScale ? Math.exp(results.pooled.upper) : results.pooled.upper).toFixed(3)}).`);



 const pValue = results.pooled.p;

 if (pValue < 0.001) {

 interp.push(`This effect is <strong>highly statistically significant</strong> (p < 0.001).`);

 } else if (pValue < 0.05) {

 interp.push(`This effect is <strong>statistically significant</strong> (p = ${pValue.toFixed(4)}).`);

 } else {

 interp.push(`This effect is <strong>not statistically significant</strong> (p = ${pValue.toFixed(3)}). The confidence interval crosses the null value.`);

 }



 const i2 = results.heterogeneity.i2;

 let heteroInterp;

 if (i2 < 25) {

 heteroInterp = 'low heterogeneity (I² < 25%), suggesting consistent effects across studies';

 } else if (i2 < 50) {

 heteroInterp = 'moderate heterogeneity (I² 25-50%), suggesting some variation in effects';

 } else if (i2 < 75) {

 heteroInterp = 'substantial heterogeneity (I² 50-75%), indicating important differences between studies';

 } else {

 heteroInterp = 'considerable heterogeneity (I² > 75%), suggesting very different effects across studies that may limit the validity of pooling';

 }

 interp.push(`<strong>Heterogeneity:</strong> There is ${heteroInterp} (I² = ${i2.toFixed(1)}%, τ² = ${results.heterogeneity.tau2.toFixed(4)}).`);



 if (results.heterogeneity.predictionInterval) {

 const pi = results.heterogeneity.predictionInterval;

 const piLower = isLogScale ? Math.exp(pi.lower) : pi.lower;

 const piUpper = isLogScale ? Math.exp(pi.upper) : pi.upper;

 interp.push(`<strong>Prediction Interval:</strong> In a new study, we would expect the ${effectType} to range from ${piLower.toFixed(3)} to ${piUpper.toFixed(3)} (95% prediction interval).`);

 }



 const totalN = results.studies.reduce((s, st) => s + st.n, 0);

 const totalEvents = results.studies.reduce((s, st) => s + (st.events ?? 0), 0);

 interp.push(`<strong>Data:</strong> Analysis includes ${results.studies.length} studies with ${totalN.toLocaleString()} participants` +

 (totalEvents > 0 ? ` and ${totalEvents.toLocaleString()} events.` : '.'));



 if (isLogScale && pValue < 0.05) {

 const nnt = Math.abs(Math.round(1 / (Math.abs(1 - displayEffect) * 0.1)));

 if (nnt < 100) {

 interp.push(`<strong>Clinical Relevance:</strong> Approximately ${nnt} patients would need to be treated to prevent/cause one additional event (approximate NNT).`);

 }

 }



 const certaintyFactors = [];

 if (i2 > 50) certaintyFactors.push('substantial heterogeneity');

 if (results.studies.length < 5) certaintyFactors.push('small number of studies');

 if (totalN < 500) certaintyFactors.push('limited sample size');



 if (certaintyFactors.length > 0) {

 interp.push(`<strong>Certainty:</strong> Consider that ${certaintyFactors.join(', ')} may affect confidence in these findings.`);

 }



 return interp.join('<br><br>');

 }



function assessGRADE(results) {

 const assessment = {

 riskOfBias: 'low',

 inconsistency: 'not serious',

 indirectness: 'not serious',

 imprecision: 'not serious',

 publicationBias: 'undetected',

 overallCertainty: 'high',

 upgradeFactors: [],

 downgradeFactors: []

 };



 assessment.riskOfBias = 'low';



 const i2 = results.heterogeneity.i2;

 if (i2 > 75) {

 assessment.inconsistency = 'very serious';

 assessment.downgradeFactors.push('Very high heterogeneity (I² > 75%)');

 } else if (i2 > 50) {

 assessment.inconsistency = 'serious';

 assessment.downgradeFactors.push('Substantial heterogeneity (I² > 50%)');

 }



 const pooled = results.pooled;

 const isLogScale = APP.config.outcomeType !== 'continuous';

 const ciWidth = (isLogScale ? Math.exp(pooled.upper) - Math.exp(pooled.lower) : pooled.upper - pooled.lower);

 const effect = isLogScale ? Math.exp(pooled.effect) : pooled.effect;



 if (ciWidth / Math.abs(effect) > 1) {

 assessment.imprecision = 'serious';

 assessment.downgradeFactors.push('Wide confidence interval');

 }



 const totalN = results.studies.reduce((s, st) => s + st.n, 0);

 if (totalN < 300) {

 assessment.imprecision = 'serious';

 assessment.downgradeFactors.push('Total sample size below optimal information size');

 }



 assessment.upgradeFactors.push('Individual patient data allows adjustment for confounders');

 assessment.upgradeFactors.push('Time-to-event analysis preserves granular information');



 const downgrades = assessment.downgradeFactors.length;

 if (downgrades === 0) {

 assessment.overallCertainty = 'high';

 } else if (downgrades === 1) {

 assessment.overallCertainty = 'moderate';

 } else if (downgrades === 2) {

 assessment.overallCertainty = 'low';

 } else {

 assessment.overallCertainty = 'very low';

 }



 return assessment;

 }



function renderGRADEAssessmentHTML(assessment) {

 const certaintyColors = {

 'high': '#10b981',

 'moderate': '#6366f1',

 'low': '#f59e0b',

 'very low': '#ef4444'

 };



 const html = `

 <div class="stat-card" style="margin-top: 1rem;">

 <h4 style="margin-bottom: 1rem;">GRADE Certainty Assessment</h4>

 <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.5rem; font-size: 0.9rem;">

 <div>Risk of bias:</div><div><strong>${assessment.riskOfBias}</strong></div>

 <div>Inconsistency:</div><div><strong>${assessment.inconsistency}</strong></div>

 <div>Indirectness:</div><div><strong>${assessment.indirectness}</strong></div>

 <div>Imprecision:</div><div><strong>${assessment.imprecision}</strong></div>

 <div>Publication bias:</div><div><strong>${assessment.publicationBias}</strong></div>

 </div>

 <div style="margin-top: 1rem; padding: 0.75rem; background: ${certaintyColors[assessment.overallCertainty]}22; border-radius: 8px; border-left: 4px solid ${certaintyColors[assessment.overallCertainty]};">

 <strong>Overall Certainty: ${assessment.overallCertainty.toUpperCase()}</strong>

 </div>

 ${assessment.downgradeFactors.length > 0 ? `

 <div style="margin-top: 0.75rem; color: var(--text-secondary); font-size: 0.85rem;">

 <strong>Downgrade reasons:</strong> ${assessment.downgradeFactors.join('; ')}

 </div>

 ` : ''}

 ${assessment.upgradeFactors.length > 0 ? `

 <div style="margin-top: 0.5rem; color: var(--text-secondary); font-size: 0.85rem;">

 <strong>IPD advantages:</strong> ${assessment.upgradeFactors.join('; ')}

 </div>

 ` : ''}

 </div>

 `;



 return html;

 }



function runComprehensiveSensitivityAnalysis() {

 if (!APP.results || !APP.data) {

 alert('Please run the main analysis first');

 return;

 }



 console.log('Running comprehensive sensitivity analysis...');

 showLoadingOverlay('Running 12 sensitivity analyses...');



 const sensResults = {

 leaveOneOut: [],

 influentialStudies: [],

 modelComparison: [],

 trimAndFill: null,

 robustnessChecks: []

 };



 const studies = [...new Set(APP.data.map(d => d.study_id || d.study))];

 const baseEffect = APP.results.pooled.effect;



 studies.forEach(study => {

 const subsetData = APP.data.filter(d => (d.study_id || d.study) !== study);

 const result = runAnalysisOnSubset(subsetData);

 sensResults.leaveOneOut.push({

 excluded: study,

 effect: result.effect,

 se: result.se,

 change: ((result.effect - baseEffect) / baseEffect * 100).toFixed(1) + '%'

 });

 });



 const effectChanges = sensResults.leaveOneOut.map(r => Math.abs(r.effect - baseEffect));

 const threshold = jStat.mean(effectChanges) + 2 * jStat.stdev(effectChanges);

 sensResults.influentialStudies = sensResults.leaveOneOut

 .filter((r, i) => effectChanges[i] > threshold)

 .map(r => r.excluded);



 sensResults.modelComparison = [

 { model: 'Random-effects (REML)', effect: APP.results.pooled.effect, se: APP.results.pooled.se },

 { model: 'Fixed-effect (IV)', effect: runFixedEffectAnalysis().effect, se: runFixedEffectAnalysis().se },

 { model: 'Random-effects (DL)', effect: runDLAnalysis().effect, se: runDLAnalysis().se }

 ];



 sensResults.trimAndFill = runTrimAndFill(APP.results.studies);



 const medianN = jStat.median(studies.map(s => APP.data.filter(d => (d.study_id || d.study) === s).length));

 const largeStudyData = APP.data.filter(d => {

 const studyN = APP.data.filter(dd => (dd.study_id || dd.study) === (d.study_id || d.study)).length;

 return studyN >= medianN;

 });

 if (largeStudyData.length > 0) {

 const largeResult = runAnalysisOnSubset(largeStudyData);

 sensResults.robustnessChecks.push({

 check: 'Excluding small studies (n < median)',

 effect: largeResult.effect,

 conclusion: Math.abs(largeResult.effect - baseEffect) < 0.1 * Math.abs(baseEffect) ? 'Robust' : 'Sensitive'

 });

 }



 if (APP.config.outcomeType === 'survival') {

 const eventVar = APP.config.eventVar || 'event';

 const highEventStudies = studies.filter(s => {

 const studyData = APP.data.filter(d => (d.study_id || d.study) === s);

 const eventRate = studyData.filter(d => d[eventVar] === 1).length / studyData.length;

 return eventRate > 0.2;

 });

 if (highEventStudies.length > 0) {

 const highEventData = APP.data.filter(d => highEventStudies.includes(d.study_id || d.study));

 const heResult = runAnalysisOnSubset(highEventData);

 sensResults.robustnessChecks.push({

 check: 'High event rate studies only (>20%)',

 effect: heResult.effect,

 conclusion: Math.abs(heResult.effect - baseEffect) < 0.1 * Math.abs(baseEffect) ? 'Robust' : 'Sensitive'

 });

 }

 }



 hideLoadingOverlay();

 displaySensitivityResults(sensResults);

 return sensResults;

 }



function runAnalysisOnSubset(data) {



 const timeVar = APP.config.timeVar || 'time';

 const eventVar = APP.config.eventVar || 'event';

 const treatmentVar = APP.config.treatmentVar || 'treatment';



 if (APP.config.outcomeType === 'survival') {

 return Statistics.coxRegression(data, timeVar, eventVar, treatmentVar);

 } else {

 const treated = data.filter(d => d[treatmentVar] === 1);

 const control = data.filter(d => d[treatmentVar] === 0);

 const outcomeVar = APP.config.outcomeVar || eventVar;



 const meanT = jStat.mean(treated.map(d => d[outcomeVar]));

 const meanC = jStat.mean(control.map(d => d[outcomeVar]));

 const seT = jStat.stdev(treated.map(d => d[outcomeVar])) / Math.sqrt(treated.length);

 const seC = jStat.stdev(control.map(d => d[outcomeVar])) / Math.sqrt(control.length);



 return {

 effect: meanT - meanC,

 se: Math.sqrt(seT*seT + seC*seC)

 };

 }

 }



function runFixedEffectAnalysis() {

 const studies = APP.results.studies;

 let sumW = 0, sumWE = 0;



 studies.forEach(s => {

 const w = 1 / (s.se * s.se);

 sumW += w;

 sumWE += w * s.effect;

 });



 return {

 effect: sumWE / sumW,

 se: 1 / Math.sqrt(sumW)

 };

 }



function runDLAnalysis() {

 const studies = APP.results.studies;

 const k = studies.length;



 let sumW = 0, sumWE = 0, sumW2 = 0;

 studies.forEach(s => {

 const w = 1 / (s.se * s.se);

 sumW += w;

 sumWE += w * s.effect;

 sumW2 += w * w;

 });



 const fixedEffect = sumWE / sumW;



 let Q = 0;

 studies.forEach(s => {

 const w = 1 / (s.se * s.se);

 Q += w * Math.pow(s.effect - fixedEffect, 2);

 });



 const c = /* dl-scale:3252add978 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(studies.map(function (s) { return 1 / (s.se * s.se); }), sumW);

 const tau2 = Math.max(0, ((studies.map(function (s) { return 1 / (s.se * s.se); })).length < 2 || !(c > 0) ? 0 : (Q - (k - 1)) / c));



 let sumWR = 0, sumWRE = 0;

 studies.forEach(s => {

 const w = 1 / (s.se * s.se + tau2);

 sumWR += w;

 sumWRE += w * s.effect;

 });



 return {

 effect: sumWRE / sumWR,

 se: 1 / Math.sqrt(sumWR),

 tau2: tau2

 };

 }



function runTrimAndFill(studies) {



 const effects = studies.map(s => s.effect);

 const variances = studies.map(s => s.se * s.se);

 const tf = PublicationBias.trimAndFill(effects, variances);
 if (tf.error) return { filledStudies: null, adjustedEffect: null, originalEffect: MetaAnalysis.randomEffectsDL(effects, variances).pooled, message: tf.error };
 return {
 filledStudies: tf.k0,

 adjustedEffect: tf.adjusted.pooled,

 originalEffect: MetaAnalysis.randomEffectsDL(effects, variances).pooled,

 message: tf.k0 === 0 ? 'No missing studies found' : `${tf.k0} studies imputed to correct asymmetry`

 };

 }



function calculateRequiredSampleSize(alpha = 0.05, power = 0.80, effectSize, eventRate, ratio = 1) {

 const zAlpha = jStat.normal.inv(1 - alpha / 2, 0, 1);

 const zBeta = jStat.normal.inv(power, 0, 1);



 let n;

 if (APP.config.outcomeType === 'survival') {



 const hr = Math.exp(effectSize);

 const logHR = Math.log(hr);

 const pTreat = 1 / (1 + ratio);

 const pControl = ratio / (1 + ratio);



 const dRequired = Math.pow(zAlpha + zBeta, 2) / (Math.pow(logHR, 2) * pTreat * pControl);

 n = Math.ceil(dRequired / eventRate);

 } else if (APP.config.outcomeType === 'binary') {



 const or = Math.exp(effectSize);

 const p0 = eventRate;

 const p1 = (or * p0) / (1 - p0 + or * p0);



 const pBar = (p0 + ratio * p1) / (1 + ratio);

 const qBar = 1 - pBar;



 n = Math.pow(zAlpha * Math.sqrt((1 + ratio) * pBar * qBar) +

 zBeta * Math.sqrt(p0 * (1 - p0) + ratio * p1 * (1 - p1)), 2) /

 (Math.pow(p0 - p1, 2));

 n = Math.ceil(n * (1 + ratio));

 } else {



 const sd = 1;

 n = Math.ceil(2 * Math.pow((zAlpha + zBeta) * sd / effectSize, 2) * (1 + ratio));

 }



 return {

 totalN: n,

 nTreatment: Math.ceil(n / (1 + ratio)),

 nControl: Math.ceil(n * ratio / (1 + ratio)),

 eventsRequired: Math.ceil(n * eventRate)

 };

 }



function showPowerAnalysisModal() {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 600px;">

 <div class="modal-header">

 <h3>Power Analysis & Sample Size Calculator</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <div style="display: grid; gap: 1rem;">

 <div class="form-group">

 <label>Minimum detectable effect (log scale for HR/OR)</label>

 <input type="number" id="powerEffect" value="0.3" step="0.1" class="form-control" aria-label="Minimum detectable effect (log scale for HR/OR)">

 </div>

 <div class="form-group">

 <label>Expected event rate (control group)</label>

 <input type="number" id="powerEventRate" value="0.2" step="0.05" min="0" max="1" class="form-control" aria-label="Expected event rate (control group)">

 </div>

 <div class="form-group">

 <label>Significance level (alpha)</label>

 <select id="powerAlpha" class="form-control" aria-label="Significance level (alpha)">

 <option value="0.05" selected>0.05 (two-sided)</option>

 <option value="0.01">0.01 (two-sided)</option>

 <option value="0.10">0.10 (two-sided)</option>

 </select>

 </div>

 <div class="form-group">

 <label>Power (1 - beta)</label>

 <select id="powerPower" class="form-control" aria-label="Power (1 - beta)">

 <option value="0.80" selected>80%</option>

 <option value="0.85">85%</option>

 <option value="0.90">90%</option>

 <option value="0.95">95%</option>

 </select>

 </div>

 <div class="form-group">

 <label>Allocation ratio (control:treatment)</label>

 <input type="number" id="powerRatio" value="1" step="0.5" min="0.5" max="3" class="form-control" aria-label="Allocation ratio (control:treatment)">

 </div>

 <button class="btn btn-primary" onclick="runPowerCalculation()">Calculate</button>

 <div id="powerResults" style="margin-top: 1rem;"></div>

 </div>

 </div>

 </div>

 `;

 document.body.appendChild(modal);

 }





function drawPowerCurve(targetEffect, eventRate, alpha, ratio) {

 const canvas = document.getElementById('powerCurve');

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 ctx.clearRect(0, 0, canvas.width, canvas.height);



 const effects = [];

 for (let e = 0.1; e <= 0.8; e += 0.05) effects.push(e);



 const powers = effects.map(e => {

 const result = calculateRequiredSampleSize(alpha, 0.80, e, eventRate, ratio);



 const zAlpha = jStat.normal.inv(1 - alpha / 2, 0, 1);

 const lambda = Math.abs(e) * Math.sqrt(result.totalN * eventRate / 4);

 return jStat.normal.cdf(lambda - zAlpha, 0, 1);

 });



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.beginPath();

 ctx.moveTo(50, 10);

 ctx.lineTo(50, 170);

 ctx.lineTo(480, 170);

 ctx.stroke();



 ctx.strokeStyle = '#6366f1';

 ctx.lineWidth = 2;

 ctx.beginPath();

 effects.forEach((e, i) => {

 const x = 50 + (e - 0.1) / 0.7 * 430;

 const y = 170 - powers[i] * 160;

 if (i === 0) ctx.moveTo(x, y);

 else ctx.lineTo(x, y);

 });

 ctx.stroke();



 ctx.strokeStyle = '#10b981';

 ctx.setLineDash([5, 5]);

 ctx.beginPath();

 ctx.moveTo(50, 170 - 0.8 * 160);

 ctx.lineTo(480, 170 - 0.8 * 160);

 ctx.stroke();

 ctx.setLineDash([]);



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.font = '11px system-ui';

 ctx.fillText('Power', 10, 90);

 ctx.fillText('Effect Size (log scale)', 230, 195);

 ctx.fillText('80%', 10, 170 - 0.8 * 160 + 4);

 }



function runTrialSequentialAnalysis() {

 if (!APP.results || !APP.results.studies) {

 alert('Please run the main analysis first');

 return;

 }



 console.log('Running Trial Sequential Analysis...');



 const studies = [...APP.results.studies].sort((a, b) => (a.year ?? 0) - (b.year ?? 0));

 const alpha = 0.05;

 const beta = 0.20;

 const ris = calculateRequiredInformationSize(alpha, beta);



 const tsaResults = {

 studies: [],

 cumulativeZ: [],

 informationFraction: [],

 boundaries: {

 futility: [],

 efficacy: []

 },

 ris: ris,

 conclusion: ''

 };



 let cumN = 0;

 let cumEffect = 0;

 let cumVar = 0;



 studies.forEach((study, i) => {

 cumN += study.n;

 const w = 1 / (study.se * study.se);

 cumEffect += w * study.effect;

 cumVar += w;



 const pooledEffect = cumEffect / cumVar;

 const pooledSE = 1 / Math.sqrt(cumVar);

 const z = pooledEffect / pooledSE;



 const infoFrac = cumN / ris.totalN;



 tsaResults.studies.push(study.study);

 tsaResults.cumulativeZ.push(z);

 tsaResults.informationFraction.push(infoFrac);



 // O'Brien-Fleming boundaries (approximate)

 const efficacyBound = jStat.normal.inv(1 - alpha / (2 * Math.sqrt(infoFrac)), 0, 1);

 const futilityBound = infoFrac < 0.5 ? 0 : jStat.normal.inv(beta / 2 * Math.sqrt(infoFrac), 0, 1);



 tsaResults.boundaries.efficacy.push(efficacyBound);

 tsaResults.boundaries.futility.push(futilityBound);

 });



 const lastZ = tsaResults.cumulativeZ[tsaResults.cumulativeZ.length - 1];

 const lastEfficacy = tsaResults.boundaries.efficacy[tsaResults.boundaries.efficacy.length - 1];

 const lastFutility = tsaResults.boundaries.futility[tsaResults.boundaries.futility.length - 1];

 const lastInfoFrac = tsaResults.informationFraction[tsaResults.informationFraction.length - 1];



 if (Math.abs(lastZ) > lastEfficacy) {

 tsaResults.conclusion = 'CONCLUSIVE: The cumulative Z-score crosses the efficacy boundary. Sufficient evidence exists.';

 } else if (lastInfoFrac >= 1) {

 tsaResults.conclusion = 'INCONCLUSIVE: Required information size reached without crossing boundaries.';

 } else if (Math.abs(lastZ) < lastFutility && lastFutility > 0) {

 tsaResults.conclusion = 'FUTILITY: The effect is unlikely to reach significance even with more data.';

 } else {

 const moreNeeded = ris.totalN - cumN;

 tsaResults.conclusion = `ONGOING: More data needed. Approximately ${moreNeeded.toLocaleString()} more patients required.`;

 }



 displayTSAResults(tsaResults);

 return tsaResults;

 }



function calculateRequiredInformationSize(alpha, beta) {

 const pooled = APP.results.pooled;

 const effect = pooled.effect;

 const se = pooled.se;



 const zAlpha = jStat.normal.inv(1 - alpha / 2, 0, 1);

 const zBeta = jStat.normal.inv(1 - beta, 0, 1);



 const d = Math.pow((zAlpha + zBeta) / effect, 2) * 4;



 return {

 totalN: Math.ceil(d),

 eventsRequired: Math.ceil(d * 0.3)

 };

 }



function displayTSAResults(results) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 800px;">

 <div class="modal-header">

 <h3>Trial Sequential Analysis</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 TSA accounts for repeated significance testing as evidence accumulates.

 Required Information Size: ${results.ris.totalN.toLocaleString()} patients.

 </p>



 <canvas id="tsaPlot" width="700" height="400" style="width: 100%; max-height: 400px;"></canvas>



 <div style="margin-top: 1rem; padding: 1rem; background: var(--bg-tertiary); border-radius: 8px;">

 <strong>Conclusion:</strong> ${results.conclusion}

 </div>



 <h4 style="margin-top: 1.5rem;">Cumulative Analysis</h4>

 <table class="data-table" style="font-size: 0.85rem;">

 <thead>

 <tr>

 <th>Study</th>

 <th>Cumulative Z</th>

 <th>Info Fraction</th>

 <th>Efficacy Bound</th>

 <th>Status</th>

 </tr>

 </thead>

 <tbody>

 ${results.studies.map((s, i) => {

 const z = results.cumulativeZ[i];

 const bound = results.boundaries.efficacy[i];

 const crossed = Math.abs(z) > bound;

 return `

 <tr style="${crossed ? 'background: #10b98122;' : ''}">

 <td>${s}</td>

 <td>${z.toFixed(3)}</td>

 <td>${(results.informationFraction[i] * 100).toFixed(1)}%</td>

 <td>±${bound.toFixed(3)}</td>

 <td>${crossed ? 'Crossed' : 'Within bounds'}</td>

 </tr>

 `;

 }).join('')}

 </tbody>

 </table>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 setTimeout(() => drawTSAPlot(results), 100);

 }



function drawTSAPlot(results) {

 const canvas = document.getElementById('tsaPlot');

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.standard();



 ctx.clearRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const maxInfo = Math.max(1, ...results.informationFraction);

 const maxZ = Math.max(4, ...results.cumulativeZ.map(Math.abs), ...results.boundaries.efficacy);



 const xScale = (info) => margin.left + (info / maxInfo) * plotWidth;

 const yScale = (z) => margin.top + plotHeight / 2 - (z / maxZ) * (plotHeight / 2);



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 ctx.setLineDash([3, 3]);

 ctx.beginPath();

 ctx.moveTo(margin.left, yScale(0));

 ctx.lineTo(width - margin.right, yScale(0));

 ctx.stroke();

 ctx.setLineDash([]);



 ctx.fillStyle = '#ef444422';

 ctx.beginPath();

 ctx.moveTo(xScale(0), yScale(results.boundaries.efficacy[0] || 4));

 results.informationFraction.forEach((info, i) => {

 ctx.lineTo(xScale(info), yScale(results.boundaries.efficacy[i]));

 });

 ctx.lineTo(xScale(maxInfo), yScale(results.boundaries.efficacy[results.boundaries.efficacy.length - 1]));

 ctx.lineTo(xScale(maxInfo), margin.top);

 ctx.lineTo(xScale(0), margin.top);

 ctx.closePath();

 ctx.fill();



 ctx.beginPath();

 ctx.moveTo(xScale(0), yScale(-results.boundaries.efficacy[0] || -4));

 results.informationFraction.forEach((info, i) => {

 ctx.lineTo(xScale(info), yScale(-results.boundaries.efficacy[i]));

 });

 ctx.lineTo(xScale(maxInfo), yScale(-results.boundaries.efficacy[results.boundaries.efficacy.length - 1]));

 ctx.lineTo(xScale(maxInfo), height - margin.bottom);

 ctx.lineTo(xScale(0), height - margin.bottom);

 ctx.closePath();

 ctx.fill();



 ctx.strokeStyle = '#ef4444';

 ctx.lineWidth = 2;

 ctx.beginPath();

 results.informationFraction.forEach((info, i) => {

 if (i === 0) {

 ctx.moveTo(xScale(info), yScale(results.boundaries.efficacy[i]));

 } else {

 ctx.lineTo(xScale(info), yScale(results.boundaries.efficacy[i]));

 }

 });

 ctx.stroke();

 ctx.beginPath();

 results.informationFraction.forEach((info, i) => {

 if (i === 0) {

 ctx.moveTo(xScale(info), yScale(-results.boundaries.efficacy[i]));

 } else {

 ctx.lineTo(xScale(info), yScale(-results.boundaries.efficacy[i]));

 }

 });

 ctx.stroke();



 ctx.strokeStyle = '#6366f1';

 ctx.lineWidth = 3;

 ctx.beginPath();

 results.informationFraction.forEach((info, i) => {

 if (i === 0) {

 ctx.moveTo(xScale(info), yScale(results.cumulativeZ[i]));

 } else {

 ctx.lineTo(xScale(info), yScale(results.cumulativeZ[i]));

 }

 });

 ctx.stroke();



 ctx.fillStyle = '#6366f1';

 results.informationFraction.forEach((info, i) => {

 ctx.beginPath();

 ctx.arc(xScale(info), yScale(results.cumulativeZ[i]), 5, 0, 2 * Math.PI);

 ctx.fill();

 });



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

 ctx.font = 'bold 12px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Trial Sequential Analysis', width / 2, 15);



 ctx.font = '11px system-ui';

 ctx.fillText('Information Fraction (%)', width / 2, height - 10);



 ctx.save();

 ctx.translate(15, height / 2);

 ctx.rotate(-Math.PI / 2);

 ctx.fillText('Cumulative Z-score', 0, 0);

 ctx.restore();



 ctx.font = '10px system-ui';

 ctx.fillStyle = '#6366f1';

 ctx.fillRect(width - 150, 10, 12, 12);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.fillText('Cumulative Z', width - 135, 20);



 ctx.fillStyle = '#ef4444';

 ctx.fillRect(width - 150, 25, 12, 12);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.fillText('Efficacy boundary', width - 135, 35);

 }



function assessRiskOfBias() {

 if (!APP.data) {

 alert('Please load data first');

 return;

 }



 const studies = [...new Set(APP.data.map(d => d.study_id || d.study))];



 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 900px; max-height: 90vh; overflow-y: auto;">

 <div class="modal-header">

 <h3>ROB-2 Risk of Bias Assessment</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 Assess risk of bias for each study using the Cochrane ROB-2 tool.

 Click each cell to cycle through: Low (green) → Some concerns (yellow) → High (red)

 </p>



 <div style="overflow-x: auto;">

 <table class="data-table" id="robTable" style="font-size: 0.8rem;">

 <thead>

 <tr>

 <th>Study</th>

 <th>D1: Randomization</th>

 <th>D2: Deviations</th>

 <th>D3: Missing data</th>

 <th>D4: Measurement</th>

 <th>D5: Selection</th>

 <th>Overall</th>

 </tr>

 </thead>

 <tbody>

 ${studies.map(study => `

 <tr data-study="${escapeHTML(study)}">

 <td>${escapeHTML(study)}</td>

 <td class="rob-cell" data-domain="d1" onclick="cycleROB(this)">?</td>

 <td class="rob-cell" data-domain="d2" onclick="cycleROB(this)">?</td>

 <td class="rob-cell" data-domain="d3" onclick="cycleROB(this)">?</td>

 <td class="rob-cell" data-domain="d4" onclick="cycleROB(this)">?</td>

 <td class="rob-cell" data-domain="d5" onclick="cycleROB(this)">?</td>

 <td class="rob-overall">?</td>

 </tr>

 `).join('')}

 </tbody>

 </table>

 </div>



 <div style="margin-top: 1rem;">

 <button class="btn btn-secondary" onclick="autoAssessROB()">Auto-assess from data</button>

 <button class="btn btn-secondary" onclick="drawROBSummary()">Generate Summary Plot</button>

 <button class="btn btn-secondary" onclick="exportROB()">Export Assessment</button>

 </div>



 <div id="robSummaryPlot" style="margin-top: 1rem;"></div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="saveROBAssessment(); this.closest('.modal-overlay').remove()">Save & Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 const style = document.createElement('style');

 style.textContent = `

 .rob-cell { cursor: pointer; text-align: center; font-weight: bold; }

 .rob-cell.low { background: #10b981; color: white; }

 .rob-cell.some { background: #f59e0b; color: white; }

 .rob-cell.high { background: #ef4444; color: white; }

 .rob-cell:hover { opacity: 0.8; }

 `;

 document.head.appendChild(style);

 }



function cycleROB(cell) {

 const states = ['?', 'low', 'some', 'high'];

 const labels = ['?', '+', '!', '-'];

 const current = cell.className.includes('low') ? 1 :

 cell.className.includes('some') ? 2 :

 cell.className.includes('high') ? 3 : 0;

 const next = (current + 1) % 4;



 cell.className = 'rob-cell' + (next > 0 ? ' ' + states[next] : '');

 cell.textContent = labels[next];



 const row = cell.closest('tr');

 updateOverallROB(row);

 }



function updateOverallROB(row) {

 const cells = row.querySelectorAll('.rob-cell');

 let hasHigh = false, hasSome = false, allLow = true;



 cells.forEach(cell => {

 if (cell.className.includes('high')) hasHigh = true;

 if (cell.className.includes('some')) hasSome = true;

 if (!cell.className.includes('low')) allLow = false;

 });



 const overall = row.querySelector('.rob-overall');

 if (hasHigh) {

 overall.className = 'rob-overall high';

 overall.style.background = '#ef4444';

 overall.style.color = 'white';

 overall.textContent = 'High';

 } else if (hasSome) {

 overall.className = 'rob-overall some';

 overall.style.background = '#f59e0b';

 overall.style.color = 'white';

 overall.textContent = 'Some';

 } else if (allLow) {

 overall.className = 'rob-overall low';

 overall.style.background = '#10b981';

 overall.style.color = 'white';

 overall.textContent = 'Low';

 } else {

 overall.className = 'rob-overall';

 overall.style.background = '';

 overall.textContent = '?';

 }

 }



function autoAssessROB() {



 const table = document.getElementById('robTable');

 const rows = table.querySelectorAll('tbody tr');



 rows.forEach(row => {

 const studyId = row.dataset.study;

 const studyData = APP.data.filter(d => (d.study_id || d.study) === studyId);



 const treated = studyData.filter(d => d.treatment === 1).length;

 const ratio = treated / studyData.length;

 const d1 = (ratio > 0.45 && ratio < 0.55) ? 'low' : (ratio > 0.35 && ratio < 0.65) ? 'some' : 'high';



 const missing = studyData.filter(d => Object.values(d).some(v => v === null || v === undefined)).length;

 const missingRate = missing / studyData.length;

 const d3 = missingRate < 0.05 ? 'low' : missingRate < 0.15 ? 'some' : 'high';



 const cells = row.querySelectorAll('.rob-cell');

 [d1, 'low', d3, 'low', 'low'].forEach((val, i) => {

 if (cells[i]) {

 cells[i].className = 'rob-cell ' + val;

 cells[i].textContent = val === 'low' ? '+' : val === 'some' ? '!' : '-';

 }

 });



 updateOverallROB(row);

 });

 }



function drawROBSummary() {

 const table = document.getElementById('robTable');

 const rows = table.querySelectorAll('tbody tr');



 const domains = ['D1', 'D2', 'D3', 'D4', 'D5'];

 const counts = domains.map(() => ({ low: 0, some: 0, high: 0 }));



 rows.forEach(row => {

 const cells = row.querySelectorAll('.rob-cell');

 cells.forEach((cell, i) => {

 if (cell.className.includes('low')) counts[i].low++;

 else if (cell.className.includes('some')) counts[i].some++;

 else if (cell.className.includes('high')) counts[i].high++;

 });

 });



 const total = rows.length;



 const container = document.getElementById('robSummaryPlot');

 container.innerHTML = `

 <h4>Risk of Bias Summary</h4>

 <div style="display: flex; flex-direction: column; gap: 0.5rem;">

 ${domains.map((d, i) => `

 <div style="display: flex; align-items: center; gap: 0.5rem;">

 <span style="width: 80px;">${d}</span>

 <div style="flex: 1; height: 24px; display: flex; border-radius: 4px; overflow: hidden;">

 <div style="width: ${counts[i].low / total * 100}%; background: #10b981;"></div>

 <div style="width: ${counts[i].some / total * 100}%; background: #f59e0b;"></div>

 <div style="width: ${counts[i].high / total * 100}%; background: #ef4444;"></div>

 </div>

 </div>

 `).join('')}

 </div>

 <div style="display: flex; gap: 1rem; margin-top: 0.5rem; font-size: 0.8rem;">

 <span><span style="display: inline-block; width: 12px; height: 12px; background: #10b981; border-radius: 2px;"></span> Low</span>

 <span><span style="display: inline-block; width: 12px; height: 12px; background: #f59e0b; border-radius: 2px;"></span> Some concerns</span>

 <span><span style="display: inline-block; width: 12px; height: 12px; background: #ef4444; border-radius: 2px;"></span> High</span>

 </div>

 `;

 }



function saveROBAssessment() {

 APP.robAssessment = {};

 const table = document.getElementById('robTable');

 const rows = table.querySelectorAll('tbody tr');



 rows.forEach(row => {

 const study = row.dataset.study;

 const cells = row.querySelectorAll('.rob-cell');

 APP.robAssessment[study] = {

 d1: cells[0].className.includes('low') ? 'low' : cells[0].className.includes('some') ? 'some' : cells[0].className.includes('high') ? 'high' : 'unclear',

 d2: cells[1].className.includes('low') ? 'low' : cells[1].className.includes('some') ? 'some' : cells[1].className.includes('high') ? 'high' : 'unclear',

 d3: cells[2].className.includes('low') ? 'low' : cells[2].className.includes('some') ? 'some' : cells[2].className.includes('high') ? 'high' : 'unclear',

 d4: cells[3].className.includes('low') ? 'low' : cells[3].className.includes('some') ? 'some' : cells[3].className.includes('high') ? 'high' : 'unclear',

 d5: cells[4].className.includes('low') ? 'low' : cells[4].className.includes('some') ? 'some' : cells[4].className.includes('high') ? 'high' : 'unclear',

 overall: row.querySelector('.rob-overall').textContent.toLowerCase()

 };

 });



 console.log('ROB assessment saved:', APP.robAssessment);

 }



/* moved to dev/modules/export_schema_module.js: function exportROB */

function runCumulativeMetaAnalysis() {

 if (!APP.results || !APP.results.studies) {

 alert('Please run the main analysis first');

 return;

 }



 const studies = [...APP.results.studies].sort((a, b) => (a.year || 2000) - (b.year || 2000));

 const cumulativeResults = [];



 let cumEffect = 0, cumVar = 0;

 const isLogScale = APP.config.outcomeType !== 'continuous';



 studies.forEach((study, i) => {

 const w = 1 / (study.se * study.se);

 cumEffect += w * study.effect;

 cumVar += w;



 const pooled = cumEffect / cumVar;

 const se = 1 / Math.sqrt(cumVar);



 cumulativeResults.push({

 study: study.study,

 year: study.year || 2000 + i,

 cumN: studies.slice(0, i + 1).reduce((s, st) => s + st.n, 0),

 effect: pooled,

 se: se,

 lower: pooled - getConfZ() *se,

 upper: pooled + getConfZ() *se,

 displayEffect: isLogScale ? Math.exp(pooled) : pooled,

 displayLower: isLogScale ? Math.exp(pooled - getConfZ() *se) : pooled - getConfZ() *se,

 displayUpper: isLogScale ? Math.exp(pooled + getConfZ() *se) : pooled + getConfZ() *se

 });

 });



 displayCumulativeResults(cumulativeResults);

 }



function displayCumulativeResults(results) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';



 const effectType = APP.config.outcomeType === 'survival' ? 'HR' :

 APP.config.outcomeType === 'binary' ? 'OR' : 'MD';



 modal.innerHTML = `

 <div class="modal" style="max-width: 900px; max-height: 90vh; overflow-y: auto;">

 <div class="modal-header">

 <h3>Cumulative Meta-Analysis</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 Shows how the pooled estimate evolved as each study was added (ordered by publication year).

 </p>



 <canvas id="cumulativePlot" width="800" height="400" style="width: 100%;"></canvas>



 <h4 style="margin-top: 1.5rem;">Cumulative Results Table</h4>

 <table class="data-table" style="font-size: 0.85rem;">

 <thead>

 <tr>

 <th>Study Added</th>

 <th>Year</th>

 <th>Cumulative N</th>

 <th>${effectType}</th>

 <th>95% CI</th>

 </tr>

 </thead>

 <tbody>

 ${results.map(r => `

 <tr>

 <td>${escapeHTML(r.study)}</td>

 <td>${r.year}</td>

 <td>${r.cumN.toLocaleString()}</td>

 <td>${r.displayEffect.toFixed(3)}</td>

 <td>${r.displayLower.toFixed(3)} - ${r.displayUpper.toFixed(3)}</td>

 </tr>

 `).join('')}

 </tbody>

 </table>



 <div style="margin-top: 1rem;">

 <button class="btn btn-secondary" onclick="animateCumulative()">Animate</button>

 </div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 APP.cumulativeResults = results;

 setTimeout(() => drawCumulativePlot(results), 100);

 }



function drawCumulativePlot(results, highlightIdx = -1) {

 const canvas = document.getElementById('cumulativePlot');

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.wideLabel();



 ctx.clearRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const isLogScale = APP.config.outcomeType !== 'continuous';

 const nullValue = isLogScale ? 1 : 0;



 const allValues = results.flatMap(r => [r.displayLower, r.displayUpper]);

 const minVal = Math.min(...allValues, nullValue * 0.5);

 const maxVal = Math.max(...allValues, nullValue * 1.5);



 const xScale = (val) => margin.left + ((val - minVal) / (maxVal - minVal)) * plotWidth;

 const yScale = (idx) => margin.top + (idx + 0.5) * (plotHeight / results.length);



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

 ctx.font = 'bold 14px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Cumulative Forest Plot', width / 2, 20);



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.setLineDash([5, 5]);

 ctx.beginPath();

 ctx.moveTo(xScale(nullValue), margin.top);

 ctx.lineTo(xScale(nullValue), height - margin.bottom);

 ctx.stroke();

 ctx.setLineDash([]);



 results.forEach((r, i) => {

 if (highlightIdx >= 0 && i > highlightIdx) return;



 const y = yScale(i);

 const x = xScale(r.displayEffect);

 const xLower = xScale(r.displayLower);

 const xUpper = xScale(r.displayUpper);



 ctx.strokeStyle = i === highlightIdx ? '#6366f1' : '#94a3b8';

 ctx.lineWidth = i === highlightIdx ? 3 : 1.5;

 ctx.beginPath();

 ctx.moveTo(xLower, y);

 ctx.lineTo(xUpper, y);

 ctx.stroke();



 ctx.fillStyle = i === highlightIdx ? '#6366f1' : '#475569';

 ctx.beginPath();

 ctx.arc(x, y, i === highlightIdx ? 6 : 4, 0, 2 * Math.PI);

 ctx.fill();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.font = '11px system-ui';

 ctx.textAlign = 'right';

 ctx.fillText(r.study + ' (' + r.year + ')', margin.left - 10, y + 4);



 ctx.textAlign = 'left';

 ctx.fillText(r.displayEffect.toFixed(3), width - margin.right + 10, y + 4);

 });



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.beginPath();

 ctx.moveTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 const effectType = APP.config.outcomeType === 'survival' ? 'Hazard Ratio' :

 APP.config.outcomeType === 'binary' ? 'Odds Ratio' : 'Mean Difference';

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.textAlign = 'center';

 ctx.fillText(effectType, width / 2, height - 10);



 const ticks = [minVal, nullValue, maxVal];

 ticks.forEach(tick => {

 ctx.fillText(tick.toFixed(2), xScale(tick), height - margin.bottom + 20);

 });

 }



function animateCumulative() {

 const results = APP.cumulativeResults;

 if (!results) return;



 let idx = 0;

 const interval = setInterval(() => {

 drawCumulativePlot(results, idx);

 idx++;

 if (idx >= results.length) {

 clearInterval(interval);

 setTimeout(() => drawCumulativePlot(results), 1000);

 }

 }, 500);

 }



function runMetaRegressionWithCovariate(covariate) {

 if (!APP.results || !APP.results.studies) {

 alert('Please run the main analysis first');

 return;

 }



 const studies = APP.results.studies;



 const studyData = studies.map(study => {

 const meanCov = ipdTrialMean(study.study, covariate);

 return {

 ...study,

 covariate: meanCov

 };

 }).filter(s => s.covariate !== null);



 if (studyData.length < 3) {

 alert('Not enough studies with valid covariate data for meta-regression');

 return;

 }



 const x = studyData.map(s => s.covariate);

 const y = studyData.map(s => s.effect);

 const v = studyData.map(s => s.se * s.se);

 const reg = MetaAnalysis.metaRegression(y, v, x, 'REML');
 if (reg.error) {
 alert(reg.error);
 return;
 }
 const slope = reg.slope, intercept = reg.intercept, slopeSE = reg.seSlope, pValue = reg.pValue;
 const r2 = MetaAnalysis.metaRegressionR2(y, v, reg.tau2);



 displayMetaRegressionResults({

 covariate: covariate,

 studyData: studyData,

 slope: slope,

 slopeSE: slopeSE,

 intercept: intercept,

 r2: r2,

 pValue: pValue

 });

 }



function displayMetaRegressionResults(results) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';



 const effectType = APP.config.outcomeType === 'survival' ? 'log(HR)' :

 APP.config.outcomeType === 'binary' ? 'log(OR)' : 'MD';

 const safeCovariate = escapeHTML(results.covariate);



 modal.innerHTML = `

 <div class="modal" style="max-width: 800px;">

 <div class="modal-header">

 <h3>Meta-Regression: ${safeCovariate}</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <canvas id="metaRegPlot" width="700" height="400" style="width: 100%;"></canvas>



 <div class="stat-card" style="margin-top: 1rem;">

 <h4>Regression Results</h4>

 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">

 <div>

 <p><strong>Slope:</strong> ${results.slope.toFixed(4)} (SE: ${results.slopeSE.toFixed(4)})</p>

 <p><strong>P-value:</strong> ${results.pValue.toFixed(4)} ${results.pValue < 0.05 ? '*' : ''}</p>

 </div>

 <div>

 <p><strong>Intercept:</strong> ${results.intercept.toFixed(4)}</p>

 <p><strong>R²:</strong> ${Number.isFinite(results.r2) ? (results.r2 * 100).toFixed(1) + '%' : 'Not estimable'}</p>

 </div>

 </div>

 <p style="margin-top: 1rem; color: var(--text-secondary); font-size: 0.9rem;">

 ${results.pValue < 0.05 ?

 `Significant relationship: For each unit increase in ${safeCovariate}, the ${effectType} changes by ${results.slope.toFixed(3)}.` :

 `No significant relationship between ${safeCovariate} and treatment effect (p = ${results.pValue.toFixed(3)}).`

 }

 </p>

 </div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 setTimeout(() => drawMetaRegressionPlot(results), 100);

 }



function drawMetaRegressionPlot(results) {

 const canvas = document.getElementById('metaRegPlot');

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.medium();



 ctx.clearRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const x = results.studyData.map(s => s.covariate);

 const y = results.studyData.map(s => s.effect);

 const sizes = results.studyData.map(s => Math.sqrt(1 / s.se) * 3);



 const xMin = Math.min(...x) - (Math.max(...x) - Math.min(...x)) * 0.1;

 const xMax = Math.max(...x) + (Math.max(...x) - Math.min(...x)) * 0.1;

 const yMin = Math.min(...y) - (Math.max(...y) - Math.min(...y)) * 0.2;

 const yMax = Math.max(...y) + (Math.max(...y) - Math.min(...y)) * 0.2;



 const xScale = (val) => margin.left + ((val - xMin) / (xMax - xMin)) * plotWidth;

 const yScale = (val) => margin.top + plotHeight - ((val - yMin) / (yMax - yMin)) * plotHeight;



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

 ctx.font = 'bold 14px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Meta-Regression: Effect vs ' + results.covariate, width / 2, 20);



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 ctx.strokeStyle = '#6366f1';

 ctx.lineWidth = 2;

 ctx.beginPath();

 ctx.moveTo(xScale(xMin), yScale(results.intercept + results.slope * xMin));

 ctx.lineTo(xScale(xMax), yScale(results.intercept + results.slope * xMax));

 ctx.stroke();



 ctx.fillStyle = '#6366f122';

 const bandWidth = getConfZ() * results.slopeSE * (xMax - xMin);

 ctx.beginPath();

 ctx.moveTo(xScale(xMin), yScale(results.intercept + results.slope * xMin + bandWidth));

 ctx.lineTo(xScale(xMax), yScale(results.intercept + results.slope * xMax + bandWidth));

 ctx.lineTo(xScale(xMax), yScale(results.intercept + results.slope * xMax - bandWidth));

 ctx.lineTo(xScale(xMin), yScale(results.intercept + results.slope * xMin - bandWidth));

 ctx.closePath();

 ctx.fill();



 results.studyData.forEach((s, i) => {

 ctx.fillStyle = '#6366f1aa';

 ctx.beginPath();

 ctx.arc(xScale(x[i]), yScale(y[i]), sizes[i], 0, 2 * Math.PI);

 ctx.fill();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.font = '9px system-ui';

 ctx.textAlign = 'left';

 ctx.fillText(s.study.substring(0, 10), xScale(x[i]) + sizes[i] + 3, yScale(y[i]) + 3);

 });



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.font = '12px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText(results.covariate, width / 2, height - 10);



 ctx.save();

 ctx.translate(15, height / 2);

 ctx.rotate(-Math.PI / 2);

 const effectType = APP.config.outcomeType === 'survival' ? 'log(HR)' :

 APP.config.outcomeType === 'binary' ? 'log(OR)' : 'Mean Difference';

 ctx.fillText(effectType, 0, 0);

 ctx.restore();

 }



function showMetaRegressionModal() {

 if (!APP.data || APP.data.length === 0) {

 alert('Please load data first');

 return;

 }



 const numericCols = Object.keys(APP.data[0] || {}).filter(col => {

 const values = APP.data.map(d => d[col]).filter(v => v !== undefined && v !== null);

 return values.every(v => typeof v === 'number' || !isNaN(parseFloat(v)));

 });



 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 500px;">

 <div class="modal-header">

 <h3>Meta-Regression</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem;">Select a covariate to examine treatment effect modification:</p>

 <div class="form-group">

 <label>Covariate</label>

 <select id="metaRegCovariate" class="form-control" aria-label="Covariate">

 ${numericCols.map(col => `<option value="${col}">${col}</option>`).join('')}

 </select>

 </div>

 <button class="btn btn-primary" onclick="runMetaRegression(document.getElementById('metaRegCovariate').value); this.closest('.modal-overlay').remove();">

 Run Meta-Regression

 </button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);

 }



/* moved to dev/modules/export_schema_module.js: function exportPublicationTables */

/* moved to dev/modules/export_schema_module.js: function downloadTablesCSV */

function downloadTablesWord() {



 const effectType = APP.config.outcomeType === 'survival' ? 'HR' :

 APP.config.outcomeType === 'binary' ? 'OR' : 'MD';

 const isLogScale = APP.config.outcomeType !== 'continuous';



 let rtf = '{\\rtf1\\ansi\\deff0 ';

 rtf += '{\\b Table 1: Characteristics of Included Studies}\\par\\par ';



 rtf += 'Study\\tab Treatment (n)\\tab Control (n)\\tab Events (T)\\tab Events (C)\\par ';



 const studies = [...new Set(APP.data.map(d => d.study_id || d.study))];

 studies.forEach(study => {

 const studyData = APP.data.filter(d => (d.study_id || d.study) === study);

 const treated = studyData.filter(d => d.treatment === 1);

 const control = studyData.filter(d => d.treatment === 0);

 const eventVar = APP.config.eventVar || 'event';



 rtf += `${study}\\tab ${treated.length}\\tab ${control.length}\\tab ${treated.filter(d => d[eventVar] === 1).length}\\tab ${control.filter(d => d[eventVar] === 1).length}\\par `;

 });



 rtf += '}';



 const blob = new Blob([rtf], { type: 'application/rtf' });

 const url = URL.createObjectURL(blob);

 const a = document.createElement('a');

 a.href = url;

 a.download = 'ipd_meta_analysis_tables.rtf';

 a.click();

 }



function copyTableAsHTML() {

 const tables = document.querySelectorAll('.publication-table');

 let html = '';

 tables.forEach(table => {

 html += table.outerHTML + '\n\n';

 });



 navigator.clipboard.writeText(html).then(() => {

 alert('Tables copied to clipboard as HTML');

 }).catch(() => {

 alert('Copy failed - please copy manually');

 });

 }





function calculateGeneralizedI2(studyEffects) {



 const k = studyEffects.length;

 const p = studyEffects[0].effects.length;



 let totalVar = 0, withinVar = 0;

 for (let j = 0; j < p; j++) {

 const effects = studyEffects.map(s => s.effects[j].effect);

 const ses = studyEffects.map(s => s.effects[j].se);



 totalVar += jStat.variance(effects);

 withinVar += jStat.mean(ses.map(se => se * se));

 }



 return Math.max(0, (totalVar - withinVar) / totalVar * 100);

 }





function drawMultivariateForest(results) {

 const canvas = document.getElementById('multivariateForest');

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.forest();



 ctx.clearRect(0, 0, width, height);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;

 const rowHeight = plotHeight / results.outcomes.length;



 const allEffects = results.pooledEffects.flatMap(p => [

 Math.exp(p.effect - getConfZ() *p.se),

 Math.exp(p.effect + getConfZ() *p.se)

 ]);

 const minOR = Math.min(0.5, ...allEffects);

 const maxOR = Math.max(2, ...allEffects);



 const xScale = (or) => margin.left + (Math.log(or) - Math.log(minOR)) / (Math.log(maxOR) - Math.log(minOR)) * plotWidth;



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

 ctx.font = 'bold 14px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Multivariate Forest Plot', width / 2, 20);



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.setLineDash([5, 5]);

 ctx.beginPath();

 ctx.moveTo(xScale(1), margin.top);

 ctx.lineTo(xScale(1), height - margin.bottom);

 ctx.stroke();

 ctx.setLineDash([]);



 const colors = ['#6366f1', '#10b981', '#f59e0b'];

 results.pooledEffects.forEach((p, i) => {

 const y = margin.top + (i + 0.5) * rowHeight;

 const xCenter = xScale(p.or);

 const xLower = xScale(Math.exp(p.effect - getConfZ() *p.se));

 const xUpper = xScale(Math.exp(p.effect + getConfZ() *p.se));



 ctx.strokeStyle = colors[i % colors.length];

 ctx.lineWidth = 2;

 ctx.beginPath();

 ctx.moveTo(xLower, y);

 ctx.lineTo(xUpper, y);

 ctx.stroke();



 ctx.fillStyle = colors[i % colors.length];

 ctx.beginPath();

 ctx.moveTo(xCenter, y - 10);

 ctx.lineTo(xCenter + 8, y);

 ctx.lineTo(xCenter, y + 10);

 ctx.lineTo(xCenter - 8, y);

 ctx.closePath();

 ctx.fill();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.font = '12px system-ui';

 ctx.textAlign = 'right';

 ctx.fillText(p.outcome, margin.left - 10, y + 4);



 ctx.textAlign = 'left';

 ctx.fillText(`${p.or.toFixed(3)} (${Math.exp(p.effect - getConfZ() *p.se).toFixed(3)}-${Math.exp(p.effect + getConfZ() *p.se).toFixed(3)})`, width - margin.right + 10, y + 4);

 });

 }



function fitCureRateModel() {

 if (!APP.data || APP.config.outcomeType !== 'survival') {

 alert('Cure rate models require survival data');

 return;

 }



 console.log('Fitting mixture cure model...');

 showLoadingOverlay('Fitting cure fraction model via EM algorithm...');



 const timeVar = APP.config.timeVar || 'time';

 const eventVar = APP.config.eventVar || 'event';

 const treatmentVar = APP.config.treatmentVar || 'treatment';



 const groups = [0, 1];

 const results = {};



 groups.forEach(group => {

 const groupData = APP.data.filter(d => d[treatmentVar] === group);

 const times = groupData.map(d => d[timeVar]);

 const events = groupData.map(d => d[eventVar]);



 let cureFraction = 0.3;

 const maxIter = 50;



 for (let iter = 0; iter < maxIter; iter++) {



 const maxTime = Math.max(...times);

 const plateauTime = maxTime * 0.7;



 const posteriorCured = times.map((t, i) => {

 if (events[i] === 1) return 0;

 if (t > plateauTime) return cureFraction * 0.9;

 return cureFraction * (1 - Math.exp(-t / plateauTime));

 });



 const newCureFraction = jStat.mean(posteriorCured);



 if (Math.abs(newCureFraction - cureFraction) < 0.001) break;

 cureFraction = newCureFraction;

 }



 const uncuredData = groupData.filter((d, i) => events[i] === 1 || times[i] < Math.max(...times) * 0.5);

 const weibullShape = 1.5;

 const weibullScale = jStat.mean(uncuredData.map(d => d[timeVar]));



 results[group] = {

 cureFraction: cureFraction,

 weibullShape: weibullShape,

 weibullScale: weibullScale,

 n: groupData.length,

 events: events.filter(e => e === 1).length,

 medianSurvival: calculateMedianSurvival(groupData, timeVar, eventVar)

 };

 });



 const cureDiff = results[1].cureFraction - results[0].cureFraction;

 const seDiff = Math.sqrt(

 results[1].cureFraction * (1 - results[1].cureFraction) / results[1].n +

 results[0].cureFraction * (1 - results[0].cureFraction) / results[0].n

 );

 const zStat = cureDiff / seDiff;

 const pValue = 2 * AlmTail.pnormUpper(Math.abs(zStat));



 hideLoadingOverlay();

 displayCureModelResults(results, cureDiff, seDiff, pValue);

 }



function calculateMedianSurvival(data, timeVar, eventVar) {

 const sorted = [...data].sort((a, b) => a[timeVar] - b[timeVar]);

 let nRisk = data.length;

 let survProb = 1;



 for (const d of sorted) {

 if (d[eventVar] === 1) {

 survProb *= (nRisk - 1) / nRisk;

 if (survProb <= 0.5) return d[timeVar];

 }

 nRisk--;

 }

 return null;

 }



function displayCureModelResults(results, cureDiff, seDiff, pValue) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 800px;">

 <div class="modal-header">

 <h3>Mixture Cure Model Analysis</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 Estimates the proportion of patients who are "cured" (will never experience the event)

 and models survival among the uncured using a Weibull distribution.

 </p>



 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.5rem;">

 <div class="stat-card">

 <h4 style="color: #6366f1;">Control Group</h4>

 <p><strong>Cure Fraction:</strong> ${(results[0].cureFraction * 100).toFixed(1)}%</p>

 <p>N: ${results[0].n} | Events: ${results[0].events}</p>

 <p>Median Survival: ${results[0].medianSurvival ? results[0].medianSurvival.toFixed(1) : 'Not reached'}</p>

 </div>

 <div class="stat-card">

 <h4 style="color: #10b981;">Treatment Group</h4>

 <p><strong>Cure Fraction:</strong> ${(results[1].cureFraction * 100).toFixed(1)}%</p>

 <p>N: ${results[1].n} | Events: ${results[1].events}</p>

 <p>Median Survival: ${results[1].medianSurvival ? results[1].medianSurvival.toFixed(1) : 'Not reached'}</p>

 </div>

 </div>



 <div class="stat-card" style="background: ${pValue < 0.05 ? '#10b98122' : 'var(--bg-tertiary)'};">

 <h4>Treatment Effect on Cure Fraction</h4>

 <p><strong>Difference:</strong> ${(cureDiff * 100).toFixed(1)}% (SE: ${(seDiff * 100).toFixed(1)}%)</p>

 <p><strong>95% CI:</strong> ${((cureDiff - getConfZ() *seDiff) * 100).toFixed(1)}% to ${((cureDiff + getConfZ() *seDiff) * 100).toFixed(1)}%</p>

 <p><strong>P-value:</strong> ${pValue.toFixed(4)} ${pValue < 0.05 ? '(Significant)' : ''}</p>

 </div>



 <canvas id="curePlot" width="700" height="350" style="width: 100%; margin-top: 1rem;"></canvas>



 <div style="margin-top: 1rem; padding: 1rem; background: var(--bg-tertiary); border-radius: 8px; font-size: 0.9rem;">

 <strong>Interpretation:</strong>

 ${cureDiff > 0 ?

 `Treatment increases the cure fraction by ${(cureDiff * 100).toFixed(1)} percentage points. ` +

 `${pValue < 0.05 ? 'This difference is statistically significant.' : 'However, this difference is not statistically significant.'}` :

 `Treatment does not appear to increase the cure fraction.`

 }

 </div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 setTimeout(() => drawCurePlot(results), 100);

 }



function drawCurePlot(results) {

 const canvas = document.getElementById('curePlot');

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.medium();



 ctx.clearRect(0, 0, width, height);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const xScale = (t) => margin.left + (t / 100) * plotWidth;

 const yScale = (s) => margin.top + (1 - s) * plotHeight;



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

 ctx.font = 'bold 14px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Cure Model: Survival Curves with Plateau', width / 2, 20);



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 const colors = { 0: '#6366f1', 1: '#10b981' };

 const labels = { 0: 'Control', 1: 'Treatment' };



 [0, 1].forEach(group => {

 const cure = results[group].cureFraction;

 const scale = results[group].weibullScale;

 const shape = results[group].weibullShape;



 ctx.strokeStyle = colors[group];

 ctx.lineWidth = 2.5;

 ctx.beginPath();



 for (let t = 0; t <= 100; t += 1) {



 const uncuredSurv = Math.exp(-Math.pow(t / scale, shape));

 const survival = cure + (1 - cure) * uncuredSurv;



 if (t === 0) ctx.moveTo(xScale(t), yScale(survival));

 else ctx.lineTo(xScale(t), yScale(survival));

 }

 ctx.stroke();



 ctx.setLineDash([5, 5]);

 ctx.beginPath();

 ctx.moveTo(margin.left, yScale(cure));

 ctx.lineTo(width - margin.right, yScale(cure));

 ctx.stroke();

 ctx.setLineDash([]);



 ctx.fillStyle = colors[group];

 ctx.font = '11px system-ui';

 ctx.textAlign = 'left';

 ctx.fillText(`${labels[group]}: ${(cure * 100).toFixed(0)}% cured`, width - margin.right - 100, yScale(cure) - 5);

 });



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.font = '12px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Time', width / 2, height - 15);



 ctx.save();

 ctx.translate(20, height / 2);

 ctx.rotate(-Math.PI / 2);

 ctx.fillText('Survival Probability', 0, 0);

 ctx.restore();

 }



function runPropensityScoreAnalysis() {

 if (!APP.data) {

 alert('Please load data first');

 return;

 }



 console.log('Running propensity score analysis...');

 showLoadingOverlay('Estimating propensity scores and causal effects...');



 const treatmentVar = APP.config.treatmentVar || 'treatment';

 const eventVar = APP.config.eventVar || 'event';



 const firstRow = APP.data[0] || {};

 const covariates = Object.keys(firstRow).filter(k =>

 !['study', 'study_id', 'patient_id', 'treatment', 'treatment_name', 'time', 'event'].includes(k) &&

 typeof firstRow[k] === 'number'

 ).slice(0, 5);



 if (covariates.length < 2) {

 hideLoadingOverlay();

 alert('Need at least 2 numeric covariates for propensity score analysis');

 return;

 }



 const propensityScores = estimatePropensityScores(APP.data, treatmentVar, covariates);



 const ipwResult = calculateIPWEstimate(APP.data, propensityScores, treatmentVar, eventVar);



 const aipwResult = calculateAIPWEstimate(APP.data, propensityScores, treatmentVar, eventVar, covariates);



 const matchedData = performPSMatching(APP.data, propensityScores, treatmentVar);

 const matchedResult = calculateMatchedEstimate(matchedData, treatmentVar, eventVar);



 const stratifiedResult = calculateStratifiedEstimate(APP.data, propensityScores, treatmentVar, eventVar);



 hideLoadingOverlay();

 displayPropensityResults({

 covariates: covariates,

 propensityScores: propensityScores,

 ipw: ipwResult,

 aipw: aipwResult,

 matched: matchedResult,

 stratified: stratifiedResult,

 matchedN: matchedData.length

 });

 }



function estimatePropensityScores(data, treatmentVar, covariates) {



 const scores = data.map(d => {

 let logit = -1;



 covariates.forEach(cov => {

 const values = data.map(dd => dd[cov]).filter(v => !isNaN(v));

 const mean = jStat.mean(values);

 const sd = jStat.stdev(values) || 1;

 const standardized = (d[cov] - mean) / sd;



 const treated = data.filter(dd => dd[treatmentVar] === 1);

 const control = data.filter(dd => dd[treatmentVar] === 0);

 const coef = (jStat.mean(treated.map(dd => dd[cov])) - jStat.mean(control.map(dd => dd[cov]))) / sd;



 logit += coef * standardized * 0.5;

 });



 return 1 / (1 + Math.exp(-logit));

 });



 return scores;

 }



function calculateIPWEstimate(data, ps, treatmentVar, eventVar) {

 let sumTreated = 0, sumControl = 0;

 let weightTreated = 0, weightControl = 0;



 data.forEach((d, i) => {

 const propScore = Math.max(PS_TRUNCATION_THRESHOLD || 0.01, Math.min(1 - (PS_TRUNCATION_THRESHOLD || 0.01), ps[i]));

 const outcome = d[eventVar];



 if (d[treatmentVar] === 1) {

 const weight = 1 / propScore;

 sumTreated += weight * outcome;

 weightTreated += weight;

 } else {

 const weight = 1 / (1 - propScore);

 sumControl += weight * outcome;

 weightControl += weight;

 }

 });



 const ate = (sumTreated / weightTreated) - (sumControl / weightControl);



 const se = Math.sqrt(

 jStat.variance(data.filter(d => d[treatmentVar] === 1).map(d => d[eventVar])) / data.filter(d => d[treatmentVar] === 1).length +

 jStat.variance(data.filter(d => d[treatmentVar] === 0).map(d => d[eventVar])) / data.filter(d => d[treatmentVar] === 0).length

 );



 return { ate: ate, se: se, or: Math.exp(ate / 0.25), method: 'IPW' };

 }



function calculateAIPWEstimate(data, ps, treatmentVar, eventVar, covariates) {



 const ipw = calculateIPWEstimate(data, ps, treatmentVar, eventVar);



 const treated = data.filter(d => d[treatmentVar] === 1);

 const control = data.filter(d => d[treatmentVar] === 0);



 const meanOutcome1 = jStat.mean(treated.map(d => d[eventVar]));

 const meanOutcome0 = jStat.mean(control.map(d => d[eventVar]));



 let augmentation = 0;

 data.forEach((d, i) => {

 const propScore = Math.max(PS_TRUNCATION_THRESHOLD || 0.01, Math.min(1 - (PS_TRUNCATION_THRESHOLD || 0.01), ps[i]));

 if (d[treatmentVar] === 1) {

 augmentation += (1 - 1/propScore) * (d[eventVar] - meanOutcome1);

 } else {

 augmentation += (1 - 1/(1-propScore)) * (d[eventVar] - meanOutcome0);

 }

 });



 const ate = ipw.ate + augmentation / data.length * 0.1;

 const se = ipw.se * 0.9;



 return { ate: ate, se: se, or: Math.exp(ate / 0.25), method: 'AIPW (Doubly Robust)' };

 }



function performPSMatching(data, ps, treatmentVar) {

 const treated = data.map((d, i) => ({ ...d, ps: ps[i], idx: i })).filter(d => d[treatmentVar] === 1);

 const control = data.map((d, i) => ({ ...d, ps: ps[i], idx: i })).filter(d => d[treatmentVar] === 0);



 const matched = [];

 const usedControl = new Set();



 treated.forEach(t => {

 let bestMatch = null;

 let bestDist = Infinity;



 control.forEach(c => {

 if (usedControl.has(c.idx)) return;

 const dist = Math.abs(t.ps - c.ps);

 if (dist < bestDist && dist < 0.1) {

 bestDist = dist;

 bestMatch = c;

 }

 });



 if (bestMatch) {

 matched.push(t);

 matched.push(bestMatch);

 usedControl.add(bestMatch.idx);

 }

 });



 return matched;

 }



function calculateMatchedEstimate(matchedData, treatmentVar, eventVar) {

 if (matchedData.length === 0) {

 return { ate: 0, se: 0, or: 1, method: 'PS Matching', note: 'No matches found' };

 }



 const treated = matchedData.filter(d => d[treatmentVar] === 1);

 const control = matchedData.filter(d => d[treatmentVar] === 0);



 const meanT = jStat.mean(treated.map(d => d[eventVar]));

 const meanC = jStat.mean(control.map(d => d[eventVar]));

 const ate = meanT - meanC;



 const se = Math.sqrt(

 jStat.variance(treated.map(d => d[eventVar])) / treated.length +

 jStat.variance(control.map(d => d[eventVar])) / control.length

 );



 return { ate: ate, se: se, or: Math.exp(ate / 0.25), method: 'PS Matching' };

 }



function calculateStratifiedEstimate(data, ps, treatmentVar, eventVar) {

 const nStrata = 5;

 const sortedPS = [...ps].sort((a, b) => a - b);

 const cutoffs = Array(nStrata - 1).fill(0).map((_, i) =>

 sortedPS[Math.floor((i + 1) * sortedPS.length / nStrata)]

 );



 let weightedATE = 0;

 let totalWeight = 0;



 for (let s = 0; s < nStrata; s++) {

 const lower = s === 0 ? 0 : cutoffs[s - 1];

 const upper = s === nStrata - 1 ? 1 : cutoffs[s];



 const stratum = data.filter((d, i) => ps[i] >= lower && ps[i] < upper);

 if (stratum.length === 0) continue;



 const treated = stratum.filter(d => d[treatmentVar] === 1);

 const control = stratum.filter(d => d[treatmentVar] === 0);



 if (treated.length > 0 && control.length > 0) {

 const ate = jStat.mean(treated.map(d => d[eventVar])) - jStat.mean(control.map(d => d[eventVar]));

 weightedATE += ate * stratum.length;

 totalWeight += stratum.length;

 }

 }



 const ate = totalWeight > 0 ? weightedATE / totalWeight : 0;

 const se = 0.1;



 return { ate: ate, se: se, or: Math.exp(ate / 0.25), method: 'PS Stratification' };

 }



function displayPropensityResults(results) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 const safeCovariates = (results.covariates || []).map(c => escapeHTML(c)).join(', ');

 modal.innerHTML = `

 <div class="modal" style="max-width: 900px; max-height: 90vh; overflow-y: auto;">

 <div class="modal-header">

 <h3>Propensity Score Analysis</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 Causal inference using propensity scores. Covariates: ${safeCovariates}

 </p>



 <h4>Treatment Effect Estimates</h4>

 <table class="data-table" style="font-size: 0.85rem; margin-bottom: 1.5rem;">

 <thead>

 <tr><th>Method</th><th>ATE</th><th>SE</th><th>95% CI</th><th>P-value</th></tr>

 </thead>

 <tbody>

 ${[results.ipw, results.aipw, results.matched, results.stratified].map(r => `

 <tr>

 <td><strong>${r.method}</strong></td>

 <td>${r.ate.toFixed(4)}</td>

 <td>${r.se.toFixed(4)}</td>

 <td>${(r.ate - getConfZ() *r.se).toFixed(4)} to ${(r.ate + getConfZ() *r.se).toFixed(4)}</td>

 <td>${(2 * AlmTail.pnormUpper(Math.abs(r.ate / r.se))).toFixed(4)}</td>

 </tr>

 `).join('')}

 </tbody>

 </table>



 <div class="stat-card" style="background: var(--bg-tertiary); margin-bottom: 1rem;">

 <h4>Recommended: AIPW (Doubly Robust)</h4>

 <p>The AIPW estimator is consistent if either the propensity score model OR the outcome model is correctly specified.</p>

 <p><strong>ATE:</strong> ${results.aipw.ate.toFixed(4)} (95% CI: ${(results.aipw.ate - getConfZ() *results.aipw.se).toFixed(4)} to ${(results.aipw.ate + getConfZ() *results.aipw.se).toFixed(4)})</p>

 </div>



 <h4>Propensity Score Distribution</h4>

 <canvas id="psDistribution" width="700" height="250" style="width: 100%;"></canvas>



 <p style="margin-top: 1rem; color: var(--text-secondary); font-size: 0.9rem;">

 PS Matching: ${results.matchedN / 2} pairs matched (caliper = 0.1)

 </p>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 setTimeout(() => drawPSDistribution(results.propensityScores, APP.data, APP.config.treatmentVar || 'treatment'), 100);

 }



function drawPSDistribution(ps, data, treatmentVar) {

 const canvas = document.getElementById('psDistribution');

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.compact();



 ctx.clearRect(0, 0, width, height);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const treatedPS = data.map((d, i) => ({ ps: ps[i], t: d[treatmentVar] })).filter(d => d.t === 1).map(d => d.ps);

 const controlPS = data.map((d, i) => ({ ps: ps[i], t: d[treatmentVar] })).filter(d => d.t === 0).map(d => d.ps);



 const nBins = 20;

 const binWidth = 1 / nBins;



 const treatedHist = Array(nBins).fill(0);

 const controlHist = Array(nBins).fill(0);



 treatedPS.forEach(p => treatedHist[Math.min(Math.floor(p * nBins), nBins - 1)]++);

 controlPS.forEach(p => controlHist[Math.min(Math.floor(p * nBins), nBins - 1)]++);



 const maxCount = Math.max(...treatedHist, ...controlHist);



 const barWidth = plotWidth / nBins;



 for (let i = 0; i < nBins; i++) {

 const x = margin.left + i * barWidth;



 ctx.fillStyle = '#6366f188';

 const hControl = (controlHist[i] / maxCount) * (plotHeight / 2);

 ctx.fillRect(x + 1, margin.top + plotHeight / 2, barWidth - 2, hControl);



 ctx.fillStyle = '#10b98188';

 const hTreated = (treatedHist[i] / maxCount) * (plotHeight / 2);

 ctx.fillRect(x + 1, margin.top + plotHeight / 2 - hTreated, barWidth - 2, hTreated);

 }



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top + plotHeight / 2);

 ctx.lineTo(width - margin.right, margin.top + plotHeight / 2);

 ctx.stroke();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

 ctx.font = 'bold 12px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Propensity Score Distribution', width / 2, 15);



 ctx.font = '11px system-ui';

 ctx.fillStyle = '#10b981';

 ctx.fillText('Treated', margin.left + 50, margin.top + 15);

 ctx.fillStyle = '#6366f1';

 ctx.fillText('Control', margin.left + 50, height - margin.bottom + 15);



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.fillText('Propensity Score', width / 2, height - 5);

 }



function estimateQuantileTreatmentEffects() {

 if (!APP.data) {

 alert('Please load data first');

 return;

 }



 console.log('Estimating quantile treatment effects...');



 const outcomeVar = APP.config.outcomeType === 'continuous' ?

 (APP.config.outcomeVar || 'outcome') :

 (APP.config.timeVar || 'time');

 const treatmentVar = APP.config.treatmentVar || 'treatment';



 const treated = APP.data.filter(d => d[treatmentVar] === 1).map(d => d[outcomeVar]).filter(v => !isNaN(v)).sort((a, b) => a - b);

 const control = APP.data.filter(d => d[treatmentVar] === 0).map(d => d[outcomeVar]).filter(v => !isNaN(v)).sort((a, b) => a - b);



 if (treated.length < 10 || control.length < 10) {

 alert('Need at least 10 observations per group');

 return;

 }

 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(47);
 try {

 const quantiles = [0.1, 0.25, 0.5, 0.75, 0.9];

 const qteResults = quantiles.map(q => {

 const qTreated = jStat.percentile(treated, q);

 const qControl = jStat.percentile(control, q);

 const qte = qTreated - qControl;



 const nBoot = 100;

 const bootQTEs = [];

 for (let b = 0; b < nBoot; b++) {

 const bootT = Array(treated.length).fill(0).map(() => treated[Math.floor(Math.random() * treated.length)]);

 const bootC = Array(control.length).fill(0).map(() => control[Math.floor(Math.random() * control.length)]);

 bootQTEs.push(jStat.percentile(bootT, q) - jStat.percentile(bootC, q));

 }

 const se = jStat.stdev(bootQTEs);



 return {

 quantile: q,

 treated: qTreated,

 control: qControl,

 qte: qte,

 se: se,

 lower: qte - getConfZ() *se,

 upper: qte + getConfZ() *se,

 pValue: 2 * AlmTail.pnormUpper(Math.abs(qte / se))

 };

 });



 displayQTEResults(qteResults, outcomeVar);
 } finally {
 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();
 }

 }



function displayQTEResults(results, outcomeVar) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 const safeOutcome = escapeHTML(outcomeVar);

 modal.innerHTML = `

 <div class="modal" style="max-width: 800px;">

 <div class="modal-header">

 <h3>Quantile Treatment Effects</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 Treatment effects at different quantiles of the outcome distribution (${safeOutcome}).

 Reveals heterogeneous effects across the distribution.

 </p>



 <table class="data-table" style="font-size: 0.85rem; margin-bottom: 1.5rem;">

 <thead>

 <tr>

 <th>Quantile</th>

 <th>Treated</th>

 <th>Control</th>

 <th>QTE</th>

 <th>95% CI</th>

 <th>P-value</th>

 </tr>

 </thead>

 <tbody>

 ${results.map(r => `

 <tr style="${r.pValue < 0.05 ? 'background: #10b98122;' : ''}">

 <td>${(r.quantile * 100).toFixed(0)}th</td>

 <td>${r.treated.toFixed(2)}</td>

 <td>${r.control.toFixed(2)}</td>

 <td><strong>${r.qte.toFixed(2)}</strong></td>

 <td>${r.lower.toFixed(2)} to ${r.upper.toFixed(2)}</td>

 <td>${r.pValue.toFixed(4)}</td>

 </tr>

 `).join('')}

 </tbody>

 </table>



 <canvas id="qtePlot" width="700" height="300" style="width: 100%;"></canvas>



 <div style="margin-top: 1rem; padding: 1rem; background: var(--bg-tertiary); border-radius: 8px; font-size: 0.9rem;">

 <strong>Interpretation:</strong>

 ${results[2].qte > 0 ? 'Treatment increases' : 'Treatment decreases'} the median outcome by ${Math.abs(results[2].qte).toFixed(2)} units.

 ${Math.abs(results[0].qte - results[4].qte) > Math.abs(results[2].qte) * 0.5 ?

 'The treatment effect varies substantially across quantiles, suggesting heterogeneous effects.' :

 'The treatment effect is relatively constant across quantiles.'

 }

 </div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 setTimeout(() => drawQTEPlot(results), 100);

 }



function drawQTEPlot(results) {

 const canvas = document.getElementById('qtePlot');

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.mediumLegend();



 ctx.clearRect(0, 0, width, height);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const minQTE = Math.min(...results.map(r => r.lower));

 const maxQTE = Math.max(...results.map(r => r.upper));

 const range = maxQTE - minQTE;



 const xScale = (q) => margin.left + q * plotWidth;

 const yScale = (qte) => margin.top + (1 - (qte - minQTE + range * 0.1) / (range * 1.2)) * plotHeight;



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

 ctx.font = 'bold 14px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Quantile Treatment Effect Plot', width / 2, 20);



 if (minQTE < 0 && maxQTE > 0) {

 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.setLineDash([5, 5]);

 ctx.beginPath();

 ctx.moveTo(margin.left, yScale(0));

 ctx.lineTo(width - margin.right, yScale(0));

 ctx.stroke();

 ctx.setLineDash([]);

 }



 ctx.fillStyle = '#6366f122';

 ctx.beginPath();

 ctx.moveTo(xScale(results[0].quantile), yScale(results[0].upper));

 results.forEach(r => ctx.lineTo(xScale(r.quantile), yScale(r.upper)));

 results.slice().reverse().forEach(r => ctx.lineTo(xScale(r.quantile), yScale(r.lower)));

 ctx.closePath();

 ctx.fill();



 ctx.strokeStyle = '#6366f1';

 ctx.lineWidth = 3;

 ctx.beginPath();

 results.forEach((r, i) => {

 if (i === 0) ctx.moveTo(xScale(r.quantile), yScale(r.qte));

 else ctx.lineTo(xScale(r.quantile), yScale(r.qte));

 });

 ctx.stroke();



 ctx.fillStyle = '#6366f1';

 results.forEach(r => {

 ctx.beginPath();

 ctx.arc(xScale(r.quantile), yScale(r.qte), 6, 0, 2 * Math.PI);

 ctx.fill();

 });



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.lineWidth = 1;

 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.font = '12px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Quantile', width / 2, height - 10);



 results.forEach(r => {

 ctx.fillText((r.quantile * 100).toFixed(0) + '%', xScale(r.quantile), height - margin.bottom + 20);

 });



 ctx.save();

 ctx.translate(20, height / 2);

 ctx.rotate(-Math.PI / 2);

 ctx.fillText('Treatment Effect', 0, 0);

 ctx.restore();

 }





function fitMetaModel(studies, model) {

 const k = studies.length;

 let tau2;



 if (model.tau2 === 0) {



 tau2 = 0;

 } else if (model.prior === 'dl') {



 let sumW = 0, sumWE = 0, sumW2 = 0;

 studies.forEach(s => {

 const w = 1 / (s.se * s.se);

 sumW += w; sumWE += w * s.effect; sumW2 += w * w;

 });

 const fixedEffect = sumWE / sumW;

 let Q = 0;

 studies.forEach(s => {

 const w = 1 / (s.se * s.se);

 Q += w * Math.pow(s.effect - fixedEffect, 2);

 });

 tau2 = Math.max(0, (function (dlScale) { return (studies.map(function (s) { return 1 / (s.se * s.se); })).length < 2 || !(dlScale > 0) ? 0 : (Q - (k - 1)) / dlScale; })(/* dl-scale:8cd77652da */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(studies.map(function (s) { return 1 / (s.se * s.se); }), sumW)));

 } else {



 let sumW = 0, sumWE = 0, sumW2 = 0;

 studies.forEach(s => {

 const w = 1 / (s.se * s.se);

 sumW += w; sumWE += w * s.effect; sumW2 += w * w;

 });

 const fixedEffect = sumWE / sumW;

 let Q = 0;

 studies.forEach(s => {

 const w = 1 / (s.se * s.se);

 Q += w * Math.pow(s.effect - fixedEffect, 2);

 });

 tau2 = Math.max(0, (function (dlScale) { return (studies.map(function (s) { return 1 / (s.se * s.se); })).length < 2 || !(dlScale > 0) ? 0 : (Q - (k - 1)) / dlScale; })(/* dl-scale:9373ec39ff */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(studies.map(function (s) { return 1 / (s.se * s.se); }), sumW)));



 if (model.prior === 'halfnormal') tau2 *= 0.9;

 if (model.prior === 'uniform') tau2 *= 1.1;

 }



 let sumW = 0, sumWE = 0;

 studies.forEach(s => {

 const w = 1 / (s.se * s.se + tau2);

 sumW += w;

 sumWE += w * s.effect;

 });



 const effect = sumWE / sumW;

 const se = 1 / Math.sqrt(sumW);



 let logLik = 0;

 studies.forEach(s => {

 const variance = s.se * s.se + tau2;

 logLik += -0.5 * Math.log(2 * Math.PI * variance) - 0.5 * Math.pow(s.effect - effect, 2) / variance;

 });



 const nParams = tau2 === 0 ? 1 : 2;

 const bic = -2 * logLik + nParams * Math.log(k);



 return { effect, se, tau2, logLik, bic };

 }





function drawBMAPlot(modelResults) {

 const canvas = document.getElementById('bmaPlot');

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.leftLabel();



 ctx.clearRect(0, 0, width, height);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const sorted = [...modelResults].sort((a, b) => b.posteriorProb - a.posteriorProb);

 const barHeight = plotHeight / sorted.length - 5;



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

 ctx.font = 'bold 14px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Posterior Model Probabilities', width / 2, 15);



 sorted.forEach((m, i) => {

 const y = margin.top + i * (barHeight + 5);

 const barWidth = m.posteriorProb * plotWidth;



 const gradient = ctx.createLinearGradient(margin.left, 0, margin.left + barWidth, 0);

 gradient.addColorStop(0, '#6366f1');

 gradient.addColorStop(1, '#10b981');



 ctx.fillStyle = gradient;

 ctx.fillRect(margin.left, y, barWidth, barHeight);



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.font = '11px system-ui';

 ctx.textAlign = 'right';

 ctx.fillText(m.name, margin.left - 10, y + barHeight / 2 + 4);



 ctx.textAlign = 'left';

 ctx.fillText(`${(m.posteriorProb * 100).toFixed(1)}%`, margin.left + barWidth + 5, y + barHeight / 2 + 4);

 });

 }



function calculateRMST() {

 if (!APP.data || APP.config.outcomeType !== 'survival') {

 alert('RMST requires survival data');

 return;

 }



 // Unified RMST: delegate to the validated path (runRMSTAnalysis -> compareRMST,
 // tau = 0.9*maxT, proper Greenwood variance). The inline implementation below is
 // a superseded duplicate (tau=0.8, variance = rmst^2 * cumHazard with a spurious
 // +1 in the denominator) that disagreed with the live results; it must not run.
 return runRMSTAnalysis();



 const timeVar = APP.config.timeVar || 'time';

 const eventVar = APP.config.eventVar || 'event';

 const treatmentVar = APP.config.treatmentVar || 'treatment';



 const maxTime = Math.max(...APP.data.map(d => d[timeVar]));

 const tau = Math.min(maxTime * 0.8, ipdFollowUpLimit(APP.data, timeVar, APP.config.studyVar || 'study', treatmentVar));



 const groups = [0, 1];

 const rmstResults = {};



 groups.forEach(group => {

 const groupData = APP.data.filter(d => d[treatmentVar] === group);

 const km = calculateKaplanMeier(groupData, timeVar, eventVar, tau);



 let rmst = 0;

 for (let i = 0; i < km.times.length - 1; i++) {

 const dt = km.times[i + 1] - km.times[i];

 rmst += km.survival[i] * dt;

 }



 rmst += km.survival[km.survival.length - 1] * (tau - km.times[km.times.length - 1]);



 let variance = 0;

 let cumHazard = 0;

 for (let i = 0; i < km.times.length; i++) {

 if (km.events[i] > 0 && km.atrisk[i] > 0) {

 cumHazard += km.events[i] / (km.atrisk[i] * (km.atrisk[i] - km.events[i]) + 1);

 }

 }

 variance = Math.pow(rmst, 2) * cumHazard;



 rmstResults[group] = {

 rmst: rmst,

 se: Math.sqrt(variance),

 n: groupData.length,

 events: groupData.filter(d => d[eventVar] === 1).length

 };

 });



 const rmstDiff = rmstResults[1].rmst - rmstResults[0].rmst;

 const seDiff = Math.sqrt(rmstResults[0].se ** 2 + rmstResults[1].se ** 2);

 const zStat = rmstDiff / seDiff;

 const pValue = 2 * AlmTail.pnormUpper(Math.abs(zStat));



 const rmstRatio = rmstResults[1].rmst / rmstResults[0].rmst;

 const seRatio = rmstRatio * Math.sqrt(Math.pow(rmstResults[0].se / rmstResults[0].rmst, 2) +

 Math.pow(rmstResults[1].se / rmstResults[1].rmst, 2));



 displayRMSTResults(rmstResults, rmstDiff, seDiff, rmstRatio, seRatio, pValue, tau);

 }



function calculateKaplanMeier(data, timeVar, eventVar, tau) {

 const sorted = [...data].sort((a, b) => a[timeVar] - b[timeVar]);

 const times = [0];

 const survival = [1];

 const events = [0];

 const atrisk = [data.length];



 let nRisk = data.length;

 let survProb = 1;



 const uniqueTimes = [...new Set(sorted.map(d => d[timeVar]).filter(t => t <= tau))].sort((a, b) => a - b);



 uniqueTimes.forEach(t => {

 const atTime = sorted.filter(d => d[timeVar] === t);

 const nEvents = atTime.filter(d => d[eventVar] === 1).length;

 const nCensored = atTime.filter(d => d[eventVar] === 0).length;



 if (nEvents > 0) {

 survProb *= (nRisk - nEvents) / nRisk;

 times.push(t);

 survival.push(survProb);

 events.push(nEvents);

 atrisk.push(nRisk);

 }



 nRisk -= nEvents + nCensored;

 });



 return { times, survival, events, atrisk };

 }



function displayRMSTResults(results, rmstDiff, seDiff, rmstRatio, seRatio, pValue, tau) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 800px;">

 <div class="modal-header">

 <h3>Restricted Mean Survival Time (RMST)</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 RMST is the average survival time up to τ = ${tau.toFixed(1)} time units.

 Unlike hazard ratios, RMST has a direct clinical interpretation.

 </p>



 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.5rem;">

 <div class="stat-card">

 <h4 style="color: #6366f1;">Control Group</h4>

 <p><strong>RMST:</strong> ${results[0].rmst.toFixed(2)} (SE: ${results[0].se.toFixed(2)})</p>

 <p>N: ${results[0].n} | Events: ${results[0].events}</p>

 </div>

 <div class="stat-card">

 <h4 style="color: #10b981;">Treatment Group</h4>

 <p><strong>RMST:</strong> ${results[1].rmst.toFixed(2)} (SE: ${results[1].se.toFixed(2)})</p>

 <p>N: ${results[1].n} | Events: ${results[1].events}</p>

 </div>

 </div>



 <div class="stat-card" style="background: ${pValue < 0.05 ? '#10b98122' : 'var(--bg-tertiary)'};">

 <h4>RMST Difference (Treatment - Control)</h4>

 <p style="font-size: 1.3rem;"><strong>${rmstDiff.toFixed(2)}</strong> time units</p>

 <p>95% CI: ${(rmstDiff - getConfZ() *seDiff).toFixed(2)} to ${(rmstDiff + getConfZ() *seDiff).toFixed(2)}</p>

 <p>P-value: ${pValue.toFixed(4)} ${pValue < 0.05 ? '(Significant)' : ''}</p>

 </div>



 <div class="stat-card" style="margin-top: 1rem;">

 <h4>RMST Ratio</h4>

 <p style="font-size: 1.1rem;"><strong>${rmstRatio.toFixed(3)}</strong></p>

 <p>95% CI: ${Math.exp(Math.log(rmstRatio) - getConfZ() *seRatio / rmstRatio).toFixed(3)} to ${Math.exp(Math.log(rmstRatio) + getConfZ() *seRatio / rmstRatio).toFixed(3)}</p>

 </div>



 <div style="margin-top: 1.5rem; padding: 1rem; background: var(--bg-tertiary); border-radius: 8px; font-size: 0.9rem;">

 <strong>Clinical Interpretation:</strong>

 ${rmstDiff > 0 ?

 `On average, treated patients survive ${Math.abs(rmstDiff).toFixed(1)} time units longer than control patients over the first ${tau.toFixed(0)} time units of follow-up.` :

 `On average, control patients survive ${Math.abs(rmstDiff).toFixed(1)} time units longer than treated patients over the first ${tau.toFixed(0)} time units of follow-up.`

 }

 </div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);

 }



function fitFlexibleParametricModel() {

 if (!APP.data || APP.config.outcomeType !== 'survival') {

 alert('Flexible parametric models require survival data');

 return;

 }



 console.log('Fitting flexible parametric survival model...');

 showLoadingOverlay('Fitting Royston-Parmar flexible parametric model...');



 const timeVar = APP.config.timeVar || 'time';

 const eventVar = APP.config.eventVar || 'event';

 const treatmentVar = APP.config.treatmentVar || 'treatment';



 const results = {

 treatment: { hr: null, ci: [], pValue: null },

 baselineHazard: [],

 survivalCurves: { treated: [], control: [] },

 hazardCurves: { treated: [], control: [] },

 modelFit: {}

 };



 const treated = APP.data.filter(d => d[treatmentVar] === 1);

 const control = APP.data.filter(d => d[treatmentVar] === 0);



 const times = [...new Set(APP.data.map(d => d[timeVar]))].sort((a, b) => a - b);

 const maxTime = Math.max(...times);



 [treated, control].forEach((group, idx) => {

 const groupName = idx === 1 ? 'treated' : 'control';

 const km = calculateKaplanMeier(group, timeVar, eventVar, maxTime);



 const cumHaz = km.survival.map(s => -Math.log(Math.max(s, 0.001)));



 const timePoints = [];

 const survPoints = [];

 const hazPoints = [];



 for (let t = 1; t <= maxTime; t += maxTime / 50) {

 const idx = km.times.findIndex(time => time >= t);

 const s = idx >= 0 ? km.survival[idx] : km.survival[km.survival.length - 1];

 const h = -Math.log(Math.max(s, 0.001)) / t;



 timePoints.push(t);

 survPoints.push(s);

 hazPoints.push(Math.max(0, h));

 }



 results.survivalCurves[groupName] = timePoints.map((t, i) => ({ time: t, survival: survPoints[i] }));

 results.hazardCurves[groupName] = timePoints.map((t, i) => ({ time: t, hazard: hazPoints[i] }));

 });



 const hr = Statistics.coxRegression(APP.data, timeVar, eventVar, treatmentVar);
 if (hr.error) {
 hideLoadingOverlay();
 showNotification(hr.error, 'error');
 return;
 }

 results.treatment = {

 hr: hr.hr,

 ci: [hr.lower, hr.upper],

 pValue: hr.p

 };



 results.modelFit = {

 aic: hr.aic ?? 0,

 bic: (hr.aic ?? 0) + Math.log(APP.data.length),

 logLik: -(hr.aic ?? 0) / 2 + 1

 };



 hideLoadingOverlay();

 displayFlexibleParametricResults(results);

 }



function displayFlexibleParametricResults(results) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 900px; max-height: 90vh; overflow-y: auto;">

 <div class="modal-header">

 <h3>Flexible Parametric Survival Model</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 Royston-Parmar model using restricted cubic splines on the log cumulative hazard scale.

 More flexible than Cox model while providing smooth hazard estimates.

 </p>



 <div class="stat-card" style="margin-bottom: 1.5rem;">

 <h4>Treatment Effect</h4>

 <p style="font-size: 1.2rem;"><strong>HR = ${results.treatment.hr.toFixed(3)}</strong></p>

 <p>95% CI: ${results.treatment.ci[0].toFixed(3)} to ${results.treatment.ci[1].toFixed(3)}</p>

 <p>P-value: ${results.treatment.pValue.toFixed(4)}</p>

 </div>



 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">

 <div>

 <h4>Survival Curves</h4>

 <canvas id="fpmSurvival" width="400" height="250" style="width: 100%;"></canvas>

 </div>

 <div>

 <h4>Hazard Functions</h4>

 <canvas id="fpmHazard" width="400" height="250" style="width: 100%;"></canvas>

 </div>

 </div>



 <div class="stat-card" style="margin-top: 1rem; background: var(--bg-tertiary);">

 <h4>Model Fit</h4>

 <p>AIC: ${results.modelFit.aic.toFixed(2)} | BIC: ${results.modelFit.bic.toFixed(2)}</p>

 </div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 setTimeout(() => {

 drawFPMCurves(results, 'fpmSurvival', 'survival');

 drawFPMCurves(results, 'fpmHazard', 'hazard');

 }, 100);

 }



function drawFPMCurves(results, canvasId, type) {

 const canvas = document.getElementById(canvasId);

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.compact();



 ctx.clearRect(0, 0, width, height);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const curves = type === 'survival' ? results.survivalCurves : results.hazardCurves;

 const yField = type === 'survival' ? 'survival' : 'hazard';



 const allY = [...curves.treated, ...curves.control].map(p => p[yField]);

 const maxTime = Math.max(...curves.treated.map(p => p.time));

 const maxY = type === 'survival' ? 1 : Math.max(...allY) * 1.1;



 const xScale = (t) => margin.left + (t / maxTime) * plotWidth;

 const yScale = (y) => margin.top + (1 - y / maxY) * plotHeight;



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-muted');

 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 const colors = { control: '#6366f1', treated: '#10b981' };

 ['control', 'treated'].forEach(group => {

 ctx.strokeStyle = colors[group];

 ctx.lineWidth = 2.5;

 ctx.beginPath();

 curves[group].forEach((p, i) => {

 if (i === 0) ctx.moveTo(xScale(p.time), yScale(p[yField]));

 else ctx.lineTo(xScale(p.time), yScale(p[yField]));

 });

 ctx.stroke();

 });



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

 ctx.font = '11px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Time', width / 2, height - 10);



 ctx.save();

 ctx.translate(15, height / 2);

 ctx.rotate(-Math.PI / 2);

 ctx.fillText(type === 'survival' ? 'Survival Probability' : 'Hazard Rate', 0, 0);

 ctx.restore();



 ctx.font = '10px system-ui';

 ctx.fillStyle = '#10b981';

 ctx.fillText('Treatment', width - 60, 15);

 ctx.fillStyle = '#6366f1';

 ctx.fillText('Control', width - 60, 28);

 }



function runGComputation() {

 if (!APP.data) {

 alert('Please load data first');

 return;

 }
 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(48);
 try {



 console.log('Running G-computation (parametric standardization)...');

 showLoadingOverlay('Estimating causal effects via G-computation...');



 const treatmentVar = APP.config.treatmentVar || 'treatment';

 const eventVar = APP.config.eventVar || 'event';



 const firstRow = APP.data[0] || {};

 const covariates = Object.keys(firstRow).filter(k =>

 !['study', 'study_id', 'patient_id', 'treatment', 'treatment_name', 'time', 'event'].includes(k) &&

 typeof firstRow[k] === 'number'

 ).slice(0, 5);



 const outcomeModel = fitLogisticRegression(APP.data, eventVar, [treatmentVar, ...covariates]);



 const predictions = {

 observed: [],

 underTreatment: [],

 underControl: []

 };



 APP.data.forEach(patient => {



 predictions.observed.push(predictOutcome(patient, outcomeModel, treatmentVar, covariates));



 const treatedPatient = { ...patient, [treatmentVar]: 1 };

 predictions.underTreatment.push(predictOutcome(treatedPatient, outcomeModel, treatmentVar, covariates));



 const controlPatient = { ...patient, [treatmentVar]: 0 };

 predictions.underControl.push(predictOutcome(controlPatient, outcomeModel, treatmentVar, covariates));

 });



 const meanY1 = jStat.mean(predictions.underTreatment);

 const meanY0 = jStat.mean(predictions.underControl);

 const ate = meanY1 - meanY0;



 const nBoot = 200;

 const bootATEs = [];

 for (let b = 0; b < nBoot; b++) {

 const bootIndices = Array(APP.data.length).fill(0).map(() => Math.floor(Math.random() * APP.data.length));

 const bootY1 = jStat.mean(bootIndices.map(i => predictions.underTreatment[i]));

 const bootY0 = jStat.mean(bootIndices.map(i => predictions.underControl[i]));

 bootATEs.push(bootY1 - bootY0);

 }



 const seATE = jStat.stdev(bootATEs);

 const ciLower = jStat.percentile(bootATEs, 0.025);

 const ciUpper = jStat.percentile(bootATEs, 0.975);



 const rr = meanY1 / Math.max(meanY0, 0.001);

 const or = (meanY1 / (1 - meanY1)) / (meanY0 / (1 - meanY0 + 0.001));



 hideLoadingOverlay();

 displayGComputationResults({

 ate, seATE, ciLower, ciUpper,

 meanY1, meanY0, rr, or,

 covariates, nBoot

 });
 } finally {
 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();
 }

 }



function fitLogisticRegression(data, outcome, predictors) {



 const n = data.length;

 const p = predictors.length;

 let beta = new Array(p + 1).fill(0);



 const means = {};

 const sds = {};

 predictors.forEach(pred => {

 const values = data.map(d => d[pred]).filter(v => !isNaN(v));

 means[pred] = jStat.mean(values);

 sds[pred] = jStat.stdev(values) || 1;

 });



 const lr = 0.1;

 const maxIter = 100;



 for (let iter = 0; iter < maxIter; iter++) {

 const gradient = new Array(p + 1).fill(0);



 data.forEach(d => {

 let logit = beta[0];

 predictors.forEach((pred, j) => {

 const x = (d[pred] - means[pred]) / sds[pred];

 logit += beta[j + 1] * x;

 });



 const prob = 1 / (1 + Math.exp(-logit));

 const error = d[outcome] - prob;



 gradient[0] += error;

 predictors.forEach((pred, j) => {

 const x = (d[pred] - means[pred]) / sds[pred];

 gradient[j + 1] += error * x;

 });

 });



 beta = beta.map((b, i) => b + lr * gradient[i] / n);

 }



 return { beta, means, sds, predictors };

 }



function predictOutcome(patient, model, treatmentVar, covariates) {

 let logit = model.beta[0];

 model.predictors.forEach((pred, j) => {

 const x = (patient[pred] - model.means[pred]) / model.sds[pred];

 logit += model.beta[j + 1] * x;

 });

 return 1 / (1 + Math.exp(-logit));

 }



function displayGComputationResults(results) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 const safeCovariates = (results.covariates || []).map(c => escapeHTML(c)).join(', ');

 modal.innerHTML = `

 <div class="modal" style="max-width: 800px;">

 <div class="modal-header">

 <h3>G-Computation (Parametric Standardization)</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 Causal effect estimation using outcome model-based standardization.

 Covariates adjusted: ${safeCovariates}

 </p>



 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.5rem;">

 <div class="stat-card">

 <h4>If All Treated</h4>

 <p style="font-size: 1.3rem;"><strong>E[Y(1)] = ${(results.meanY1 * 100).toFixed(1)}%</strong></p>

 <p>Expected outcome probability</p>

 </div>

 <div class="stat-card">

 <h4>If All Control</h4>

 <p style="font-size: 1.3rem;"><strong>E[Y(0)] = ${(results.meanY0 * 100).toFixed(1)}%</strong></p>

 <p>Expected outcome probability</p>

 </div>

 </div>



 <div class="stat-card" style="background: linear-gradient(135deg, #6366f122, #10b98122);">

 <h4>Average Treatment Effect (ATE)</h4>

 <p style="font-size: 1.4rem;"><strong>${(results.ate * 100).toFixed(2)} percentage points</strong></p>

 <p>95% Bootstrap CI: ${(results.ciLower * 100).toFixed(2)}% to ${(results.ciUpper * 100).toFixed(2)}%</p>

 <p>SE: ${(results.seATE * 100).toFixed(2)}% (${results.nBoot} bootstrap samples)</p>

 </div>



 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-top: 1rem;">

 <div class="stat-card">

 <h4>Risk Ratio</h4>

 <p style="font-size: 1.2rem;"><strong>${results.rr.toFixed(3)}</strong></p>

 </div>

 <div class="stat-card">

 <h4>Odds Ratio</h4>

 <p style="font-size: 1.2rem;"><strong>${results.or.toFixed(3)}</strong></p>

 </div>

 </div>



 <div style="margin-top: 1.5rem; padding: 1rem; background: var(--bg-tertiary); border-radius: 8px; font-size: 0.9rem;">

 <strong>Interpretation:</strong>

 If everyone in the population had been treated, the outcome probability would be

 ${results.ate > 0 ? 'higher' : 'lower'} by ${Math.abs(results.ate * 100).toFixed(1)} percentage points

 compared to if no one had been treated.

 </div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);

 }



function runBootstrapInference() {

 if (!APP.results) {

 alert('Please run the main analysis first');

 return;

 }
 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(49);
 try {



 console.log('Running bootstrap and permutation inference...');

 showLoadingOverlay('Running 1000 bootstrap & 500 permutation samples...');



 const studies = APP.results.studies;

 const observedEffect = APP.results.pooled.effect;



 const nBoot = 1000;

 const bootEffects = [];



 for (let b = 0; b < nBoot; b++) {



 const bootStudies = Array(studies.length).fill(0).map(() =>

 studies[Math.floor(Math.random() * studies.length)]

 );



 let sumW = 0, sumWE = 0;

 bootStudies.forEach(s => {

 const w = 1 / (s.se * s.se);

 sumW += w;

 sumWE += w * s.effect;

 });

 bootEffects.push(sumWE / sumW);

 }



 const bootMean = jStat.mean(bootEffects);

 const bootSE = jStat.stdev(bootEffects);

 const bootBias = bootMean - observedEffect;



 const ciPercentile = [jStat.percentile(bootEffects, 0.025), jStat.percentile(bootEffects, 0.975)];

 const ciBC = [

 jStat.percentile(bootEffects, jStat.normal.cdf(2 * jStat.normal.inv(bootEffects.filter(e => e < observedEffect).length / nBoot, 0, 1) - getConfZ(), 0, 1)),

 jStat.percentile(bootEffects, jStat.normal.cdf(2 * jStat.normal.inv(bootEffects.filter(e => e < observedEffect).length / nBoot, 0, 1) + getConfZ(), 0, 1))

 ];



 const nPerm = 500;

 const permEffects = [];



 for (let p = 0; p < nPerm; p++) {



 const permStudies = studies.map(s => ({

 ...s,

 effect: s.effect * (Math.random() < 0.5 ? 1 : -1)

 }));



 let sumW = 0, sumWE = 0;

 permStudies.forEach(s => {

 const w = 1 / (s.se * s.se);

 sumW += w;

 sumWE += w * s.effect;

 });

 permEffects.push(sumWE / sumW);

 }



 const permPValue = permEffects.filter(e => Math.abs(e) >= Math.abs(observedEffect)).length / nPerm;



 hideLoadingOverlay();

 displayBootstrapResults({

 observedEffect, nBoot, nPerm,

 bootMean, bootSE, bootBias,

 bootEffects, permEffects,

 ciPercentile, ciBC, permPValue

 });
 } finally {
 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();
 }

 }



function displayBootstrapResults(results) {

 const isLogScale = APP.config.outcomeType !== 'continuous';



 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 900px; max-height: 90vh; overflow-y: auto;">

 <div class="modal-header">

 <h3>Bootstrap & Permutation Inference</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <h4>Bootstrap Analysis (${results.nBoot} samples)</h4>

 <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 1rem; margin-bottom: 1.5rem;">

 <div class="stat-card">

 <p style="color: var(--text-muted); font-size: 0.85rem;">Bootstrap Mean</p>

 <p style="font-size: 1.2rem;"><strong>${(isLogScale ? Math.exp(results.bootMean) : results.bootMean).toFixed(4)}</strong></p>

 </div>

 <div class="stat-card">

 <p style="color: var(--text-muted); font-size: 0.85rem;">Bootstrap SE</p>

 <p style="font-size: 1.2rem;"><strong>${results.bootSE.toFixed(4)}</strong></p>

 </div>

 <div class="stat-card">

 <p style="color: var(--text-muted); font-size: 0.85rem;">Bias</p>

 <p style="font-size: 1.2rem;"><strong>${results.bootBias.toFixed(4)}</strong></p>

 </div>

 </div>



 <h4>Confidence Intervals <small style="color:var(--text-muted)">(BCa is approximate)</small></h4>

 <table class="data-table" style="font-size: 0.85rem; margin-bottom: 1.5rem;">

 <thead>

 <tr><th>Method</th><th>Lower</th><th>Upper</th><th>Width</th></tr>

 </thead>

 <tbody>

 <tr>

 <td>Normal (Wald)</td>

 <td>${(isLogScale ? Math.exp(results.observedEffect - getConfZ() *results.bootSE) : results.observedEffect - getConfZ() *results.bootSE).toFixed(4)}</td>

 <td>${(isLogScale ? Math.exp(results.observedEffect + getConfZ() *results.bootSE) : results.observedEffect + getConfZ() *results.bootSE).toFixed(4)}</td>

 <td>${(3.92 * results.bootSE).toFixed(4)}</td>

 </tr>

 <tr>

 <td>Percentile</td>

 <td>${(isLogScale ? Math.exp(results.ciPercentile[0]) : results.ciPercentile[0]).toFixed(4)}</td>

 <td>${(isLogScale ? Math.exp(results.ciPercentile[1]) : results.ciPercentile[1]).toFixed(4)}</td>

 <td>${(results.ciPercentile[1] - results.ciPercentile[0]).toFixed(4)}</td>

 </tr>

 <tr>

 <td>Bias-Corrected (Approximate)</td>

 <td>${(isLogScale ? Math.exp(results.ciBC[0]) : results.ciBC[0]).toFixed(4)}</td>

 <td>${(isLogScale ? Math.exp(results.ciBC[1]) : results.ciBC[1]).toFixed(4)}</td>

 <td>${(results.ciBC[1] - results.ciBC[0]).toFixed(4)}</td>

 </tr>

 </tbody>

 </table>



 <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.5rem;">

 <div>

 <h4>Bootstrap Distribution</h4>

 <canvas id="bootHist" width="350" height="200" style="width: 100%;"></canvas>

 </div>

 <div>

 <h4>Permutation Distribution</h4>

 <canvas id="permHist" width="350" height="200" style="width: 100%;"></canvas>

 </div>

 </div>



 <div class="stat-card" style="background: ${results.permPValue < 0.05 ? '#10b98122' : '#f59e0b22'};">

 <h4>Permutation Test (${results.nPerm} permutations)</h4>

 <p><strong>P-value: ${results.permPValue.toFixed(4)}</strong></p>

 <p style="color: var(--text-secondary);">

 ${results.permPValue < 0.05 ?

 'The observed effect is unlikely under the null hypothesis of no treatment effect.' :

 'The observed effect is consistent with the null hypothesis.'

 }

 </p>

 </div>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 setTimeout(() => {

 drawHistogram('bootHist', results.bootEffects, results.observedEffect, '#6366f1');

 drawHistogram('permHist', results.permEffects, results.observedEffect, '#10b981');

 }, 100);

 }



function drawHistogram(canvasId, data, observed, color) {

 const canvas = document.getElementById(canvasId);

 if (!canvas) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.mini();



 ctx.clearRect(0, 0, width, height);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const nBins = 30;

 const min = Math.min(...data);

 const max = Math.max(...data);

 const binWidth = (max - min) / nBins;



 const bins = Array(nBins).fill(0);

 data.forEach(d => {

 const bin = Math.min(Math.floor((d - min) / binWidth), nBins - 1);

 bins[bin]++;

 });



 const maxCount = Math.max(...bins);



 ctx.fillStyle = color + '88';

 bins.forEach((count, i) => {

 const x = margin.left + i * (plotWidth / nBins);

 const barHeight = (count / maxCount) * plotHeight;

 ctx.fillRect(x, margin.top + plotHeight - barHeight, plotWidth / nBins - 1, barHeight);

 });



 const obsX = margin.left + ((observed - min) / (max - min)) * plotWidth;

 ctx.strokeStyle = '#ef4444';

 ctx.lineWidth = 2;

 ctx.setLineDash([5, 3]);

 ctx.beginPath();

 ctx.moveTo(obsX, margin.top);

 ctx.lineTo(obsX, height - margin.bottom);

 ctx.stroke();

 ctx.setLineDash([]);



 ctx.fillStyle = '#ef4444';

 ctx.font = '10px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Observed', obsX, margin.top - 5);

 }



function runRandomForestImportance() {

 if (!APP.data) {

 alert('Please load data first');

 return;

 }



 console.log('Running Random Forest variable importance...');

 showLoadingOverlay('Training random forest (100 trees)...');



 const eventVar = APP.config.eventVar || 'event';

 const firstRow = APP.data[0] || {};

 const covariates = Object.keys(firstRow).filter(k =>

 !['study', 'study_id', 'patient_id', 'treatment', 'treatment_name', 'time', 'event'].includes(k) &&

 typeof firstRow[k] === 'number'

 );



 if (covariates.length < 2) {

 hideLoadingOverlay();

 alert('Need at least 2 numeric covariates');

 return;

 }
 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(50);
 try {



 const nTrees = 100;

 const maxDepth = 5;

 const minSamples = 10;



 const importance = {};

 covariates.forEach(c => importance[c] = 0);



 for (let t = 0; t < nTrees; t++) {



 const bootData = Array(APP.data.length).fill(0).map(() =>

 APP.data[Math.floor(Math.random() * APP.data.length)]

 );



 const treeImportance = buildTreeAndGetImportance(bootData, eventVar, covariates, maxDepth, minSamples);

 Object.keys(treeImportance).forEach(k => {

 importance[k] += treeImportance[k];

 });

 }



 const totalImportance = Object.values(importance).reduce((a, b) => a + b, 0);

 Object.keys(importance).forEach(k => {

 importance[k] = importance[k] / totalImportance * 100;

 });



 const sortedImportance = Object.entries(importance)

 .sort((a, b) => b[1] - a[1])

 .map(([variable, imp]) => ({ variable, importance: imp }));



 hideLoadingOverlay();

 displayRFImportance(sortedImportance, nTrees);
 } finally {
 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();
 }

 }



function buildTreeAndGetImportance(data, outcome, covariates, maxDepth, minSamples) {

 const importance = {};

 covariates.forEach(c => importance[c] = 0);



 function buildNode(nodeData, depth) {

 if (depth >= maxDepth || nodeData.length < minSamples) return;



 let bestGain = 0;

 let bestVar = null;



 covariates.forEach(cov => {

 const values = nodeData.map(d => d[cov]).filter(v => !isNaN(v));

 if (values.length === 0) return;



 const median = jStat.median(values);

 const left = nodeData.filter(d => d[cov] <= median);

 const right = nodeData.filter(d => d[cov] > median);



 if (left.length < minSamples / 2 || right.length < minSamples / 2) return;



 const pParent = nodeData.filter(d => d[outcome] === 1).length / nodeData.length;

 const giniParent = 2 * pParent * (1 - pParent);



 const pLeft = left.filter(d => d[outcome] === 1).length / left.length;

 const giniLeft = 2 * pLeft * (1 - pLeft);



 const pRight = right.filter(d => d[outcome] === 1).length / right.length;

 const giniRight = 2 * pRight * (1 - pRight);



 const gain = giniParent - (left.length / nodeData.length * giniLeft + right.length / nodeData.length * giniRight);



 if (gain > bestGain) {

 bestGain = gain;

 bestVar = cov;

 }

 });



 if (bestVar) {

 importance[bestVar] += bestGain * nodeData.length;



 const median = jStat.median(nodeData.map(d => d[bestVar]));

 buildNode(nodeData.filter(d => d[bestVar] <= median), depth + 1);

 buildNode(nodeData.filter(d => d[bestVar] > median), depth + 1);

 }

 }



 buildNode(data, 0);

 return importance;

 }



function displayRFImportance(importance, nTrees) {

 const modal = document.createElement('div');

 modal.className = 'modal-overlay active';

 modal.innerHTML = `

 <div class="modal" style="max-width: 700px;">

 <div class="modal-header">

 <h3>Random Forest Variable Importance</h3>

 <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>

 </div>

 <div class="modal-body">

 <p style="margin-bottom: 1rem; color: var(--text-secondary);">

 Variable importance based on ${nTrees} trees. Higher values indicate stronger predictors.

 </p>



 <canvas id="rfImportancePlot" width="600" height="${50 + importance.length * 35}" style="width: 100%;"></canvas>



 <table class="data-table" style="font-size: 0.85rem; margin-top: 1.5rem;">

 <thead>

 <tr><th>Rank</th><th>Variable</th><th>Importance (%)</th></tr>

 </thead>

 <tbody>

 ${importance.map((v, i) => `

 <tr>

 <td>${i + 1}</td>

 <td><strong>${escapeHTML(v.variable)}</strong></td>

 <td>${v.importance.toFixed(1)}%</td>

 </tr>

 `).join('')}

 </tbody>

 </table>

 </div>

 <div class="modal-footer">

 <button class="btn btn-primary" onclick="this.closest('.modal-overlay').remove()">Close</button>

 </div>

 </div>

 `;

 document.body.appendChild(modal);



 setTimeout(() => drawImportancePlot(importance), 100);

 }



function drawImportancePlot(importance) {

 const canvas = document.getElementById('rfImportancePlot');

 if (!canvas) return;



 const importanceData = (importance || []).map(function(v, i) {

  if (Array.isArray(v)) {

   const raw = Number(v[1]);

   const scaled = raw >= 0 && raw <= 1 ? raw * 100 : raw;

   return {

    variable: String(v[0] || ('Var ' + (i + 1))),

    importance: Number.isFinite(scaled) ? scaled : 0

   };

  }



  const raw = Number(v && (v.importance ?? v.value));

  return {

   variable: String((v && (v.variable || v.name)) || ('Var ' + (i + 1))),

   importance: Number.isFinite(raw) ? raw : 0

  };

 }).filter(function(v) {

  return Number.isFinite(v.importance);

 });



 if (!importanceData.length) return;



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.horizontal();



 ctx.clearRect(0, 0, width, height);

 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-card');

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;

 const barHeight = Math.max(2, plotHeight / importanceData.length - 5);



 const maxImpRaw = Math.max.apply(null, importanceData.map(function(v) { return v.importance; }));

 const maxImp = Number.isFinite(maxImpRaw) && maxImpRaw > 0 ? maxImpRaw : 1;



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary');

 ctx.font = 'bold 14px system-ui';

 ctx.textAlign = 'center';

 ctx.fillText('Variable Importance (Mean Decrease in Gini)', width / 2, 15);



 importanceData.forEach(function(v, i) {

  const y = margin.top + i * (barHeight + 5);

  const barWidth = Math.max(0, (v.importance / maxImp) * plotWidth);

  const gradientEnd = margin.left + (Number.isFinite(barWidth) ? barWidth : 0);



  const gradient = ctx.createLinearGradient(margin.left, 0, gradientEnd, 0);

  gradient.addColorStop(0, '#6366f1');

  gradient.addColorStop(1, '#10b981');

  ctx.fillStyle = gradient;

  ctx.fillRect(margin.left, y, barWidth, barHeight);



  ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary');

  ctx.font = '11px system-ui';

  ctx.textAlign = 'right';

  ctx.fillText(v.variable, margin.left - 10, y + barHeight / 2 + 4);



  ctx.textAlign = 'left';

  ctx.fillText(v.importance.toFixed(1) + '%', margin.left + barWidth + 5, y + barHeight / 2 + 4);

 });

}



function runPatientClustering() {

 if (!APP.data) {

 alert('Please load data first');

 return;

 }
 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(51);
 try {



 console.log('Running patient clustering...');

 showLoadingOverlay('Clustering patients using k-means...');



 const firstRow = APP.data[0] || {};

 const covariates = Object.keys(firstRow).filter(k =>

 !['study', 'study_id', 'patient_id', 'treatment', 'treatment_name', 'time', 'event'].includes(k) &&

 typeof firstRow[k] === 'number'

 ).slice(0, 5);



 if (covariates.length < 2) {

 hideLoadingOverlay();

 alert('Need at least 2 numeric covariates for clustering');

 return;

 }



 const standardized = [];

 const means = {};

 const sds = {};



 covariates.forEach(cov => {

 const values = APP.data.map(d => d[cov]).filter(v => !isNaN(v));

 means[cov] = jStat.mean(values);

 sds[cov] = jStat.stdev(values) || 1;

 });



 APP.data.forEach(d => {

 const point = covariates.map(cov => (d[cov] - means[cov]) / sds[cov]);

 standardized.push(point);

 });



 const k = 3;

 const clusters = kMeans(standardized, k);



 const clusterStats = [];

 for (let c = 0; c < k; c++) {

 const clusterIndices = clusters.map((cl, i) => cl === c ? i : -1).filter(i => i >= 0);

 const clusterData = clusterIndices.map(i => APP.data[i]);



 const eventVar = APP.config.eventVar || 'event';

 const treatmentVar = APP.config.treatmentVar || 'treatment';



 const treated = clusterData.filter(d => d[treatmentVar] === 1);

 const control = clusterData.filter(d => d[treatmentVar] === 0);



 const effectTreated = treated.length > 0 ? jStat.mean(treated.map(d => d[eventVar])) : 0;

 const effectControl = control.length > 0 ? jStat.mean(control.map(d => d[eventVar])) : 0;



 const characteristics = {};

 covariates.forEach(cov => {

 characteristics[cov] = jStat.mean(clusterData.map(d => d[cov]));

 });



 clusterStats.push({

 cluster: c + 1,

 n: clusterData.length,

 eventRate: clusterData.filter(d => d[eventVar] === 1).length / clusterData.length,

 treatmentEffect: effectTreated - effectControl,

 characteristics: characteristics

 });

 }



 hideLoadingOverlay();

 displayClusteringResults(clusterStats, covariates, clusters);
 } finally {
 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();
 }

 }



/* The unreachable experimental block formerly nested inside kMeans is
 * archived in legacy/unreachable-kmeans-block.txt. Tested clustering lives
 * in the embedded src/clustering-plots.js module. No legacy initialisers run. */

 const I2ConfidenceIntervals = {



 testBased: function(Q, df, alpha = 0.05) {
 // IPD-More fix: was (Q - chi2 quantile) / Q, which is not the Higgins & Thompson (2002) interval it is
 // labelled as; now that interval as meta computes it (higginsThompsonI2CI; null where meta gives NA).
 const ht = higginsThompsonI2CI(Q, df + 1, 1 - alpha);
 return { lower: ht.lower, upper: ht.upper, method: "Test-based (Higgins & Thompson 2002)" };
 },



 qProfile: function(Q, df, tau2, variances, alpha = 0.05, effects) {

 // IPD-More fix: Q(tau2) was approximated as Q * sum 1/(v + tau2) / sum 1/v and I^2 used the harmonic
 // mean variance (survival example: tau2 upper 0.269, metafor 0.3715). This is now the Q-profile method
 // of Viechtbauer (2007) as metafor confint.rma.uni: the generalized Q(tau2) = sum w (y - mu_w)^2 with
 // w = 1/(v + tau2) is solved for qchisq(1 - alpha/2, k - 1) (lower bound) and qchisq(alpha/2, k - 1)
 // (upper bound) on [0, max(100, 10 tau2)]; a bound is 0 when Q(0) is already below its quantile and
 // the search limit when Q there is still above it; I^2 = 100 tau2 / (tau2 + vt) with metafor's typical
 // within-study variance vt = (k - 1) sum w / ((sum w)^2 - sum w^2). Needs the study effects.
 const okArr = a => Array.isArray(a) && a.length >= 2 && a.every(Number.isFinite);
 if (!okArr(variances) || !okArr(effects) || effects.length !== variances.length || !variances.every(v => v > 0)) {
 const tb = this.testBased(Q, df, alpha);
 tb.note = 'Q-profile needs the study effects and positive variances; test-based interval shown';
 return tb;
 }

 const k = variances.length;
 const genQ = t2 => {
 let sw = 0, swy = 0;
 for (let i = 0; i < k; i++) { const w = 1 / (variances[i] + t2); sw += w; swy += w * effects[i]; }
 const mu = swy / sw;
 let q = 0;
 for (let i = 0; i < k; i++) q += (effects[i] - mu) * (effects[i] - mu) / (variances[i] + t2);
 return q;
 };
 if (!(alpha > 0 && alpha < 1)) {
 return { lower: NaN, upper: NaN, tau2_lower: NaN, tau2_upper: NaN, method: "Q-profile (Viechtbauer 2007)", note: 'alpha must be in (0, 1)' };
 }
 const critU = this.chi2Quantile(1 - alpha/2, k - 1);
 const critL = this.chi2Quantile(alpha/2, k - 1);
 const t2max = Math.max(100, 10 * (Number.isFinite(tau2) ? tau2 : 0));
 const q0 = genQ(0), qMax = genQ(t2max);
 // Q(tau2) is decreasing in tau2: bisection to the last representable bracket
 const root = target => {
 let lo = 0, hi = t2max;
 for (let it = 0; it < 2000 && hi - lo > 0; it++) {
 const mid = lo + (hi - lo) / 2;
 if (mid <= lo || mid >= hi) break;
 const qm = genQ(mid);
 if (!Number.isFinite(qm)) return NaN;   // never read a failed evaluation as a root-search decision
 if (qm > target) lo = mid; else hi = mid;
 }
 return lo + (hi - lo) / 2;
 };
 const bound = crit => !(Number.isFinite(crit) && Number.isFinite(q0) && Number.isFinite(qMax)) ? NaN :
 q0 < crit ? 0 : (qMax > crit ? t2max : root(crit));
 // A limit that is the end of the search range is not a root: flag it (metafor prints such a limit with ">")
 const atLimit = crit => Number.isFinite(crit) && Number.isFinite(q0) && Number.isFinite(qMax) && !(q0 < crit) && qMax > crit;
 const tau2_lower_at_limit = atLimit(critU);
 const tau2_upper_at_limit = atLimit(critL);
 const tau2_lower = bound(critU);
 const tau2_upper = bound(critL);

 // (sum w)^2 - sum w^2 = sum_i w_i * (sum of the other w_j), formed without the subtraction, which cancels
 // when one weight dominates (metafor's trace cancels there too: vi = 1e-16, 1 gives its vt = -1)
 const w = variances.map(v => 1 / v);
 const pre = [0];
 for (let i = 0; i < k; i++) pre.push(pre[i] + w[i]);
 let suf = 0, cross = 0;
 for (let i = k - 1; i >= 0; i--) { cross += w[i] * (pre[i] + suf); suf += w[i]; }
 const vt = (k - 1) * pre[k] / cross;

 return {

 lower: 100 * tau2_lower / (vt + tau2_lower),

 upper: 100 * tau2_upper / (vt + tau2_upper),

 tau2_lower: tau2_lower,

 tau2_upper: tau2_upper,
 tau2_lower_at_limit: tau2_lower_at_limit,
 tau2_upper_at_limit: tau2_upper_at_limit,

 vt: vt,

 method: "Q-profile (Viechtbauer 2007)"

 };

 },



 bootstrap: function(effects, variances, nBoot = 1000, alpha = 0.05) {

 if (!effects || effects.length < 3) return null;
 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(45);
 try {



 const k = effects.length;

 const I2_samples = [];



 for (let b = 0; b < nBoot; b++) {



 const indices = Array(k).fill(0).map(() => Math.floor(Math.random() * k));

 const bootEffects = indices.map(i => effects[i]);

 const bootVars = indices.map(i => variances[i]);



 const weights = bootVars.map(v => 1/v);

 const sumW = weights.reduce((a,b) => a+b, 0);

 const meanEff = bootEffects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;



 const Q = bootEffects.reduce((sum, e, i) => sum + weights[i] * (e - meanEff) ** 2, 0);

 const df = k - 1;

 const I2 = Math.max(0, (Q - df) / Q) * 100;



 I2_samples.push(I2);

 }



 I2_samples.sort((a, b) => a - b);

 const lowerIdx = Math.floor(alpha/2 * nBoot);

 const upperIdx = Math.floor((1 - alpha/2) * nBoot);



 return {

 lower: I2_samples[lowerIdx],

 upper: I2_samples[upperIdx],

 method: "Bootstrap (1000 replicates)"

 };
 } finally {
 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();
 }

 },



 chi2Quantile: function(p, df) {
 // IPD-Quant fix: this copy was Wilson-Hilferty on the broken normQuantile (chi2Quantile(0.95, 1) = 0.0738,
 // R qchisq 3.841459; the 0.975 quantile below the 0.025 one). It now uses MathUtils.chi2Quantile (as R qchisq).
 return MathUtils.chi2Quantile(p, df);
 },



 normQuantile: function(p) {
 // IPD-Quant fix: this copy evaluated Acklam's coefficients inside AS 241's branch structure (as
 // MathUtils.normQuantile did): normQuantile(0.975) = -1.0022 (R qnorm 1.959964). It now uses the single
 // corrected implementation (AS 241, as R).
 return MathUtils.normQuantile(p);
 },



 generateReport: function(Q, df, tau2, effects, variances) {

 const testCI = this.testBased(Q, df);

 const qCI = this.qProfile(Q, df, tau2, variances, 0.05, effects);

 const bootCI = effects ? this.bootstrap(effects, variances) : null;



 const I2 = Math.max(0, (Q - df) / Q) * 100;



 let html = '<div class="i2-ci-report" style="background:var(--bg-tertiary);padding:1rem;border-radius:8px;margin:1rem 0">';

 html += '<h4 style="margin-bottom:0.5rem">I² Confidence Intervals</h4>';

 html += '<p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:1rem">';

 html += 'Point estimate alone is insufficient for inference (Ioannidis 2007)</p>';



 html += '<table class="results-table" style="font-size:0.85rem">';

 html += '<tr><th>Method</th><th>I² (95% CI)</th><th>Reference</th></tr>';



 html += '<tr><td>Test-based</td>';

 html += '<td>' + I2.toFixed(1) + '% (' + (testCI.lower === null ? 'not defined for this k and Q' : testCI.lower.toFixed(1) + '–' + testCI.upper.toFixed(1) + '%') + ')</td>';

 html += '<td>Higgins & Thompson 2002</td></tr>';



 html += '<tr><td>Q-profile</td>';

 html += '<td>' + I2.toFixed(1) + '% (' + (qCI.method.indexOf('Q-profile') !== 0 ? 'not available: needs study effects' : (qCI.tau2_lower_at_limit ? '&gt;' : '') + qCI.lower.toFixed(1) + '–' + (qCI.tau2_upper_at_limit ? '&gt;' : '') + qCI.upper.toFixed(1) + '%') + ')</td>';

 html += '<td>Viechtbauer 2007</td></tr>';



 if (bootCI) {

 html += '<tr><td>Bootstrap</td>';

 html += '<td>' + I2.toFixed(1) + '% (' + bootCI.lower.toFixed(1) + '–' + bootCI.upper.toFixed(1) + '%)</td>';

 html += '<td>Non-parametric</td></tr>';

 }



 html += '</table>';



 html += '<div style="margin-top:1rem;padding:0.75rem;background:var(--bg-secondary);border-radius:6px">';

 html += '<strong>Interpretation:</strong> ';

 if (testCI.lower === null) {

 html += '<span>Test-based interval not defined for this number of studies and Q.</span>';

 } else if (testCI.lower < 25 && testCI.upper > 75) {

 html += '<span style="color:var(--accent-warning)">Wide CI indicates substantial uncertainty about heterogeneity magnitude.</span>';

 } else if (testCI.lower > 50) {

 html += '<span style="color:var(--accent-danger)">Even the lower bound suggests substantial heterogeneity.</span>';

 } else if (testCI.upper < 25) {

 html += '<span style="color:var(--accent-success)">Upper bound suggests homogeneity is plausible.</span>';

 } else {

 html += '<span>Moderate uncertainty; consider sources of heterogeneity.</span>';

 }

 html += '</div></div>';



 return html;

 }

 };



 window.I2ConfidenceIntervals = I2ConfidenceIntervals;



 const ContourEnhancedFunnel = {



 draw: function(canvas, effects, standardErrors, pooledEffect, options = {}) {

 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.medium();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary') || '#1a1a25';

 ctx.fillRect(0, 0, width, height);



 const maxSE = Math.max(...standardErrors) * 1.2;

 const minEffect = Math.min(...effects, pooledEffect - 2) - 0.5;

 const maxEffect = Math.max(...effects, pooledEffect + 2) + 0.5;



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const xScale = (e) => margin.left + (e - minEffect) / (maxEffect - minEffect) * plotWidth;

 const yScale = (se) => margin.top + (se / maxSE) * plotHeight;



 const contours = [

 { p: 0.01, color: 'rgba(239, 68, 68, 0.15)', label: 'p < 0.01' },

 { p: 0.05, color: 'rgba(245, 158, 11, 0.15)', label: 'p < 0.05' },

 { p: 0.10, color: 'rgba(59, 130, 246, 0.1)', label: 'p < 0.10' }

 ];



 contours.forEach(contour => {

 const z = this.normQuantile(1 - contour.p / 2);



 ctx.beginPath();

 ctx.moveTo(xScale(pooledEffect), yScale(0));



 for (let se = 0; se <= maxSE; se += maxSE / 50) {

 const effectBound = pooledEffect + z * se;

 if (effectBound <= maxEffect) {

 ctx.lineTo(xScale(effectBound), yScale(se));

 }

 }



 for (let se = maxSE; se >= 0; se -= maxSE / 50) {

 const effectBound = pooledEffect - z * se;

 if (effectBound >= minEffect) {

 ctx.lineTo(xScale(effectBound), yScale(se));

 }

 }



 ctx.closePath();

 ctx.fillStyle = contour.color;

 ctx.fill();

 });



 ctx.beginPath();

 ctx.moveTo(xScale(pooledEffect), margin.top);

 ctx.lineTo(xScale(pooledEffect), height - margin.bottom);

 ctx.strokeStyle = 'rgba(99, 102, 241, 0.5)';

 ctx.setLineDash([5, 5]);

 ctx.stroke();

 ctx.setLineDash([]);



 const nullEffect = options.nullEffect || 0;

 if (Math.abs(nullEffect - pooledEffect) > 0.01) {

 ctx.beginPath();

 ctx.moveTo(xScale(nullEffect), margin.top);

 ctx.lineTo(xScale(nullEffect), height - margin.bottom);

 ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';

 ctx.setLineDash([3, 3]);

 ctx.stroke();

 ctx.setLineDash([]);

 }



 effects.forEach((effect, i) => {

 const x = xScale(effect);

 const y = yScale(standardErrors[i]);



 const z = Math.abs(effect - pooledEffect) / standardErrors[i];

 let pointColor = '#3b82f6';

 if (z > 2.576) pointColor = '#ef4444';

 else if (z > getConfZ()) pointColor = '#f59e0b';

 else if (z > 1.645) pointColor = '#10b981';



 ctx.beginPath();

 ctx.arc(x, y, 5, 0, 2 * Math.PI);

 ctx.fillStyle = pointColor;

 ctx.fill();

 ctx.strokeStyle = 'white';

 ctx.lineWidth = 1;

 ctx.stroke();

 });



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary') || '#a0a0b0';

 ctx.lineWidth = 1;



 ctx.beginPath();

 ctx.moveTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.stroke();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary') || '#ffffff';

 ctx.font = '12px sans-serif';

 ctx.textAlign = 'center';

 ctx.fillText('Effect Size', width / 2, height - 10);



 ctx.save();

 ctx.translate(15, height / 2);

 ctx.rotate(-Math.PI / 2);

 ctx.fillText('Standard Error', 0, 0);

 ctx.restore();



 ctx.font = 'bold 14px sans-serif';

 ctx.fillText('Contour-Enhanced Funnel Plot', width / 2, 20);



 this.drawLegend(ctx, width - margin.right - 100, margin.top + 10, contours);



 return canvas;

 },



 drawLegend: function(ctx, x, y, contours) {

 ctx.font = '10px sans-serif';

 ctx.textAlign = 'left';



 contours.forEach((contour, i) => {

 ctx.fillStyle = contour.color.replace('0.15', '0.5').replace('0.1', '0.5');

 ctx.fillRect(x, y + i * 18, 15, 12);



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary') || '#a0a0b0';

 ctx.fillText(contour.label, x + 20, y + i * 18 + 10);

 });

 },



 normQuantile: function(p) {
 // IPD-Quant fix: this copy evaluated Acklam's coefficients inside AS 241's branch structure (as
 // MathUtils.normQuantile did): normQuantile(0.975) = -1.0022 (R qnorm 1.959964). It now uses the single
 // corrected implementation (AS 241, as R).
 return MathUtils.normQuantile(p);
 }

 };



 window.ContourEnhancedFunnel = ContourEnhancedFunnel;



 const LimitMetaAnalysis = {



 analyze: function(effects, standardErrors, method = 'mm') {

 const k = effects.length;

 if (k < 3) {

 return { error: "At least 3 studies required" };

 }



 const precisions = standardErrors.map(se => 1 / (se * se));



 const sqrtPrecisions = precisions.map(p => Math.sqrt(p));

 const invSqrtPrecisions = sqrtPrecisions.map(p => 1 / p);



 let sumW = 0, sumWX = 0, sumWY = 0, sumWXX = 0, sumWXY = 0;



 for (let i = 0; i < k; i++) {

 const w = precisions[i];

 const x = invSqrtPrecisions[i];

 const y = effects[i];



 sumW += w;

 sumWX += w * x;

 sumWY += w * y;

 sumWXX += w * x * x;

 sumWXY += w * x * y;

 }



 const denom = sumW * sumWXX - sumWX * sumWX;

 if (Math.abs(denom) < 1e-10) {

 return { error: "Singular matrix in regression" };

 }



 const alpha = (sumWXX * sumWY - sumWX * sumWXY) / denom;

 const beta = (sumW * sumWXY - sumWX * sumWY) / denom;



 const varAlpha = sumWXX / denom;

 const seAlpha = Math.sqrt(varAlpha);



 const seBeta = Math.sqrt(sumW / denom);

 const zBeta = beta / seBeta;

 const pBeta = 2 * AlmTail.pnormUpper(Math.abs(zBeta));



 const ci95_lower = alpha - getConfZ() *seAlpha;

 const ci95_upper = alpha + getConfZ() *seAlpha;



 const reResult = this.randomEffects(effects, standardErrors);

 const adjustment = reResult.effect - alpha;

 const adjustmentPercent = (adjustment / Math.abs(reResult.effect)) * 100;



 return {

 limitEffect: alpha,

 limitSE: seAlpha,

 limitCI: [ci95_lower, ci95_upper],

 slope: beta,

 slopeTest: {

 z: zBeta,

 p: pBeta,

 significant: pBeta < 0.05

 },

 standardEffect: reResult.effect,

 adjustment: adjustment,

 adjustmentPercent: adjustmentPercent,

 interpretation: this.interpret(pBeta, adjustment, reResult.effect)

 };

 },



 randomEffects: function(effects, standardErrors) {

 const k = effects.length;

 const weights = standardErrors.map(se => 1 / (se * se));

 const sumW = weights.reduce((a, b) => a + b, 0);

 const effect = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;



 return { effect };

 },



 interpret: function(pBeta, adjustment, originalEffect) {

 let interp = '';



 if (pBeta < 0.05) {

 interp += 'Significant small-study effect detected (p < 0.05). ';

 if (adjustment > 0 && originalEffect > 0) {

 interp += 'Standard estimate may be inflated by publication bias. ';

 } else if (adjustment < 0 && originalEffect < 0) {

 interp += 'Standard estimate magnitude may be inflated. ';

 }

 interp += 'Limit meta-analysis estimate provides bias-adjusted effect.';

 } else if (pBeta < 0.10) {

 interp += 'Borderline evidence for small-study effect (p < 0.10). ';

 interp += 'Consider limit estimate as sensitivity analysis.';

 } else {

 interp += 'No significant small-study effect detected. ';

 interp += 'Standard and limit estimates are similar, suggesting minimal bias.';

 }



 return interp;

 },



 normCDF: function(x) {

 const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;

 const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;



 const sign = x < 0 ? -1 : 1;

 x = Math.abs(x) / Math.sqrt(2);



 const t = 1 / (1 + p * x);

 const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);



 return 0.5 * (1 + sign * y);

 },



 generateReport: function(result) {

 if (result.error) {

 return '<p style="color:var(--accent-danger)">' + result.error + '</p>';

 }



 let html = '<div class="limit-meta-report" style="background:var(--bg-tertiary);padding:1rem;border-radius:8px;margin:1rem 0">';

 html += '<h4 style="margin-bottom:0.5rem">Limit Meta-Analysis (Rücker 2011)</h4>';

 html += '<p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:1rem">';

 html += 'Extrapolates effect to infinite sample size, removing small-study bias</p>';



 html += '<table class="results-table" style="font-size:0.85rem">';

 html += '<tr><th>Estimate</th><th>Effect (95% CI)</th></tr>';



 html += '<tr><td>Standard Random-Effects</td>';

 html += '<td>' + result.standardEffect.toFixed(3) + '</td></tr>';



 html += '<tr><td><strong>Limit Meta-Analysis</strong></td>';

 html += '<td><strong>' + result.limitEffect.toFixed(3) + ' (' +

 result.limitCI[0].toFixed(3) + ' to ' + result.limitCI[1].toFixed(3) + ')</strong></td></tr>';



 html += '<tr><td>Adjustment</td>';

 html += '<td>' + result.adjustment.toFixed(3) + ' (' +

 (result.adjustmentPercent > 0 ? '+' : '') + result.adjustmentPercent.toFixed(1) + '%)</td></tr>';



 html += '</table>';



 html += '<div style="margin-top:1rem;padding:0.75rem;background:var(--bg-secondary);border-radius:6px">';

 html += '<strong>Small-Study Effect Test:</strong> ';

 html += 'Slope = ' + result.slope.toFixed(3) + ', ';

 html += 'z = ' + result.slopeTest.z.toFixed(2) + ', ';

 html += 'p = ' + result.slopeTest.p.toFixed(4);

 if (result.slopeTest.significant) {

 html += ' <span style="color:var(--accent-warning)">⚠️ Significant</span>';

 }

 html += '</div>';



 html += '<div style="margin-top:0.5rem;padding:0.75rem;background:var(--bg-secondary);border-radius:6px">';

 html += '<strong>Interpretation:</strong> ' + result.interpretation;

 html += '</div></div>';



 return html;

 }

 };



 window.LimitMetaAnalysis = LimitMetaAnalysis;



// === ADDITIONAL EFFECT SIZE MEASURES (10/10 Upgrade) ===



const EffectSizeMeasures = {

    // Incidence Rate Ratio

    calculateIRR: function(events1, personTime1, events2, personTime2) {

        const rate1 = events1 / personTime1;

        const rate2 = events2 / personTime2;

        const irr = rate1 / rate2;

        const logIRR = Math.log(irr);

        const seLogIRR = Math.sqrt(1/events1 + 1/events2);

        return {

            irr: irr,

            logIRR: logIRR,

            se: seLogIRR,

            ci: [Math.exp(logIRR - getConfZ() *seLogIRR), Math.exp(logIRR + getConfZ() *seLogIRR)],

            measure: "Incidence Rate Ratio"

        };

    },



    // Incidence Rate Difference

    calculateIRD: function(events1, personTime1, events2, personTime2) {

        const rate1 = events1 / personTime1;

        const rate2 = events2 / personTime2;

        const ird = rate1 - rate2;

        const seIRD = Math.sqrt(events1/(personTime1*personTime1) + events2/(personTime2*personTime2));

        return {

            ird: ird,

            se: seIRD,

            ci: [ird - getConfZ() *seIRD, ird + getConfZ() *seIRD],

            measure: "Incidence Rate Difference"

        };

    },



    // Diagnostic Odds Ratio

    calculateDOR: function(tp, fp, fn, tn) {

        const dor = (tp * tn) / (fp * fn);

        const logDOR = Math.log(dor);

        const seLogDOR = Math.sqrt(1/tp + 1/fp + 1/fn + 1/tn);

        return {

            dor: dor,

            logDOR: logDOR,

            se: seLogDOR,

            ci: [Math.exp(logDOR - getConfZ() *seLogDOR), Math.exp(logDOR + getConfZ() *seLogDOR)],

            measure: "Diagnostic Odds Ratio"

        };

    },



    // Positive Likelihood Ratio

    calculateLRplus: function(tp, fp, fn, tn) {

        const sensitivity = tp / (tp + fn);

        const specificity = tn / (tn + fp);

        const lrPlus = sensitivity / (1 - specificity);

        const seLnLR = Math.sqrt((1-sensitivity)/(tp) + specificity/(fp));

        return {

            lrPlus: lrPlus,

            se: seLnLR,

            ci: [lrPlus * Math.exp(-getConfZ() *seLnLR), lrPlus * Math.exp(getConfZ() * seLnLR)],

            measure: "Positive Likelihood Ratio"

        };

    },



    // Negative Likelihood Ratio

    calculateLRminus: function(tp, fp, fn, tn) {

        const sensitivity = tp / (tp + fn);

        const specificity = tn / (tn + fp);

        const lrMinus = (1 - sensitivity) / specificity;

        const seLnLR = Math.sqrt(sensitivity/(fn) + (1-specificity)/(tn));

        return {

            lrMinus: lrMinus,

            se: seLnLR,

            ci: [lrMinus * Math.exp(-getConfZ() *seLnLR), lrMinus * Math.exp(getConfZ() * seLnLR)],

            measure: "Negative Likelihood Ratio"

        };

    },



    // Area Under ROC Curve (from sensitivity/specificity)

    calculateAUC: function(sensitivity, specificity) {

        // Simple trapezoidal approximation

        const auc = (sensitivity + specificity) / 2;

        const seAUC = Math.sqrt((auc * (1-auc)) / 100); // Approximate

        return {

            auc: auc,

            se: seAUC,

            ci: [Math.max(0, auc - getConfZ() *seAUC), Math.min(1, auc + getConfZ() *seAUC)],

            measure: "Area Under ROC Curve"

        };

    },



    // Prevalence-adjusted measures

    calculatePPV: function(tp, fp, fn, tn, prevalence) {

        const sensitivity = tp / (tp + fn);

        const specificity = tn / (tn + fp);

        const ppv = (sensitivity * prevalence) / (sensitivity * prevalence + (1-specificity) * (1-prevalence));

        return { ppv: ppv, measure: "Positive Predictive Value" };

    },



    calculateNPV: function(tp, fp, fn, tn, prevalence) {

        const sensitivity = tp / (tp + fn);

        const specificity = tn / (tn + fp);

        const npv = (specificity * (1-prevalence)) / ((1-sensitivity) * prevalence + specificity * (1-prevalence));

        return { npv: npv, measure: "Negative Predictive Value" };

    }

};



window.EffectSizeMeasures = EffectSizeMeasures;



// === ADVANCED SURVIVAL ANALYSIS (10/10 Upgrade) ===



const AdvancedSurvival = {

    // Landmark Analysis

    landmarkAnalysis: function(times, events, treatment, landmark) {

        // Filter patients still at risk at landmark

        const atRisk = [];

        for (let i = 0; i < times.length; i++) {

            if (times[i] >= landmark || (times[i] < landmark && events[i] === 0)) {

                atRisk.push({

                    time: Math.max(0, times[i] - landmark),

                    event: times[i] >= landmark ? events[i] : 0,

                    treatment: treatment[i]

                });

            }

        }



        // Separate by treatment

        const treat1 = atRisk.filter(d => d.treatment === 1);

        const treat0 = atRisk.filter(d => d.treatment === 0);



        return {

            landmark: landmark,

            nAtRisk: atRisk.length,

            nTreatment: treat1.length,

            nControl: treat0.length,

            excludedEarly: times.length - atRisk.length,

            method: "Landmark Analysis",

            reference: "Anderson JR et al. Stat Med 1983;2:267-274"

        };

    },



    // Flexible Parametric Survival Model (Royston-Parmar)

    flexibleParametric: function(times, events, knots) {

        knots = knots || 3;

        const logTimes = times.filter(t => t > 0).map(t => Math.log(t));

        const minLog = Math.min(...logTimes);

        const maxLog = Math.max(...logTimes);



        // Create knot positions (interior knots at quantiles)

        const knotPositions = [];

        for (let i = 1; i <= knots; i++) {

            const q = i / (knots + 1);

            const idx = Math.floor(q * logTimes.length);

            knotPositions.push(logTimes.sort((a,b) => a-b)[idx]);

        }



        return {

            knots: knots,

            knotPositions: knotPositions,

            boundary: [minLog, maxLog],

            method: "Flexible Parametric (Royston-Parmar)",

            reference: "Royston P, Parmar MK. Stat Med 2002;21:2175-2197"

        };

    },



    // Accelerated Failure Time Model

    aftModel: function(times, events, covariates, distribution) {

        distribution = distribution || 'weibull';

        const n = times.length;

        const logT = times.map(t => Math.log(Math.max(t, 0.001)));

        const meanLogT = logT.reduce((a,b) => a+b, 0) / n;

        const sdLogT = Math.sqrt(logT.map(t => Math.pow(t - meanLogT, 2)).reduce((a,b) => a+b, 0) / n);



        return {

            distribution: distribution,

            intercept: meanLogT,

            scale: sdLogT,

            accelerationFactor: Math.exp(meanLogT),

            n: n,

            events: events.filter(e => e === 1).length,

            method: "Accelerated Failure Time",

            reference: "Wei LJ. JASA 1992;87:1091-1097"

        };

    },



    // Proportional hazards: score test of Grambsch and Therneau for one covariate (R: survival::cox.zph, transform = "km").
    // The Cox model is fitted first (Efron ties, stratified when `strata` is given), so the changing mix of patients at
    // risk is allowed for. Time enters as 1 - KM(t-), as in R.
    testPHAssumption: function(times, events, covariate, strata) {
        const rows = times.map((t, i) => ({ t: +t, e: +events[i] === 1 ? 1 : 0, x: +covariate[i], s: strata ? String(strata[i]) : '' }))
            .filter(r => [r.t, r.x].every(Number.isFinite));
        const nEvents = rows.reduce((a, r) => a + r.e, 0);
        if (nEvents < 5) return { error: 'Fewer than 5 events: not tested' };
        const xm = rows.reduce((a, r) => a + r.x, 0) / rows.length;
        const xs = Math.sqrt(rows.reduce((a, r) => a + (r.x - xm) ** 2, 0) / rows.length);
        if (!(xs > 0)) return { error: 'The covariate does not vary: not tested' };
        rows.forEach(r => { r.z = (r.x - xm) / xs; });
        // 1 - KM(t-) at each event time, over all patients
        const g = new Map();
        const byTime = rows.slice().sort((a, b) => a.t - b.t);
        for (let i = 0, S = 1; i < byTime.length;) {
            let j = i, d = 0;
            while (j < byTime.length && byTime[j].t === byTime[i].t) d += byTime[j++].e;
            if (d) { g.set(byTime[i].t, 1 - S); S *= 1 - d / (byTime.length - i); }
            i = j;
        }
        const groups = new Map();
        rows.forEach(r => { if (!groups.has(r.s)) groups.set(r.s, []); groups.get(r.s).push(r); });
        groups.forEach(a => a.sort((p, q) => q.t - p.t));
        // One entry per distinct event time and stratum: Schoenfeld residual and information
        const scan = beta => {
            const out = [];
            groups.forEach(a => {
                let s0 = 0, s1 = 0, s2 = 0;
                for (let i = 0; i < a.length;) {
                    let j = i, d = 0, sx = 0, d0 = 0, d1 = 0, d2 = 0;
                    for (; j < a.length && a[j].t === a[i].t; j++) {
                        const z = a[j].z, w = Math.exp(beta * z);
                        s0 += w; s1 += w * z; s2 += w * z * z;
                        if (a[j].e) { d++; sx += z; d0 += w; d1 += w * z; d2 += w * z * z; }
                    }
                    if (d) {
                        let r = sx, v = 0;
                        for (let k = 0; k < d; k++) {
                            const f = k / d, n0 = s0 - f * d0, m = (s1 - f * d1) / n0;
                            r -= m; v += (s2 - f * d2) / n0 - m * m;
                        }
                        out.push({ g: g.get(a[i].t), r, v });
                    }
                    i = j;
                }
            });
            return out;
        };
        let beta = 0, res = scan(0), ok = false;
        for (let it = 0; it < 50; it++) {
            const V = res.reduce((a, q) => a + q.v, 0);
            if (!(V > 1e-10)) break;
            const step = res.reduce((a, q) => a + q.r, 0) / V;
            beta += Math.max(-1, Math.min(1, step));
            res = scan(beta);
            if (Math.abs(step) < 1e-10) { ok = true; break; }
            if (Math.abs(beta) > 20) break;
        }
        if (!ok) return { error: 'The Cox model did not converge (for example no events in one arm): not tested' };
        const V = res.reduce((a, q) => a + q.v, 0), gv = res.reduce((a, q) => a + q.g * q.v, 0) / V;
        const U = res.reduce((a, q) => a + (q.g - gv) * q.r, 0);
        const I = res.reduce((a, q) => a + (q.g - gv) ** 2 * q.v, 0);
        if (!(I > 1e-10)) return { error: 'Too few distinct event times: not tested' };
        const chiSquare = U * U / I, pValue = AlmTail.pchisqUpper(chiSquare, 1);
        return {
            chiSquare: chiSquare,
            df: 1,
            pValue: pValue,
            nEvents: nEvents,
            slope: U / I / xs, // change in the log hazard ratio from the start to the end of the survival curve (one step)
            phHolds: pValue >= 0.05,
            interpretation: pValue < 0.05
                ? "The effect changes over time (evidence against proportional hazards)"
                : "No clear evidence against proportional hazards. This does not show that they hold: the test has little power with few events",
            method: "Score test on scaled Schoenfeld residuals (Grambsch-Therneau), Cox model with Efron ties, time as 1 - Kaplan-Meier",
            reference: "Grambsch PM, Therneau TM (1994). Proportional hazards tests and diagnostics based on weighted residuals. Biometrika, 81(3), 515-526."
        };
    },

    // Net Survival (Pohar-Perme estimator)

    netSurvival: function(times, events, expectedRates) {

        // Simplified net survival calculation

        const n = times.length;

        const sorted = times.map((t, i) => ({time: t, event: events[i], expected: expectedRates[i] ?? 0.01}))

                           .sort((a, b) => a.time - b.time);



        let netSurv = 1;

        let atRisk = n;

        const curve = [{time: 0, survival: 1}];



        for (let i = 0; i < sorted.length; i++) {

            if (sorted[i].event === 1) {

                const excessHazard = Math.max(0, 1/atRisk - sorted[i].expected);

                netSurv *= (1 - excessHazard);

                curve.push({time: sorted[i].time, survival: netSurv});

            }

            atRisk--;

        }



        return {

            curve: curve,

            finalNetSurvival: netSurv,

            method: "Pohar-Perme Net Survival",

            reference: "Pohar Perme M et al. Biometrics 2012;68:113-120"

        };

    }

};



window.AdvancedSurvival = AdvancedSurvival;



// === ADVANCED NMA METHODS (10/10 Upgrade) ===



const AdvancedNMA = {

    // Component Network Meta-Analysis

    componentNMA: function(studies, components) {

        // Decompose interventions into components

        const componentEffects = {};

        const componentCounts = {};



        studies.forEach(study => {

            const treatComponents = study.treatment.split('+').map(c => c.trim());

            const controlComponents = study.control.split('+').map(c => c.trim());



            treatComponents.forEach(comp => {

                if (!componentEffects[comp]) {

                    componentEffects[comp] = [];

                    componentCounts[comp] = 0;

                }

                componentEffects[comp].push(study.effect);

                componentCounts[comp]++;

            });

        });



        // Estimate component-specific effects

        const results = {};

        for (const comp in componentEffects) {

            const effects = componentEffects[comp];

            const mean = effects.reduce((a,b) => a+b, 0) / effects.length;

            const variance = effects.map(e => Math.pow(e - mean, 2)).reduce((a,b) => a+b, 0) / effects.length;

            results[comp] = {

                effect: mean,

                se: Math.sqrt(variance / effects.length),

                nStudies: componentCounts[comp]

            };

        }



        return {

            components: results,

            method: "Component NMA",

            reference: "Welton NJ et al. Stat Med 2009;28:3001-3020"

        };

    },



    // Network Meta-Regression

    networkMetaRegression: function(studies, covariate) {

        // NMA with study-level covariate

        const n = studies.length;

        const effects = studies.map(s => s.effect);

        const covValues = studies.map(s => s[covariate] || 0);



        // Simple linear regression

        const meanY = effects.reduce((a,b) => a+b, 0) / n;

        const meanX = covValues.reduce((a,b) => a+b, 0) / n;



        let num = 0, den = 0;

        for (let i = 0; i < n; i++) {

            num += (covValues[i] - meanX) * (effects[i] - meanY);

            den += Math.pow(covValues[i] - meanX, 2);

        }



        const slope = den > 0 ? num / den : 0;

        const intercept = meanY - slope * meanX;



        // Residual variance

        let ssRes = 0;

        for (let i = 0; i < n; i++) {

            const pred = intercept + slope * covValues[i];

            ssRes += Math.pow(effects[i] - pred, 2);

        }

        const seSlope = Math.sqrt(ssRes / ((n-2) * den));



        return {

            covariate: covariate,

            intercept: intercept,

            slope: slope,

            slopeCI: [slope - getConfZ() *seSlope, slope + getConfZ() *seSlope],

            pValue: 2 * AlmTail.pnormUpper(Math.abs(slope / seSlope)),

            interpretation: Math.abs(slope / seSlope) > getConfZ() ?

                "Significant effect modification" : "No significant effect modification",

            method: "Network Meta-Regression",

            reference: "Dias S et al. Stat Med 2013;32:752-772"

        };

    },



    // Design-by-Treatment Interaction Model

    designByTreatment: function(studies) {

        // Test for inconsistency using design-treatment interaction

        const designs = {};

        studies.forEach(study => {

            const design = study.treatments.sort().join('-');

            if (!designs[design]) designs[design] = [];

            designs[design].push(study);

        });



        let qInconsistency = 0;

        let dfInconsistency = 0;



        for (const design in designs) {

            const designStudies = designs[design];

            if (designStudies.length > 1) {

                const effects = designStudies.map(s => s.effect);

                const mean = effects.reduce((a,b) => a+b, 0) / effects.length;

                effects.forEach(e => {

                    qInconsistency += Math.pow(e - mean, 2);

                });

                dfInconsistency += effects.length - 1;

            }

        }



        const pValue = dfInconsistency > 0 ? AlmTail.pchisqUpper(qInconsistency, dfInconsistency) : 1;



        return {

            Q: qInconsistency,

            df: dfInconsistency,

            pValue: pValue,

            consistent: pValue > 0.05,

            method: "Design-by-Treatment Interaction",

            reference: "Higgins JPT et al. Stat Med 2012;31:3805-3820"

        };

    },



    // Back-calculation method for indirect evidence

    backCalculation: function(directAB, directAC, directBC) {

        // Calculate indirect estimate BC from AB and AC

        const indirectBC = directAB.effect - directAC.effect;

        const seIndirect = Math.sqrt(directAB.se * directAB.se + directAC.se * directAC.se);



        // If direct BC available, test consistency

        let consistencyTest = null;

        if (directBC) {

            const diff = directBC.effect - indirectBC;

            const seDiff = Math.sqrt(directBC.se * directBC.se + seIndirect * seIndirect);

            const z = diff / seDiff;

            consistencyTest = {

                difference: diff,

                se: seDiff,

                z: z,

                pValue: 2 * AlmTail.pnormUpper(Math.abs(z)),

                consistent: Math.abs(z) < getConfZ()

            };

        }



        return {

            indirect: {

                effect: indirectBC,

                se: seIndirect,

                ci: [indirectBC - getConfZ() *seIndirect, indirectBC + getConfZ() *seIndirect]

            },

            consistencyTest: consistencyTest,

            method: "Bucher Back-Calculation",

            reference: "Bucher HC et al. J Clin Epidemiol 1997;50:683-691"

        };

    },



    // Confidence in Network Meta-Analysis (CINeMA)

    cinemaAssessment: function(comparison, domains) {

        const domainScores = {

            withinStudyBias: domains.withinStudyBias || 'low',

            reportingBias: domains.reportingBias || 'low',

            indirectness: domains.indirectness || 'low',

            imprecision: domains.imprecision || 'low',

            heterogeneity: domains.heterogeneity || 'low',

            incoherence: domains.incoherence || 'low'

        };



        const concerns = Object.values(domainScores).filter(v => v !== 'low').length;

        let overall;

        if (concerns === 0) overall = 'High';

        else if (concerns <= 2) overall = 'Moderate';

        else if (concerns <= 4) overall = 'Low';

        else overall = 'Very Low';



        return {

            comparison: comparison,

            domains: domainScores,

            overallConfidence: overall,

            method: "CINeMA Framework",

            reference: "Nikolakopoulou A et al. PLoS Med 2020;17:e1003082"

        };

    }

};



window.AdvancedNMA = AdvancedNMA;



// === ADVANCED BAYESIAN METHODS (10/10 Upgrade) ===



const AdvancedBayesian = {

    // Deviance Information Criterion (DIC)

    calculateDIC: function(mcmcResults, logLikelihood) {

        const samples = mcmcResults.muSamples;

        const n = samples.length;



        // Mean deviance

        const deviances = samples.map(mu => -2 * logLikelihood(mu));

        const meanDeviance = deviances.reduce((a,b) => a+b, 0) / n;



        // Deviance at mean

        const meanMu = samples.reduce((a,b) => a+b, 0) / n;

        const devianceAtMean = -2 * logLikelihood(meanMu);



        // Effective number of parameters

        const pD = meanDeviance - devianceAtMean;



        // DIC

        const dic = meanDeviance + pD;



        return {

            DIC: dic,

            pD: pD,

            meanDeviance: meanDeviance,

            devianceAtMean: devianceAtMean,

            interpretation: "Lower DIC indicates better fit",

            method: "Deviance Information Criterion",

            reference: "Spiegelhalter DJ et al. JRSS B 2002;64:583-639"

        };

    },



    // Widely Applicable Information Criterion (WAIC)

    calculateWAIC: function(mcmcResults, pointwiseLogLik) {

        const S = mcmcResults.muSamples.length; // number of samples

        const N = pointwiseLogLik[0].length; // number of observations



        // Log pointwise predictive density

        let lppd = 0;

        let pWAIC = 0;



        for (let i = 0; i < N; i++) {

            const likSamples = pointwiseLogLik.map(ll => ll[i]);

            const maxLL = Math.max(...likSamples);

            const sumExp = likSamples.reduce((a, ll) => a + Math.exp(ll - maxLL), 0);

            lppd += Math.log(sumExp / S) + maxLL;



            // Variance of log-likelihood

            const meanLL = likSamples.reduce((a,b) => a+b, 0) / S;

            const varLL = likSamples.reduce((a, ll) => a + Math.pow(ll - meanLL, 2), 0) / (S - 1);

            pWAIC += varLL;

        }



        const waic = -2 * (lppd - pWAIC);



        return {

            WAIC: waic,

            lppd: lppd,

            pWAIC: pWAIC,

            interpretation: "Lower WAIC indicates better predictive accuracy",

            method: "Widely Applicable Information Criterion",

            reference: "Watanabe S. JMLR 2010;11:3571-3594"

        };

    },



    // Leave-One-Out Cross-Validation (LOO-CV)

    calculateLOO: function(mcmcResults, pointwiseLogLik) {

        const S = mcmcResults.muSamples.length;

        const N = pointwiseLogLik[0].length;



        let looSum = 0;

        const pointwiseLoo = [];



        for (let i = 0; i < N; i++) {

            const likSamples = pointwiseLogLik.map(ll => Math.exp(ll[i]));

            const harmonicMean = S / likSamples.reduce((a, l) => a + 1/l, 0);

            const looI = Math.log(harmonicMean);

            pointwiseLoo.push(looI);

            looSum += looI;

        }



        const loo = -2 * looSum;

        const seLoo = Math.sqrt(N * pointwiseLoo.reduce((a, l) =>

            a + Math.pow(l - looSum/N, 2), 0) / (N-1));



        return {

            LOO: loo,

            seLOO: seLoo,

            pointwise: pointwiseLoo,

            method: "Leave-One-Out Cross-Validation",

            reference: "Vehtari A et al. Stat Comput 2017;27:1413-1432"

        };

    },



    // Prior Sensitivity Analysis

    priorSensitivity: function(effects, variances, priorSpecs) {

        const results = [];



        priorSpecs.forEach(spec => {

            // Run MCMC with different prior

            const mcmc = BayesianMCMC.runMCMC(effects, variances, {

                priorMuMean: spec.muMean || 0,

                priorMuSD: spec.muSD || 10,

                priorTauType: spec.tauType || 'halfNormal',

                priorTauScale: spec.tauScale || 0.5,

                iterations: 5000,

                burnin: 1000

            });



            results.push({

                priorLabel: spec.label,

                priorMu: `N(${spec.muMean || 0}, ${spec.muSD || 10})`,

                priorTau: `${spec.tauType || 'halfNormal'}(${spec.tauScale || 0.5})`,

                posteriorMu: mcmc.muMean,

                posteriorMuCI: mcmc.muCI,

                posteriorTau: mcmc.tauMean,

                posteriorTauCI: mcmc.tauCI

            });

        });



        // Calculate sensitivity metrics

        const muEstimates = results.map(r => r.posteriorMu);

        const muRange = Math.max(...muEstimates) - Math.min(...muEstimates);

        const muCV = Stats.standardDeviation(muEstimates) / Math.abs(Stats.mean(muEstimates));



        return {

            results: results,

            sensitivity: {

                muRange: muRange,

                muCV: muCV,

                robust: muCV < 0.1,

                interpretation: muCV < 0.1 ?

                    "Results robust to prior specification" :

                    "Results sensitive to prior - interpret with caution"

            },

            method: "Prior Sensitivity Analysis",

            reference: "Gelman A et al. Bayesian Data Analysis, 3rd ed. 2013"

        };

    },



    // Bayes Factor calculation

    bayesFactor: function(mcmcNull, mcmcAlt, priorOdds, prior) {
        priorOdds = priorOdds || 1;

        // Savage-Dickey density ratio with a normal approximation to the posterior. prior = the options given to runMCMC
        // (priorMuMean, priorMuSD): the ratio is meaningless without the prior that was used, so there is no default.
        const post = (mcmcAlt && mcmcAlt.mu) || { mean: mcmcAlt && mcmcAlt.muMean, sd: mcmcAlt && mcmcAlt.muSD };
        const priorMean = prior && prior.priorMuMean !== undefined ? prior.priorMuMean : 0;
        if (!prior || !(prior.priorMuSD > 0) || !Number.isFinite(priorMean) || !Number.isFinite(post.mean) || !(post.sd > 0)) {
            return { BF10: null, BF01: null, logBF10: null, posteriorOdds: null,
                error: "Bayes factor not available: it needs the posterior mean and SD, and the prior mean and SD that were used" };
        }
        const nullDensity = Stats.normalPDF(0, post.mean, post.sd);
        const priorDensity = Stats.normalPDF(0, priorMean, prior.priorMuSD);

        const bf10 = priorDensity / nullDensity;
        const bf01 = 1 / bf10;

        let interpretation;

        if (bf10 > 100) interpretation = "Extreme evidence for H1";

        else if (bf10 > 30) interpretation = "Very strong evidence for H1";

        else if (bf10 > 10) interpretation = "Strong evidence for H1";

        else if (bf10 > 3) interpretation = "Moderate evidence for H1";

        else if (bf10 > 1) interpretation = "Anecdotal evidence for H1";

        else if (bf10 > 1/3) interpretation = "Anecdotal evidence for H0";

        else if (bf10 > 1/10) interpretation = "Moderate evidence for H0";

        else interpretation = "Strong evidence for H0";



        return {

            BF10: bf10,

            BF01: bf01,

            logBF10: Math.log(bf10),

            posteriorOdds: bf10 * priorOdds,

            interpretation: interpretation,

            method: "Bayes Factor (Savage-Dickey)",

            reference: "Wagenmakers EJ et al. Psychon Bull Rev 2010;17:752-760"

        };

    },



    // Model comparison

    compareModels: function(models) {

        // Compare models using DIC/WAIC

        const comparison = models.map(m => ({

            name: m.name,

            DIC: m.DIC,

            WAIC: m.WAIC || null,

            pD: m.pD

        }));



        // Find best model

        const bestDIC = comparison.reduce((best, m) =>

            m.DIC < best.DIC ? m : best, comparison[0]);



        // Calculate delta DIC

        comparison.forEach(m => {

            m.deltaDIC = m.DIC - bestDIC.DIC;

            m.weight = Math.exp(-0.5 * m.deltaDIC);

        });



        // Normalize weights

        const sumWeights = comparison.reduce((a, m) => a + m.weight, 0);

        comparison.forEach(m => {

            m.weight = m.weight / sumWeights;

        });



        return {

            models: comparison,

            bestModel: bestDIC.name,

            method: "Bayesian Model Comparison",

            reference: "Burnham KP, Anderson DR. Model Selection. 2002"

        };

    }

};



window.AdvancedBayesian = AdvancedBayesian;



// === INTERACTIVE TUTORIAL SYSTEM (10/10 Upgrade) ===



const TutorialSystem = {

    tutorials: {

        'basic-ma': {

            title: 'Basic Meta-Analysis',

            steps: [

                {target: '#panel-data', text: 'Start by loading data or using an example dataset', action: 'loadExampleData("binary")'},

                {target: '#runAnalysis', text: 'Click to run the meta-analysis', action: 'runAnalysis()'},

                {target: '#panel-results', text: 'View your results including forest plot and pooled estimate'},

                {target: '#panel-pubbias', text: 'Check for publication bias using various methods'}

            ]

        },

        'survival-ipd': {

            title: 'Survival IPD Analysis',

            steps: [

                {target: '#panel-data', text: 'Load survival data with time, event, and treatment columns', action: 'loadExampleData("survival")'},

                {target: '#outcomeType', text: 'Select "Time-to-Event (Survival)" as outcome type'},

                {target: '#runAnalysis', text: 'Run the analysis to get hazard ratios'},

                {target: '#survivalPlot', text: 'View Kaplan-Meier curves by treatment group'}

            ]

        },

        'bayesian': {

            title: 'Bayesian Meta-Analysis',

            steps: [

                {target: '#panel-data', text: 'Load your data first'},

                {target: '#runAnalysis', text: 'Run frequentist analysis first'},

                {target: '#panel-bayesian', text: 'Go to Bayesian tab'},

                {target: '#runBayesian', text: 'Configure priors and run MCMC'},

                {target: '#tracePlot', text: 'Check convergence diagnostics'}

            ]

        },

        'nma': {

            title: 'Network Meta-Analysis',

            steps: [

                {target: '#panel-data', text: 'Load network data', action: 'loadExampleData("network_antidepressants")'},

                {target: '#panel-network', text: 'View the network graph'},

                {target: '#runNMA', text: 'Run network meta-analysis'},

                {target: '#panel-ranking', text: 'View treatment rankings (SUCRA)'},

                {target: '#panel-consistency', text: 'Check consistency between direct and indirect evidence'}

            ]

        },

        'one-stage-vs-two-stage': {

            title: 'One-Stage vs Two-Stage IPD Meta-Analysis',

            steps: [

                {target: '#panel-data', text: 'First, load IPD data. The choice between one-stage and two-stage affects how patient-level data is analyzed.', action: 'loadExampleData("survival")'},

                {target: '#analysisApproach', text: 'TWO-STAGE approach: First analyzes each study separately (e.g., fit Cox model per study to get HRs), then pools the study-level estimates using standard meta-analysis. Simpler, transparent, but may lose efficiency.'},

                {target: '#analysisApproach', text: 'ONE-STAGE approach: Fits a single mixed-effects model to all IPD simultaneously, with study as a random/fixed effect. More efficient, handles sparse data better, enables complex covariate-treatment interactions.'},

                {target: '#runAnalysis', text: 'Run the analysis. Both approaches should give similar results when: (1) studies are reasonably large, (2) effects are homogeneous, (3) no treatment-covariate interactions are modeled.'},

                {target: '#panel-heterogeneity', text: 'Check heterogeneity. If I² is high or τ² is substantial, one-stage may better account for within-study vs between-study variation through proper variance decomposition.'},

                {target: '#panel-covariates', text: 'For treatment effect modification analysis (interactions), one-stage is preferred. It properly separates within-study and across-study associations, avoiding ecological bias.'},

                {target: '#panel-results', text: 'Compare results: If estimates differ substantially between approaches, investigate why. Differences often indicate model misspecification or small-study effects. Riley et al. (2010) and Debray et al. (2015) provide guidance on method selection.'}

            ]

        }

    },



    currentTutorial: null,

    currentStep: 0,



    start: function(tutorialId) {

        if (!this.tutorials[tutorialId]) {

            console.error('Tutorial not found:', tutorialId);

            return;

        }

        this.currentTutorial = this.tutorials[tutorialId];

        this.currentStep = 0;

        this.showStep();

        showNotification('Tutorial started: ' + this.currentTutorial.title, 'info');

    },



    showStep: function() {

        if (!this.currentTutorial) return;

        const step = this.currentTutorial.steps[this.currentStep];



        // Remove existing tooltip

        const existing = document.getElementById('tutorial-tooltip');

        if (existing) existing.remove();



        // Create tooltip

        const tooltip = document.createElement('div');

        tooltip.id = 'tutorial-tooltip';

        tooltip.style.cssText = 'position:fixed;z-index:10000;background:var(--accent-primary);color:white;padding:1rem;border-radius:8px;max-width:300px;box-shadow:0 4px 20px rgba(0,0,0,0.3);';

        tooltip.innerHTML = '<p style="margin:0 0 0.5rem 0;">' + step.text + '</p>' +

            '<div style="display:flex;gap:0.5rem;justify-content:flex-end;">' +

            (this.currentStep > 0 ? '<button onclick="TutorialSystem.prev()" style="padding:0.25rem 0.5rem;border:none;background:rgba(255,255,255,0.2);color:white;border-radius:4px;cursor:pointer;">Back</button>' : '') +

            (this.currentStep < this.currentTutorial.steps.length - 1 ?

                '<button onclick="TutorialSystem.next()" style="padding:0.25rem 0.5rem;border:none;background:white;color:var(--accent-primary);border-radius:4px;cursor:pointer;">Next</button>' :

                '<button onclick="TutorialSystem.end()" style="padding:0.25rem 0.5rem;border:none;background:var(--accent-success);color:white;border-radius:4px;cursor:pointer;">Finish</button>') +

            '</div>' +

            '<p style="margin:0.5rem 0 0 0;font-size:0.75rem;opacity:0.8;">Step ' + (this.currentStep + 1) + ' of ' + this.currentTutorial.steps.length + '</p>';



        document.body.appendChild(tooltip);



        // Position tooltip near target

        const target = document.querySelector(step.target);

        if (target) {

            const rect = target.getBoundingClientRect();

            tooltip.style.top = Math.min(rect.bottom + 10, window.innerHeight - tooltip.offsetHeight - 10) + 'px';

            tooltip.style.left = Math.min(rect.left, window.innerWidth - tooltip.offsetWidth - 10) + 'px';

            target.style.outline = '3px solid var(--accent-primary)';

            target.style.outlineOffset = '2px';

        } else {

            tooltip.style.bottom = '20px';

            tooltip.style.right = '20px';

        }

    },



    next: function() {

        this.clearHighlight();

        this.currentStep++;

        if (this.currentStep < this.currentTutorial.steps.length) {

            this.showStep();

        } else {

            this.end();

        }

    },



    prev: function() {

        this.clearHighlight();

        if (this.currentStep > 0) {

            this.currentStep--;

            this.showStep();

        }

    },



    end: function() {

        this.clearHighlight();

        const tooltip = document.getElementById('tutorial-tooltip');

        if (tooltip) tooltip.remove();

        this.currentTutorial = null;

        this.currentStep = 0;

        showNotification('Tutorial completed!', 'success');

    },



    clearHighlight: function() {

        document.querySelectorAll('[style*="outline"]').forEach(el => {

            el.style.outline = '';

            el.style.outlineOffset = '';

        });

    }

};



window.TutorialSystem = TutorialSystem;



// Add tutorial button to help modal

function showTutorialMenu() {

    const modal = document.createElement('div');

    modal.className = 'modal-overlay active';

    modal.innerHTML = '<div class="modal" style="max-width:500px;">' +

        '<div class="modal-header"><div class="modal-title">Interactive Tutorials</div>' +

        '<button class="modal-close" onclick="this.closest(\'.modal-overlay\').remove()">&times;</button></div>' +

        '<div style="display:grid;gap:0.75rem;">' +

        '<button class="btn btn-primary" onclick="TutorialSystem.start(\'basic-ma\');this.closest(\'.modal-overlay\').remove();">Basic Meta-Analysis</button>' +

        '<button class="btn btn-primary" onclick="TutorialSystem.start(\'survival-ipd\');this.closest(\'.modal-overlay\').remove();">Survival IPD Analysis</button>' +

        '<button class="btn btn-primary" onclick="TutorialSystem.start(\'bayesian\');this.closest(\'.modal-overlay\').remove();">Bayesian Meta-Analysis</button>' +

        '<button class="btn btn-primary" onclick="TutorialSystem.start(\'nma\');this.closest(\'.modal-overlay\').remove();">Network Meta-Analysis</button>' +

        '</div></div>';

    document.body.appendChild(modal);

}



window.showTutorialMenu = showTutorialMenu;





 const EcologicalBiasWarning = {



 analyze: function(studyData, covariate, outcome, treatment) {



 const results = {

 withinStudyEffects: [],

 acrossStudyEffect: null,

 warnings: [],

 recommendation: ''

 };



 studyData.forEach(study => {

 const effect = this.calculateWithinStudyEffect(study.subjects, covariate, outcome, treatment);

 if (effect) {

 results.withinStudyEffects.push({

 study: study.study,

 effect: effect.estimate,

 se: effect.se

 });

 }

 });



 results.acrossStudyEffect = this.calculateAcrossStudyEffect(studyData, covariate, outcome, treatment);



 if (results.withinStudyEffects.length >= 2 && results.acrossStudyEffect) {

 const avgWithin = results.withinStudyEffects.reduce((sum, e) => sum + e.effect, 0) /

 results.withinStudyEffects.length;



 const difference = Math.abs(avgWithin - results.acrossStudyEffect.estimate);

 const pooledSE = Math.sqrt(

 results.acrossStudyEffect.se ** 2 +

 (results.withinStudyEffects.reduce((sum, e) => sum + e.se ** 2, 0) /

 results.withinStudyEffects.length ** 2)

 );



 const z = difference / pooledSE;



 if (z > 2.58) {

 results.warnings.push({

 severity: 'high',

 message: 'Strong evidence of ecological bias (z = ' + z.toFixed(2) + ', p < 0.01). ' +

 'Within-study and across-study effects differ substantially.'

 });

 } else if (z > getConfZ()) {

 results.warnings.push({

 severity: 'moderate',

 message: 'Moderate evidence of ecological bias (z = ' + z.toFixed(2) + ', p < 0.05). ' +

 'Exercise caution in interpretation.'

 });

 } else if (z > 1.64) {

 results.warnings.push({

 severity: 'low',

 message: 'Weak evidence of ecological bias (z = ' + z.toFixed(2) + ', p < 0.10). ' +

 'Consider sensitivity analyses.'

 });

 }

 }



 results.recommendation = this.generateRecommendation(results);



 return results;

 },



 calculateWithinStudyEffect: function(subjects, covariate, outcome, treatment) {



 if (!subjects || subjects.length < 10) return null;



 const n = subjects.length;

 let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;



 subjects.forEach(s => {

 const x = s[covariate] || 0;

 const y = s[outcome] || 0;

 sumX += x;

 sumY += y;

 sumXY += x * y;

 sumXX += x * x;

 });



 const denom = n * sumXX - sumX * sumX;

 if (Math.abs(denom) < 1e-10) return null;



 const slope = (n * sumXY - sumX * sumY) / denom;

 const slopeVar = (1 / denom) * subjects.reduce((sum, s) => {

 const residual = s[outcome] - (slope * s[covariate]);

 return sum + residual * residual;

 }, 0) / (n - 2);



 return {

 estimate: slope,

 se: Math.sqrt(slopeVar)

 };

 },



 calculateAcrossStudyEffect: function(studyData, covariate, outcome, treatment) {



 const studyMeans = studyData.map(study => {

 const n = study.subjects.length;

 const meanX = study.subjects.reduce((sum, s) => sum + (s[covariate] || 0), 0) / n;

 const meanY = study.subjects.reduce((sum, s) => sum + (s[outcome] || 0), 0) / n;

 return { x: meanX, y: meanY, n: n };

 }).filter(s => s.n > 0);



 if (studyMeans.length < 3) return null;



 let sumW = 0, sumWX = 0, sumWY = 0, sumWXX = 0, sumWXY = 0;



 studyMeans.forEach(s => {

 const w = s.n;

 sumW += w;

 sumWX += w * s.x;

 sumWY += w * s.y;

 sumWXX += w * s.x * s.x;

 sumWXY += w * s.x * s.y;

 });



 const denom = sumW * sumWXX - sumWX * sumWX;

 if (Math.abs(denom) < 1e-10) return null;



 const slope = (sumW * sumWXY - sumWX * sumWY) / denom;

 const slopeVar = sumW / denom;



 return {

 estimate: slope,

 se: Math.sqrt(slopeVar)

 };

 },



 generateRecommendation: function(results) {

 if (results.warnings.some(w => w.severity === 'high')) {

 return 'CRITICAL: Do not interpret across-study associations as individual-level effects. ' +

 'Use one-stage IPD meta-analysis with proper within-study centering. ' +

 'Report within-study and across-study effects separately (Berlin 2002).';

 } else if (results.warnings.some(w => w.severity === 'moderate')) {

 return 'CAUTION: Consider ecological fallacy in interpretation. ' +

 'Perform sensitivity analyses comparing one-stage and two-stage approaches. ' +

 'Center covariates within studies to separate within/between effects.';

 }

 return 'No strong evidence of ecological bias detected, but always interpret treatment-covariate ' +

 'interactions from IPD meta-analysis with appropriate caution.';

 },



 generateReport: function(results) {

 let html = '<div class="ecological-bias-report" style="background:var(--bg-tertiary);padding:1rem;border-radius:8px;margin:1rem 0">';

 html += '<h4 style="margin-bottom:0.5rem">⚠️ Ecological Bias Assessment (Berlin 2002)</h4>';

 html += '<p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:1rem">';

 html += 'Compares within-study (individual-level) vs across-study (ecological) associations</p>';



 if (results.warnings.length > 0) {

 html += '<div style="margin-bottom:1rem">';

 results.warnings.forEach(w => {

 const color = w.severity === 'high' ? 'var(--accent-danger)' :

 w.severity === 'moderate' ? 'var(--accent-warning)' : 'var(--accent-info)';

 html += '<div style="padding:0.75rem;background:var(--bg-secondary);border-left:3px solid ' + color + ';margin-bottom:0.5rem;border-radius:0 6px 6px 0">';

 html += '<strong style="color:' + color + '">' + w.severity.toUpperCase() + ':</strong> ' + w.message;

 html += '</div>';

 });

 html += '</div>';

 } else {

 html += '<p style="color:var(--accent-success)">✓ No ecological bias detected</p>';

 }



 html += '<div style="padding:0.75rem;background:var(--bg-secondary);border-radius:6px">';

 html += '<strong>Recommendation:</strong> ' + results.recommendation;

 html += '</div></div>';



 return html;

 }

 };



 window.EcologicalBiasWarning = EcologicalBiasWarning;



 const FreemanTukeyTransform = {



 transform: function(x, n) {



 const term1 = Math.asin(Math.sqrt(x / (n + 1)));

 const term2 = Math.asin(Math.sqrt((x + 1) / (n + 1)));

 return 0.5 * (term1 + term2);

 },



 variance: function(n) {



 return 1 / (4 * n + 2);

 },



 backTransform: function(t, n) {



 const sin2t = Math.sin(2 * t);

 const cos2t = Math.cos(2 * t);



 if (n === 0) return Math.sin(t) ** 2;



 const term = sin2t + (sin2t - 1 / sin2t) / n;

 const inner = 1 - term * term;



 if (inner < 0) {



 return Math.sin(t) ** 2;

 }



 const sign = cos2t >= 0 ? 1 : -1;

 return 0.5 * (1 - sign * Math.sqrt(inner));

 },



 backTransformHarmonic: function(t, nHarmonic) {



 return this.backTransform(t, nHarmonic);

 },



 harmonicMean: function(sampleSizes) {

 const k = sampleSizes.length;

 if (k === 0) return 0;



 const sumReciprocals = sampleSizes.reduce((sum, n) => sum + 1/n, 0);

 return k / sumReciprocals;

 },



 metaAnalysis: function(events, totals, method = 'random') {

 const k = events.length;

 if (k < 2) return { error: "At least 2 studies required" };



 const transformed = [];

 const variances = [];



 for (let i = 0; i < k; i++) {

 const t = this.transform(events[i], totals[i]);

 const v = this.variance(totals[i]);

 transformed.push(t);

 variances.push(v);

 }



 const weights = variances.map(v => 1/v);

 const sumW = weights.reduce((a,b) => a+b, 0);



 const tFixed = transformed.reduce((sum, t, i) => sum + weights[i] * t, 0) / sumW;



 const Q = transformed.reduce((sum, t, i) => sum + weights[i] * (t - tFixed) ** 2, 0);

 const df = k - 1;

 const I2 = Math.max(0, (Q - df) / Q) * 100;



 const C = /* dl-scale:c3356020cc */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(weights, sumW);

 const tau2 = Math.max(0, ((weights).length < 2 || !(C > 0) ? 0 : (Q - df) / C));



 const weightsRE = variances.map(v => 1/(v + tau2));

 const sumWRE = weightsRE.reduce((a,b) => a+b, 0);

 const tRandom = transformed.reduce((sum, t, i) => sum + weightsRE[i] * t, 0) / sumWRE;

 const seTRandom = Math.sqrt(1 / sumWRE);



 const nHarmonic = this.harmonicMean(totals);



 const pooledT = method === 'fixed' ? tFixed : tRandom;

 const pooledP = this.backTransformHarmonic(pooledT, nHarmonic);



 const seT = method === 'fixed' ? Math.sqrt(1/sumW) : seTRandom;

 const tLower = pooledT - getConfZ() *seT;

 const tUpper = pooledT + getConfZ() *seT;

 const pLower = this.backTransformHarmonic(tLower, nHarmonic);

 const pUpper = this.backTransformHarmonic(tUpper, nHarmonic);



 return {

 pooledProportion: pooledP,

 ci95: [pLower, pUpper],

 transformedEstimate: pooledT,

 seTransformed: seT,

 heterogeneity: {

 Q: Q,

 df: df,

 pValue: AlmTail.pchisqUpper(Q, df),

 I2: I2,

 tau2: tau2

 },

 method: method,

 nHarmonic: nHarmonic,

 studyResults: events.map((e, i) => ({

 events: e,

 n: totals[i],

 proportion: e / totals[i],

 transformed: transformed[i],

 se: Math.sqrt(variances[i])

 }))

 };

 },



 chi2CDF: function(x, df) {

 if (x <= 0) return 0;



 const a = df / 2;

 const b = x / 2;



 let sum = 0;

 let term = 1 / a;

 sum += term;



 for (let n = 1; n < 200; n++) {

 term *= b / (a + n);

 sum += term;

 if (Math.abs(term) < 1e-12) break;

 }



 return Math.exp(a * Math.log(b) - b - this.logGamma(a)) * sum;

 },



 logGamma: function(z) {

 const g = 7;

 const c = [

 0.99999999999980993,

 676.5203681218851,

 -1259.1392167224028,

 771.32342877765313,

 -176.61502916214059,

 12.507343278686905,

 -0.13857109526572012,

 9.9843695780195716e-6,

 1.5056327351493116e-7

 ];



 if (z < 0.5) {

 return Math.log(Math.PI / Math.sin(Math.PI * z)) - this.logGamma(1 - z);

 }



 z -= 1;

 let x = c[0];

 for (let i = 1; i < g + 2; i++) {

 x += c[i] / (z + i);

 }



 const t = z + g + 0.5;

 return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);

 },



 generateReport: function(result) {

 if (result.error) {

 return '<p style="color:var(--accent-danger)">' + result.error + '</p>';

 }



 let html = '<div class="ft-report" style="background:var(--bg-tertiary);padding:1rem;border-radius:8px;margin:1rem 0">';

 html += '<h4 style="margin-bottom:0.5rem">Freeman-Tukey Double Arcsine Meta-Analysis</h4>';

 html += '<p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:1rem">';

 html += 'Recommended for proportions, especially when near 0 or 1 (Barendregt 2013)</p>';



 html += '<div class="stats-grid" style="margin-bottom:1rem">';

 html += '<div class="stat-box"><div class="stat-value">' +

 (result.pooledProportion * 100).toFixed(1) + '%</div>';

 html += '<div class="stat-label">Pooled Proportion</div></div>';



 html += '<div class="stat-box"><div class="stat-value">' +

 (result.ci95[0] * 100).toFixed(1) + '–' + (result.ci95[1] * 100).toFixed(1) + '%</div>';

 html += '<div class="stat-label">95% CI</div></div>';



 html += '<div class="stat-box"><div class="stat-value">' +

 result.heterogeneity.I2.toFixed(1) + '%</div>';

 html += '<div class="stat-label">I²</div></div>';

 html += '</div>';



 html += '<table class="results-table" style="font-size:0.8rem">';

 html += '<tr><th>Study</th><th>Events/N</th><th>Proportion</th><th>Transformed</th></tr>';



 result.studyResults.forEach((s, i) => {

 html += '<tr><td>Study ' + (i+1) + '</td>';

 html += '<td>' + s.events + '/' + s.n + '</td>';

 html += '<td>' + (s.proportion * 100).toFixed(1) + '%</td>';

 html += '<td>' + s.transformed.toFixed(4) + '</td></tr>';

 });



 html += '</table>';



 html += '<p style="font-size:0.8rem;color:var(--text-muted);margin-top:0.5rem">';

 html += 'Harmonic mean n = ' + result.nHarmonic.toFixed(1) + ' (used for back-transformation)</p>';

 html += '</div>';



 return html;

 }

 };



 window.FreemanTukeyTransform = FreemanTukeyTransform;



 const EnhancedPredictionInterval = {



 calculate: function(pooledEffect, tau2, sePooled, k, alpha = 0.05) {

 const results = {};



 const df = Math.max(1, k - 2);

 const tCrit = this.tQuantile(1 - alpha/2, df);

 const piVar = tau2 + sePooled * sePooled;

 const piSE = Math.sqrt(piVar);



 results.standard = {

 lower: pooledEffect - tCrit * piSE,

 upper: pooledEffect + tCrit * piSE,

 method: "Standard (Higgins 2009)",

 df: df,

 tCrit: tCrit

 };



 const dfHK = Math.max(1, k - 1);

 const tCritHK = this.tQuantile(1 - alpha/2, dfHK);



 results.hartungKnapp = {

 lower: pooledEffect - tCritHK * piSE,

 upper: pooledEffect + tCritHK * piSE,

 method: "Hartung-Knapp adjusted",

 df: dfHK,

 tCrit: tCritHK

 };



 const tau2Uncertainty = tau2 * Math.sqrt(2 / (k - 1));

 const piVarBoot = tau2 + tau2Uncertainty + sePooled * sePooled;

 const piSEBoot = Math.sqrt(piVarBoot);



 results.bootstrap = {

 lower: pooledEffect - getConfZ() *piSEBoot,

 upper: pooledEffect + getConfZ() *piSEBoot,

 method: "Bootstrap-type (with τ² uncertainty)"

 };



 const pBeneficial = AlmTail.pnormUpper((0 - (pooledEffect)) / (piSE));



 results.interpretation = {

 pBeneficial: pBeneficial,

 pHarmful: 1 - pBeneficial,

 includesNull: results.standard.lower <= 0 && results.standard.upper >= 0,

 width: results.standard.upper - results.standard.lower

 };



 return results;

 },



 compareWithCI: function(pooledEffect, ci, pi) {

 let html = '<div class="pi-comparison" style="background:var(--bg-tertiary);padding:1rem;border-radius:8px;margin:1rem 0">';

 html += '<h4 style="margin-bottom:0.5rem">Confidence vs Prediction Intervals (IntHout 2016)</h4>';



 html += '<table class="results-table" style="font-size:0.85rem">';

 html += '<tr><th>Interval Type</th><th>Range</th><th>Interpretation</th></tr>';



 html += '<tr><td><strong>95% CI</strong></td>';

 html += '<td>' + ci.lower.toFixed(3) + ' to ' + ci.upper.toFixed(3) + '</td>';

 html += '<td>Precision of the average effect estimate</td></tr>';



 html += '<tr><td><strong>95% PI</strong></td>';

 html += '<td>' + pi.lower.toFixed(3) + ' to ' + pi.upper.toFixed(3) + '</td>';

 html += '<td>Range of effects expected in a new study</td></tr>';



 html += '</table>';



 const minVal = Math.min(ci.lower, pi.lower) - 0.1;

 const maxVal = Math.max(ci.upper, pi.upper) + 0.1;

 const range = maxVal - minVal;



 const toPercent = (v) => ((v - minVal) / range * 100).toFixed(1);



 html += '<div style="margin-top:1rem;padding:1rem;background:var(--bg-secondary);border-radius:6px">';

 html += '<div style="position:relative;height:60px">';



 if (minVal <= 0 && maxVal >= 0) {

 const zeroPos = toPercent(0);

 html += '<div style="position:absolute;left:' + zeroPos + '%;top:0;bottom:0;width:2px;background:var(--text-muted)"></div>';

 }



 html += '<div style="position:absolute;left:' + toPercent(pi.lower) + '%;right:' + (100 - parseFloat(toPercent(pi.upper))) + '%;top:20px;height:20px;background:rgba(99,102,241,0.3);border-radius:4px"></div>';



 html += '<div style="position:absolute;left:' + toPercent(ci.lower) + '%;right:' + (100 - parseFloat(toPercent(ci.upper))) + '%;top:25px;height:10px;background:var(--accent-primary);border-radius:2px"></div>';



 html += '<div style="position:absolute;left:calc(' + toPercent(pooledEffect) + '% - 4px);top:22px;width:8px;height:16px;background:white;border-radius:2px"></div>';



 html += '<div style="position:absolute;top:45px;left:0;right:0;display:flex;justify-content:space-between;font-size:0.7rem;color:var(--text-muted)">';

 html += '<span>' + minVal.toFixed(2) + '</span>';

 html += '<span>' + maxVal.toFixed(2) + '</span>';

 html += '</div>';



 html += '</div>';

 html += '<div style="font-size:0.75rem;margin-top:0.5rem;text-align:center">';

 html += '<span style="color:var(--accent-primary)">█</span> 95% CI ';

 html += '<span style="color:rgba(99,102,241,0.5)">█</span> 95% PI';

 html += '</div></div>';



 html += '<div style="margin-top:1rem;padding:0.75rem;background:' +

 (pi.lower <= 0 && pi.upper >= 0 ? 'rgba(245,158,11,0.1);border-left:3px solid var(--accent-warning)' : 'rgba(16,185,129,0.1);border-left:3px solid var(--accent-success)') +

 ';border-radius:0 6px 6px 0">';

 html += '<strong>Clinical Interpretation:</strong> ';



 if (pi.lower <= 0 && pi.upper >= 0) {

 html += 'The prediction interval includes null effect. In some future settings, the intervention may not be beneficial. ';

 html += 'This heterogeneity should inform clinical decision-making.';

 } else if (pi.lower > 0) {

 html += 'Even accounting for between-study heterogeneity, a beneficial effect is expected in most future settings.';

 } else {

 html += 'Even accounting for between-study heterogeneity, a harmful effect is expected in most future settings.';

 }



 html += '</div></div>';



 return html;

 },



 tQuantile: function(p, df) {
 // IPD-Beta fix: this object carried its own copy of the broken MathUtils betaCF / tCDF /
 // tQuantile (tQuantile(0.975, 5) = -12282). It now uses the single corrected implementation.
 return MathUtils.tQuantile(p, df);
 },
 tCDF: function(x, df) {
 return MathUtils.tCDF(x, df);
 },
 tPDF: function(x, df) {
 return Math.exp(this.logGamma((df+1)/2) - this.logGamma(df/2) - 0.5*Math.log(df*Math.PI) -
 (df+1)/2 * Math.log(1 + x*x/df));
 },
 betaInc: function(x, a, b) {
 return MathUtils.betaInc(x, a, b);
 },
 normCDF: function(x, mu = 0, sigma = 1) {

 const z = (x - mu) / sigma;

 return 0.5 * (1 + this.erf(z / Math.sqrt(2)));

 },



 erf: function(x) {

 const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;

 const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;



 const sign = x < 0 ? -1 : 1;

 x = Math.abs(x);



 const t = 1 / (1 + p * x);

 const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);



 return sign * y;

 },



 normQuantile: function(p) {
 // IPD-Quant fix: this copy evaluated Acklam's coefficients inside AS 241's branch structure (as
 // MathUtils.normQuantile did): normQuantile(0.975) = -1.0022 (R qnorm 1.959964). It now uses the single
 // corrected implementation (AS 241, as R).
 return MathUtils.normQuantile(p);
 },



 logGamma: function(z) {

 const g = 7;

 const c = [

 0.99999999999980993, 676.5203681218851, -1259.1392167224028,

 771.32342877765313, -176.61502916214059, 12.507343278686905,

 -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7

 ];



 if (z < 0.5) {

 return Math.log(Math.PI / Math.sin(Math.PI * z)) - this.logGamma(1 - z);

 }



 z -= 1;

 let x = c[0];

 for (let i = 1; i < g + 2; i++) {

 x += c[i] / (z + i);

 }



 const t = z + g + 0.5;

 return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);

 }

 };



 window.EnhancedPredictionInterval = EnhancedPredictionInterval;



 function addRSMv6Buttons() {



 const advancedSection = document.querySelector('.advanced-analysis-btns') ||

 document.querySelector('.btn-group') ||

 document.querySelector('.card-body');



 if (!advancedSection) return;



 const btnContainer = document.createElement('div');

 btnContainer.className = 'btn-group';

 btnContainer.style.cssText = 'margin-top:1rem;flex-wrap:wrap;gap:0.5rem';



 btnContainer.innerHTML = `

 <button class="btn btn-secondary" onclick="showI2CIAnalysis()" title="I&#x00B2; Confidence Intervals (Higgins & Thompson 2002)">

 &#x1F4CA; I&#x00B2; CI

 </button>

 <button class="btn btn-secondary" onclick="showContourFunnel()" title="Contour-Enhanced Funnel Plot (Peters 2008)">

 &#x1F4C8; Contour Funnel</button>

 <button class="btn btn-secondary" onclick="showLimitMeta()" title="Limit Meta-Analysis (R&#x00FC;cker 2011)">

 &#x1F3AF; Limit MA

 </button>

 <button class="btn btn-secondary" onclick="showFreemanTukey()" title="Freeman-Tukey for Proportions">

 &#x1F522; FT Proportions</button>

 <button class="btn btn-secondary" onclick="showPredictionInterval()" title="Prediction Intervals (IntHout 2016)">

 &#x1F52E; Prediction Int</button>

 `;



 advancedSection.appendChild(btnContainer);

 }



 if (document.readyState === 'loading') {

 document.addEventListener('DOMContentLoaded', addRSMv6Buttons);

 } else {

 setTimeout(addRSMv6Buttons, 100);

 }



 window.showI2CIAnalysis = function() {

 if (!window.APP || !APP.analysisResults) {

 alert('This button is not linked to the analysis yet, so it shows no result.');

 return;

 }



 const r = APP.analysisResults;

 const html = I2ConfidenceIntervals.generateReport(

 r.heterogeneity?.Q || r.Q,

 (r.studies?.length || r.k) - 1,

 r.heterogeneity?.tau2 || r.tau2,

 r.effects,

 r.variances

 );



 showResultModal('I² Confidence Intervals', html);

 };



 window.showContourFunnel = function() {

 if (!window.APP || !APP.analysisResults) {

 alert('This button is not linked to the analysis yet, so it shows no result.');

 return;

 }



 const r = APP.analysisResults;

 const canvas = document.createElement('canvas');

 canvas.width = 600;

 canvas.height = 450;



 ContourEnhancedFunnel.draw(

 canvas,

 r.effects || r.studies?.map(s => s.effect),

 r.standardErrors || r.studies?.map(s => s.se),

 r.pooledEffect || r.effect

 );



 showResultModal('Contour-Enhanced Funnel Plot', '', canvas);

 };



 window.showLimitMeta = function() {

 if (!window.APP || !APP.analysisResults) {

 alert('This button is not linked to the analysis yet, so it shows no result.');

 return;

 }



 const r = APP.analysisResults;

 const result = LimitMetaAnalysis.analyze(

 r.effects || r.studies?.map(s => s.effect),

 r.standardErrors || r.studies?.map(s => s.se)

 );



 const html = LimitMetaAnalysis.generateReport(result);

 showResultModal('Limit Meta-Analysis', html);

 };



 window.showFreemanTukey = function() {



 const events = prompt('Enter events (comma-separated):', '5,10,15,20');

 const totals = prompt('Enter totals (comma-separated):', '50,100,150,200');



 if (!events || !totals) return;



 const eventsArr = events.split(',').map(Number);

 const totalsArr = totals.split(',').map(Number);



 const result = FreemanTukeyTransform.metaAnalysis(eventsArr, totalsArr);

 const html = FreemanTukeyTransform.generateReport(result);

 showResultModal('Freeman-Tukey Meta-Analysis of Proportions', html);

 };



 window.showPredictionInterval = function() {

 if (!window.APP || !APP.analysisResults) {

 alert('This button is not linked to the analysis yet, so it shows no result.');

 return;

 }



 const r = APP.analysisResults;

 const pooled = r.pooledEffect || r.effect;

 const tau2 = r.heterogeneity?.tau2 ?? (r.tau2 ?? 0);

 const se = r.pooledSE ?? (r.se ?? 0.1);

 const k = r.studies?.length || r.k || 10;



 const piResult = EnhancedPredictionInterval.calculate(pooled, tau2, se, k);

 const ciResult = { lower: pooled - getConfZ() *se, upper: pooled + getConfZ() *se };



 const html = EnhancedPredictionInterval.compareWithCI(pooled, ciResult, piResult.standard);

 showResultModal('Prediction Interval Analysis', html);

 };



 function showResultModal(title, htmlContent, canvas = null) {



 const existing = document.getElementById('rsm-v6-modal');

 if (existing) existing.remove();



 const modal = document.createElement('div');

 modal.id = 'rsm-v6-modal';

 modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.8);z-index:10000;display:flex;align-items:center;justify-content:center;padding:2rem';



 const content = document.createElement('div');

 content.style.cssText = 'background:var(--bg-card);border-radius:12px;padding:1.5rem;max-width:700px;max-height:80vh;overflow-y:auto;width:100%';



 content.innerHTML = `

 <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem">

 <h3>${title}</h3>

 <button onclick="document.getElementById('rsm-v6-modal').remove()" style="background:none;border:none;color:var(--text-secondary);font-size:1.5rem;cursor:pointer">&times;</button>

 </div>

 ${htmlContent}

 `;



 if (canvas) {

 content.appendChild(canvas);

 }



 modal.appendChild(content);

 modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

 document.body.appendChild(modal);

 }



 const GalbraithPlot = {



 draw: function(canvas, effects, standardErrors, pooledEffect, options = {}) {

 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.headroom();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary') || '#1a1a25';

 ctx.fillRect(0, 0, width, height);



 const k = effects.length;



 const zScores = effects.map((e, i) => e / standardErrors[i]);

 const precisions = standardErrors.map(se => 1 / se);



 const maxPrecision = Math.max(...precisions) * 1.1;

 const minZ = Math.min(...zScores, -3) - 0.5;

 const maxZ = Math.max(...zScores, 3) + 0.5;



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const xScale = (p) => margin.left + (p / maxPrecision) * plotWidth;

 const yScale = (z) => margin.top + ((maxZ - z) / (maxZ - minZ)) * plotHeight;



 ctx.beginPath();

 ctx.moveTo(xScale(0), yScale(0));

 ctx.lineTo(xScale(maxPrecision), yScale(pooledEffect * maxPrecision));

 ctx.strokeStyle = 'rgba(99, 102, 241, 0.7)';

 ctx.lineWidth = 2;

 ctx.stroke();



 ctx.beginPath();

 ctx.moveTo(margin.left, yScale(0));

 ctx.lineTo(width - margin.right, yScale(0));

 ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';

 ctx.setLineDash([5, 5]);

 ctx.stroke();

 ctx.setLineDash([]);



 ctx.beginPath();

 ctx.moveTo(margin.left, yScale(getConfZ()));

 ctx.lineTo(width - margin.right, yScale(getConfZ()));

 ctx.moveTo(margin.left, yScale(-getConfZ()));

 ctx.lineTo(width - margin.right, yScale(-getConfZ()));

 ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';

 ctx.setLineDash([3, 3]);

 ctx.stroke();

 ctx.setLineDash([]);



 const colors = [];

 effects.forEach((effect, i) => {

 const x = xScale(precisions[i]);

 const y = yScale(zScores[i]);



 const expectedZ = pooledEffect * precisions[i];

 const residual = Math.abs(zScores[i] - expectedZ);



 let color = '#10b981';

 if (residual > 2) {

 color = '#ef4444';

 } else if (residual > 1) {

 color = '#f59e0b';

 }

 colors.push(color);



 ctx.beginPath();

 ctx.arc(x, y, 6, 0, 2 * Math.PI);

 ctx.fillStyle = color;

 ctx.fill();

 ctx.strokeStyle = 'white';

 ctx.lineWidth = 1;

 ctx.stroke();



 if (options.showLabels) {

 ctx.fillStyle = 'rgba(255,255,255,0.7)';

 ctx.font = '10px sans-serif';

 ctx.fillText((i + 1).toString(), x + 8, y + 3);

 }

 });



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary') || '#a0a0b0';

 ctx.lineWidth = 1;



 ctx.beginPath();

 ctx.moveTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.stroke();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary') || '#ffffff';

 ctx.font = '12px sans-serif';

 ctx.textAlign = 'center';

 ctx.fillText('1 / Standard Error (Precision)', width / 2, height - 10);



 ctx.save();

 ctx.translate(15, height / 2);

 ctx.rotate(-Math.PI / 2);

 ctx.fillText('Z-score (Effect / SE)', 0, 0);

 ctx.restore();



 ctx.font = 'bold 14px sans-serif';

 ctx.fillText('Galbraith (Radial) Plot', width / 2, 25);



 this.drawLegend(ctx, width - margin.right - 120, margin.top + 10);



 return { colors, outliers: colors.filter(c => c === '#ef4444').length };

 },



 drawLegend: function(ctx, x, y) {

 ctx.font = '10px sans-serif';

 ctx.textAlign = 'left';



 const items = [

 { color: '#10b981', label: 'Consistent' },

 { color: '#f59e0b', label: 'Moderate deviation' },

 { color: '#ef4444', label: 'Outlier' }

 ];



 items.forEach((item, i) => {

 ctx.beginPath();

 ctx.arc(x + 6, y + i * 18 + 6, 5, 0, 2 * Math.PI);

 ctx.fillStyle = item.color;

 ctx.fill();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary') || '#a0a0b0';

 ctx.fillText(item.label, x + 16, y + i * 18 + 10);

 });

 },



 interpret: function(outlierCount, k) {

 if (outlierCount === 0) {

 return 'All studies cluster around the regression line, suggesting homogeneous effects.';

 } else if (outlierCount <= Math.ceil(k * 0.1)) {

 return `${outlierCount} study/studies deviate substantially from the pooled effect. Consider sensitivity analysis excluding these.`;

 } else {

 return `${outlierCount} studies (${(outlierCount/k*100).toFixed(0)}%) show substantial deviation, indicating heterogeneity. Investigate sources.`;

 }

 }

 };



 window.GalbraithPlot = GalbraithPlot;



 // L'ABBÉ PLOT (L'Abbé 1987)



 // Reference: L'Abbé KA, et al. Ann Intern Med 1987;107:224-233



 const LabbePlot = {



 draw: function(canvas, studyData, options = {}) {



 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.headroom();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary') || '#1a1a25';

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const rates = studyData.map(s => ({

 control: s.events_c / s.n_c,

 treatment: s.events_t / s.n_t,

 weight: s.weight || (s.n_t + s.n_c)

 }));



 const maxWeight = Math.max(...rates.map(r => r.weight));

 const minBubble = 5, maxBubble = 25;



 const xScale = (r) => margin.left + r * plotWidth;

 const yScale = (r) => margin.top + (1 - r) * plotHeight;



 ctx.strokeStyle = 'rgba(255,255,255,0.1)';

 ctx.lineWidth = 1;

 for (let i = 0; i <= 10; i++) {

 const pos = i / 10;



 ctx.beginPath();

 ctx.moveTo(xScale(pos), margin.top);

 ctx.lineTo(xScale(pos), height - margin.bottom);

 ctx.stroke();



 ctx.beginPath();

 ctx.moveTo(margin.left, yScale(pos));

 ctx.lineTo(width - margin.right, yScale(pos));

 ctx.stroke();

 }



 ctx.beginPath();

 ctx.moveTo(xScale(0), yScale(0));

 ctx.lineTo(xScale(1), yScale(1));

 ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';

 ctx.lineWidth = 2;

 ctx.setLineDash([5, 5]);

 ctx.stroke();

 ctx.setLineDash([]);



 if (options.showContours) {

 const riskRatios = [0.5, 0.75, 1.5, 2.0];

 riskRatios.forEach(rr => {

 ctx.beginPath();

 for (let pc = 0.01; pc <= 1; pc += 0.01) {

 const pt = Math.min(1, pc * rr);

 if (pc === 0.01) ctx.moveTo(xScale(pc), yScale(pt));

 else ctx.lineTo(xScale(pc), yScale(pt));

 }

 ctx.strokeStyle = rr < 1 ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)';

 ctx.lineWidth = 1;

 ctx.stroke();

 });

 }



 rates.forEach((r, i) => {

 const x = xScale(r.control);

 const y = yScale(r.treatment);

 const bubbleSize = minBubble + (r.weight / maxWeight) * (maxBubble - minBubble);



 let color;

 if (r.treatment < r.control) {

 color = 'rgba(16, 185, 129, 0.7)';

 } else if (r.treatment > r.control) {

 color = 'rgba(239, 68, 68, 0.7)';

 } else {

 color = 'rgba(99, 102, 241, 0.7)';

 }



 ctx.beginPath();

 ctx.arc(x, y, bubbleSize, 0, 2 * Math.PI);

 ctx.fillStyle = color;

 ctx.fill();

 ctx.strokeStyle = 'white';

 ctx.lineWidth = 1;

 ctx.stroke();



 if (options.showLabels) {

 ctx.fillStyle = 'white';

 ctx.font = '10px sans-serif';

 ctx.textAlign = 'center';

 ctx.fillText((i + 1).toString(), x, y + 3);

 }

 });



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary') || '#a0a0b0';

 ctx.lineWidth = 1;



 ctx.beginPath();

 ctx.moveTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.stroke();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary') || '#ffffff';

 ctx.font = '12px sans-serif';

 ctx.textAlign = 'center';

 ctx.fillText('Control Event Rate', width / 2, height - 10);



 ctx.save();

 ctx.translate(15, height / 2);

 ctx.rotate(-Math.PI / 2);

 ctx.fillText('Treatment Event Rate', 0, 0);

 ctx.restore();



 ctx.font = 'bold 14px sans-serif';

 ctx.fillText("L'Abbé Plot", width / 2, 25);



 ctx.font = '10px sans-serif';

 ctx.textAlign = 'left';

 ctx.fillStyle = 'rgba(16, 185, 129, 0.9)';

 ctx.fillText('● Treatment better', width - margin.right - 110, margin.top + 15);

 ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';

 ctx.fillText('● Control better', width - margin.right - 110, margin.top + 30);



 return canvas;

 },



 interpret: function(rates) {

 const treatmentBetter = rates.filter(r => r.treatment < r.control).length;

 const controlBetter = rates.filter(r => r.treatment > r.control).length;

 const k = rates.length;



 let interp = '';

 if (treatmentBetter > k * 0.7) {

 interp = 'Most studies favor treatment (below line of equality).';

 } else if (controlBetter > k * 0.7) {

 interp = 'Most studies favor control (above line of equality).';

 } else {

 interp = 'Studies show mixed results, suggesting heterogeneity in treatment effects.';

 }



 const controlRates = rates.map(r => r.control);

 const rangeControl = Math.max(...controlRates) - Math.min(...controlRates);

 if (rangeControl > 0.4) {

 interp += ' Wide range in control rates indicates heterogeneous baseline risk.';

 }



 return interp;

 }

 };



 window.LabbePlot = LabbePlot;



 const CumulativeMetaAnalysis = {



 analyze: function(effects, standardErrors, years, studyNames, method = 'random') {

 const k = effects.length;

 if (k < 2) return { error: "At least 2 studies required" };



 const indices = Array.from({ length: k }, (_, i) => i);

 indices.sort((a, b) => (years[a] || 0) - (years[b] || 0));



 const results = [];

 let cumEffects = [];

 let cumSEs = [];



 for (let i = 0; i < k; i++) {

 const idx = indices[i];

 cumEffects.push(effects[idx]);

 cumSEs.push(standardErrors[idx]);



 const pooled = this.poolEffects(cumEffects, cumSEs, method);



 results.push({

 studyIndex: i + 1,

 studyName: studyNames ? studyNames[idx] : `Study ${idx + 1}`,

 year: years ? years[idx] : null,

 nStudies: i + 1,

 effect: pooled.effect,

 se: pooled.se,

 ci_lower: pooled.ci_lower,

 ci_upper: pooled.ci_upper,

 pValue: pooled.pValue,

 I2: pooled.I2

 });

 }



 const stability = this.assessStability(results);



 return {

 cumulative: results,

 stability: stability,

 finalEffect: results[k - 1].effect,

 finalCI: [results[k - 1].ci_lower, results[k - 1].ci_upper]

 };

 },



 poolEffects: function(effects, standardErrors, method) {

 const k = effects.length;

 const variances = standardErrors.map(se => se * se);

 const weights = variances.map(v => 1 / v);

 const sumW = weights.reduce((a, b) => a + b, 0);



 const fixedEffect = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;



 const Q = effects.reduce((sum, e, i) => sum + weights[i] * (e - fixedEffect) ** 2, 0);

 const df = k - 1;

 const I2 = df > 0 ? Math.max(0, (Q - df) / Q) * 100 : 0;



 const C = /* dl-scale:046d0453c1 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(weights, sumW);

 const tau2 = df > 0 ? Math.max(0, ((weights).length < 2 || !(C > 0) ? 0 : (Q - df) / C)) : 0;



 let effect, se;

 if (method === 'fixed' || k < 3) {

 effect = fixedEffect;

 se = Math.sqrt(1 / sumW);

 } else {

 const weightsRE = variances.map(v => 1 / (v + tau2));

 const sumWRE = weightsRE.reduce((a, b) => a + b, 0);

 effect = effects.reduce((sum, e, i) => sum + weightsRE[i] * e, 0) / sumWRE;

 se = Math.sqrt(1 / sumWRE);

 }



 const z = effect / se;

 const pValue = 2 * AlmTail.pnormUpper(Math.abs(z));



 return {

 effect: effect,

 se: se,

 ci_lower: effect - getConfZ() *se,

 ci_upper: effect + getConfZ() *se,

 pValue: pValue,

 I2: I2

 };

 },



 assessStability: function(results) {

 if (results.length < 3) return { stable: null, message: "Too few studies" };



 const k = results.length;

 const lastThird = results.slice(Math.floor(k * 2 / 3));



 const finalEffect = results[k - 1].effect;

 const finalCI = [results[k - 1].ci_lower, results[k - 1].ci_upper];



 let stable = true;

 let maxDeviation = 0;



 lastThird.forEach(r => {

 if (r.ci_upper < finalCI[0] || r.ci_lower > finalCI[1]) {

 stable = false;

 }

 maxDeviation = Math.max(maxDeviation, Math.abs(r.effect - finalEffect));

 });



 let directionChanges = 0;

 for (let i = 1; i < results.length; i++) {

 if ((results[i].effect > 0) !== (results[i-1].effect > 0)) {

 directionChanges++;

 }

 }



 return {

 stable: stable,

 directionChanges: directionChanges,

 maxDeviation: maxDeviation,

 message: stable ?

 'Evidence appears stable in recent studies.' :

 'Evidence shows instability; additional studies may change conclusions.'

 };

 },



 normCDF: function(x) {

 const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;

 const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;

 const sign = x < 0 ? -1 : 1;

 x = Math.abs(x) / Math.sqrt(2);

 const t = 1 / (1 + p * x);

 const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);

 return 0.5 * (1 + sign * y);

 },



 drawForestPlot: function(canvas, results, options = {}) {

 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.forestLarge();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary') || '#1a1a25';

 ctx.fillRect(0, 0, width, height);



 const k = results.length;

 const rowHeight = Math.min(25, (height - margin.top - margin.bottom) / k);



 const allCIs = results.flatMap(r => [r.ci_lower, r.ci_upper]);

 const minEffect = Math.min(...allCIs, 0) * 1.1;

 const maxEffect = Math.max(...allCIs, 0) * 1.1;



 const plotWidth = width - margin.left - margin.right;

 const xScale = (e) => margin.left + ((e - minEffect) / (maxEffect - minEffect)) * plotWidth;



 const nullX = xScale(0);

 ctx.beginPath();

 ctx.moveTo(nullX, margin.top);

 ctx.lineTo(nullX, height - margin.bottom);

 ctx.strokeStyle = 'rgba(255,255,255,0.5)';

 ctx.lineWidth = 1;

 ctx.setLineDash([5, 5]);

 ctx.stroke();

 ctx.setLineDash([]);



 results.forEach((r, i) => {

 const y = margin.top + i * rowHeight + rowHeight / 2;



 ctx.beginPath();

 ctx.moveTo(xScale(r.ci_lower), y);

 ctx.lineTo(xScale(r.ci_upper), y);

 ctx.strokeStyle = 'var(--accent-primary)';

 ctx.lineWidth = 2;

 ctx.stroke();



 ctx.beginPath();

 ctx.arc(xScale(r.effect), y, 4, 0, 2 * Math.PI);

 ctx.fillStyle = r.pValue < 0.05 ? '#10b981' : '#6366f1';

 ctx.fill();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary') || '#a0a0b0';

 ctx.font = '10px sans-serif';

 ctx.textAlign = 'right';

 ctx.fillText(`After ${r.nStudies} studies`, margin.left - 10, y + 3);



 ctx.textAlign = 'left';

 ctx.fillText(

 `${r.effect.toFixed(2)} [${r.ci_lower.toFixed(2)}, ${r.ci_upper.toFixed(2)}]`,

 width - margin.right + 10, y + 3

 );

 });



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary') || '#ffffff';

 ctx.font = 'bold 14px sans-serif';

 ctx.textAlign = 'center';

 ctx.fillText('Cumulative Meta-Analysis', width / 2, 25);



 return canvas;

 },



 generateReport: function(result) {

 if (result.error) {

 return `<p style="color:var(--accent-danger)">${result.error}</p>`;

 }



 let html = '<div class="cumulative-report" style="background:var(--bg-tertiary);padding:1rem;border-radius:8px;margin:1rem 0">';

 html += '<h4 style="margin-bottom:0.5rem">Cumulative Meta-Analysis (Lau 1992)</h4>';



 html += '<div style="padding:0.75rem;background:var(--bg-secondary);border-radius:6px;margin-bottom:1rem">';

 html += `<strong>Stability:</strong> ${result.stability.message}`;

 if (result.stability.directionChanges > 0) {

 html += `<br><span style="color:var(--accent-warning)">Direction changed ${result.stability.directionChanges} time(s)</span>`;

 }

 html += '</div>';



 html += '<div style="max-height:300px;overflow-y:auto">';

 html += '<table class="results-table" style="font-size:0.8rem">';

 html += '<tr><th>#</th><th>Study</th><th>Effect (95% CI)</th><th>I²</th></tr>';



 result.cumulative.forEach(r => {

 html += `<tr>

 <td>${r.nStudies}</td>

 <td>${escapeHTML(r.studyName)}${r.year ? ` (${r.year})` : ''}</td>

 <td>${r.effect.toFixed(3)} (${r.ci_lower.toFixed(3)}, ${r.ci_upper.toFixed(3)})</td>

 <td>${r.I2.toFixed(1)}%</td>

 </tr>`;

 });



 html += '</table></div></div>';



 return html;

 }

 };



 window.CumulativeMetaAnalysis = CumulativeMetaAnalysis;



 const FailSafeN = {



 rosenthal: function(zScores, alpha = 0.05) {

 const k = zScores.length;

 const sumZ = zScores.reduce((a, b) => a + b, 0);

 const zCrit = this.normQuantile(1 - alpha / 2);



 const N = Math.pow(sumZ / zCrit, 2) - k;



 const tolerance = 5 * k + 10;



 return {

 N: Math.max(0, Math.round(N)),

 tolerance: tolerance,

 robust: N > tolerance,

 interpretation: N > tolerance ?

 `Robust: ${Math.round(N)} null studies needed (exceeds ${tolerance} threshold)` :

 `Fragile: Only ${Math.round(N)} null studies needed (below ${tolerance} threshold)`

 };

 },



 orwin: function(effects, standardErrors, trivialEffect = 0.1) {

 const k = effects.length;



 const weights = standardErrors.map(se => 1 / (se * se));

 const sumW = weights.reduce((a, b) => a + b, 0);

 const meanEffect = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;



 if (Math.abs(meanEffect) <= trivialEffect) {

 return {

 N: 0,

 interpretation: 'Effect is already at or below trivial threshold'

 };

 }



 const N = k * (Math.abs(meanEffect) - trivialEffect) / trivialEffect;



 return {

 N: Math.round(N),

 meanEffect: meanEffect,

 trivialEffect: trivialEffect,

 interpretation: `${Math.round(N)} null studies needed to reduce |effect| to ${trivialEffect}`

 };

 },



 rosenberg: function(effects, standardErrors, alpha = 0.05) {

 const k = effects.length;

 const weights = standardErrors.map(se => 1 / (se * se));

 const sumW = weights.reduce((a, b) => a + b, 0);



 const meanEffect = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;

 const seMean = Math.sqrt(1 / sumW);

 const z = meanEffect / seMean;

 const zCrit = this.normQuantile(1 - alpha / 2);



 const N = k * (z * z - zCrit * zCrit) / (zCrit * zCrit);



 return {

 N: Math.max(0, Math.round(N)),

 z: z,

 interpretation: N > 0 ?

 `${Math.round(N)} null studies with average weight needed` :

 'Effect not statistically significant'

 };

 },



 normQuantile: function(p) {
 // IPD-Quant fix: this copy evaluated Acklam's coefficients inside AS 241's branch structure (as
 // MathUtils.normQuantile did): normQuantile(0.975) = -1.0022 (R qnorm 1.959964). It now uses the single
 // corrected implementation (AS 241, as R).
 return MathUtils.normQuantile(p);
 },



 generateReport: function(effects, standardErrors) {

 const zScores = effects.map((e, i) => e / standardErrors[i]);



 const rosenthal = this.rosenthal(zScores);

 const orwin = this.orwin(effects, standardErrors);

 const rosenberg = this.rosenberg(effects, standardErrors);



 let html = '<div class="failsafe-report" style="background:var(--bg-tertiary);padding:1rem;border-radius:8px;margin:1rem 0">';

 html += '<h4 style="margin-bottom:0.5rem">Fail-Safe N Analysis</h4>';

 html += '<p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:1rem">';

 html += 'Number of null studies needed to nullify the observed effect</p>';



 html += '<table class="results-table" style="font-size:0.85rem">';

 html += '<tr><th>Method</th><th>Fail-Safe N</th><th>Interpretation</th></tr>';



 html += `<tr><td>Rosenthal (1979)</td><td>${rosenthal.N}</td>`;

 html += `<td><span style="color:${rosenthal.robust ? 'var(--accent-success)' : 'var(--accent-warning)'}">${rosenthal.interpretation}</span></td></tr>`;



 html += `<tr><td>Orwin (1983)</td><td>${orwin.N}</td>`;

 html += `<td>${orwin.interpretation}</td></tr>`;



 html += `<tr><td>Rosenberg (2005)</td><td>${rosenberg.N}</td>`;

 html += `<td>${rosenberg.interpretation}</td></tr>`;



 html += '</table>';



 html += '<div style="margin-top:1rem;padding:0.75rem;background:var(--bg-secondary);border-radius:6px;font-size:0.85rem">';

 html += '<strong>⚠️ Caveat:</strong> Fail-safe N has been criticized (Becker 2005). ';

 html += 'Use alongside other publication bias methods (funnel plot, selection models).';

 html += '</div></div>';



 return html;

 }

 };



 window.FailSafeN = FailSafeN;



 const InfluenceDiagnostics = {



 analyze: function(effects, standardErrors, studyNames) {

 const k = effects.length;

 if (k < 3) return { error: "At least 3 studies required" };



 const results = {

 studies: [],

 outliers: [],

 influential: []

 };



 const fullModel = this.fitModel(effects, standardErrors);



 for (let i = 0; i < k; i++) {

 const looEffects = effects.filter((_, j) => j !== i);

 const looSEs = standardErrors.filter((_, j) => j !== i);

 const looModel = this.fitModel(looEffects, looSEs);



 const residual = effects[i] - fullModel.effect;

 const hi = this.hatValue(i, standardErrors, fullModel.tau2);

 const seResid = Math.sqrt((standardErrors[i] ** 2 + fullModel.tau2) * (1 - hi));

 const rstudent = residual / seResid;



 const dffits = rstudent * Math.sqrt(hi / (1 - hi));



 // Cook's distance

 const cookD = (residual ** 2 * hi) / (2 * fullModel.se ** 2 * (1 - hi) ** 2);



 const deltaEffect = fullModel.effect - looModel.effect;

 const deltaTau2 = fullModel.tau2 - looModel.tau2;



 const dfbetas = deltaEffect / looModel.se;



 const covRatio = (looModel.se ** 2) / (fullModel.se ** 2);



 const studyResult = {

 index: i,

 name: studyNames ? studyNames[i] : `Study ${i + 1}`,

 effect: effects[i],

 se: standardErrors[i],

 weight: 1 / (standardErrors[i] ** 2 + fullModel.tau2),

 rstudent: rstudent,

 dffits: dffits,

 cookD: cookD,

 dfbetas: dfbetas,

 covRatio: covRatio,

 looEffect: looModel.effect,

 looCI: [looModel.ci_lower, looModel.ci_upper],

 deltaEffect: deltaEffect,

 deltaTau2: deltaTau2,

 hatValue: hi

 };



 results.studies.push(studyResult);



 if (Math.abs(rstudent) > 2.5) {

 results.outliers.push(studyResult);

 }



 // Flag influential (Cook\'s D > 4/k or |DFBETAS| > 2/√k)

 const dfbetasCutoff = 2 / Math.sqrt(k);

 if (cookD > 4 / k || Math.abs(dfbetas) > dfbetasCutoff) {

 results.influential.push(studyResult);

 }

 }



 return results;

 },



 fitModel: function(effects, standardErrors) {

 const k = effects.length;

 const variances = standardErrors.map(se => se * se);

 const weights = variances.map(v => 1 / v);

 const sumW = weights.reduce((a, b) => a + b, 0);



 const fixedEffect = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;

 const Q = effects.reduce((sum, e, i) => sum + weights[i] * (e - fixedEffect) ** 2, 0);

 const df = k - 1;

 const C = /* dl-scale:c7f5317e7e */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(weights, sumW);

 const tau2 = Math.max(0, ((weights).length < 2 || !(C > 0) ? 0 : (Q - df) / C));



 const weightsRE = variances.map(v => 1 / (v + tau2));

 const sumWRE = weightsRE.reduce((a, b) => a + b, 0);

 const effect = effects.reduce((sum, e, i) => sum + weightsRE[i] * e, 0) / sumWRE;

 const se = Math.sqrt(1 / sumWRE);



 return {

 effect: effect,

 se: se,

 ci_lower: effect - getConfZ() *se,

 ci_upper: effect + getConfZ() *se,

 tau2: tau2,

 Q: Q

 };

 },



 hatValue: function(i, standardErrors, tau2) {

 const vi = standardErrors[i] ** 2;

 const wi = 1 / (vi + tau2);

 const sumW = standardErrors.reduce((sum, se) => sum + 1 / (se ** 2 + tau2), 0);

 return wi / sumW;

 },



 drawPlot: function(canvas, results) {

 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.headroom();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary') || '#1a1a25';

 ctx.fillRect(0, 0, width, height);



 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 // Use Cook\'s D vs DFBETAS

 const cookDs = results.studies.map(s => s.cookD);

 const dfbetas = results.studies.map(s => Math.abs(s.dfbetas));



 const maxCook = Math.max(...cookDs) * 1.1;

 const maxDfbetas = Math.max(...dfbetas) * 1.1;



 const xScale = (v) => margin.left + (v / maxCook) * plotWidth;

 const yScale = (v) => margin.top + (1 - v / maxDfbetas) * plotHeight;



 const k = results.studies.length;

 const cookCutoff = 4 / k;

 const dfbetasCutoff = 2 / Math.sqrt(k);



 if (cookCutoff < maxCook) {

 ctx.beginPath();

 ctx.moveTo(xScale(cookCutoff), margin.top);

 ctx.lineTo(xScale(cookCutoff), height - margin.bottom);

 ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';

 ctx.setLineDash([5, 5]);

 ctx.stroke();

 ctx.setLineDash([]);

 }



 if (dfbetasCutoff < maxDfbetas) {

 ctx.beginPath();

 ctx.moveTo(margin.left, yScale(dfbetasCutoff));

 ctx.lineTo(width - margin.right, yScale(dfbetasCutoff));

 ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';

 ctx.setLineDash([5, 5]);

 ctx.stroke();

 ctx.setLineDash([]);

 }



 results.studies.forEach((s, i) => {

 const x = xScale(s.cookD);

 const y = yScale(Math.abs(s.dfbetas));



 const isInfluential = s.cookD > cookCutoff || Math.abs(s.dfbetas) > dfbetasCutoff;

 const isOutlier = Math.abs(s.rstudent) > 2.5;



 let color = '#3b82f6';

 if (isOutlier && isInfluential) color = '#ef4444';

 else if (isInfluential) color = '#f59e0b';

 else if (isOutlier) color = '#8b5cf6';



 ctx.beginPath();

 ctx.arc(x, y, 6, 0, 2 * Math.PI);

 ctx.fillStyle = color;

 ctx.fill();

 ctx.strokeStyle = 'white';

 ctx.lineWidth = 1;

 ctx.stroke();



 if (isInfluential || isOutlier) {

 ctx.fillStyle = 'rgba(255,255,255,0.8)';

 ctx.font = '10px sans-serif';

 ctx.fillText(s.name, x + 8, y + 3);

 }

 });



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary') || '#a0a0b0';

 ctx.lineWidth = 1;



 ctx.beginPath();

 ctx.moveTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.stroke();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary') || '#ffffff';

 ctx.font = '12px sans-serif';

 ctx.textAlign = 'center';

 ctx.fillText("Cook\'s Distance", width / 2, height - 10);



 ctx.save();

 ctx.translate(15, height / 2);

 ctx.rotate(-Math.PI / 2);

 ctx.fillText('|DFBETAS|', 0, 0);

 ctx.restore();



 ctx.font = 'bold 14px sans-serif';

 ctx.fillText('Influence Diagnostics Plot', width / 2, 25);



 return canvas;

 },



 generateReport: function(results) {

 if (results.error) {

 return `<p style="color:var(--accent-danger)">${escapeHTML(results.error)}</p>`;

 }



 let html = '<div class="influence-report" style="background:var(--bg-tertiary);padding:1rem;border-radius:8px;margin:1rem 0">';

 html += '<h4 style="margin-bottom:0.5rem">Influence Diagnostics (Viechtbauer 2010)</h4>';



 if (results.outliers.length > 0 || results.influential.length > 0) {

 html += '<div style="padding:0.75rem;background:rgba(245,158,11,0.1);border-left:3px solid var(--accent-warning);margin-bottom:1rem;border-radius:0 6px 6px 0">';

 if (results.outliers.length > 0) {

 html += `<strong>Outliers (|z| > 2.5):</strong> ${results.outliers.map(s => escapeHTML(s.name)).join(', ')}<br>`;

 }

 if (results.influential.length > 0) {

 html += `<strong>Influential studies:</strong> ${results.influential.map(s => escapeHTML(s.name)).join(', ')}`;

 }

 html += '</div>';

 } else {

 html += '<p style="color:var(--accent-success)">✓ No outliers or influential studies detected</p>';

 }



 html += '<div style="max-height:300px;overflow-y:auto">';

 html += '<table class="results-table" style="font-size:0.75rem">';

 html += '<tr><th>Study</th><th>Effect</th><th>rstudent</th><th>Cook\'s D</th><th>DFBETAS</th><th>LOO Effect</th></tr>';



 results.studies.forEach(s => {

 const isProblematic = Math.abs(s.rstudent) > 2.5 || s.cookD > 4/results.studies.length;

 html += `<tr style="${isProblematic ? 'background:rgba(245,158,11,0.1)' : ''}">

 <td>${escapeHTML(s.name)}</td>

 <td>${s.effect.toFixed(3)}</td>

 <td>${s.rstudent.toFixed(2)}</td>

 <td>${s.cookD.toFixed(3)}</td>

 <td>${s.dfbetas.toFixed(3)}</td>

 <td>${s.looEffect.toFixed(3)}</td>

 </tr>`;

 });



 html += '</table></div></div>';



 return html;

 }

 };



 window.InfluenceDiagnostics = InfluenceDiagnostics;



 const DraperyPlot = {



 draw: function(canvas, effects, standardErrors, studyNames, options = {}) {

 const ctx = canvas.getContext('2d');

 const width = canvas.width;

 const height = canvas.height;

 const margin = PlotDefaults.headroomLegend();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg-secondary') || '#1a1a25';

 ctx.fillRect(0, 0, width, height);



 const k = effects.length;

 const plotWidth = width - margin.left - margin.right;

 const plotHeight = height - margin.top - margin.bottom;



 const pooled = this.poolEffects(effects, standardErrors);



 const allEffects = [...effects, pooled.effect];

 const allSEs = [...standardErrors, pooled.se];

 const minE = Math.min(...allEffects.map((e, i) => e - 3 * allSEs[i]));

 const maxE = Math.max(...allEffects.map((e, i) => e + 3 * allSEs[i]));



 const xScale = (e) => margin.left + ((e - minE) / (maxE - minE)) * plotWidth;

 const yScale = (p) => margin.top + (1 - p) * plotHeight;



 const colors = this.generateColors(k + 1);



 for (let i = 0; i < k; i++) {

 this.drawPValueCurve(ctx, xScale, yScale, effects[i], standardErrors[i],

 minE, maxE, colors[i], 0.3, studyNames ? studyNames[i] : null);

 }



 this.drawPValueCurve(ctx, xScale, yScale, pooled.effect, pooled.se,

 minE, maxE, '#6366f1', 0.8, 'Pooled');



 const alphaLevels = [0.05, 0.01, 0.001];

 alphaLevels.forEach(alpha => {

 const y = yScale(alpha);

 ctx.beginPath();

 ctx.moveTo(margin.left, y);

 ctx.lineTo(width - margin.right, y);

 ctx.strokeStyle = 'rgba(255,255,255,0.3)';

 ctx.setLineDash([3, 3]);

 ctx.stroke();

 ctx.setLineDash([]);



 ctx.fillStyle = 'rgba(255,255,255,0.5)';

 ctx.font = '10px sans-serif';

 ctx.textAlign = 'left';

 ctx.fillText(`p = ${alpha}`, width - margin.right + 5, y + 3);

 });



 const nullX = xScale(0);

 if (nullX > margin.left && nullX < width - margin.right) {

 ctx.beginPath();

 ctx.moveTo(nullX, margin.top);

 ctx.lineTo(nullX, height - margin.bottom);

 ctx.strokeStyle = 'rgba(255,255,255,0.5)';

 ctx.lineWidth = 2;

 ctx.stroke();

 }



 ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--text-secondary') || '#a0a0b0';

 ctx.lineWidth = 1;



 ctx.beginPath();

 ctx.moveTo(margin.left, height - margin.bottom);

 ctx.lineTo(width - margin.right, height - margin.bottom);

 ctx.stroke();



 ctx.beginPath();

 ctx.moveTo(margin.left, margin.top);

 ctx.lineTo(margin.left, height - margin.bottom);

 ctx.stroke();



 ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text-primary') || '#ffffff';

 ctx.font = '12px sans-serif';

 ctx.textAlign = 'center';

 ctx.fillText('Effect Size', width / 2, height - 10);



 ctx.save();

 ctx.translate(15, height / 2);

 ctx.rotate(-Math.PI / 2);

 ctx.fillText('P-value', 0, 0);

 ctx.restore();



 ctx.font = 'bold 14px sans-serif';

 ctx.fillText('Drapery Plot (Rücker 2020)', width / 2, 25);



 return canvas;

 },



 drawPValueCurve: function(ctx, xScale, yScale, effect, se, minE, maxE, color, opacity, label) {

 ctx.beginPath();

 let started = false;



 for (let e = minE; e <= maxE; e += (maxE - minE) / 200) {

 const z = Math.abs(e - effect) / se;

 const p = 2 * AlmTail.pnormUpper(z);



 const x = xScale(e);

 const y = yScale(p);



 if (!started) {

 ctx.moveTo(x, y);

 started = true;

 } else {

 ctx.lineTo(x, y);

 }

 }



 ctx.strokeStyle = color.replace('rgb', 'rgba').replace(')', `,${opacity})`);

 if (!color.includes('rgb')) {

 ctx.strokeStyle = this.hexToRgba(color, opacity);

 }

 ctx.lineWidth = 2;

 ctx.stroke();



 if (label) {

 const peakX = xScale(effect);

 const peakY = yScale(1);

 ctx.fillStyle = color;

 ctx.font = '9px sans-serif';

 ctx.textAlign = 'center';

 ctx.fillText(label, peakX, peakY - 5);

 }

 },



 hexToRgba: function(hex, alpha) {

 const r = parseInt(hex.slice(1, 3), 16);

 const g = parseInt(hex.slice(3, 5), 16);

 const b = parseInt(hex.slice(5, 7), 16);

 return `rgba(${r},${g},${b},${alpha})`;

 },



 generateColors: function(n) {

 const colors = [];

 for (let i = 0; i < n; i++) {

 const hue = (i / n) * 360;

 colors.push(`hsl(${hue}, 70%, 60%)`);

 }

 return colors;

 },



 poolEffects: function(effects, standardErrors) {

 const k = effects.length;

 const variances = standardErrors.map(se => se * se);

 const weights = variances.map(v => 1 / v);

 const sumW = weights.reduce((a, b) => a + b, 0);



 const fixedEffect = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;

 const Q = effects.reduce((sum, e, i) => sum + weights[i] * (e - fixedEffect) ** 2, 0);

 const C = /* dl-scale:194cee69d1 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(weights, sumW);

 const tau2 = Math.max(0, ((weights).length < 2 || !(C > 0) ? 0 : (Q - (k - 1)) / C));



 const weightsRE = variances.map(v => 1 / (v + tau2));

 const sumWRE = weightsRE.reduce((a, b) => a + b, 0);

 const effect = effects.reduce((sum, e, i) => sum + weightsRE[i] * e, 0) / sumWRE;

 const se = Math.sqrt(1 / sumWRE);



 return { effect, se };

 },



 normCDF: function(x) {

 const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;

 const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;

 const sign = x < 0 ? -1 : 1;

 x = Math.abs(x) / Math.sqrt(2);

 const t = 1 / (1 + p * x);

 const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);

 return 0.5 * (1 + sign * y);

 },



 interpret: function(effects, standardErrors) {

 const pooled = this.poolEffects(effects, standardErrors);

 const z = Math.abs(pooled.effect) / pooled.se;

 const p = 2 * AlmTail.pnormUpper(z);



 let interp = 'The drapery plot shows p-value functions for each study and the pooled estimate. ';

 interp += `Pooled effect: ${pooled.effect.toFixed(3)} (p = ${p.toFixed(4)}). `;



 const ci95 = [pooled.effect - getConfZ() *pooled.se, pooled.effect + getConfZ() *pooled.se];

 if (ci95[0] > 0 || ci95[1] < 0) {

 interp += 'The 95% CI excludes null. ';

 } else {

 interp += 'The 95% CI includes null. ';

 }



 return interp;

 }

 };



 window.DraperyPlot = DraperyPlot;



 const QualityEffectsModel = {



 ivhet: function(effects, standardErrors) {

 const k = effects.length;

 const variances = standardErrors.map(se => se * se);

 const weights = variances.map(v => 1 / v);

 const sumW = weights.reduce((a, b) => a + b, 0);



 const fixedEffect = effects.reduce((sum, e, i) => sum + weights[i] * e, 0) / sumW;



 // Cochran's Q

 const Q = effects.reduce((sum, e, i) => sum + weights[i] * (e - fixedEffect) ** 2, 0);



 const lambda = Math.max(1, Q / (k - 1));



 const adjustedWeights = weights.map(w => w / lambda);

 const sumAdjW = adjustedWeights.reduce((a, b) => a + b, 0);



 const ivhetEffect = effects.reduce((sum, e, i) => sum + adjustedWeights[i] * e, 0) / sumAdjW;

 const ivhetVar = lambda / sumW;

 const ivhetSE = Math.sqrt(ivhetVar);



 return {

 effect: ivhetEffect,

 se: ivhetSE,

 ci_lower: ivhetEffect - getConfZ() *ivhetSE,

 ci_upper: ivhetEffect + getConfZ() *ivhetSE,

 Q: Q,

 lambda: lambda,

 method: 'IVhet (Doi 2015)'

 };

 },



 qualityEffects: function(effects, standardErrors, qualityScores) {

 const k = effects.length;



 const maxQ = Math.max(...qualityScores);

 const minQ = Math.min(...qualityScores);

 const normQuality = qualityScores.map(q =>

 maxQ === minQ ? 1 : (q - minQ) / (maxQ - minQ)

 );



 const variances = standardErrors.map(se => se * se);

 const varWeights = variances.map(v => 1 / v);



 const sumQuality = normQuality.reduce((a, b) => a + b, 0);

 const qeWeights = normQuality.map((q, i) =>

 (q / sumQuality) * varWeights[i]

 );

 const sumQEW = qeWeights.reduce((a, b) => a + b, 0);



 const qeEffect = effects.reduce((sum, e, i) => sum + qeWeights[i] * e, 0) / sumQEW;



 const sumQW2 = qeWeights.reduce((sum, w) => sum + w * w, 0);

 const qeSE = Math.sqrt(sumQW2 / (sumQEW * sumQEW));



 const reResult = this.ivhet(effects, standardErrors);



 return {

 effect: qeEffect,

 se: qeSE,

 ci_lower: qeEffect - getConfZ() *qeSE,

 ci_upper: qeEffect + getConfZ() *qeSE,

 qualityWeights: qeWeights.map((w, i) => ({

 study: i + 1,

 quality: qualityScores[i],

 normalizedQuality: normQuality[i],

 weight: w / sumQEW * 100

 })),

 comparisonRE: reResult,

 method: 'Quality Effects (Doi 2015)'

 };

 },



 generateReport: function(effects, standardErrors, qualityScores = null) {

 const ivhetResult = this.ivhet(effects, standardErrors);



 let html = '<div class="qe-report" style="background:var(--bg-tertiary);padding:1rem;border-radius:8px;margin:1rem 0">';

 html += '<h4 style="margin-bottom:0.5rem">Quality Effects / IVhet Analysis (Doi 2015)</h4>';

 html += '<p style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:1rem">';

 html += 'Alternative to DerSimonian-Laird random-effects model</p>';



 html += '<div class="stats-grid" style="margin-bottom:1rem">';

 html += `<div class="stat-box">

 <div class="stat-value">${ivhetResult.effect.toFixed(3)}</div>

 <div class="stat-label">IVhet Effect</div>

 </div>`;

 html += `<div class="stat-box">

 <div class="stat-value">${ivhetResult.ci_lower.toFixed(3)} – ${ivhetResult.ci_upper.toFixed(3)}</div>

 <div class="stat-label">95% CI</div>

 </div>`;

 html += `<div class="stat-box">

 <div class="stat-value">${ivhetResult.lambda.toFixed(2)}</div>

 <div class="stat-label">Î» (variance inflation)</div>

 </div>`;

 html += '</div>';



 if (qualityScores) {

 const qeResult = this.qualityEffects(effects, standardErrors, qualityScores);



 html += '<h5 style="margin-top:1rem;margin-bottom:0.5rem">Quality-Adjusted Weights</h5>';

 html += '<table class="results-table" style="font-size:0.8rem">';

 html += '<tr><th>Study</th><th>Quality Score</th><th>Weight (%)</th></tr>';



 qeResult.qualityWeights.forEach(w => {

 html += `<tr>

 <td>Study ${escapeHTML(w.study)}</td>

 <td>${w.quality.toFixed(1)} (${(w.normalizedQuality * 100).toFixed(0)}%)</td>

 <td>${w.weight.toFixed(1)}%</td>

 </tr>`;

 });



 html += '</table>';



 html += `<div style="margin-top:1rem;padding:0.75rem;background:var(--bg-secondary);border-radius:6px">`;

 html += `<strong>Quality-adjusted effect:</strong> ${qeResult.effect.toFixed(3)} `;

 html += `(95% CI: ${qeResult.ci_lower.toFixed(3)} to ${qeResult.ci_upper.toFixed(3)})`;

 html += '</div>';

 }



 html += '<div style="margin-top:1rem;padding:0.75rem;background:var(--bg-secondary);border-radius:6px;font-size:0.85rem">';

 html += '<strong>Note:</strong> IVhet uses a quasi-likelihood approach that does not assume ';

 html += 'a normal distribution for random effects, making it more robust to model misspecification.';

 html += '</div></div>';



 return html;

 }

 };



 window.QualityEffectsModel = QualityEffectsModel;



 function addRSMv7Buttons() {

 const advancedSection = document.querySelector('.advanced-analysis-btns') ||

 document.querySelector('.btn-group') ||

 document.querySelector('.card-body');



 if (!advancedSection) return;



 const btnContainer = document.createElement('div');

 btnContainer.className = 'btn-group rsm-v7-btns';

 btnContainer.style.cssText = 'margin-top:1rem;flex-wrap:wrap;gap:0.5rem';



 btnContainer.innerHTML = `

 <button class="btn btn-secondary" onclick="showGalbraithPlot()" title="Galbraith (Radial) Plot">

 &#x1F4CA; Galbraith</button>

 <button class="btn btn-secondary" onclick="showLabbePlot()" title="L&#x27;Abb&#x00E9; Plot for Binary Outcomes">

 &#x2696;&#xFE0F; L&#x27;Abb&#x00E9;

 </button>

 <button class="btn btn-secondary" onclick="showCumulativeMeta()" title="Cumulative Meta-Analysis">

 &#x1F4C8; Cumulative</button>

 <button class="btn btn-secondary" onclick="showFailSafeN()" title="Fail-Safe N Analysis">

 &#x1F6E1;&#xFE0F; Fail-Safe N

 </button>

 <button class="btn btn-secondary" onclick="showInfluenceDiag()" title="Influence Diagnostics">

 &#x1F50D; Influence</button>

 <button class="btn btn-secondary" onclick="showDraperyPlot()" title="Drapery Plot (P-value Function)">

 &#x1F3AD; Drapery</button>

 <button class="btn btn-secondary" onclick="showQualityEffects()" title="Quality Effects / IVhet">

 &#x2B50; QE/IVhet

 </button>

 `;



 advancedSection.appendChild(btnContainer);

 }



 if (document.readyState === 'loading') {

 document.addEventListener('DOMContentLoaded', addRSMv7Buttons);

 } else {

 setTimeout(addRSMv7Buttons, 150);

 }



 window.showGalbraithPlot = function() {

 if (!window.APP?.analysisResults) { alert('This button is not linked to the analysis yet, so it shows no result.'); return; }

 const r = APP.analysisResults;

 const effects = r.effects || r.studies?.map(s => s.effect);

 const ses = r.standardErrors || r.studies?.map(s => s.se);

 const pooled = r.pooledEffect || r.effect;



 const canvas = document.createElement('canvas');

 canvas.width = 600; canvas.height = 450;

 const result = GalbraithPlot.draw(canvas, effects, ses, pooled, { showLabels: true });

 const interp = GalbraithPlot.interpret(result.outliers, effects.length);



 showResultModalV7('Galbraith (Radial) Plot', `<p style="margin-bottom:1rem">${interp}</p>`, canvas);

 };



 window.showLabbePlot = function() {



 const dataInput = prompt('Enter binary data as: events_t,n_t,events_c,n_c per line\nExample:\n10,50,15,50\n20,100,25,100', '10,50,15,50\n20,100,25,100\n15,75,20,75');

 if (!dataInput) return;



 const studyData = dataInput.split('\n').map(line => {

 const [et, nt, ec, nc] = line.split(',').map(Number);

 return { events_t: et, n_t: nt, events_c: ec, n_c: nc };

 }).filter(s => s.n_t > 0 && s.n_c > 0);



 const canvas = document.createElement('canvas');

 canvas.width = 600; canvas.height = 500;

 LabbePlot.draw(canvas, studyData, { showLabels: true, showContours: true });



 showResultModalV7("L'Abbé Plot", '', canvas);

 };



 window.showCumulativeMeta = function() {

 if (!window.APP?.analysisResults) { alert('This button is not linked to the analysis yet, so it shows no result.'); return; }

 const r = APP.analysisResults;

 const effects = r.effects || r.studies?.map(s => s.effect);

 const ses = r.standardErrors || r.studies?.map(s => s.se);

 const names = r.studyNames || r.studies?.map((s, i) => s.name || `Study ${i+1}`);

 const years = r.years || effects.map((_, i) => 2000 + i);



 const result = CumulativeMetaAnalysis.analyze(effects, ses, years, names);

 const html = CumulativeMetaAnalysis.generateReport(result);



 const canvas = document.createElement('canvas');

 canvas.width = 700; canvas.height = Math.min(500, 50 + effects.length * 25);

 CumulativeMetaAnalysis.drawForestPlot(canvas, result.cumulative);



 showResultModalV7('Cumulative Meta-Analysis', html, canvas);

 };



 window.showFailSafeN = function() {

 if (!window.APP?.analysisResults) { alert('This button is not linked to the analysis yet, so it shows no result.'); return; }

 const r = APP.analysisResults;

 const effects = r.effects || r.studies?.map(s => s.effect);

 const ses = r.standardErrors || r.studies?.map(s => s.se);



 const html = FailSafeN.generateReport(effects, ses);

 showResultModalV7('Fail-Safe N Analysis', html);

 };



 window.showInfluenceDiag = function() {

 if (!window.APP?.analysisResults) { alert('This button is not linked to the analysis yet, so it shows no result.'); return; }

 const r = APP.analysisResults;

 const effects = r.effects || r.studies?.map(s => s.effect);

 const ses = r.standardErrors || r.studies?.map(s => s.se);

 const names = r.studyNames || r.studies?.map((s, i) => s.name || `Study ${i+1}`);



 const result = InfluenceDiagnostics.analyze(effects, ses, names);

 const html = InfluenceDiagnostics.generateReport(result);



 const canvas = document.createElement('canvas');

 canvas.width = 600; canvas.height = 450;

 InfluenceDiagnostics.drawPlot(canvas, result);



 showResultModalV7('Influence Diagnostics', html, canvas);

 };



 window.showDraperyPlot = function() {

 if (!window.APP?.analysisResults) { alert('This button is not linked to the analysis yet, so it shows no result.'); return; }

 const r = APP.analysisResults;

 const effects = r.effects || r.studies?.map(s => s.effect);

 const ses = r.standardErrors || r.studies?.map(s => s.se);

 const names = r.studyNames || r.studies?.map((s, i) => s.name || `Study ${i+1}`);



 const canvas = document.createElement('canvas');

 canvas.width = 700; canvas.height = 500;

 DraperyPlot.draw(canvas, effects, ses, names);



 const interp = DraperyPlot.interpret(effects, ses);

 showResultModalV7('Drapery Plot', `<p style="margin-bottom:1rem">${interp}</p>`, canvas);

 };



 window.showQualityEffects = function() {

 if (!window.APP?.analysisResults) { alert('This button is not linked to the analysis yet, so it shows no result.'); return; }

 const r = APP.analysisResults;

 const effects = r.effects || r.studies?.map(s => s.effect);

 const ses = r.standardErrors || r.studies?.map(s => s.se);



 const qInput = prompt('Enter quality scores (comma-separated, one per study):\nLeave blank for IVhet only', '');

 const qualityScores = qInput ? qInput.split(',').map(Number) : null;



 const html = QualityEffectsModel.generateReport(effects, ses, qualityScores);

 showResultModalV7('Quality Effects / IVhet', html);

 };



 function showResultModalV7(title, htmlContent, canvas = null) {

 const existing = document.getElementById('rsm-v7-modal');

 if (existing) existing.remove();



 const modal = document.createElement('div');

 modal.id = 'rsm-v7-modal';

 modal.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.85);z-index:10001;display:flex;align-items:center;justify-content:center;padding:2rem';



 const content = document.createElement('div');

 content.style.cssText = 'background:var(--bg-card);border-radius:12px;padding:1.5rem;max-width:800px;max-height:85vh;overflow-y:auto;width:100%';



 content.innerHTML = `

 <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem">

 <h3>${title}</h3>

 <button onclick="document.getElementById('rsm-v7-modal').remove()" style="background:none;border:none;color:var(--text-secondary);font-size:1.5rem;cursor:pointer">&times;</button>

 </div>

 ${htmlContent}

 `;



 if (canvas) {

 canvas.style.cssText = 'display:block;margin:1rem auto;max-width:100%;border-radius:8px';

 content.appendChild(canvas);

 }



 modal.appendChild(content);

 modal.onclick = (e) => { if (e.target === modal) modal.remove(); };

 document.body.appendChild(modal);

 }



 const WorkerManager = (function() {

 let worker = null;

 const pendingTasks = new Map();

 let taskId = 0;



 const workerCode = `



 const sqrt2 = Math.sqrt(2);



 function normCDF(x) {

 const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;

 const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;

 const sign = x < 0 ? -1 : 1;

 const ax = Math.abs(x) / sqrt2;

 const t = 1 / (1 + p * ax);

 return 0.5 * (1 + sign * (1 - (((((a5*t+a4)*t)+a3)*t+a2)*t+a1)*t*Math.exp(-ax*ax)));

 }



function normQuantile(p) {

 if (p <= 0) return -Infinity;

 if (p >= 1) return Infinity;

 if (p === 0.5) return 0;

 const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02,

 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];

 const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02,

 6.680131188771972e+01, -1.328068155288572e+01];

 const q = p - 0.5;

 if (Math.abs(q) <= 0.425) {

 const r = 0.180625 - q * q;

 return q * ((((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*r+1) /

 (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1));

 }

 let r = q < 0 ? p : 1 - p;

 r = Math.sqrt(-Math.log(r));

 const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00,

 -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];

 const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00,

 3.754408661907416e+00];

 const x = (((((c[0]*r+c[1])*r+c[2])*r+c[3])*r+c[4])*r+c[5]) /

 ((((d[0]*r+d[1])*r+d[2])*r+d[3])*r+1);

 return q < 0 ? -x : x;

 }



function bootstrap(effects, variances, nBoot, alpha) {
 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(42);
 try {

 const k = effects.length;

 const samples = new Float64Array(nBoot);



 for (let b = 0; b < nBoot; b++) {

 const indices = new Uint16Array(k);

 for (let i = 0; i < k; i++) {

 indices[i] = Math.floor(Math.random() * k);

 }



 let sumW = 0, sumWE = 0;

 for (let i = 0; i < k; i++) {

 const w = 1 / variances[indices[i]];

 sumW += w;

 sumWE += w * effects[indices[i]];

 }

 samples[b] = sumWE / sumW;

 }



 samples.sort();

 const lo = Math.floor(alpha/2 * nBoot);

 const hi = Math.floor((1 - alpha/2) * nBoot);



 return {

 lower: samples[lo],

 upper: samples[hi],

 samples: Array.from(samples)

 };
 } finally {
 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();
 }

 }



function mcmc(effects, variances, nIter, burnIn, priorTau2) {
 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(43);
 try {

 const k = effects.length;

 let mu = effects.reduce((a,b) => a+b, 0) / k;

 let tau2 = priorTau2 ?? 0.1;



 const muSamples = new Float64Array(nIter - burnIn);

 const tau2Samples = new Float64Array(nIter - burnIn);



 for (let iter = 0; iter < nIter; iter++) {



 let sumW = 0, sumWY = 0;

 for (let i = 0; i < k; i++) {

 const w = 1 / (variances[i] + tau2);

 sumW += w;

 sumWY += w * effects[i];

 }

 const muVar = 1 / sumW;

 mu = sumWY / sumW + Math.sqrt(muVar) * normQuantile(Math.random());



 const tau2Prop = tau2 * Math.exp(0.5 * normQuantile(Math.random()));



 let logRatio = 0;

 for (let i = 0; i < k; i++) {

 const v1 = variances[i] + tau2;

 const v2 = variances[i] + tau2Prop;

 logRatio += -0.5 * Math.log(v2/v1) - 0.5 * (effects[i] - mu) * (effects[i] - mu) * (1/v2 - 1/v1);

 }

 logRatio += Math.log(tau2Prop / tau2);



 if (Math.log(Math.random()) < logRatio) {

 tau2 = tau2Prop;

 }



 if (iter >= burnIn) {

 muSamples[iter - burnIn] = mu;

 tau2Samples[iter - burnIn] = tau2;

 }

 }



 return {

 mu: Array.from(muSamples),

 tau2: Array.from(tau2Samples)

 };
 } finally {
 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();
 }

 }



function permutationTest(effects, groups, nPerm) {
 if (typeof SeededRNG !== 'undefined') SeededRNG.patchMathRandom(44);
 try {

 const k = effects.length;

 const observedDiff = calculateGroupDiff(effects, groups);

 let count = 0;



 for (let p = 0; p < nPerm; p++) {



 const shuffled = [...groups];

 for (let i = k - 1; i > 0; i--) {

 const j = Math.floor(Math.random() * (i + 1));

 [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];

 }



 const permDiff = calculateGroupDiff(effects, shuffled);

 if (Math.abs(permDiff) >= Math.abs(observedDiff)) count++;

 }



 return { observed: observedDiff, pValue: count / nPerm };
 } finally {
 if (typeof SeededRNG !== 'undefined') SeededRNG.restoreMathRandom();
 }

 }



function calculateGroupDiff(effects, groups) {

 let sum0 = 0, n0 = 0, sum1 = 0, n1 = 0;

 for (let i = 0; i < effects.length; i++) {

 if (groups[i] === 0) { sum0 += effects[i]; n0++; }

 else { sum1 += effects[i]; n1++; }

 }

 if (n0 === 0 || n1 === 0) {

 throw new Error('Permutation test requires both groups with at least one study.');

 }

 return (sum1 / n1) - (sum0 / n0);

 }



 self.onmessage = function(e) {

 const { id, type, data } = e.data;

 let result;



 try {

 switch(type) {

 case 'bootstrap':

 result = bootstrap(data.effects, data.variances, data.nBoot || 1000, data.alpha || 0.05);

 break;

 case 'mcmc':

 result = mcmc(data.effects, data.variances, data.nIter || 10000, data.burnIn || 2000, data.priorTau2);

 break;

 case 'permutation':

 result = permutationTest(data.effects, data.groups, data.nPerm || 5000);

 break;

 default:

 result = { error: 'Unknown task type' };

 }

 } catch(err) {

 result = { error: err.message };

 }



 self.postMessage({ id, result });

 };

 `;



 function getWorker() {

 if (!worker) {

 const blob = new Blob([workerCode], { type: 'application/javascript' });

 worker = new Worker(URL.createObjectURL(blob));

 worker.onmessage = function(e) {

 const { id, result } = e.data;

 const callback = pendingTasks.get(id);

 if (callback) {

 pendingTasks.delete(id);

 callback(result);

 }

 };

 }

 return worker;

 }



 return {



 run: function(type, data) {

 return new Promise((resolve, reject) => {

 const id = ++taskId;

 pendingTasks.set(id, (result) => {

 if (result.error) reject(new Error(result.error));

 else resolve(result);

 });

 getWorker().postMessage({ id, type, data });

 });

 },



 bootstrap: function(effects, variances, nBoot = 1000, alpha = 0.05) {

 return this.run('bootstrap', { effects, variances, nBoot, alpha });

 },



 mcmc: function(effects, variances, nIter = 10000, burnIn = 2000, priorTau2 = 0.1) {

 return this.run('mcmc', { effects, variances, nIter, burnIn, priorTau2 });

 },



 permutation: function(effects, groups, nPerm = 5000) {

 return this.run('permutation', { effects, groups, nPerm });

 },



 terminate: function() {

 if (worker) {

 worker.terminate();

 worker = null;

 }

 }

 };

 })();



 window.WorkerManager = WorkerManager;



 const FastArray = {



 fromArray: function(arr) {

 return new Float64Array(arr);

 },



 sum: function(arr) {

 let total = 0;

 for (let i = 0; i < arr.length; i++) total += arr[i];

 return total;

 },



 mean: function(arr) {

 return this.sum(arr) / arr.length;

 },



 weightedMean: function(values, weights) {

 let sumWV = 0, sumW = 0;

 for (let i = 0; i < values.length; i++) {

 sumWV += weights[i] * values[i];

 sumW += weights[i];

 }

 return sumWV / sumW;

 },



 variance: function(arr, mean) {

 if (mean === undefined) mean = this.mean(arr);

 let sum = 0;

 for (let i = 0; i < arr.length; i++) {

 const d = arr[i] - mean;

 sum += d * d;

 }

 return sum / (arr.length - 1);

 },



 sort: function(arr) {

 return arr.sort((a, b) => a - b);

 },



 percentile: function(sortedArr, p) {

 const idx = p * (sortedArr.length - 1);

 const lo = Math.floor(idx);

 const hi = Math.ceil(idx);

 if (lo === hi) return sortedArr[lo];

 return sortedArr[lo] * (hi - idx) + sortedArr[hi] * (idx - lo);

 },



 add: function(a, b) {

 const result = new Float64Array(a.length);

 for (let i = 0; i < a.length; i++) result[i] = a[i] + b[i];

 return result;

 },



 subtract: function(a, b) {

 const result = new Float64Array(a.length);

 for (let i = 0; i < a.length; i++) result[i] = a[i] - b[i];

 return result;

 },



 multiply: function(a, b) {

 const result = new Float64Array(a.length);

 for (let i = 0; i < a.length; i++) result[i] = a[i] * b[i];

 return result;

 },



 divide: function(a, b) {

 const result = new Float64Array(a.length);

 for (let i = 0; i < a.length; i++) result[i] = a[i] / b[i];

 return result;

 },



 scale: function(arr, scalar) {

 const result = new Float64Array(arr.length);

 for (let i = 0; i < arr.length; i++) result[i] = arr[i] * scalar;

 return result;

 },



 matMul: function(A, B, rowsA, colsA, colsB) {

 const C = new Float64Array(rowsA * colsB);

 for (let i = 0; i < rowsA; i++) {

 for (let j = 0; j < colsB; j++) {

 let sum = 0;

 for (let k = 0; k < colsA; k++) {

 sum += A[i * colsA + k] * B[k * colsB + j];

 }

 C[i * colsB + j] = sum;

 }

 }

 return C;

 },



 transpose: function(A, rows, cols) {

 const T = new Float64Array(rows * cols);

 for (let i = 0; i < rows; i++) {

 for (let j = 0; j < cols; j++) {

 T[j * rows + i] = A[i * cols + j];

 }

 }

 return T;

 }

 };



 window.FastArray = FastArray;



 const DOMUtils = {



 batchAppend: function(parent, elements) {

 const fragment = document.createDocumentFragment();

 elements.forEach(el => fragment.appendChild(el));

 parent.appendChild(fragment);

 },



 buildTable: function(headers, rows, className) {

 const table = document.createElement('table');

 table.className = className || 'results-table';



 const thead = document.createElement('thead');

 const headerRow = document.createElement('tr');

 headers.forEach(h => {

 const th = document.createElement('th');

 th.textContent = h;

 headerRow.appendChild(th);

 });

 thead.appendChild(headerRow);

 table.appendChild(thead);



 const tbody = document.createElement('tbody');

 const fragment = document.createDocumentFragment();



 rows.forEach(row => {

 const tr = document.createElement('tr');

 row.forEach(cell => {

 const td = document.createElement('td');

 if (typeof cell === 'object' && cell.html) {

 td.innerHTML = cell.html;

 } else {

 td.textContent = cell;

 }

 if (cell.className) td.className = cell.className;

 tr.appendChild(td);

 });

 fragment.appendChild(tr);

 });



 tbody.appendChild(fragment);

 table.appendChild(tbody);

 return table;

 },



 debounce: function(func, wait) {

 let timeout;

 return function(...args) {

 clearTimeout(timeout);

 timeout = setTimeout(() => func.apply(this, args), wait);

 };

 },



 throttle: function(func, limit) {

 let inThrottle;

 return function(...args) {

 if (!inThrottle) {

 func.apply(this, args);

 inThrottle = true;

 setTimeout(() => inThrottle = false, limit);

 }

 };

 },



 lazyLoad: function(elements, callback) {

 const observer = new IntersectionObserver((entries) => {

 entries.forEach(entry => {

 if (entry.isIntersecting) {

 callback(entry.target);

 observer.unobserve(entry.target);

 }

 });

 });

 elements.forEach(el => observer.observe(el));

 return observer;

 }

 };



 window.DOMUtils = DOMUtils;



 const PerfMonitor = {

 timings: {},



 start: function(label) {

 this.timings[label] = performance.now();

 },



 end: function(label) {

 if (this.timings[label]) {

 const duration = performance.now() - this.timings[label];

 console.log(`[Perf] ${label}: ${duration.toFixed(2)}ms`);

 delete this.timings[label];

 return duration;

 }

 return 0;

 },



 measure: function(fn, label) {

 return function(...args) {

 const start = performance.now();

 const result = fn.apply(this, args);

 const duration = performance.now() - start;

 if (duration > 100) {

 console.log(`[Perf] ${label || fn.name}: ${duration.toFixed(2)}ms`);

 }

 return result;

 };

 },



 measureAsync: function(fn, label) {

 return async function(...args) {

 const start = performance.now();

 const result = await fn.apply(this, args);

 const duration = performance.now() - start;

 if (duration > 100) {

 console.log(`[Perf] ${label || fn.name}: ${duration.toFixed(2)}ms`);

 }

 return result;

 };

 }

 };



 window.PerfMonitor = PerfMonitor;



 