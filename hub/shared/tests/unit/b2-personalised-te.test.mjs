// personalised-te: B2 defects C4, D6, E11 (KNOWN_BUGS_FOR_ALLMETA_LANE_2026-12-02; paper P69).
//  C4  A refused run (< 2 valid rows) or a failed fit left the subgroup table, the prediction box and
//      window.__almLastPersonalised (the export) showing the PREVIOUS fit; on first use, typing one row exported the
//      default example's results. Requirement: a refused or failed run clears every output and the export, and says why.
//  D6  An unobserved subgroup label returned the overall mean with its CONFIDENCE interval, shown as "95% CI".
//      Requirement: a new subgroup gets a PREDICTION interval, mu +/- t_{k-1} * sqrt(sigma2_between + SE(mu)^2),
//      k = number of subgroups, labelled as a prediction interval. Reference: metafor 5.2.1 predict() on the stage-3
//      PM fit with test = "t" (personalised-te/tests/fixtures/b2_pi_reference.R -> .json). The header must not say the
//      shrinkage is "inversely proportional" to precision (w = sigma2 / (sigma2 + SE^2) is not).
//  E11 README described `{label, est, se}` input; the page reads `study, subgroup, yi, vi`. The hero example says
//      "5 trials x 4 subgroups" but has 13 rows; the PATH Statement was dated 2018 (it is 2020).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const ROOT = new URL('../../../../', import.meta.url);
const PAGE = 'personalised-te/index.html';
const HTML = readFileSync(new URL(PAGE, ROOT), 'utf8');
const REF = JSON.parse(readFileSync(new URL('personalised-te/tests/fixtures/b2_pi_reference.json', ROOT), 'utf8')).fits;
const require = createRequire(import.meta.url);
const ENGINE_PATH = new URL('shared/personalised-te.js', ROOT).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ENGINE_SRC = readFileSync(new URL('shared/personalised-te.js', ROOT), 'utf8');
const ENG = require(ENGINE_PATH);

const DEFAULT_SRC = HTML.match(/<textarea[^>]*id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
function open() {
  const shared = [...HTML.matchAll(/<script[^>]*src="\.\.\/(shared\/(?:ma-core|personalised-te)\.js)"/g)].map(m => m[1]);
  const p = loadPage(PAGE, { shared, pick: s => /AlmPersonalisedTE\.fit/.test(s) }); // the page runs its default example on load
  const state = () => ({
    overall: text(p.el('overall').innerHTML),
    table: text(p.el('qs:#subgroups tbody').innerHTML),
    pred: text(p.el('pred').innerHTML),
    acc: typeof p.ctx.__almLastPersonalised === 'function' ? p.ctx.__almLastPersonalised() : p.ctx.__almLastPersonalised,
  });
  const runWith = (src, label) => { if (src != null) p.el('src').value = src; if (label != null) p.el('f-predict').value = label; p.fire('btn-run'); return state(); };
  // The DOM stub has no textarea default, so the page's load-time run() saw ''. Emulate the browser's first load:
  // the textarea holds the shipped example and the page fits it.
  runWith(DEFAULT_SRC, 'young');
  return { p, state, runWith };
}
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const rowsOf = src => src.split(/\r?\n/).map(l => l.split(/\s*,\s*/)).filter(x => x.length >= 4)
  .map(x => ({ study: x[0].trim(), subgroup: x[1], yi: +x[2], vi: +x[3] }));

// ---------------- C4 ----------------
test('C4: a refused run (one valid row) after a good run clears the table, the prediction box and the export, and says why', () => {
  const { runWith, state } = open();
  const good = state();
  assert.ok(good.acc && good.acc.fit && good.acc.fit.ok, 'control: the default example produced a fit on load');
  assert.match(good.table, /young/, 'control: the default table is shown');
  const r = runWith('S1, young, -0.30, 0.020', 'young');
  assert.equal(r.table, '', 'subgroup table cleared, not the previous fit: ' + r.table);
  assert.doesNotMatch(r.pred, /-0\.3456|subgroup-shrunk|overall-fallback/, 'prediction box does not keep the previous fit: ' + r.pred);
  assert.equal(r.acc, null, 'export accessor returns nothing, not the previous fit');
  assert.match(r.overall, /at least 2 valid rows/i, 'the refusal says why: ' + r.overall);
  assert.match(r.overall, /1 valid row/i, 'the refusal says how many rows were read: ' + r.overall);
});

test('C4: on first use, typing one row does NOT export the default example', () => {
  const { runWith } = open();
  const r = runWith('S9, x, 0.10, 0.050', 'x');
  assert.equal(r.acc, null, 'export is empty after the refused first run');
  assert.doesNotMatch(r.table + r.pred, /-0\.494|-0\.3456|young/, 'no default-example numbers remain on the page');
});

test('C4: a refused row (empty study) clears outputs and says why', () => {
  const { runWith } = open();
  const r = runWith('S1, g1, 0.30, 0.020\n, g1, 0.20, 0.020', 'g1');
  assert.match(r.overall, /line 2: no study label/, 'the refusal is shown: ' + r.overall);
  assert.equal(r.table, '', 'table cleared');
  assert.doesNotMatch(r.pred, /\d\.\d{3}/, 'no numbers in the prediction box: ' + r.pred);
  assert.equal(r.acc, null, 'export cleared');
});

test('C4: a good run after a refusal restores outputs (control)', () => {
  const { runWith } = open();
  runWith('S1, young, -0.30, 0.020', 'young');
  const r = runWith(DEFAULT_SRC, 'young');
  assert.match(r.table, /young -0\.3139 \(SE 0\.072\) -0\.3456 \(SE 0\.068\)/, r.table);
  assert.ok(r.acc && r.acc.fit.ok && r.acc.fit.n_rows === 10);
});

// ---------------- D6 ----------------
test('D6: an unobserved subgroup gets the prediction interval (t, k-1 df), labelled as such, not the CI of the mean', () => {
  const { runWith } = open();
  const R = REF.page_default;
  const r = runWith(DEFAULT_SRC, 'nobody');
  const p = r.acc.prediction;
  assert.equal(p.basis, 'overall-fallback');
  assert.ok(near(p.estimate, R.mu, 1e-9), 'estimate = mu ' + p.estimate);
  assert.ok(near(p.pi_lo, R.pi_t[0]) && near(p.pi_hi, R.pi_t[1]), `PI ${p.pi_lo}, ${p.pi_hi} vs metafor test="t" ${R.pi_t}`);
  assert.ok(near(p.se_pred, R.se_pred), 'prediction SE sqrt(sigma2 + se_mu^2) ' + p.se_pred);
  assert.equal(p.pi_df, R.k_subgroups - 1);
  assert.match(r.pred, /95% prediction interval -1\.303, 0\.314/, r.pred);
  assert.match(r.pred, /t, 2 df/, 'the quantile is stated: ' + r.pred);
  assert.doesNotMatch(r.pred, /95% CI -0\.698, -0\.290/, 'the confidence interval of the mean is not presented as the patient interval');
});

test('D6: an observed subgroup keeps its BLUP interval (control)', () => {
  const { runWith } = open();
  const r = runWith(DEFAULT_SRC, 'young');
  assert.match(r.pred, /-0\.3456 \(95% CI -0\.479, -0\.212\)/, r.pred);
  assert.equal(r.acc.prediction.basis, 'subgroup-shrunk');
});

test('D6: engine prediction interval equals metafor on the hero example (k=4) and on k=2 subgroups', () => {
  const hero = readFileSync(new URL('shared/canonical-datasets.js', ROOT), 'utf8')
    .match(/var SUBGROUP_DEMO = \{[\s\S]*?rows: \[([\s\S]*?)\]/)[1];
  const heroRows = [...hero.matchAll(/study: "(\w+)", subgroup: "([^"]+)",\s*yi: (-?[\d.]+), vi: ([\d.]+)/g)]
    .map(m => ({ study: m[1], subgroup: m[2], yi: +m[3], vi: +m[4] }));
  assert.equal(heroRows.length, 13);
  const two = rowsOf(DEFAULT_SRC).filter(r => r.subgroup !== 'biomarker+');
  for (const [rows, R] of [[heroRows, REF.hero], [two, REF.two_subgroups]]) {
    const f = ENG.fit(rows); const p = ENG.predict(f, '__unseen__');
    assert.equal(f.n_subgroups, R.k_subgroups);
    assert.ok(near(f.overall.mu, R.mu) && near(f.overall.se, R.se_mu) && near(f.sigma2_between, R.sigma2_between), R.id + ' stage 3');
    assert.ok(near(p.pi_lo, R.pi_t[0]) && near(p.pi_hi, R.pi_t[1]), `${R.id} PI ${p.pi_lo}, ${p.pi_hi} vs ${R.pi_t}`);
    assert.ok(near(p.ci_lo, R.ci[0]) && near(p.ci_hi, R.ci[1]), R.id + ' CI of the mean still reported as ci_*');
  }
});

test('D6: with one subgroup the new-subgroup prediction interval is not estimable, and the page says so', () => {
  const { runWith } = open();
  const r = runWith('S1, g1, 0.30, 0.020\nS2, g1, 0.20, 0.025\nS3, g1, 0.25, 0.022', 'other');
  assert.equal(r.acc.prediction.pi_lo, null); assert.equal(r.acc.prediction.pi_hi, null);
  assert.match(r.pred, /not estimable/i, r.pred);
  assert.doesNotMatch(r.pred, /\d \(95% CI/, 'the CI of the mean is not given as the interval for the estimate: ' + r.pred);
});

test('D6: header and engine do not describe the shrinkage as "inversely proportional" to precision', () => {
  assert.doesNotMatch(HTML, /inversely proportional/i);
  assert.doesNotMatch(ENGINE_SRC, /inversely proportional/i);
  assert.match(HTML, /σ²_between \/ \(σ²_between \+ SE²\)/, 'the header states the actual weight');
});

// ---------------- E11 ----------------
test('E11: README describes the input the page reads', () => {
  const md = readFileSync(new URL('personalised-te/README.md', ROOT), 'utf8');
  assert.doesNotMatch(md, /\{label, est, se\}/);
  assert.match(md, /study, subgroup, yi, vi/);
});

test('E11: hero example description matches its rows; PATH Statement is dated 2020', () => {
  const cd = readFileSync(new URL('shared/canonical-datasets.js', ROOT), 'utf8');
  const block = cd.match(/var SUBGROUP_DEMO = \{[\s\S]*?\n {2}\};/)[0];
  assert.doesNotMatch(block, /5 trials × 4 subgroups/);
  assert.match(block, /13 rows/);
  assert.doesNotMatch(block, /2018/);
  assert.doesNotMatch(cd, /PATH 2018/);
  assert.doesNotMatch(ENGINE_SRC, /Kent DM et al\. 2018/);
});

// ---------------- Codex second opinion on #781 @7797797a ----------------
test('Codex #781: a fit that throws (PM cannot bracket at +-1e200) clears the previous fit and the export', () => {
  const { runWith } = open();
  const good = runWith('S1, A, 0, 1\nS2, B, 2, 1', 'A');
  assert.ok(good.acc && good.acc.fit && good.acc.fit.ok, 'control fit');
  let r;
  assert.doesNotThrow(() => { r = runWith('S1, A, -1e200, 1\nS2, B, 1e200, 1', 'A'); });
  assert.match(r.overall, /Fit failed: Paule-Mandel tau2 could not be bracketed/, r.overall);
  assert.equal(r.table, ''); assert.equal(r.acc, null);
  assert.doesNotMatch(r.pred, /16\.969|18\.969/, r.pred);
});
test('Codex #781: non-finite estimates are a refusal, not ok:true', () => {
  const f = ENG.fit([{ study: 'S1', subgroup: 'A', yi: 1e308, vi: 1e-10 }, { study: 'S2', subgroup: 'B', yi: 1e308, vi: 1e-10 }]);
  assert.equal(f.ok, false); assert.match(f.error, /representable/);
  const { runWith } = open();
  runWith('S1, A, 0, 1\nS2, B, 2, 1', 'A');
  const r = runWith('S1, A, 1e308, 1e-10\nS2, B, 1e308, 1e-10', 'A');
  assert.equal(r.acc, null); assert.equal(r.table, '');
  assert.match(r.overall, /Fit refused: the estimates exceed the representable numeric range/);
});
test('Codex #781: the BLUP does not depend on the units (no absolute 1e-12 cutoffs)', () => {
  // y = (0, 2e-8), v = 1e-16 each: PM sigma2 = 1e-16, w = 0.5, theta_A = 5e-9, SE = sqrt(0.5e-16 + 0.25 * 1e-16) =
  // 8.660254e-9 -- exactly 1e-8 times the same data on the unit scale (y = (0, 2), v = 1), which metafor::blup gives.
  const tiny = ENG.fit([{ study: 'S1', subgroup: 'A', yi: 0, vi: 1e-16 }, { study: 'S2', subgroup: 'B', yi: 2e-8, vi: 1e-16 }]);
  const unit = ENG.fit([{ study: 'S1', subgroup: 'A', yi: 0, vi: 1 }, { study: 'S2', subgroup: 'B', yi: 2, vi: 1 }]);
  assert.ok(near(unit.subgroups.A.shrinkage_weight, 0.5) && near(unit.subgroups.A.theta_shrunk, 0.5) && near(unit.subgroups.A.se_shrunk, Math.sqrt(0.75)));
  for (const k of ['shrinkage_weight']) assert.ok(near(tiny.subgroups.A[k], unit.subgroups.A[k], 1e-12), k + ' ' + tiny.subgroups.A[k]);
  for (const k of ['theta_shrunk', 'se_shrunk', 'ci_lo', 'ci_hi'])
    assert.ok(Math.abs(tiny.subgroups.A[k] - 1e-8 * unit.subgroups.A[k]) <= 1e-12 * 1e-8 * Math.abs(unit.subgroups.A[k]) + 1e-30, k + ' ' + tiny.subgroups.A[k]);
});

// Round 2 (Codex second opinion on 2e29e2f5): the page read "0oops" as 0 (parseFloat), skipped short or unreadable
// rows silently, ignored extra fields and pooled a repeated study/subgroup pair as independent evidence.
test('R2: malformed numbers, short rows and repeated study/subgroup pairs refuse the run and name the line', () => {
  const { runWith } = open();
  for (const [src, why] of [
    ['S1,A,0oops,1oops\nS2,B,2oops,1oops', /line 1: yi "0oops" is not a number/],
    ['S1,A,0,1\nS2,B,2,1\nS3,B,1', /line 3: expected study, subgroup, yi, vi/],
    ['S1,A,0,1\nS1,A,0,1\nS2,B,2,1', /line 2: study "S1" already has a row for subgroup "A" \(line 1\)/],
    ['S1,A,0,1\nS2,B,0x10,1', /line 2: yi "0x10" is not a number/],
    ['S1,A,0,1\nS2,B,1,0', /line 2: .*vi finite and > 0/],
  ]) {
    const r = runWith(src, 'A');
    assert.equal(r.acc, null, src);
    assert.equal(r.table, '', src);
    const said = r.overall.replace(/&quot;/g, '"');
    assert.match(said, why, said);
  }
});
test('R2 control: a header line is skipped, extra fields warn and keep the first four (main reading)', () => {
  const { runWith } = open();
  const ok = runWith('S1,A,0,1\nS2,B,2,1', 'A');
  const h = runWith('study,subgroup,yi,vi\nS1,A,0,1\nS2,B,2,1', 'A');
  assert.equal(h.acc.fit.overall.mu, ok.acc.fit.overall.mu);
  const w = runWith('S1,A,0,5,0,04\nS2,B,1,5,0,04', 'A');
  assert.ok(w.acc && w.acc.fit.ok);
  assert.match(w.overall, /Warning: line 1: 6 fields, only the first four are read/);
});
test('agy/Codex #781 r3: column names holding digits are a header; a first row of missing values or without a label is refused', () => {
  const { runWith } = open();
  const mu = runWith('S1,A,0,1\nS2,B,2,1', 'A').acc.fit.overall.mu;
  for (const head of ['study, subgroup, y1, v1', 'study,subgroup,yi,SE^2', 'study,subgroup,log(OR),Var1', 'Study,Subgroup,θ1,σ²']) {
    const r = runWith(head + '\nS1,A,0,1\nS2,B,2,1', 'A');
    assert.ok(r.acc, head + ': ' + r.overall);
    assert.equal(r.acc.fit.overall.mu, mu, head);
  }
  for (const [src, why] of [
    ['S1, young, NA, NA\nS2, young, -0.25, 0.025\nS3, old, -0.55, 0.022', /line 1: yi "NA" is not a number/],
    ['S1, young, n/a, missing\nS2, young, -0.25, 0.025\nS3, old, -0.55, 0.022', /line 1: yi "n\/a" is not a number/],
    ['S1, young, -0.30, 0.020\n, young, -0.25, 0.025\nS3, old, -0.55, 0.022', /line 2: no study label/],
    ['S1, young, -0.30, 0.020\nS2, , -0.25, 0.025\nS3, old, -0.55, 0.022', /line 2: no subgroup label/],
  ]) {
    const r = runWith(src, 'young');
    assert.equal(r.acc, null, src);
    assert.match(r.overall.replace(/&quot;/g, '"'), why);
  }
});
