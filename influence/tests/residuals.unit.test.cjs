// Batch 2a (residuals and model matrices): pure-function and UI-lifecycle contract.
// Run: node --test influence/tests/residuals.unit.test.cjs
// Expected numbers are hand-derived from the registered formulas (prereg p11v ADDENDUM_B2 section 2); no metafor output is used.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const M = require('../influence-residuals.js');
const R = require('../r-script.js');
const rel = (a, b, t = 1e-12) => assert.ok(Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), `${a} != ${b}`);

// Three studies, effects 1,2,3, SE 1 each, tau2 fixed at 0 (hand algebra): mu 2, S 3, h 1/3.
function fixture() {
  const rows = [1, 2, 3].map((te, i) => ({ te, se: 1, label: 'S' + (i + 1) }));
  const full = { mu: 2, seMu: Math.sqrt(1 / 3), tau2: 0, wRE: [1, 1, 1], swRE: 3 };
  // deleting study i leaves two studies with SE 1: mean of the others, SE sqrt(1/2), tau2 0
  const diag = [2.5, 2, 1.5].map((m, i) => ({ loo_mu: m, loo_seMu: Math.sqrt(0.5), loo_tau2: 0, resid: (rows[i].te - m) / Math.sqrt(1.5) }));
  return { rows, full, diag };
}
const run = f => M.compute(f.rows, f.full, f.diag);

test('52 rstudent: resid y-mu(-i), SE sqrt(v+tau2(-i)+SE(mu(-i))^2), z is the page\'s own rstudent value', () => {
  const f = fixture(), m = run(f);
  m.studies.forEach((s, i) => {
    rel(s.rstudent_resid, [-1.5, 0, 1.5][i]);
    rel(s.rstudent_se, Math.sqrt(1.5));
    assert.equal(s.rstudent_z, f.diag[i].resid); // identical to the batch-1 displayed value, not recomputed
  });
});
test('53 rstandard marginal: e_i, SE^2 = (v+tau2)(1-h), z', () => {
  const m = run(fixture());
  m.studies.forEach((s, i) => {
    rel(s.rstandard_resid, i - 1); rel(s.rstandard_se, Math.sqrt(2 / 3)); rel(s.rstandard_z, (i - 1) / Math.sqrt(2 / 3));
  });
});
test('54 conditional: lambda = v/(v+tau2) scales resid and SE; z equals marginal z', () => {
  const f = fixture(); f.full.tau2 = 1; f.full.wRE = [0.5, 0.5, 0.5]; f.full.swRE = 1.5;
  const m = run(f);
  m.studies.forEach((s, i) => {
    rel(s.cond_resid, 0.5 * (i - 1));
    rel(s.cond_se, 0.5 * Math.sqrt(2 * (2 / 3)));
    rel(s.cond_z, s.rstandard_z);
  });
});
test('55, 56 response and Pearson residuals', () => {
  const f = fixture(); f.full.tau2 = 3; f.full.wRE = [0.25, 0.25, 0.25]; f.full.swRE = 0.75;
  const m = run(f);
  m.studies.forEach((s, i) => { rel(s.response, i - 1); rel(s.pearson, (i - 1) / 2); });
});
test('58, 59 matrices: H[i][j] = w_j/S (rows identical, not symmetric), W = diag(raw 1/(v+tau2))', () => {
  const f = fixture(); f.rows[1].se = f.rows[2].se = 2; f.full.mu = 1.5; f.full.wRE = [1, 0.25, 0.25]; f.full.swRE = 1.5;
  const m = run(f), H = M.matrix(m, 'hat'), W = M.matrix(m, 'weight');
  H.forEach(row => row.forEach((v, j) => rel(v, [2 / 3, 1 / 6, 1 / 6][j])));
  assert.deepEqual(W, [[1, 0, 0], [0, 0.25, 0], [0, 0, 0.25]]);
  assert.throws(() => M.matrix(m, 'other'), /hat or weight/);
});
test('advantage A1: rstandard SE stays exact at near-unit leverage (no cancellation in v+tau2-1/S)', () => {
  // v = 1e-18, 1, 1; tau2 = 0. Exact SE^2 of study 1 = v1 (w2+w3)/S = 1e-18 * 2 / (1e18 + 2).
  const f = fixture(); f.rows[0].se = 1e-9; f.full.mu = 1; f.full.wRE = [1e18, 1, 1]; f.full.swRE = 1e18 + 2;
  const s = run(f).studies[0];
  rel(s.rstandard_se, Math.sqrt(1e-18 * 2 / (1e18 + 2)), 1e-12);
  assert.ok(Number.isFinite(s.rstandard_z));
});
test('advantage A2: a study with leverage >= 0.99 is named in a visible warning', () => {
  const f = fixture(); f.rows[0].se = 1e-9; f.full.mu = 1; f.full.wRE = [1e18, 1, 1]; f.full.swRE = 1e18 + 2;
  const m = run(f);
  assert.ok(m.warnings.some(w => /S1/.test(w) && /leverage/i.test(w)), m.warnings.join('|'));
  assert.match(M.tableHtml(m, 4), /leverage/i);
  assert.deepEqual(run(fixture()).warnings, []);
});
test('an invalid deletion fit leaves rstudent resid/SE undefined (null), never 0, and says so', () => {
  const f = fixture(); f.diag[1].loo_mu = NaN; f.diag[1].resid = NaN;
  const m = run(f);
  assert.equal(m.studies[1].rstudent_resid, null); assert.equal(m.studies[1].rstudent_se, null); assert.equal(m.studies[1].rstudent_z, null);
  const html = M.tableHtml(m, 4);
  assert.match(html, /undefined/); assert.equal(/NaN/.test(html), false);
  assert.ok(m.warnings.some(w => /S2/.test(w) && /deleted/i.test(w)));
});
test('missing or mismatched fit is refused', () => {
  const f = fixture();
  assert.throws(() => M.compute(f.rows, null, f.diag), /Run the analysis first/);
  assert.throws(() => M.compute(f.rows, f.full, f.diag.slice(1)), /Run the analysis first/);
  assert.throws(() => M.compute(f.rows.slice(0, 2), Object.assign({}, f.full, { wRE: [1, 1], swRE: 2 }), f.diag.slice(0, 2)), /at least 3/);
});
test('table: exact values in data-value, text rounded to the chosen digits, labels escaped', () => {
  const f = fixture(); f.rows[0].label = '<img src=x onerror=alert(1)>&"';
  const m = run(f), html = M.tableHtml(m, 4);
  assert.equal(html.includes('<img'), false); assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes(`data-value="${m.studies[0].rstandard_se}"`));
  assert.ok(html.includes(`>${m.studies[0].rstandard_se.toFixed(4)}<`));
  for (const k of M.FIELDS) assert.ok(html.includes(`data-key="${k}"`), k);
});
test('matrix viewport: 10 x 10 window from a chosen start, every position reachable, bad start refused', () => {
  const k = 23, rows = Array.from({ length: k }, (_, i) => ({ te: i / 10, se: 0.1 + i / 100, label: 'S' + (i + 1) }));
  const w = rows.map(r => 1 / (r.se * r.se)), S = w.reduce((a, b) => a + b, 0);
  const full = { mu: rows.reduce((a, r, i) => a + w[i] * r.te, 0) / S, tau2: 0, wRE: w, swRE: S };
  const diag = rows.map(() => ({ loo_mu: 0, loo_seMu: 1, loo_tau2: 0, resid: 0 }));
  const m = M.compute(rows, full, diag);
  const v = M.viewport(m, 'hat', 21, 15);
  assert.deepEqual([v.r0, v.r1, v.c0, v.c1], [21, 23, 15, 23]);
  const html = M.matrixHtml(m, 'hat', 21, 15, 4);
  assert.equal((html.match(/<td /g) || []).length, 3 * 9);
  assert.ok(html.includes(`data-value="${w[22] / S}"`));
  assert.throws(() => M.viewport(m, 'hat', 0, 1), /1 to 23/);
  assert.throws(() => M.viewport(m, 'hat', 1, 24), /1 to 23/);
  assert.throws(() => M.viewport(m, 'hat', 1.5, 1), /whole number/);
});
test('export: inputs, model settings, versions and full matrices; schema influence-residuals-v1', () => {
  const m = run(fixture()), o = M.exportObject(m, 'v-test');
  assert.equal(o.schema, 'influence-residuals-v1'); assert.equal(o.app_version, 'v-test');
  assert.deepEqual(o.input, [{ study: 'S1', yi: 1, sei: 1 }, { study: 'S2', yi: 2, sei: 1 }, { study: 'S3', yi: 3, sei: 1 }]);
  assert.deepEqual(o.model, { method: 'REML', test: 'z', level: 95, weights: 'inverse-variance', estimate: 2, tau2: 0 });
  assert.deepEqual(o.hat_matrix, M.matrix(m, 'hat')); assert.deepEqual(o.weight_matrix, M.matrix(m, 'weight'));
  assert.deepEqual(Object.keys(o.studies[0]), ['study', 'index'].concat(M.FIELDS));
});
test('advantage A3: the residual R script refits, compares every exported value at 1e-6 and exits 1 on a difference', () => {
  const m = run(fixture()), s = M.buildR(M.exportObject(m, 'v-test'));
  for (const call of ['with_code(rstudent, res', 'rstandard(res', 'rstandard(res, type = "conditional"', 'residuals(res, type = "response")',
    'residuals(res, type = "pearson")', 'hatvalues(res, type = "matrix")', 'weights(res, type = "matrix")']) assert.ok(s.includes(call), call);
  assert.match(s, /quit\(status = 1\)/); assert.match(s, /1e-06/);
  assert.match(s, /app version v-test/);
});
test('the existing R scripts are not changed by this batch (no residual calls appended)', () => {
  const rows = fixture().rows.map(r => Object.assign({}, r));
  const full = { mu: 2, seMu: 0.5, ciLo: 1, ciHi: 3, z: 4, p: 0.01, tau2: 0, I2: 0, H2: 1, Q: 2, Qp: 0.3, df: 2 };
  const diag = rows.map(() => ({ loo_mu: 2, loo_seMu: 0.7, loo_ciLo: 1, loo_ciHi: 3, loo_z: 2, loo_p: 0.04, loo_tau2: 0, loo_I2: 0, loo_H2: 1, loo_Q: 1, loo_Qp: 0.3,
    resid: 0, dffits: 0, cooksD: 0, covRatio: 1, hat: 1 / 3, weight: 100 / 3, dfbetas: 0, influential: false }));
  const s = R.build({ rows, full, diag, excluded: [], kept: null, version: '' });
  assert.equal(/rstandard|hatvalues\(res, type|weights\(res, type/.test(s), false);
  const p = R.buildParity({ schema: 'influence-parity-v1', input: [{ study: 'S', yi: 1, sei: 1 }], options: { panels: [], digits: 4, infonly: false, baujat: { symbol: 'number', grid: false } } });
  assert.equal(/rstandard|hatvalues\(res, type/.test(p), false);
});
test('page wiring: contract ids, one script tag, no Codex draft module, results cleared with the page', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  for (const id of ['par-resid-table', 'par-hat-matrix', 'par-weight-matrix', 'par-matrix-row', 'par-matrix-col', 'par-resid-note', 'par-resid-json', 'par-resid-r'])
    assert.equal(html.split(`id="${id}"`).length, 2, id);
  assert.equal(html.split('src="influence-residuals.js"').length, 2);
  assert.equal(/parity-b2/.test(html), false);
  assert.match(html, /if \(_res\) _res\.clear\(\);/); assert.match(html, /if \(_res\) _res\.update\(\);/);
});

// Minimal DOM double for the lifecycle test (only what attach() touches).
function fakeDoc(src) {
  const nodes = {}, listeners = [];
  const node = id => nodes[id] || (nodes[id] = { id, innerHTML: '', textContent: '', disabled: false, value: '', hidden: false, h: {},
    addEventListener(t, fn) { (this.h[t] = this.h[t] || []).push(fn); }, fire(t) { (this.h[t] || []).forEach(fn => fn({ target: this })); } });
  node('src').value = src; node('par-matrix-row').value = '1'; node('par-matrix-col').value = '1'; node('par-digits').value = '4';
  node('par-resid'); // root
  return { nodes, getElementById: node, addEventListener(t, fn) { listeners.push([t, fn]); }, fireDoc(t, target) { listeners.filter(l => l[0] === t).forEach(l => l[1]({ target })); } };
}
test('UI lifecycle: shown after a run, cleared on input edit, exports refused when stale, nothing while locked', () => {
  const f = fixture(), src = '1, 1, S1\n2, 1, S2\n3, 1, S3', doc = fakeDoc(src), downloads = [];
  let locked = false;
  const ui = M.attach(doc, { getRows: () => f.rows, getFull: () => f.full, getDiag: () => f.diag, isLocked: () => locked,
    version: () => 'v', download: (...a) => downloads.push(a), digits: () => 4 });
  const N = new Proxy(doc.nodes, { get: (t, id) => doc.getElementById(id) });
  assert.equal(N['par-resid-table'].innerHTML, '');
  ui.update();
  assert.match(N['par-resid-table'].innerHTML, /<table/); assert.match(N['par-hat-matrix'].innerHTML, /<table/); assert.match(N['par-weight-matrix'].innerHTML, /<table/);
  assert.equal(N['par-resid-json'].disabled, false);
  N['par-resid-json'].fire('click'); assert.equal(downloads.length, 1); assert.equal(JSON.parse(downloads[0][0]).studies.length, 3);
  N['src'].value = src + '\n4, 1, S4'; doc.fireDoc('input', N['src']);
  assert.equal(N['par-resid-table'].innerHTML, ''); assert.equal(N['par-hat-matrix'].innerHTML, ''); assert.equal(N['par-resid-json'].disabled, true);
  N['par-resid-json'].fire('click'); assert.equal(downloads.length, 1);
  N['src'].value = src; ui.update(); assert.match(N['par-resid-table'].innerHTML, /<table/);
  N['par-matrix-row'].value = '9'; N['par-matrix-row'].fire('input');
  assert.match(N['par-resid-note'].textContent, /1 to 3/); assert.equal(N['par-hat-matrix'].innerHTML, '');
  N['par-matrix-row'].value = '2'; N['par-matrix-row'].fire('input'); assert.match(N['par-hat-matrix'].innerHTML, /rows 2-3/);
  locked = true; ui.update(); assert.equal(N['par-resid-table'].innerHTML, '');
  const saved = { src, }; locked = false; ui.restore(null); assert.equal(N['par-resid-table'].innerHTML, '');
  ui.restore(saved); assert.match(N['par-resid-table'].innerHTML, /<table/);
});
test('export above k = 200: full matrices replaced by their exact generators (common hat row, weight diagonal); the R script still checks every entry', () => {
  const k = 201, rows = Array.from({ length: k }, (_, i) => ({ te: i / 100, se: 0.2 + i / 1000, label: 'S' + (i + 1) }));
  const w = rows.map(r => 1 / (r.se * r.se)), S = w.reduce((a, b) => a + b, 0);
  const m = M.compute(rows, { mu: 1, tau2: 0, wRE: w, swRE: S }, rows.map(() => ({ loo_mu: 1, loo_seMu: 1, loo_tau2: 0, resid: 0 })));
  const o = M.exportObject(m, 'v');
  assert.equal(o.hat_matrix, null); assert.equal(o.weight_matrix, null);
  assert.deepEqual(o.hat_row, w.map(x => x / S)); assert.deepEqual(o.weight_diagonal, w);
  const s = M.buildR(o);
  assert.match(s, /rep\(hat_row, 201\)/);
  const iGen = s.indexOf('\nhat_row <- '), iList = s.indexOf('\nA <- list(');
  assert.ok(iGen >= 0 && iList >= 0 && iGen < iList, 'generators must be assigned before A <- list( opens (Codex review P1)');
  assert.ok(s.length < 200000, 'script size ' + s.length);
  const small = M.exportObject(run(fixture()), 'v');
  assert.deepEqual(small.hat_row, small.hat_matrix[0]); assert.deepEqual(small.weight_diagonal, [1, 1, 1]);
});
