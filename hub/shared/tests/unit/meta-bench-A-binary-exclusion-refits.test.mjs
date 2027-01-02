// Bench: the faults registered for R package meta (r-package-bug-registers/meta_register.csv, written for meta 9.0-0),
// lane A: analyses that leave studies out or refit after a change must use the retained studies and nothing else.
//   row 1      exclude = is ignored when the common tau^2 across subgroups is estimated
//   rows 9-12  refits (leave-one-out, cumulative, a changed method) reuse stored continuity corrections
//   (rows 70-72, 106 neighbours) odd values in an exclude column or a row selection
// Pages: cumulative-subgroup (extended panel with an exclude column; subgroup tests with a common tau^2; cumulative
// estimators), fragility (every step refits tables whose zero cells come and go), analyse-my-data (binary input with
// zero cells), rare-events-glmm (optional tools: row selection).
// References: FRESH metafor 4.8-0 / meta 8.3-0 fits of the retained studies (R 4.5.1 in webR);
// fixtures/meta-bench-A-binary-effects.json and -misc.json, made by meta-bench-A-binary.R (MB_PART=effects, misc).
// What a pass means: the pages do not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const core = require('../../../../shared/ma-core.js'); globalThis.AlmMaCore = core;
const Sub = require('../../../../cumulative-subgroup/subgroup-tests.js');
const Cum = require('../../../../cumulative-subgroup/cumulative-estimators.js');
const Frag = require('../../../../shared/fragility.js');
const Ama = require('../../../../shared/analyse-my-data.js');
const Glmm = require('../../../../rare-events-glmm/parity-b1.js');
const eff = JSON.parse(read('hub/shared/tests/fixtures/meta-bench-A-binary-effects.json'));
const misc = JSON.parse(read('hub/shared/tests/fixtures/meta-bench-A-binary-misc.json'));
const zero = JSON.parse(read('hub/shared/tests/fixtures/meta-bench-A-binary-zero-cells.json'));
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);

// The extended-analysis engine of cumulative-subgroup lives in the page (window.AlmCsx).
const csxCode = [...read('cumulative-subgroup/index.html').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((c) => c.includes('global.AlmCsx = Object.freeze'));
const win = { AlmMaCore: core }; vm.runInNewContext(csxCode, { window: win });
const Csx = win.AlmCsx;

test('row 1 analogue: a row with exclude = 1 changes nothing but its own absence (cumulative and subgroup views, six estimators), and the retained fit equals R', () => {
  const strip = (r) => JSON.stringify(r, (k, v) => (k === 'members' || k === 'id' || k === 'label') ? undefined : v);
  let n = 0, nR = 0;
  for (const s of eff.sets) {
    const k = s.yi.length; if (k < 4) continue;
    for (const method of ['FE', 'DL', 'PM', 'HE', 'HS', 'SJ']) for (let ex = 0; ex < k; ex++) {
      const rows = s.yi.map((y, i) => ({ label: 'S' + (i + 1), est: y, se: s.sei[i], group: i % 2 ? 'b' : 'a', year: 2000 + ((i * 7) % k), exclude: i === ex ? 1 : 0 }));
      const csv = (rs, withEx) => 'label,est,se,group,year' + (withEx ? ',exclude' : '') + '\n' + rs.map((r) => [r.label, r.est, r.se, r.group, r.year].concat(withEx ? [r.exclude] : []).join(',')).join('\n');
      for (const view of ['cumulative', 'subgroup']) {
        const opt = { format: 'se', view, order: 'year', method }, tag = `set ${s.id} ${method} exclude ${ex + 1} ${view}`;
        let A, B, ea, eb; try { A = Csx.analyze(csv(rows, true), opt); } catch (e) { ea = e.message; } try { B = Csx.analyze(csv(rows.filter((r) => !r.exclude), false), opt); } catch (e) { eb = e.message; }
        assert.equal(ea, eb, tag + ' (refused alike)'); n++; if (ea) continue;
        assert.deepEqual(Array.from(A.excluded), [ex]);
        const a = view === 'cumulative' ? A.steps : A.groups.concat([A.overall]), b = view === 'cumulative' ? B.steps : B.groups.concat([B.overall]);
        assert.equal(strip(a), strip(b), tag);
        const R = s.ref['loo' + (ex + 1)][method === 'FE' ? 'EE' : method], last = view === 'cumulative' ? A.steps[A.steps.length - 1] : A.overall;
        if (R && !R.err) { assert.equal(last.k, R.k, tag); near(last.est, R.b, 1e-8, tag + ' estimate'); near(last.se, R.se, 1e-8, tag + ' SE'); nR++; }
      }
    }
  }
  assert.ok(n > 1000 && nR > 400, `${n} pairs, ${nR} checked against R`);
});

test('rows 70-72, 106 neighbours: exclude accepts 0, 1 or empty only; a short row is refused, never recycled', () => {
  const run = (v) => Csx.analyze('label,est,se,exclude\nA,0.1,0.1,' + v + '\nB,0.2,0.1,0\nC,0.3,0.1,0', { format: 'se', view: 'cumulative', order: 'row', method: 'DL' });
  assert.deepEqual(Array.from(run('').excluded), []); assert.deepEqual(Array.from(run('0').excluded), []); assert.deepEqual(Array.from(run('1').excluded), [0]);
  for (const v of ['TRUE', 'NA', '2', 'yes', '-1', '0.5']) assert.throws(() => run(v), /exclude must be 0, 1 or empty/, v);
  assert.throws(() => Csx.analyze('label,est,se,exclude\nA,0.1,0.1,1\nB,0.2,0.1\nC,0.3,0.1,0\nD,0.3,0.1,0', { format: 'se', view: 'cumulative', order: 'row', method: 'DL' }), /Row 2: expected 4 fields, found 3/);
  assert.throws(() => Csx.analyze('label,est,se,exclude\nA,0.1,0.1,1\nB,0.2,0.1,1\nC,0.3,0.1,0', { format: 'se', view: 'cumulative', order: 'row', method: 'DL' }), /Fewer than 2 rows remain/);
});

test('row 1: common tau^2 across subgroups of the retained studies equals a fresh metabin(tau.common = TRUE); R with exclude = gives another value', () => {
  const d = misc.row1, keep = d.yi.map((_, i) => i).filter((i) => i !== d.excluded_index - 1);
  assert.ok(Math.abs(d.exclude_route.tau2 - d.fresh.tau2) > 0.1, 'R: tau^2 with exclude = is not the tau^2 of the retained studies');
  const r = Sub.analyze(keep.map((i) => ({ label: 'S' + (i + 1), yi: d.yi[i], vi: d.sei[i] ** 2, group: d.group[i] })), { method: 'REML', tau: 'common', ci: 'classic' });
  near(r.tau2, d.fresh.tau2, 1e-7, 'common tau2');
  r.groups.forEach((g, j) => { near(g.est, d.fresh.te[j], 1e-7, 'subgroup estimate ' + g.name); near(g.se, d.fresh.se[j], 1e-7, 'subgroup SE ' + g.name); });
  near(r.between.Q, d.fresh.Qb, 1e-6, 'Q between');
  assert.ok(Math.abs(r.tau2 - d.exclude_route.tau2) > 0.1);
});

test('rows 9, 10 analogue: cumulative estimators: each step is a fresh fit, and the last step is the full analysis', () => {
  let n = 0;
  for (const s of eff.sets) for (const method of ['REML', 'DL', 'PM']) {
    const studies = s.yi.map((y, i) => ({ label: 'S' + (i + 1), yi: y, vi: s.sei[i] ** 2, year: i }));
    const r = Cum.analyze(studies, { method, ci: 'classic' }), steps = r.steps || r.rows;
    assert.equal(steps.length, studies.length);
    steps.forEach((x, i) => { const R = s.ref['cum' + (i + 1)][method]; if (R.err) return; const est = x.est ?? x.mu ?? x.te;
      near(est, R.b, 1e-7, `set ${s.id} ${method} step ${i + 1}`); if (i > 0) near(x.tau2, R.tau2, 1e-7, `set ${s.id} ${method} step ${i + 1} tau2`); n++; });
    const R = s.ref.full[method], last = steps[steps.length - 1];
    if (!R.err) near(last.est ?? last.mu ?? last.te, R.b, 1e-7, `set ${s.id} ${method} last step = full`);
  }
  assert.ok(n > 300, `${n} steps`);
});

test('rows 9-12 analogue: fragility refits recompute the 0.5 correction at every step (tables whose zero cells come and go)', () => {
  let cross = 0;
  const sig = (q) => q.lb > 0 || q.ub < 0;
  for (const c of misc.fragility) {
    const studies = c.e1.map((_, i) => ({ e1: c.e1[i], n1: c.n1[i], e0: c.e2[i], n0: c.n2[i] }));
    const r = Frag.fragility(studies, { measure: c.measure }), tag = `${c.id} ${c.measure}`;
    const a = c.e1.slice(), b = c.e2.slice(); let prevA = a.slice(), prevB = b.slice();
    for (const m of r.modifications) { prevA = a.slice(); prevB = b.slice(); if (m.arm === 'control') b[m.study - 1] += m.dir; else a[m.study - 1] += m.dir; }
    assert.deepEqual([a, b], [c.last.e1, c.last.e2], tag + ': the tables reached are those the R reference was made for');
    assert.deepEqual([prevA, prevB], [c.prev.e1, c.prev.e2], tag + ' (step before)');
    near(r.pooled.est, c.R.orig.b, 1e-8, tag + ' pooled'); near(r.pooled.lo, c.R.orig.lb, 1e-8, tag + ' lower'); near(r.pooled.hi, c.R.orig.ub, 1e-8, tag + ' upper');
    assert.notEqual(sig(c.R.last), sig(c.R.orig), tag + ': metafor agrees that the last table has the other significance');
    if (r.FI > 1) assert.equal(sig(c.R.prev), sig(c.R.orig), tag + ': and that one change fewer does not');
    if (a.some((v, j) => (v === 0) !== (c.e1[j] === 0)) || b.some((v, j) => (v === 0) !== (c.e2[j] === 0))) cross++;
  }
  assert.ok(misc.fragility.length >= 45 && cross >= 20, `${cross} of ${misc.fragility.length} paths create or remove a zero cell`);
});

test('analyse-my-data: binary input with zero cells equals rma(measure, counts, REML, Knapp-Hartung) on all 40 zero-cell sets', () => {
  let n = 0;
  for (const s of zero.sets) {
    const text = 'study,events1,n1,events0,n0\n' + s.e1.map((_, j) => `S${j + 1},${s.e1[j]},${s.n1[j]},${s.e2[j]},${s.n2[j]}`).join('\n');
    const table = Ama.parseTable(text), det = Ama.detect(table), ref = misc.rma_counts.find((x) => x.id === s.id);
    assert.equal(det.type, 'binary');
    for (const m of ['OR', 'RR', 'RD']) {
      const r = ref[m], tag = `set ${s.id} ${m}`; if (r.err) continue;
      const fx = Ama.toEffects(table, det, { measure: m });
      assert.equal(fx.studies.length, r.k, tag + ': every table is used, double-zero ones included (metafor drop00 = FALSE)'); assert.equal(fx.dropped.length, 0);
      const a = Ama.analyse(fx, { knhaFloor: false }); // the R reference is the plain test = "knha"; the floor has its own test (r6-analyse-floor)
      near(a.mu, r.b, 1e-7, tag + ' estimate'); near(a.se, r.se, 1e-6, tag + ' SE'); near(a.lo, r.lb, 1e-6, tag + ' lower'); near(a.hi, r.ub, 1e-6, tag + ' upper'); near(a.tau2, r.tau2, 1e-6, tag + ' tau2'); near(a.Q, r.QE, 1e-8, tag + ' Q'); n++;
    }
  }
  assert.ok(n >= 115, `${n} analyses`);
});

test('rare-events-glmm optional tools: a row selection is the fit of those rows (order and repeats do not matter); bad selections are refused', () => {
  const txt = 'S1, 0, 20, 3, 20\nS2, 2, 30, 5, 30\nS3, 0, 25, 0, 25\nS4, 4, 40, 9, 40\nS5, 1, 50, 0, 50\nS6, 6, 60, 12, 60';
  const D = Object.fromEntries(Glmm.controls.filter((c) => c.key !== 'subset').map((c) => [c.key, c.choices ? c.choices[0][0] : (c.value || '')]));
  const pick = (ix) => txt.split('\n').filter((_, i) => ix.includes(i + 1)).join('\n');
  const sels = { '1,2,3,4,5,6': '', '1,2,4,5,6': '5,1,2,4,6', '2,4,6': '6,4,2', '1,3,5,6': '1, 3, 5, 6, 6' };
  for (const g of misc.glmm_umfs) {
    const sel = sels[g.rows.join(',')]; assert.notEqual(sel, undefined);
    for (const model of ['UM.FS', 'CM.AL', 'CM.EL']) {
      const a = Glmm.analyze(txt, { model, mapping: 'totals', subset: sel, ...D }), b = Glmm.analyze(pick(g.rows), { model, mapping: 'totals', subset: '', ...D });
      assert.equal(a.logOR, b.logOR, `${model} rows ${g.rows}`); assert.equal(a.standardErrorLogOR, b.standardErrorLogOR); assert.equal(a.selectedRows, g.rows.length);
      if (model === 'UM.FS') { near(a.logOR, g.b, 1e-6, `UM.FS rows ${g.rows} vs rma.glmm`); near(a.standardErrorLogOR, g.se, 1e-5, `UM.FS SE rows ${g.rows}`); assert.equal(a.fittedRows, g.k); }
    }
  }
  for (const sel of ['0', '7', '1,,3', '1;2;3', '2-4', '1.5', 'a', '-1', '1 2 3']) assert.throws(() => Glmm.analyze(txt, { model: 'UM.FS', mapping: 'totals', subset: sel, ...D }), /Subset row .* is outside 1\.\.6/, sel);
});
