// pubbias-tests: sensitivity analysis for publication bias (pubbias-tests/sensitivity.js), a port of the R package
// PublicationBias 2.4.0, against the package run from its CRAN source (with robumeta 2.1 and metabias 0.1.1) on 30 data
// sets. Reference: pubbias-tests/validate/sensitivity-reference.json, written by sensitivity-reference.R and
// sensitivity-reference-build.mjs. Three sets of R numbers are used:
//   T  the package's code with metafor's REML iteration converged: the page must equal these;
//   S  the package as shipped (default REML stopping rule): close, and the distance is measured;
//   X  S-values found independently in R (robumeta::robu called directly, grid + uniroot): the page must equal these, and
//      every place where the shipped pubbias_svalue() says something else is shown to be a fault of its search.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const E = require('../../../../pubbias-tests/sensitivity.js');
const ref = JSON.parse(readFileSync(new URL('pubbias-tests/validate/sensitivity-reference.json', root), 'utf8'));
const sets = new Map(ref.sets.map((s) => [s.id, s]));
const TINY = 'tiny_scale';   // variances ~1e-12: see the last tests
const ONE_CLUSTER = new Set(['all_one_cluster']);
const opts = (c) => ({ model: c.model, favorPositive: c.favor, alphaSelect: c.alpha, ciLevel: c.level, small: c.small, tails: c.tails, max: c.max });
const cl = (c) => (c.cl === 'cluster' ? sets.get(c.set).cluster : null);
const tag = (c) => [c.set, c.cl, c.model, 'eta' + c.eta, 'q' + c.q, 'tails' + c.tails, c.small ? 'small' : 'large', c.level, c.favor ? 'pos' : 'neg', c.alpha, c.max].join('/');
const num = (v) => (v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v === null ? NaN : v);
// absolute difference relative to max(|R|, 1): the effects in the reference are of order 0.01 to 1
const dist = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1);
const norm = (s) => s.replace(/\s+/g, ' ').trim();
function page(c) {
  const d = sets.get(c.set);
  try { return { r: E.meta(d.yi, d.vi, cl(c), c.eta, opts(c)) }; } catch (e) { return { error: e.message }; }
}
function pageS(c) {
  const d = sets.get(c.set);
  try { return { r: E.svalue(d.yi, d.vi, cl(c), c.q, opts(c)) }; } catch (e) { return { error: e.message }; }
}

test('reference provenance: PublicationBias 2.4.0, robumeta 2.1, metabias 0.1.1, metafor 4.8-0 on 30 data sets', () => {
  assert.deepEqual(ref.provenance.versions, { R: 'R version 4.5.1 (2025-06-13)', metafor: '4.8.0', PublicationBias: '2.4.0', robumeta: '2.1', metabias: '0.1.1' });
  assert.equal(ref.sets.length, 30);
  assert.equal(ref.meta.length, 1387);
  assert.equal(ref.svalue.length, 803);
  assert.equal(ref.sets.filter((s) => s.cluster).length, 13);
});

test('pubbias_meta: where R refuses, the page refuses with the same message (and nowhere else)', () => {
  let n = 0;
  for (const c of ref.meta) {
    const p = page(c), rErr = c.T.error;
    if (rErr === undefined) { assert.equal(p.error, undefined, tag(c) + ': page refused: ' + p.error); continue; }
    assert.equal(norm(p.error || ''), norm(rErr), tag(c)); n++;
  }
  assert.equal(n, 201);
});

test('pubbias_meta: corrected estimate, SE, limits, p, df and tau2 equal R with converged tau2 (1e-9); worst case as well', () => {
  const worst = {}; let n = 0, oneCluster = 0;
  const cmp = (key, a, b, c) => { const d = dist(a, num(b)); assert.ok(d <= 1e-9, `${tag(c)} ${key}: page ${a} vs R ${b}`); if (!(d <= worst[key])) worst[key] = d; };
  for (const c of ref.meta) {
    if (c.T.error !== undefined || c.set === TINY) continue;
    const r = page(c).r, f = r.corrected, w = r.worst, T = c.T; n++;
    assert.equal(r.kAff, T.kaff, tag(c)); assert.equal(r.kNon, T.knon, tag(c));
    if (c.model === 'robust') cmp('tau2', r.tau2, T.tau2, c);
    cmp('estimate', f.estimate, T.est, c);
    if (f.oneCluster) {
      // all studies in one cluster: R prints a standard error of ~1e-17 (small-sample adjustment) or Inf; the page says it cannot be estimated
      assert.ok(ONE_CLUSTER.has(c.set) && c.cl === 'cluster', tag(c)); assert.ok(Number.isNaN(f.se));
      assert.ok(T.se === 'Inf' || T.se === null || Math.abs(T.se) < 1e-12, tag(c) + ': R se ' + T.se); oneCluster++;
    } else {
      cmp('se', f.se, T.se, c); cmp('ci lower', f.lo, T.lo, c); cmp('ci upper', f.hi, T.hi, c); cmp('p', f.p, T.p, c);
      if (c.model === 'robust') cmp('df', f.df, T.df, c);
    }
    cmp('worst estimate', w.estimate, T.w_est, c);
    if (w.oneCluster) {
      assert.ok(T.w_se === 'Inf' || T.w_se === null || Math.abs(T.w_se) < 1e-12, tag(c) + ': R worst se ' + T.w_se); oneCluster++;
    } else {
      cmp('worst se', w.se, T.w_se, c); cmp('worst p', w.p, T.w_p, c);
      // R's robust worst-case interval is always 95% (robu_ci() is called without ci_level); the others use the level asked for
      const w95 = c.model === 'robust' && r.kNon > 1 ? r.worstR95 : w;
      cmp('worst ci lower', w95.lo, T.w_lo, c); cmp('worst ci upper', w95.hi, T.w_hi, c);
    }
  }
  assert.equal(n, ref.meta.filter((c) => c.T.error === undefined && c.set !== TINY).length);
  assert.ok(n > 1100, 'fits compared: ' + n);
  assert.ok(oneCluster >= 20, 'one-cluster cases seen: ' + oneCluster);
  console.log('    pubbias_meta vs R (converged tau2), ' + n + ' fits, largest differences: ' + Object.entries(worst).map(([k, v]) => k + ' ' + v.toExponential(1)).join(', '));
});

test('R\'s robust worst-case interval ignores ci_level: at 90% the page\'s interval is narrower than the 95% one R prints', () => {
  let n = 0;
  for (const c of ref.meta) {
    if (c.T.error !== undefined || c.set === TINY || c.model !== 'robust' || c.level !== 0.9) continue;
    const r = page(c).r; if (r.kNon < 2 || r.worst.oneCluster) continue;
    assert.ok(r.worst.hi - r.worst.lo < (num(c.T.w_hi) - num(c.T.w_lo)) * 0.999, tag(c)); n++;
  }
  assert.ok(n >= 80, 'cases: ' + n);
});

test('pubbias_meta as shipped (metafor default REML stopping rule): the page is within 2e-3, and R\'s tau2 is the one that is off', () => {
  let n = 0, worst = 0, worstTau = 0, where = '';
  for (const c of ref.meta) {
    if (c.T.error !== undefined || c.set === TINY || c.S === '=T') continue;
    const f = page(c).r.corrected; if (f.oneCluster) continue;
    for (const [a, b] of [[f.estimate, c.S.est], [f.se, c.S.se], [f.lo, c.S.lo], [f.hi, c.S.hi]]) { const d = dist(a, num(b)); if (d > worst) { worst = d; where = tag(c); } }
    if (c.T.tau2 > 1e-6) worstTau = Math.max(worstTau, Math.abs(c.S.tau2 - c.T.tau2) / c.T.tau2); n++;
  }
  assert.ok(n > 400, 'robust cases with a shipped/converged difference: ' + n);
  assert.ok(worst < 2e-3, 'largest difference ' + worst + ' at ' + where);
  assert.ok(worst > 1e-6, 'the shipped results do differ: ' + worst);
  console.log('    pubbias_meta as shipped: ' + n + ' robust fits differ from the converged ones; page vs shipped at most ' + worst.toExponential(1) + ' (' + where + '); shipped tau2 off by up to ' + worstTau.toExponential(1) + ' (relative)');
});

test('the favoured-direction warning appears exactly where R warns', () => {
  let n = 0;
  for (const c of ref.meta) {
    if (c.T.error !== undefined) continue;
    const r = page(c).r, rWarn = /opposite/.test(c.T.warn || '');
    assert.equal(r.warnings.some((w) => /opposite/.test(w)), rWarn, tag(c)); if (rWarn) n++;
  }
  assert.ok(n > 5);
});

// ---- S-values -----------------------------------------------------------------------------------------------------
const usable = (c) => c.set !== TINY;
test('pubbias_svalue: the page refuses exactly where R refuses for a stated reason (zero affirmative studies, q beyond the estimate)', () => {
  let same = 0, rCrash = 0;
  for (const c of ref.svalue.filter(usable)) {
    const p = pageS(c);
    if (c.error === undefined) { assert.equal(p.error, undefined, tag(c) + ': ' + p.error); continue; }
    if (/missing value where TRUE\/FALSE needed/.test(c.error)) { assert.equal(p.error, undefined, tag(c)); rCrash++; continue; }   // R stops on NaN: next test
    assert.ok(p.error, tag(c) + ': R refused (' + c.error + '), page did not');
    // R prints the estimate with 15 significant digits
    assert.equal(norm(p.error).replace(/is -?[0-9.e-]+\. q/, 'is #. q'), norm(c.error).replace(/is -?[0-9.e-]+\. q/, 'is #. q'), tag(c)); same++;
  }
  assert.equal(same, 192); assert.equal(rCrash, 19);
});

// Page status against the independent R search (x_est, x_ci: a number, "none", "contains" or "nan").
function checkX(c, what, mine, x) {
  if (mine.status === 'value') { assert.equal(typeof x, 'number', `${tag(c)} ${what}: page ${mine.value}, R search ${x}`); const d = Math.abs(mine.value - x) / x; assert.ok(d < 1e-8, `${tag(c)} ${what}: page ${mine.value} vs R search ${x}`); return d; }
  const allowed = what === 'est' ? { not_possible: ['none'], above_max: ['none'] }
    : { contains_q: ['contains'], above_max: ['none'], not_possible: mine.reason === 'beyond' ? ['contains'] : mine.reason === 'not_estimable' ? ['nan'] : ['none'] };
  assert.ok((allowed[mine.status] || []).includes(x), `${tag(c)} ${what}: page ${mine.status} (${mine.reason}), R search ${x}`);
  return 0;
}
test('S-values equal an independent root search in R (robu called directly, grid + uniroot) in every case, to 1e-8', () => {
  let n = 0, values = 0, worst = 0;
  for (const c of ref.svalue.filter(usable)) {
    const p = pageS(c); if (p.error) continue;
    for (const what of ['est', 'ci']) {
      const mine = p.r[what];
      // the estimate's S-value is exact beyond max too: the R search stops at max, so only compare inside
      if (what === 'est' && mine.status === 'above_max') { assert.ok(mine.value > c.max, tag(c)); assert.equal(c.x_est, 'none', tag(c)); n++; continue; }
      worst = Math.max(worst, checkX(c, what, mine, c['x_' + what])); n++; if (mine.status === 'value') values++;
    }
  }
  assert.ok(values > 500, 'numeric S-values compared: ' + values);
  console.log('    S-values vs independent R search: ' + n + ' compared, ' + values + ' numeric, largest relative difference ' + worst.toExponential(1));
});

test('each S-value solves its own equation: the corrected estimate (or its limit) at the S-value equals q', () => {
  let n = 0;
  for (const c of ref.svalue.filter(usable)) {
    const p = pageS(c); if (p.error) continue;
    const d = sets.get(c.set), s = c.favor ? 1 : -1, P = E.prepare(d.yi.map((y) => s * y), d.vi, cl(c), Object.assign(opts(c), { favorPositive: true, tails: 1 }));
    for (const what of ['est', 'ci']) {
      if (p.r[what].status !== 'value') continue;
      const f = E.corrected(P, p.r[what].value), got = what === 'est' ? f.estimate : f.lo;
      assert.ok(Math.abs(got - s * c.q) < 1e-9, `${tag(c)} ${what}: ${got} vs ${s * c.q}`); n++;
    }
  }
  assert.ok(n > 500);
});

test('pubbias_svalue as shipped: agrees where its optimize() search works; every disagreement is a fault of that search', () => {
  const count = { agree: 0, coarse: 0, notRoot: 0, cappedButReachable: 0, notPossibleButReachable: 0, crashed: 0, alphaIgnored: 0, worstLevel: 0, sameStatus: 0 };
  let worstAgree = 0;
  for (const c of ref.svalue.filter(usable)) {
    const p = pageS(c); if (p.error) continue;
    if (c.error !== undefined) { count.crashed++; continue; }   // "missing value where TRUE/FALSE needed"; the page's answer was checked against the R search above
    for (const what of ['est', 'ci']) {
      const mine = p.r[what], rText = c['s_' + what], rNum = c['s_' + what + '_num'], resid = c['s_res_' + what];
      if (rNum && mine.status === 'value') {
        const d = Math.abs(mine.value - Number(rText)) / mine.value;
        if (d < 2e-3) { count[d < 1e-6 ? 'agree' : 'coarse']++; worstAgree = Math.max(worstAgree, d); continue; }
      } else if (!rNum && mine.status !== 'value') {
        const same = (rText === 'Not possible' && mine.status === 'not_possible') || (rText === '--' && mine.status === 'contains_q') || (rText.startsWith('>') && mine.status === 'above_max')
          || (rText === 'Not possible' && mine.status === 'above_max' && what === 'est');   // exact S-value above max; R: worst case beyond q is impossible there, see checkX
        if (same) { count.sameStatus++; continue; }
      }
      // A disagreement. R's fits inside pubbias_svalue() never receive alpha_select, so with another threshold it answers a different question.
      if (c.alpha !== 0.05 && c.model === 'robust') { count.alphaIgnored++; continue; }
      if (rNum) {
        // R printed a number that is not a root: the corrected value there misses q by far more than its tolerance
        assert.ok(Math.abs(resid) > 1e-3, `${tag(c)} ${what}: R ${rText} (residual ${resid}) vs page ${JSON.stringify(mine)}`); count.notRoot++;
      } else if (rText.startsWith('>') && mine.status === 'not_possible') {
        // not reached up to max in both; R then looks at its worst-case limit, which is the 95% one whatever the level, the page at the level asked for
        assert.equal(mine.reason, 'worst_beyond', tag(c)); assert.notEqual(c.level, 0.95, tag(c)); count.worstLevel++;
      } else if (rText.startsWith('>')) { assert.equal(mine.status, 'value', tag(c)); assert.ok(mine.value < c.max); count.cappedButReachable++; }
      else if (rText === 'Not possible') { assert.ok(mine.status === 'value' || mine.status === 'contains_q', `${tag(c)} ${what}: page ${JSON.stringify(mine)} R ${rText} X ${c['x_' + what]}`); count.notPossibleButReachable++; }
      else assert.fail(`${tag(c)} ${what}: unexplained difference, R ${rText} vs page ${JSON.stringify(mine)}`);
    }
  }
  console.log('    pubbias_svalue as shipped: ' + JSON.stringify(count) + '; where it agrees, within ' + worstAgree.toExponential(1));
  assert.ok(count.agree + count.coarse > 400);
  assert.ok(count.notRoot >= 40 && count.cappedButReachable >= 2 && count.notPossibleButReachable >= 2 && count.alphaIgnored >= 10, JSON.stringify(count));
});

// ---- numerical details --------------------------------------------------------------------------------------------
test('quantiles: qnormUpper and qtUpper invert the tails to full precision, including fractional degrees of freedom', () => {
  const T = globalThis.AlmTail;
  assert.ok(Math.abs(E.qnormUpper(0.025) - 1.959963984540054) < 1e-14);
  assert.ok(Math.abs(E.qtUpper(0.025, 1) - 12.706204736174694) < 1e-11);
  assert.ok(Math.abs(E.qtUpper(0.025, 4) - 2.7764451051977987) < 1e-13);
  for (const df of [1.0372, 2.5, 7.31, 44.4, 300]) for (const p of [0.25, 0.05, 0.025, 0.005, 1e-8]) {
    const q = E.qtUpper(p, df); assert.ok(Math.abs(T.ptUpper(q, df) - p) < 1e-11 * p, `df ${df}, p ${p}: ${T.ptUpper(q, df)}`);
  }
  assert.equal(E.qtUpper(0.5, 3), 0); assert.ok(E.qtUpper(0.9, 3) < 0);
});

test('the eigen-decomposition used for clusters reproduces the matrix and gives orthonormal vectors', () => {
  const A = [[4, 1, -2, 0.5], [1, 3, 0.2, -1], [-2, 0.2, 5, 1.5], [0.5, -1, 1.5, 2]], J = E.jacobi(A);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let a = 0, o = 0; for (let k = 0; k < 4; k++) { a += J.vectors[i][k] * J.values[k] * J.vectors[j][k]; o += J.vectors[k][i] * J.vectors[k][j]; }
    assert.ok(Math.abs(a - A[i][j]) < 1e-13); assert.ok(Math.abs(o - (i === j ? 1 : 0)) < 1e-13);
  }
});

test('input checks: lengths, variances, options and the selection ratio are refused with a reason', () => {
  const y = [0.5, 0.1, 0.4], v = [0.01, 0.02, 0.01];
  assert.throws(() => E.meta(y, [0.01, 0.02], null, 2), /same length/);
  assert.throws(() => E.meta(y, [0.01, 0, 0.01], null, 2), /Study 2/);
  assert.throws(() => E.meta(y, v, ['a', 'b'], 2), /one cluster label per study/);
  assert.throws(() => E.meta(y, v, null, 0.5), /at least 1/);
  assert.throws(() => E.meta(y, v, null, 2, { model: 'random' }), /model must be/);
  assert.throws(() => E.meta(y, v, null, 2, { alphaSelect: 1.2 }), /alpha/);
  assert.throws(() => E.svalue(y, v, null, NaN), /q must be a number/);
  assert.doesNotThrow(() => E.meta(y, v, null, 2));
});

test('very small variances (~1e-12): the fixed model still equals R; R\'s robust model does not survive the change of unit, the page\'s tau2 does', () => {
  const d = sets.get(TINY), big = { yi: d.yi.map((y) => y * 1e5), vi: d.vi.map((v) => v * 1e10) };
  let fixed = 0, zeroSe = 0;
  for (const c of ref.meta.filter((m) => m.set === TINY && m.T.error === undefined)) {
    const r = page(c).r, f = r.corrected;
    if (c.model === 'fixed') {
      for (const [a, b] of [[f.estimate, c.T.est], [f.se, c.T.se], [f.lo, c.T.lo], [f.hi, c.T.hi]]) assert.ok(Math.abs(a - b) <= 1e-9 * Math.abs(b), `${tag(c)}: ${a} vs ${b}`);
      fixed++; continue;
    }
    // tau2 is equivariant on the page: analysing the data in units 1e5 times larger gives tau2 exactly 1e10 times larger
    const rb = E.meta(big.yi, big.vi, null, c.eta, opts(c));
    assert.ok(Math.abs(r.tau2 * 1e10 - rb.tau2) <= 1e-6 * rb.tau2, `${tag(c)}: tau2 ${r.tau2} vs rescaled ${rb.tau2}`);
    // metafor's stopping rule is an absolute change in tau2 (1e-5 by default), far above tau2 itself here: R's tau2 is off by tens of percent
    assert.ok(Math.abs(c.T.tau2 - r.tau2) > 0.1 * r.tau2, tag(c));
    if (c.small) {
      // robumeta's fixed 1e-10 eigenvalue cut-off zeroes the small-sample adjustment: R prints SE = 0; the page repeats it and flags it
      assert.equal(c.T.se, 0, tag(c)); assert.equal(f.se, 0, tag(c)); assert.equal(f.droppedEigen, true, tag(c));
      assert.equal(rb.corrected.droppedEigen, false); assert.ok(rb.corrected.se > 0); zeroSe++;
    } else {
      // without the cut-off the page's fit is the rescaled fit exactly
      assert.ok(Math.abs(f.estimate * 1e5 - rb.corrected.estimate) <= 1e-6 * Math.abs(rb.corrected.estimate), tag(c));
      assert.ok(Math.abs(f.se * 1e5 - rb.corrected.se) <= 1e-6 * rb.corrected.se, tag(c));
    }
  }
  assert.ok(fixed >= 10 && zeroSe >= 5, `fixed ${fixed}, zero-SE ${zeroSe}`);
});
