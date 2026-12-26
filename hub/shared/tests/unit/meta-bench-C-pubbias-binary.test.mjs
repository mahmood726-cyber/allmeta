// Bench against the register of faults found in R package meta (audited 9.0-0; reproduced here in meta 8.3-0, webR).
// Rows 39-42 (small-study tests and trim and fill on two-by-two data with unequal arms, excluded or missing studies):
//   39  Harbord test for risk ratios uses a variance valid only for equal arms
//   40  Schwarzer test: the reference odds ratio includes excluded studies
//   41  trim and fill: counts misaligned with studies when studies are excluded
//   42  trim and fill: exclusion plus a missing study duplicates a real study
// pubbias-tests has one way of leaving studies out: its study-set rule (a study with no events in either group, or
// events in everyone, is excluded before every test). The pins below check that every test on the page, and both
// trim-and-fill routes, give the value R gives when those rows are REMOVED from the data, wherever the rows sit;
// that Harbord's test with unequal arms equals the hand formula of Harbord 2006; and that a missing count refuses
// the input instead of shifting rows. The page has no Harbord test for risk ratios (row 39 itself: not offered).
// Reference: fixtures/meta-bench-C-pubbias-binary.json, written by meta-bench-C-pubbias-binary.R (routes named there).
// These pins say the page does not show these specific faults on the tested inputs, nothing wider.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const F = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-C-pubbias-binary.json', import.meta.url), 'utf8'));
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const MB = require('../../../../pubbias-tests/metabias-binary.js');
const TO = require('../../../../pubbias-tests/trimfill-options.js');
const E = loadPage('pubbias-tests/index.html', { shared: ['shared/ma-core.js', 'shared/selmodel.js'], pick: (s) => s.includes('__almPubBiasEngine') }).ctx.__almPubBiasEngine;

const dropped = (c) => [].concat(c.dropped); // a single index is written as a scalar by the R script
const text = (rows) => rows.map((r) => r.join(' ')).join('\n');
const near = (a, b, tol, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);

test('fixture: meta 8.3-0 shows rows 39 and 40 on the register data; the reference routes do not', () => {
  assert.equal(F.provenance.meta, '8.3.0');
  const m = F.meta_8_3_0_on_register_rows, byId = Object.fromEntries(F.cases.map((c) => [c.id, c]));
  // Row 39: meta's risk-ratio Harbord statistic with unequal arms (0.0137) is not the hand formula (0.0590).
  assert.ok(Math.abs(m.row39_meta_harbord_RR_unequal - 0.0136934) < 1e-6);
  assert.ok(Math.abs(byId['register-unequal'].ref.harbordRR.statistic - 0.0589969) < 1e-6);
  assert.ok(Math.abs(byId['register-unequal'].ref.harbordRR_meta.statistic - m.row39_meta_harbord_RR_unequal) < 1e-12);
  // Row 40: exclude = c(5, 9) gives -1.0513, removing the two rows gives -0.7509.
  assert.ok(Math.abs(m.row40_meta_schwarzer_exclude_5_9 - -1.0513150) < 1e-6);
  assert.ok(Math.abs(m.row40_meta_schwarzer_removed_5_9 - -0.7509393) < 1e-6);
  assert.ok(F.cases.length >= 60 && F.cases.filter((c) => dropped(c).length).length >= 30);
});

test('rows 39-40: every two-by-two test equals R on the rows that are left after the study-set rule', () => {
  let n = 0;
  for (const c of F.cases) {
    const set = E.analysisSet(true, text(c.rows)), rows = set.rows, R = c.ref, tag = c.id;
    assert.deepEqual(Array.from(set.excluded, (x) => x.line - 1), dropped(c), `${tag} excluded lines`);
    assert.equal(rows.length, R.k, `${tag} k`);
    rows.forEach((r, i) => { near(r.te, R.te[i], 1e-12, `${tag} logOR ${i}`); near(r.se, R.se[i], 1e-12, `${tag} SE ${i}`); });
    // counts stay attached to their own study (row 41's class: effects and counts from different rows)
    const kept = c.rows.filter((_, i) => !dropped(c).includes(i));
    rows.forEach((r, i) => assert.deepEqual([r.e1, r.n1, r.e2, r.n2], kept[i], `${tag} counts of study ${i}`));
    const h = E.harbordTest(rows), p = E.petersTest(rows), eg = E.eggerGeneric(rows), bg = E.beggMazumdar(rows), ts = E.thompsonSharp(rows);
    near(h.statistic, R.harbordOR.statistic, 1e-9, `${tag} Harbord t`); near(h.p, R.harbordOR.p, 1e-9, `${tag} Harbord p`);
    near(h.statistic, R.harbordOR_meta.statistic, 1e-9, `${tag} Harbord t (meta, odds ratio)`);
    near(p.statistic, R.peters.statistic, 1e-9, `${tag} Peters t`); near(p.p, R.peters.p, 1e-9, `${tag} Peters p`);
    near(eg.statistic, R.egger.statistic, 1e-9, `${tag} Egger t`); near(eg.p, R.egger.p, 1e-9, `${tag} Egger p`);
    near(bg.tau, R.begg.tau, 1e-12, `${tag} Begg tau`); near(bg.p, R.begg.p, 1e-9, `${tag} Begg p`);
    near(ts.statistic, R.thompson.statistic, 1e-5, `${tag} Thompson-Sharp z`);
    const more = MB.compute(rows, E.parseBinary(text(c.rows))).tests;
    for (const [key, ref] of [['schwarzer', R.schwarzer], ['deeks', R.deeks], ['pustejovsky', R.pustejovsky]]) {
      if (ref.error || ref.statistic === null) { assert.notEqual(more[key].status, 'ok', `${tag} ${key}: R gives no statistic`); continue; }
      assert.equal(more[key].status, 'ok', `${tag} ${key}: ${more[key].reason}`);
      near(more[key].values.statistic, ref.statistic, 1e-8, `${tag} ${key}`); near(more[key].values.p, ref.p, 1e-8, `${tag} ${key} p`);
    }
    n++;
  }
  assert.equal(n, F.cases.length);
});

test('row 40: the uninformative rows change no statistic, wherever they are placed', () => {
  const c = F.cases.find((x) => x.id === 'register'), base = c.rows;
  const stat = (rows) => {
    const s = E.analysisSet(true, text(rows)).rows, m = MB.compute(s).tests;
    return [E.harbordTest(s).statistic, E.petersTest(s).statistic, E.eggerGeneric(s).statistic, E.beggMazumdar(s).tau, E.thompsonSharp(s).statistic,
      m.schwarzer.values.statistic, m.deeks.values.statistic, m.macaskill.values.statistic, m.pustejovsky.values.statistic, m.rucker.values.statistic, E.trimFill(s).est];
  };
  const want = stat(base);
  for (const extra of [[0, 30, 0, 500], [25, 25, 400, 400]]) for (let pos = 0; pos <= base.length; pos++) {
    const rows = base.slice(0, pos).concat([extra], base.slice(pos));
    assert.deepEqual(stat(rows), want, `uninformative row ${extra} at line ${pos + 1}`);
  }
});

test('row 39: Harbord with unequal arms is the hand formula, and is not meta\'s risk-ratio value', () => {
  const c = F.cases.find((x) => x.id === 'register-unequal'), h = E.harbordTest(E.analysisSet(true, text(c.rows)).rows);
  near(h.statistic, 0.34765945838583, 1e-10, 'Harbord t, n1 three times n2');
  assert.ok(Math.abs(h.statistic - F.meta_8_3_0_on_register_rows.row39_meta_harbord_RR_unequal) > 0.3);
  assert.match(h.applicable, /log-OR/); // the page labels the scale it computed on; it offers no risk-ratio Harbord
});

test('rows 41-42: both trim-and-fill routes equal R on the remaining rows; a missing count refuses the input', () => {
  for (const c of F.cases) {
    const rows = E.analysisSet(true, text(c.rows)).rows, yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se), R = c.ref;
    const main = E.trimFill(rows);
    assert.equal(main.k0, R.trimfill_metafor.k0, `${c.id} main k0`); assert.equal(main.k, R.k);
    near(main.est, R.trimfill_metafor.est, 1e-5, `${c.id} main estimate`); near(main.se, R.trimfill_metafor.se, 1e-5, `${c.id} main SE`);
    const mf = TO.trimfill(yi, vi, { method: 'REML', estimator: 'L0', side: 'auto' });
    assert.equal(mf.k0, R.trimfill_metafor.k0, `${c.id} panel k0`); assert.equal(mf.side, R.trimfill_metafor.side, `${c.id} side`);
    // The panel iterates REML to 1e-12; rma.uni stops at its default 1e-5, so the two estimates differ by up to ~1e-5.
    near(mf.fit.est, R.trimfill_metafor.est, 1e-4, `${c.id} panel estimate`);
    assert.equal(mf.filled.length, mf.k0); assert.equal(mf.kAll, R.k + mf.k0);
    const mt = TO.metaTrimfill(yi, vi, { type: 'L', methodTau: 'REML' });
    assert.equal(mt.k0, R.trimfill_meta.k0, `${c.id} meta-route k0`); assert.equal(mt.kAll, R.trimfill_meta.k);
    near(mt.random.est, R.trimfill_meta.est, 1e-4, `${c.id} meta-route estimate`);
    // R on clean data returns k distinct labels; the page fills exactly k0 mirror images and never repeats a study.
    assert.equal(R.trimfill_meta.n_labels, R.trimfill_meta.k);
    assert.equal(mt.filled.length, mt.k0);
  }
  const c = F.cases[0];
  for (const bad of ['NA', '', '.', 'x']) {
    const lines = c.rows.map((r) => r.join(' ')); lines[3] = `7 60 ${bad} 66`.replace(/\s+/g, ' ').trim();
    assert.throws(() => E.analysisSet(true, lines.join('\n')), /Input not used[\s\S]*line 4/, `missing count "${bad}" must refuse, naming the line`);
  }
});
