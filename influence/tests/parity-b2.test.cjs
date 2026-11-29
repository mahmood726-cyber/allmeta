'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const B = require('../parity-b2.js');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);
// Hand-derived fixed-variance intercept-only examples, not claimed R oracle output.
function fixture() {
  return { rows: [1, 2, 3].map((te, i) => ({ te, se: 1, label: `S${i + 1}` })),
    full: { mu: 2, seMu: Math.sqrt(1 / 3), tau2: 0 },
    diag: [2.5, 2, 1.5].map(loo_mu => ({ loo_mu, loo_seMu: Math.sqrt(0.5), loo_tau2: 0 })) };
}
const compute = f => B.compute(f.rows, f.full, f.diag);
test('52: deleted residual, predictive SE and z (hand formula)', () => {
  const m = compute(fixture());
  m.studies.forEach((s, i) => {
    close(s.rstudent_resid, [-1.5, 0, 1.5][i]);
    close(s.rstudent_se, Math.sqrt(1.5));
    close(s.rstudent_z, [-Math.sqrt(1.5), 0, Math.sqrt(1.5)][i]);
  });
});
test('53,55,56: marginal standardization differs from signed Pearson', () => {
  const m = compute(fixture());
  m.studies.forEach((s, i) => {
    close(s.response, i - 1); close(s.pearson, i - 1);
    close(s.rstandard_resid, i - 1); close(s.rstandard_se, Math.sqrt(2 / 3));
    close(s.rstandard_z, (i - 1) / Math.sqrt(2 / 3));
  });
});
test('58,59: unequal weights give a nonsymmetric hat matrix and unnormalized diagonal W', () => {
  const f = fixture(); f.rows[1].se = f.rows[2].se = 2;
  f.full.mu = 1.5; f.full.seMu = Math.sqrt(2 / 3);
  const m = compute(f), h = B.matrix(m, 'hat'), w = B.matrix(m, 'weight');
  h.forEach(row => row.forEach((v, j) => close(v, [2 / 3, 1 / 6, 1 / 6][j])));
  assert.deepEqual(w, [[1, 0, 0], [0, 0.25, 0], [0, 0, 0.25]]);
  close(h.reduce((s, row, i) => s + row[i], 0), 1);
  h.forEach((row, i) => row.forEach((v, j) => close(h[i].reduce((s, x, k) => s + x * h[k][j], 0), v)));
  assert.throws(() => B.matrix(m, 'unknown'), /matrix/i);
});
test('estimated positive tau2 enters every marginal denominator and weight', () => {
  const f = fixture(); f.full.tau2 = 3; f.full.seMu = Math.sqrt(4 / 3);
  f.diag.forEach(d => { d.loo_tau2 = 1; d.loo_seMu = 1; });
  const m = compute(f); close(m.studies[0].pearson, -0.5);
  close(m.studies[0].rstandard_se, Math.sqrt(8 / 3));
  close(m.studies[0].rstudent_se, Math.sqrt(3));
  close(B.matrix(m, 'weight')[0][0], 0.25);
});
test('invalid or numerically unrepresentable input fails with specific messages', () => {
  for (const se of [0, -1, NaN, Infinity, 1e-200, 1e200]) {
    const f = fixture(); f.rows[1].se = se;
    assert.throws(() => compute(f), /Study 2.*(SE|variance|precision)/);
  }
  const f = fixture(); f.rows[0].te = Infinity;
  assert.throws(() => compute(f), /Study 1.*effect/);
  assert.throws(() => B.compute([], f.full, []), /at least 3/);
});
test('advantage: visible high-leverage warning identifies the study and unstable residuals', () => {
  const f = fixture(); f.rows[0].se = 1e-9;
  f.full.mu = 1; f.full.seMu = 1e-9;
  const m = compute(f);
  assert.ok(m.warnings.some(s => /Study 1.*leverage.*unstable/i.test(s)));
  assert.equal(m.studies[0].rstandard_z, null);
  assert.match(B.render(m), /leverage.*unstable/i);
  assert.equal(B.render(m).includes('NaN'), false);
});
test('failed deletion remains visibly undefined rather than fabricated', () => {
  const f = fixture(); f.diag[1].loo_mu = NaN;
  const m = compute(f);
  assert.equal(m.studies[1].rstudent_resid, null);
  assert.match(B.render(m), /Study 2.*deleted.*unavailable/i);
});
test('HTML escapes labels and preserves exact numerical values in data attributes', () => {
  const f = fixture(); f.rows[0].label = '<img src=x onerror=alert(1)>"&';
  const m = compute(f), html = B.render(m);
  assert.equal(html.includes('<img'), false); assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes(`data-value="${m.studies[0].rstandard_se}"`));
});
test('reproducible JSON and R export include inputs and all six requested diagnostics', () => {
  const m = compute(fixture()), obj = B.exportObject(m, 'test-version');
  assert.deepEqual(obj.audit_rows, [52, 53, 55, 56, 58, 59]);
  assert.deepEqual(obj.input, fixture().rows);
  assert.equal(obj.app_version, 'test-version');
  assert.deepEqual(JSON.parse(JSON.stringify(obj)), obj);
  assert.deepEqual(obj.hat_matrix, B.matrix(m, 'hat'));
  const r = B.rCode();
  for (const call of ['rstudent(res)', 'rstandard(res)', 'residuals(res, type = "response")', 'residuals(res, type = "pearson")', 'hatvalues(res, type = "matrix")', 'weights(res, type = "matrix")']) assert.ok(r.includes(call), call);
});
test('mount and script tag exist without replacing existing diagnostics', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /id="parity-b2-panel"/);
  assert.match(html, /src="parity-b2.js"/);
  assert.match(html, /src="influence-options.js"/);
});
test('matrix navigation reaches final rows and refuses invalid settings visibly', () => {
  const m = compute(fixture());
  assert.match(B.matrixHtml(m, 'hat', 3, 3), /rows 3-3, columns 3-3 of 3/);
  assert.throws(() => B.matrixHtml(m, 'hat', 0, 1), /integers from 1 to 3/);
  assert.throws(() => B.matrixHtml(m, 'hat', 1.1, 1), /integers/);
});
test('UI contract: render, invalidate, refuse export, rerun, matrix error and replay lock', () => {
  const nodes = {};
  for (const id of ['parity-b2-panel', 'b2-message', 'b2-results', 'b2-matrix', 'b2-json', 'b2-r', 'b2-kind', 'b2-row', 'b2-col']) {
    nodes[id] = { innerHTML: '', textContent: '', disabled: false, value: '', listeners: {},
      addEventListener(type, fn) { this.listeners[type] = fn; } };
  }
  nodes['b2-kind'].value = 'hat'; nodes['b2-row'].value = nodes['b2-col'].value = '1';
  let valid = true, locked = false;
  const downloads = [], f = fixture(), original = JSON.stringify(f);
  const ui = B.attach({ getElementById: id => nodes[id] }, {
    read() { if (!valid) throw new Error('Run the analysis first.'); return f; },
    locked: () => locked, version: () => 'test', rScript: () => B.rCode(),
    download: (...args) => downloads.push(args)
  });
  assert.match(nodes['b2-results'].innerHTML, /rstudent_se/);
  assert.equal(nodes['b2-json'].disabled, false);
  nodes['b2-json'].listeners.click(); assert.equal(downloads.length, 1);
  assert.equal(JSON.parse(downloads[0][0]).studies.length, 3);
  valid = false; ui.refresh();
  assert.equal(nodes['b2-results'].innerHTML, ''); assert.equal(nodes['b2-matrix'].innerHTML, '');
  assert.equal(nodes['b2-json'].disabled, true); assert.match(nodes['b2-message'].textContent, /Run the analysis first/);
  nodes['b2-json'].listeners.click(); assert.equal(downloads.length, 1);
  valid = true; ui.refresh(); assert.equal(nodes['b2-json'].disabled, false);
  nodes['b2-row'].value = '0'; nodes['b2-row'].listeners.input();
  assert.match(nodes['b2-message'].textContent, /Matrix not drawn.*integers/);
  assert.equal(nodes['b2-matrix'].innerHTML, '');
  const before = nodes['b2-results'].innerHTML;
  locked = true; valid = false; ui.refresh(); assert.equal(nodes['b2-results'].innerHTML, before);
  nodes['b2-r'].listeners.click(); assert.match(nodes['b2-message'].textContent, /Wait until validation/);
  assert.equal(downloads.length, 1);
  assert.equal(JSON.stringify(f), original, 'completed fit objects are never mutated');
});
test('existing parity R-script builder includes the new calls when batch 2 is loaded', () => {
  const R = require('../r-script.js');
  const script = R.buildParity({ schema: 'influence-parity-v1', input: [{ study: 'S', yi: 1, sei: 1 }],
    options: { panels: [], digits: 4, infonly: false, baujat: { symbol: 'number', grid: false } } });
  assert.match(script, /res <- fit/); assert.ok(script.includes(B.rCode()));
});
test.todo('TODO_R: reviewer checks all six diagnostics against metafor 5.2.1 on heterogeneous corpus, boundary tau2 and near-unit leverage');
