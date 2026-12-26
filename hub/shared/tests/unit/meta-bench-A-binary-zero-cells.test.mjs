// Bench: the faults registered for R package meta (r-package-bug-registers/meta_register.csv, written for meta 9.0-0),
// lane A, run against the mh-peto page. Rows covered here:
//    9, 10  metainf()/metacum() lose zero-event studies of a Mantel-Haenszel analysis; their I^2 and tau^2 are wrong
//   12      update(peto, method = "Inverse") loses zero-event studies
//   36      "Cochran-Mantel-Haenszel" statistic is not the CMH statistic
//   87, 88  L'Abbe plot crashes with a zero cell / without weights
//   104     risk ratio of a single zero-event study differs between the study row and the pooled row
//   107     update(x, method.tau = "DL") is not a fresh DL fit
// Each page number is compared with a FRESH R fit of the tables that are analysed (meta 8.3-0 metabin, metafor 4.8-0
// rma.mh / rma.peto, base R mantelhaen.test; R 4.5.1 in webR), on 40 sets of 3 to 7 tables that all have zero cells
// (3 hand-made, 37 seeded random; double-zero tables, arms where everyone has the event). For each set: all tables,
// every leave-one-out set and every cumulative set (first 1, 2, ... tables).
// Fixture: fixtures/meta-bench-A-binary-zero-cells.json and -misc.json, made by meta-bench-A-binary.R (next to this file).
// What a pass means: the page does not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const M = require('../../../../mh-peto/random-effects.js');
const Diag = require('../../../../shared/diagnostic-plots.js');
const fixture = JSON.parse(read('hub/shared/tests/fixtures/meta-bench-A-binary-zero-cells.json'));
const misc = JSON.parse(read('hub/shared/tests/fixtures/meta-bench-A-binary-misc.json'));

// The page's own script (parser, pooling, leave-one-out), run in a vm with a stub DOM (as unit/rev-p10-r2.test.mjs).
function loadPage() {
  const html = read('mh-peto/index.html');
  const pageCode = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((c) => c.includes('window.__almLoad ='));
  assert.ok(pageCode, 'the page script was not found');
  const elements = new Map();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
    const attributes = new Map();
    elements.set(m[1], { value: '', innerHTML: '', textContent: '', hidden: true, addEventListener() {},
      setAttribute(n, v) { attributes.set(n, v); }, getAttribute(n) { return attributes.get(n) ?? null; }, removeAttribute(n) { attributes.delete(n); } });
  }
  const get = (id) => elements.get(id);
  get('measure').value = 'OR';
  const context = vm.createContext({ window: {}, document: { getElementById: get, querySelectorAll: () => [] } });
  vm.runInContext(read('hub/shared/csv-upload.js'), context);
  const alm = context.window.alm, parseCSV = alm.csvUpload.parse;
  alm.csvUpload = () => {}; alm.csvUpload.parse = parseCSV;
  alm.analysisLifecycle = (run) => function (...a) { return run.apply(this, a); };
  for (const name of ['plotExport', 'axisControls', 'resultsExport', 'tooltips']) alm[name] = () => {};
  alm.urlState = Object.assign(() => {}, { read: () => ({}), write() {} });
  alm.resetUndo = Object.assign(() => {}, { snapshot() {} });
  vm.runInContext(pageCode, context);
  return context.window;
}
const page = loadPage(), L = page.__mhPetoLoo;
const rowsOf = (s) => s.e1.map((_, i) => ({ e1: s.e1[i], n1: s.n1[i], e2: s.e2[i], n2: s.n2[i], label: 'S' + (i + 1) }));
const subset = (rows, name) => name === 'full' ? rows : name.startsWith('loo') ? rows.filter((_, i) => i !== +name.slice(3) - 1) : rows.slice(0, +name.slice(3));
const plain = (x) => JSON.parse(JSON.stringify(x));
// Tolerances, fixed before comparing: closed-form quantities 1e-9 relative to max(1, |R|); iterative tau^2 (REML, PM) and what
// follows from it 1e-7 (R was run with control threshold = tol = 1e-12).
const near = (a, b, tol, what) => {
  if (b === null || b === undefined) return;
  assert.ok(typeof a === 'number' && Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);
};

test('fixture: meta 8.3-0 / metafor 4.8-0, 40 zero-cell sets, fresh fits of every subset', () => {
  assert.equal(fixture.provenance.meta, '8.3.0'); assert.equal(fixture.provenance.metafor, '4.8.0');
  assert.equal(fixture.sets.length, 40);
  for (const s of fixture.sets) {
    const rows = rowsOf(s);
    assert.ok(rows.some((r) => r.e1 === 0 || r.e2 === 0 || r.e1 === r.n1 || r.e2 === r.n2), `set ${s.id} has a zero cell`);
    assert.equal(Object.keys(s.ref).length, 1 + 2 * rows.length);
  }
  assert.ok(fixture.sets.filter((s) => rowsOf(s).some((r) => r.e1 === 0 && r.e2 === 0)).length >= 10, 'double-zero tables are present');
});

test('rows 9, 10, 12: Mantel-Haenszel and Peto lines of all tables, every leave-one-out set and every cumulative set equal a fresh R fit', () => {
  let n = 0;
  for (const s of fixture.sets) for (const [name, ref] of Object.entries(s.ref)) {
    const sub = subset(rowsOf(s), name);
    for (const sm of ['OR', 'RR', 'RD']) {
      const tag = `set ${s.id} ${name} ${sm}`, a = L.analyse(sub, sm), rm = ref.rmamh[sm];
      if (!rm.err) { near(a.mhFit.beta, rm.b, 1e-9, tag + ' MH estimate'); near(a.mhFit.se, rm.se, 1e-9, tag + ' MH SE'); near(a.het.mh.QE, rm.QE, 1e-8, tag + ' Q'); n++; }
      // the "meta default" line (0.5 inside the MH sums, double-zero tables left out) against a fresh metabin
      const md = ref.meta[sm].REML;
      if (!md.err && md.tec !== null) { near(a.conv.metaDefault.beta, md.tec, 1e-9, tag + ' metabin TE.common'); near(a.conv.metaDefault.se, md.sec, 1e-9, tag + ' metabin seTE.common'); n++; }
      if (sm === 'OR' && !ref.peto.err) { near(a.petoFit.beta, ref.peto.b, 1e-9, tag + ' Peto'); near(a.petoFit.se, ref.peto.se, 1e-9, tag + ' Peto SE'); near(a.het.peto.QE, ref.peto.QE, 1e-8, tag + ' Peto Q'); n++; }
    }
  }
  assert.ok(n > 2500, `${n} comparisons`);
});

test('rows 9, 10: a leave-one-out row is the fresh analysis of the other tables, and the last cumulative set is the full analysis', () => {
  for (const s of fixture.sets) {
    const rows = rowsOf(s);
    for (const sm of ['OR', 'RR', 'RD']) {
      const loo = L.leaveOneOut(rows, sm);
      assert.equal(loo.rows.length, rows.length);
      loo.rows.forEach((r, i) => {
        const fresh = L.analyse(rows.filter((_, j) => j !== i), sm);
        assert.deepEqual(plain(r.mh), plain(Object.assign({}, fresh.mhFit, fresh.het.mh)), `set ${s.id} ${sm} omit ${i + 1}`);
        if (sm === 'OR' && fresh.petoFit) assert.deepEqual(plain(r.peto), plain(Object.assign({}, fresh.petoFit, fresh.het.peto)), `set ${s.id} Peto omit ${i + 1}`);
        assert.equal(r.mh.k, rows.length - 1, 'every remaining table is counted, zero cells included');
      });
      assert.deepEqual(plain(L.analyse(subset(rows, 'cum' + rows.length), sm)), plain(L.analyse(rows, sm)));
    }
  }
});

test('rows 9, 10, 107: random-effects lines (REML, DL, PM) of every subset equal a fresh metabin, whatever was fitted before', () => {
  let n = 0;
  for (const s of fixture.sets) for (const [name, ref] of Object.entries(s.ref)) {
    const sub = subset(rowsOf(s), name);
    for (const sm of ['OR', 'RR', 'RD']) for (const mt of ['REML', 'DL', 'PM']) {
      const r = ref.meta[sm][mt], tag = `set ${s.id} ${name} ${sm} ${mt}`;
      if (r.err || r.ter === null) continue;
      const f = M.fit(sub, { sm, method: mt }), tol = mt === 'DL' ? 1e-9 : 1e-7;
      assert.equal(f.k, r.k, tag + ' k (zero-cell tables kept, double-zero tables left out as metabin does)');
      near(f.te, r.ter, tol, tag + ' TE.random'); near(f.se, r.ser, tol, tag + ' seTE.random');
      if (f.k >= 2) { near(f.tau2, r.tau2, tol, tag + ' tau2'); near(f.Q, r.Q, 1e-8, tag + ' Q'); near(f.I2, r.I2, 1e-8, tag + ' I2'); }
      n++;
    }
  }
  assert.ok(n > 3500, `${n} fits`);
});

test('row 107: DL chosen after REML is the fresh DL fit, not the fit R returns from update()', () => {
  const d = misc.row107, rows = d.e1.map((_, i) => ({ e1: d.e1[i], n1: d.n1[i], e2: d.e2[i], n2: d.n2[i] }));
  assert.ok(Math.abs(d.update.tau2 - d.fresh.tau2) > 0.01, 'R: update() and a fresh fit differ on this input');
  M.fit(rows, { sm: 'OR', method: 'REML' });
  const f = M.fit(rows, { sm: 'OR', method: 'DL' });
  near(f.tau2, d.fresh.tau2, 1e-9, 'tau2'); near(f.Q, d.fresh.Q, 1e-9, 'Q'); near(f.te, d.fresh.te, 1e-9, 'TE'); near(f.se, d.fresh.se, 1e-9, 'SE');
  assert.deepEqual(plain(M.fit(rows, { sm: 'OR', method: 'DL' })), plain(f), 'the same call gives the same result');
});

test('row 36: the Cochran-Mantel-Haenszel statistic equals base R mantelhaen.test(correct = FALSE)', () => {
  let n = 0;
  for (const s of fixture.sets) for (const [name, ref] of Object.entries(s.ref)) {
    if (ref.cmh === null) continue; // one stratum, or no events: mantelhaen.test stops
    near(L.analyse(subset(rowsOf(s), name), 'OR').het.assoc.MH, ref.cmh, 1e-9, `set ${s.id} ${name} CMH`); n++;
  }
  assert.ok(n > 300, `${n} comparisons`);
  // the register's own contrast on the first set: meta's Q.CMH is not the CMH statistic, the page's value is
  const a = L.analyse(rowsOf(fixture.sets[0]), 'OR').het.assoc.MH;
  near(a, misc.row36.mantelhaen, 1e-12, 'CMH'); assert.ok(Math.abs(a - misc.row36.meta_Q_CMH) > 0.05);
});

test('row 104: one table with a zero cell: nothing is pooled, and the study row and the meta-default line agree', () => {
  const one = [{ e1: 0, n1: 20, e2: 3, n2: 20, label: 'A' }];
  assert.ok(Math.abs(misc.row104.se_study - misc.row104.se_common) > 1e-4, 'R: study SE and "pooled" SE differ for this table');
  const f = M.fit(one, { sm: 'RR' });
  assert.equal(f.k, 1); assert.ok(Number.isNaN(f.tau2)); near(f.te, misc.row104.te, 1e-12, 'study log RR'); near(f.se, misc.row104.se_study, 1e-12, 'study SE');
  near(f.seClassic, f.studies[0].se, 0, 'the one-study line repeats the study SE');
  const a = L.analyse(one, 'RR');
  assert.equal(a.mhFit.beta, null, 'the MH risk ratio of one table with no events in a group is not estimable');
  near(a.conv.metaDefault.se, a.conv.iv.se, 1e-12, 'the two convention lines agree for one table');
  assert.equal(L.leaveOneOut(one, 'RR').refused.includes('at least 3 tables'), true);
});

test("rows 87, 88: L'Abbe plot values are finite with zero cells and its curve is the inverse-variance estimate", () => {
  for (const s of fixture.sets) for (const m of ['OR', 'RR']) {
    const rows = rowsOf(s), lb = Diag.labbe(rows.map((r) => ({ ai: r.e1, bi: r.n1 - r.e1, ci: r.e2, di: r.n2 - r.e2 })), { measure: m, method: 'FE' });
    assert.equal(lb.points.length, rows.length, 'one point per table, in table order');
    lb.points.forEach((p, i) => { assert.equal(p.pt, rows[i].e1 / rows[i].n1); assert.equal(p.pc, rows[i].e2 / rows[i].n2); });
    assert.ok(Number.isFinite(lb.logEff) && lb.curve.length > 10 && lb.curve.every((q) => Number.isFinite(q.pt)));
    near(lb.logEff, L.analyse(rows, m).conv.iv.beta, 1e-12, `set ${s.id} ${m} curve`);
  }
});
