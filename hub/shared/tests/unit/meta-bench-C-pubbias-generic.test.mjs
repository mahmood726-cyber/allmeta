// Bench against the register of faults in R package meta (rows 41, 74, 109, 122): the trim-and-fill
// options panel, the shared trim-and-fill, limit-ma's Peters test, Truthcert1's Peters test and the
// Deeks test of dta-sroc, on small inputs, against R (meta 8.3-0, metafor 4.8-0 in webR) and hand
// formulas. Reference values: fixtures/meta-bench-C-pubbias-generic.json, made by
// meta-bench-C-pubbias-generic.R. The claim is narrow: on these inputs the pages do not show these faults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const fx = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-C-pubbias-generic.json', import.meta.url), 'utf8'));
const TF = require('../../../../pubbias-tests/trimfill-options.js');
const DTA = require('../../../../shared/dta-bivariate.js');
const plus = (() => { const g = {}; vm.runInNewContext(readFileSync(new URL('limit-ma/plus.js', root), 'utf8'), { globalThis: g, window: g, self: g }); return g.AlmLimitPlus; })();
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);
const y = fx.generic.y, v = fx.generic.se.map((s) => s * s);

test('trim-and-fill panel equals metafor and meta for every tau^2 estimator and side (register data)', () => {
  for (const c of fx.trimfill) {
    const id = `${c.method} ${c.side}`;
    const a = TF.trimfill(y, v, { method: c.method, side: c.side });
    assert.equal(a.k0, c.metafor.k0, `metafor k0 ${id}`);
    assert.equal(a.side, c.metafor.side, `metafor side ${id}`);
    // 1e-4: trimfill.rma.uni refits the filled data with rma.uni's default convergence threshold (1e-5); the panel iterates to 1e-12.
    close(a.fit.est, c.metafor.est, 1e-4, `metafor estimate ${id}`);
    close(a.fit.se, c.metafor.se, 1e-4, `metafor SE ${id}`);
    close(a.fit.tau2, c.metafor.tau2, 1e-4, `metafor tau2 ${id}`);
    if (!c.meta) continue;
    // trimThreshold 1e-5: meta trims with rma.uni's default convergence threshold (see the panel's source).
    const b = TF.metaTrimfill(y, v, { methodTau: c.method, maCommon: false, left: c.side === 'auto' ? null : c.side === 'left', trimThreshold: 1e-5 });
    assert.equal(b.k0, c.meta.k0, `meta k0 ${id}`);
    close(b.random.est, c.meta.est, 1e-4, `meta estimate ${id}`);
    close(b.random.tau2, c.meta.tau2, 1e-4, `meta tau2 ${id}`);
  }
});

test('row 109: the tau^2 the panel prints is the tau^2 of the filled fit it reports', () => {
  // meta 8.3-0: trimfill() of an analysis with tau.preset = 0.9 reports the re-estimated tau.
  close(fx.row109['meta_tau_after_preset_0.9'], fx.row109.meta_tau_no_preset, 1e-12, 'meta ignores the preset');
  assert.ok(Math.abs(fx.row109['meta_tau_after_preset_0.9'] - 0.9) > 0.5);
  // The panel has no preset. Its printed tau^2 reproduces its printed estimate and SE on the filled data.
  for (const method of ['REML', 'DL', 'PM']) {
    const a = TF.trimfill(y, v, { method, side: 'right' });
    const Y = y.concat(a.filled.map((f) => f.yi)), V = v.concat(a.filled.map((f) => f.vi));
    const w = V.map((x) => 1 / (x + a.fit.tau2)), sw = w.reduce((p, q) => p + q, 0);
    close(a.fit.est, Y.reduce((p, q, i) => p + w[i] * q, 0) / sw, 1e-12, `estimate from printed tau2 ${method}`);
    close(a.fit.se, Math.sqrt(1 / sw), 1e-12, `SE from printed tau2 ${method}`);
  }
});

test('row 74: equal standard errors, no side chosen: refuses; with a side: equals R', () => {
  for (const c of fx.equal_se) {
    const ve = y.map(() => c.se * c.se);
    assert.match(c.meta_auto.error, /same precision/);
    assert.ok(c.metafor_auto.error, 'metafor stops too (with an unhelpful message)');
    assert.throws(() => TF.metaTrimfill(y, ve, {}), /choose the side/, `meta route, SE ${c.se}`);
    assert.throws(() => TF.trimfill(y, ve, { side: 'auto' }), /side/i, `metafor route, SE ${c.se}`);
    for (const side of ['left', 'right']) {
      const a = TF.trimfill(y, ve, { side }), b = TF.metaTrimfill(y, ve, { left: side === 'left', maCommon: false });
      assert.equal(a.k0, c['metafor_' + side].k0); close(a.fit.est, c['metafor_' + side].est, 1e-8, `metafor ${side} SE ${c.se}`);
      assert.equal(b.k0, c['meta_' + side].k0); close(b.random.est, c['meta_' + side].est, 1e-8, `meta ${side} SE ${c.se}`);
    }
  }
});

test('row 41 class: limit-ma Peters test uses counts only when they belong to the effect rows', () => {
  for (const m of ['OR', 'RR']) {
    const p = fx.peters[m], input = { te: p.te, se: p.se, binary: { measure: m, rows: fx.peters.rows } };
    const r = plus.peters(input);
    assert.equal(r.status, 'ok');
    close(r.values.statistic, p.ref.statistic, 1e-9, `Peters ${m} statistic`);
    close(r.values.p, p.ref.p, 1e-9, `Peters ${m} p`);
    assert.equal(r.values.df, p.ref.df);
    close(p.meta, p.ref.statistic, 1e-9, `meta agrees on complete data ${m}`);
    // Counts shifted by one row against the effects (what misaligned subsetting produces): refused, not computed.
    const rows = fx.peters.rows.slice(1).concat([fx.peters.rows[0]]);
    assert.notEqual(plus.peters({ ...input, binary: { measure: m, rows } }).status, 'ok', 'shifted counts');
    // Counts for fewer rows than effects (register row 41: n.e of the full data against the subset's TE).
    assert.notEqual(plus.peters({ ...input, binary: { measure: m, rows: fx.peters.rows.slice(0, -2) } }).status, 'ok', 'short counts');
    assert.notEqual(plus.peters({ te: p.te, se: p.se }).status, 'ok', 'no counts: never inferred');
  }
});

test('Truthcert1 Peters test equals the hand formula (odds ratio and risk ratio rows)', () => {
  const src = readFileSync(new URL('Truthcert1/app.min.js', root), 'utf8');
  const from = src.indexOf('function petersTest(e){'), to = src.indexOf('\nfunction ', from + 10);
  assert.ok(from > 0 && to > from);
  const petersTest = vm.runInNewContext(`(function(){ const pt = () => 0.5; ${src.slice(from, to)}\n return petersTest; })()`);
  for (const m of ['OR', 'RR']) {
    const p = fx.peters[m];
    const studies = fx.peters.rows.map((r, i) => ({ yi: p.te[i], sei: p.se[i], events_t: r[0], n_t: r[1], events_c: r[2], n_c: r[3] }));
    const r = petersTest(studies);
    assert.equal(r.ok, true);
    close(r.t, p.ref.statistic, 1e-9, `t ${m}`); close(r.slope, p.ref.slope, 1e-9, `slope ${m}`); close(r.se, p.ref.se, 1e-9, `SE ${m}`);
    assert.equal(r.df, p.ref.df);
  }
});

test('row 122: the Deeks predictor dta-sroc names is the one it uses (1/sqrt(ESS))', () => {
  const rows = fx.deeks.rows.map(([tp, fp, fn, tn]) => ({ tp, fp, fn, tn }));
  const d = DTA.deeksTest(rows), ref = fx.deeks.inv_sqrt_ess;
  close(d.slope, ref.slope, 1e-9, 'slope'); close(d.t, ref.statistic, 1e-9, 't'); close(d.p, ref.p, 1e-9, 'p'); close(d.intercept, ref.intercept, 1e-9, 'intercept');
  // meta 8.3-0 computes the same regression but prints the predictor as the inverse of the SQUARED ESS;
  // that regression gives a different statistic.
  close(fx.deeks.meta.statistic, ref.statistic, 1e-9, 'meta statistic is the 1/sqrt(ESS) regression');
  assert.match(fx.deeks.meta.printed, /squared effective sample size/);
  assert.ok(Math.abs(fx.deeks.inv_squared_ess.statistic - ref.statistic) > 1e-3);
  const page = readFileSync(new URL('dta-sroc/index.html', root), 'utf8');
  assert.match(page, /predictor: "1\/sqrt\(ESS\)", weights: "ESS"/);
  assert.match(page, /1\/√ESS \(larger studies at the top\)/);
  assert.doesNotMatch(page, /squared effective sample size/i);
});
