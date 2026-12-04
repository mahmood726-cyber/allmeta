// [B4] nma-inconsistency, KNOWN_BUGS B22. Runs the page's own engine (inline script of
// nma-inconsistency/index.html) and its plus-core / plus-netsplit modules in node:vm through the
// existing dependency-free harness (nma-inconsistency/tests/numerics-harness.mjs), and compares
// with netmeta 3.6.1 (tests/fixtures/b4-nma-inconsistency-reference.R -> .json).
//  (a) Treatment names containing " vs ": "A" vs "B combo vs C" and "A vs B combo" vs "C" must stay
//      two comparisons with two labels, in the node-split table and in every panel joined by label.
//  (b) Unit changes, same network with plain names A-D (effects and SEs times 100, 0.01, 3e7): DL tau2 must scale by the factor squared,
//      estimates by the factor, and z, p, Q, I2 and every verdict must not change.
// Note: at x1e8 the page refuses these data as a singular fit (absolute 1e-14 pivot in invert());
// that is a separate unit dependence, outside B22, and is not tested here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { harness, engine } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-nma-inconsistency-reference.json', root), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const TOL = 1e-9;
// Native-R check of the exported script: opt-in, set RSCRIPT to the Rscript executable (about 1 min).
const RSCRIPT = process.env.RSCRIPT;
const near = (a, b, what) => assert.ok(Number.isFinite(a) && rel(a, b) <= TOL, `${what}: page ${a}, reference ${b}`);
const nearP = (a, b, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= TOL, `${what}: page ${a}, reference ${b}`);
// (b) uses the same network with plain names (same code-unit order, same reference treatment), so
// that its failures can only come from the units, not from the labels of (a).
const PLAIN = { 'A': 'A', 'A vs B combo': 'B', 'B combo vs C': 'C', 'C': 'D' };
const name = (t, plain) => plain ? PLAIN[t] : t;
const text = (s, plain = false) => ref.rows.map(r => [name(r.A, plain), name(r.B, plain), r.te * s, r.se * s, r.study].join(',')).join('\n');
const plainRef = R => ({ ...R,
  network: Object.fromEntries(Object.entries(R.network).map(([t, v]) => [PLAIN[t], v])),
  splits: R.splits.map(x => ({ ...x, a: PLAIN[x.a], b: PLAIN[x.b], label: `${PLAIN[x.a]} vs ${PLAIN[x.b]}` })) });
const refCase = (scale, model) => ref.cases.find(c => c.scale === scale && c.model === model);

const netsplitCode = readFileSync(new URL('nma-inconsistency/plus-netsplit.js', root), 'utf8');

function load(model, scale, plain = false) {
  const { c, elements } = harness();
  // plus-netsplit.js: the page's own module; its render target #plus-ns-more is absent here,
  // so only its pure compute() is exercised.
  vm.runInContext(netsplitCode, c, { filename: 'nma-inconsistency/plus-netsplit.js' });
  elements.get('f-model').value = model;
  c.__almIncoLoad(text(scale, plain));
  const r = c._almLastInco();
  assert.notEqual(r.status, 'refused', `x${scale} ${model} refused: ${r.reason}`);
  return { c, r };
}
const netsplitCompute = (c, scale, plain = false) => c.AlmIncoNetsplit.compute(c.parse(text(scale, plain)), c._almLastInco());

function checkSplits(r, R, where) {
  const labels = r.nodeSplit.map(s => s.comparison);
  assert.equal(new Set(labels).size, labels.length, `${where}: node-split labels must be distinct, got ${JSON.stringify(labels)}`);
  assert.equal(r.nodeSplit.length, R.splits.length, `${where}: number of node-splits`);
  for (const s of R.splits) {
    const m = r.nodeSplit.filter(x => x.comparison === s.label);
    assert.equal(m.length, 1, `${where}: exactly one page row for ${s.a} versus ${s.b} (label ${s.label}); page labels ${JSON.stringify(labels)}`);
    const p = m[0], w = `${where} ${s.label}`;
    near(p.direct.mean, s.direct, w + ' direct'); near(p.direct.se, s.direct_se, w + ' direct SE');
    near(p.indirect.mean, s.indirect, w + ' indirect'); near(p.indirect.se, s.indirect_se, w + ' indirect SE');
    near(p.diff, s.diff, w + ' difference'); near(p.seDiff, s.diff_se, w + ' difference SE');
    near(p.z, s.z, w + ' z'); nearP(p.p, s.p, w + ' p');
  }
}
function checkFit(r, R, where) {
  near(r.tau2, R.tau2, where + ' tau2');
  near(r.dbt.Q, R.global.Q, where + ' global Q'); assert.equal(r.dbt.df, R.global.df, where + ' global df');
  nearP(r.dbt.p, R.global.p, where + ' global p');
  const est = R.model === 'FE' ? r.estimates : r.estimatesRandom;
  for (const [t, v] of Object.entries(R.network)) {
    near(est[t].est, v.est, `${where} network estimate ${t}`); near(est[t].se, v.se, `${where} network SE ${t}`);
  }
  checkSplits(r, R, where);
}

// ---------------------------------------------------------------- (a) " vs " in treatment names
for (const model of ['FE', 'DL']) {
  test(`(a) ${model}: " vs " in treatment names gives six distinct node-splits matching netmeta`, () => {
    const { r } = load(model, 1);
    checkFit(r, refCase(1, model), `x1 ${model}`);
  });
}

test('(a) plus panel: graph, FE/DL/PM comparison and sensitivity keep all six comparisons apart', () => {
  const { c } = load('FE', 1);
  const P = c.AlmIncoPlusCore, E = engine(c), rows = c.parse(text(1));
  const fits = { FE: P.fitAll(E, rows, 'FE'), DL: P.fitAll(E, rows, 'DL'), PM: P.fitAll(E, rows, 'PM') };
  const FE = refCase(1, 'FE'), DL = refCase(1, 'DL');
  // Network graph: one edge per directly compared pair, its k and its node-split p.
  const edges = P.graphEdges(fits.FE, rows);
  assert.equal(edges.length, 6, 'graph has six direct comparisons');
  assert.equal(new Set(edges.map(e => e.comparison)).size, 6, 'graph edge labels are distinct');
  for (const s of FE.splits) {
    const e = edges.filter(x => x.comparison === s.label);
    assert.equal(e.length, 1, `one graph edge for ${s.label}`);
    assert.equal(e[0].k, s.k, `graph k for ${s.label}`); nearP(e[0].p, s.p, `graph p for ${s.label}`);
  }
  // FE / DL / PM comparison: one row per comparison with each model's own p.
  const C = P.compareFits(fits);
  assert.equal(C.status, 'ok');
  assert.equal(C.splits.length, 6, 'model comparison has six rows');
  for (const s of FE.splits) {
    const row = C.splits.find(x => x.comparison === s.label);
    assert.ok(row, `model comparison row for ${s.label}`);
    nearP(row.p.FE, s.p, `FE p for ${s.label}`);
    nearP(row.p.DL, DL.splits.find(x => x.label === s.label).p, `DL p for ${s.label}`);
  }
  // Sensitivity: comparing the full fit with itself must report no flips and no lost splits.
  const same = P.summarizeDrop(fits.FE, fits.FE, 'none', 0);
  assert.equal(same.splitFlips.length, 0, `no false flips: ${JSON.stringify(same.splitFlips)}`);
  assert.equal(same.splitLost.length, 0, `no lost splits: ${JSON.stringify(same.splitLost)}`);
  for (const s of FE.splits) nearP(same.splitP[s.label], s.p, `sensitivity full-data p for ${s.label}`);
});

test('(a) netsplit panel is computed (not refused as ambiguous) and matches netmeta', () => {
  for (const model of ['FE', 'DL']) {
    const { c } = load(model, 1);
    const N = netsplitCompute(c, 1), R = refCase(1, model);
    assert.equal(N.status, 'ok', `${model} netsplit panel: ${N.reason}`);
    assert.equal(N.splits.length, 6);
    for (const s of R.splits) {
      const m = N.splits.find(x => x.comparison === s.label);
      assert.ok(m, `netsplit panel row for ${s.label}`);
      assert.equal(m.k, s.k); near(m.direct.mean, s.direct, `${model} panel direct ${s.label}`);
      near(m.indirect.mean, s.indirect, `${model} panel indirect ${s.label}`);
    }
    near(N.het.I2, R.heterogeneity.I2, `${model} I2`);
  }
});

test('(a) exported self-verifying R script passes in R for " vs " names', { skip: RSCRIPT ? false : 'set RSCRIPT=<path to Rscript> to run the exported script in R' }, () => {
  for (const model of ['FE', 'DL']) {
    const { c } = load(model, 1);
    const P = c.AlmIncoPlusCore, rows = c.parse(text(1));
    const script = P.buildRScript({ rows, base: P.fitAll(engine(c), rows, model) }, { date: '2026-12-04' });
    const run = spawnSync(RSCRIPT, ['-'], { input: script, encoding: 'utf8', timeout: 120000 });
    assert.equal(run.status, 0, `${model} R script failed:\n${(run.stdout || '').split('\n').filter(l => /check|Mismatch|: app/.test(l)).join('\n')}\n${run.stderr}`);
    assert.match(run.stdout, /allmeta check: (\d+)\/\1 quantities match/);
  }
});

// ---------------------------------------------------------------- (b) measurement units
// x100 and x0.01 are compared with netmeta run at those units. At x3e7 netmeta's own output is
// not accurate: it departs from its x1 output by up to ~3e-4 in p, in the fixed-effect model too,
// where no tau2 is involved (recorded in the JSON and asserted below), so the x3e7 reference is
// netmeta at x1 with the exact unit transformation (tau2 x s^2; estimates and SEs x s; z, p, Q, df
// unchanged).
function scaledReference(model, s) {
  const R = refCase(1, model);
  return { model, tau2: R.tau2 * s * s, global: R.global, heterogeneity: R.heterogeneity,
    network: Object.fromEntries(Object.entries(R.network).map(([t, v]) => [t, { est: v.est * s, se: v.se * s }])),
    splits: R.splits.map(x => ({ ...x, direct: x.direct * s, direct_se: x.direct_se * s, indirect: x.indirect * s,
      indirect_se: x.indirect_se * s, diff: x.diff * s, diff_se: x.diff_se * s })) };
}
test('(b) netmeta itself: tau2 scales exactly at x100 and x0.01; at x3e7 its output drifts (so it is not used as the x3e7 reference)', () => {
  for (const model of ['FE', 'DL']) {
    for (const s of [100, 0.01]) near(refCase(s, model).tau2, refCase(1, model).tau2 * s * s, `netmeta ${model} tau2 x${s}`);
    const far = refCase(3e7, model), one = refCase(1, model);
    const drift = Math.max(...far.splits.map(x => Math.abs(x.p - one.splits.find(y => y.label === x.label).p)));
    assert.ok(drift > 1e-6 && drift < 1e-3, `${model}: netmeta x3e7 p drift ${drift}`);
    assert.ok(Math.abs(far.tau2 / 9e14 - one.tau2) / Math.max(1e-12, one.tau2) < 1e-3, `${model}: netmeta x3e7 tau2 within 1e-3 of x1 times s^2`);
  }
});
for (const model of ['FE', 'DL']) for (const scale of [100, 0.01, 3e7]) {
  test(`(b) ${model} x${scale}: tau2 x scale^2, estimates x scale (netmeta), z/p/Q/I2/verdicts unchanged`, () => {
    const base = load(model, 1, true), cur = load(model, scale, true);
    const r0 = base.r, r = cur.r, R = plainRef(scale === 3e7 ? scaledReference(model, scale) : refCase(scale, model));
    checkFit(r, R, `x${scale} ${model}`);
    near(r.tau2 / (scale * scale), r0.tau2, `page tau2 / scale^2 at x${scale}`);
    near(r.dbt.Q, r0.dbt.Q, 'global Q unchanged'); nearP(r.dbt.p, r0.dbt.p, 'global p unchanged');
    assert.equal(r.dbt.p < 0.05, r0.dbt.p < 0.05, 'global verdict unchanged');
    assert.equal(r.nodeSplit.length, r0.nodeSplit.length, 'same number of node-splits');
    for (const s0 of r0.nodeSplit) {
      const s = r.nodeSplit.find(x => x.comparison === s0.comparison);
      near(s.z, s0.z, `z ${s0.comparison}`); nearP(s.p, s0.p, `p ${s0.comparison}`);
      assert.equal(s.p < 0.05, s0.p < 0.05, `verdict ${s0.comparison}`);
    }
    const N0 = netsplitCompute(base.c, 1, true), N = netsplitCompute(cur.c, scale, true);
    assert.equal(N.status, 'ok', `netsplit panel x${scale}: ${N.reason}`);
    near(N.het.I2, N0.het.I2, 'I2 unchanged'); near(N.het.Q, N0.het.Q, 'heterogeneity Q unchanged');
    near(N.het.I2, refCase(1, model).heterogeneity.I2, 'I2 equals netmeta');
  });
}

// ---------------------------------------------------------------- label rule (added with the fix)
test('(a) one label per pair: engine and plus-core agree, and labels are distinct for awkward names', () => {
  const { c } = harness();
  const names = ['A', 'B', 'A vs B', 'B vs C', 'C', 'X vs', 'vs Y', '"Q"', 'Q', 'back\slash vs', 'quote" vs', 'Z v', 's Z'];
  const seen = new Map();
  for (const a of names) for (const b of names) if (a < b) {
    const l = c.comparisonLabel(a, b);
    assert.equal(c.AlmIncoPlusCore.comparisonLabel(a, b), l, `plus-core label for ${a} / ${b}`);
    assert.ok(!seen.has(l), `label ${l} names both ${JSON.stringify(seen.get(l))} and ${JSON.stringify([a, b])}`);
    seen.set(l, [a, b]);
  }
  assert.equal(c.comparisonLabel('A', 'B'), 'A vs B', 'plain names are unchanged');
});
