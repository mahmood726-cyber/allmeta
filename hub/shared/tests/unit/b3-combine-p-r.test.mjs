// p-curve page, "Combining p-values" panel (p-curve/combine-p.js) against the R packages metap 1.14 (with TFisher 0.2.1)
// and poolr 1.2-0, run from their CRAN source on 46 sets of p-values and 14 correlation matrices.
// Reference: p-curve/validate/combine-p-reference.json (combine-p-reference.R, combine-p-reference-build.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const C = require('../../../../p-curve/combine-p.js');
const ref = JSON.parse(readFileSync(new URL('p-curve/validate/combine-p-reference.json', root), 'utf8'));
const sets = new Map(ref.sets.map((s) => [s.id, s])), cors = new Map(ref.cors.map((s) => [s.id, s]));
const num = (v) => (v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v === null ? NaN : v);
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(b), 1e-300));
const matrix = (s) => Array.from({ length: s.k }, (_, i) => s.R.slice(i * s.k, i * s.k + s.k));

function page(setId, cs) {
  const s = sets.get(setId), p = s.p, [name, opt] = cs.split(/_(.*)/);
  switch (cs) {
    case 'sumz_w': return C.sumz(p, s.w);
    case 'sump_other': return C.sump(p);
    case 'wilkinsonp_2': return C.wilkinsonp(p, 2);
    case 'wilkinsonp_2_a10': return C.wilkinsonp(p, 2, 0.1);
    case 'wilkinsonp_99': return C.wilkinsonp(p, 99);
    case 'invchisq': return C.invchisq(p, s.dfc);
    case 'invchisq_4': return C.invchisq(p, 4);
    case 'invt': return C.invt(p, s.dft);
    case 'votep_05': return C.votep(p, 0.05);
    case 'votep_95': return C.votep(p, 95);
    default: return name === 'truncated' ? C.truncated(p, Number(opt)) : C[name](p);
  }
}

test('reference provenance: metap 1.14, TFisher 0.2.1, poolr 1.2-0 on 46 sets and 14 correlation matrices', () => {
  assert.deepEqual(ref.provenance.versions, { R: 'R version 4.5.1 (2025-06-13)', metap: '1.14', poolr: '1.2-0', TFisher: '0.2.1' });
  assert.equal(ref.sets.length, 46); assert.equal(ref.cors.length, 14);
  assert.equal(ref.metap.length, 46 * 27); assert.equal(ref.poolr.length, 14 * (6 * 5 + 6));
  assert.equal(ref.metap.filter((r) => r[2] && r[2].error).length, 0);
});

test('metap: statistic, degrees of freedom, p-value, usable p-values and warnings equal R for every method (1e-10)', () => {
  const worst = {}; let n = 0, na = 0, underflow = 0, zeroSd = 0;
  for (const [set, cs, stat, df, p, nvalid, extra, warn] of ref.metap) {
    if (/^sump|^truncated/.test(cs)) continue;   // own tests below
    const r = page(set, cs), t = set + ' ' + cs, log = /_log$/.test(cs), key = cs.replace(/_.*/, '');
    const rWarn = warn.split(' | ').filter(Boolean).sort(), pWarn = r.warnings.slice().sort();
    if (key === 'meanz' && stat === 'Inf') {   // identical p-values: R divides by a zero standard deviation and reports p = 0
      assert.equal(num(p), log ? -Infinity : 0, t); assert.ok(Number.isNaN(r.p) && /divides by zero/.test(pWarn.join(' ')), t); zeroSd++; continue;
    }
    assert.deepEqual(pWarn, rWarn, t + ' warnings');
    if (p === null) { assert.ok(Number.isNaN(r.p), t + ': R gives NA, page ' + r.p); na++; continue; }
    assert.equal(r.k, nvalid, t + ' valid p-values');
    if (stat !== null) { const d = rel(r.statistic, num(stat)); assert.ok(d < 1e-10, `${t} statistic ${r.statistic} vs ${stat}`); worst[key + ' stat'] = Math.max(worst[key + ' stat'] || 0, d); }
    if (df !== null) assert.equal(r.df, df, t + ' df');
    let d;
    if (log) {
      if (r.p === 0) { assert.ok(num(p) < -700, t); underflow++; continue; }   // below 1e-304: the page prints 0, R can still give the log
      d = Math.abs(Math.log(r.p) - num(p)) / Math.max(1, Math.abs(num(p)));
    } else d = rel(r.p, num(p));
    assert.ok(d < 1e-10, `${t} p ${r.p} vs ${p}`); worst[key + ' p'] = Math.max(worst[key + ' p'] || 0, d);
    if (extra !== null && r.critp !== undefined) assert.ok(rel(r.critp, extra) < 1e-10, t + ' critical p');
    if (extra !== null && r.pos !== undefined) assert.equal(r.pos * 1000 + r.neg, extra, t + ' votes');
    n++;
  }
  assert.ok(n > 900 && na > 20 && underflow === 3 && zeroSd >= 1, `compared ${n}, NA ${na}, underflow ${underflow}, zero sd ${zeroSd}`);
  console.log('    metap, ' + n + ' results; largest relative differences: ' + Object.entries(worst).filter(([k]) => / p$/.test(k)).map(([k, v]) => k + ' ' + v.toExponential(1)).join(', '));
});

test('sump (Edgington): exact; equals R where R\'s floating-point series is safe, and R\'s answer is garbage where it is not', () => {
  const bySet = new Map();
  for (const row of ref.metap) if (row[1] === 'sump' || row[1] === 'sump_other') { if (!bySet.has(row[0])) bySet.set(row[0], {}); bySet.get(row[0])[row[1]] = row; }
  let safe = 0, garbage = 0, worst = 0, worstR = 0;
  for (const [set, rows] of bySet) {
    const r = page(set, 'sump'), d = rows.sump, o = rows.sump_other;
    if (d[4] === null) { assert.ok(Number.isNaN(r.p)); continue; }
    assert.ok(r.p >= 0 && r.p <= 1, set);
    assert.ok(rel(r.conservativeP, d[6]) < 1e-10, set + ' conservative p');
    const s = r.statistic, k = r.k;
    // R sums floor(s) + 1 alternating terms: accurate while the sum of p (or, from the other side, k minus it) is small
    // ... and not tiny: R forms (s - i + 1), which rounds s to about 1e-16, an error of k * 1e-16 / s in the result
    if (s <= 6) { const e = rel(r.p, d[4]); assert.ok(e < 1e-8 + 4 * k * 2.3e-16 / s, `${set}: page ${r.p} vs R ${d[4]}`); if (s > 1e-3) worst = Math.max(worst, e); safe++; }
    else if (k - s <= 6 && o[4] !== null) { const e = Math.abs(r.p - o[4]); assert.ok(e < 1e-8, `${set}: page ${r.p} vs R from the other side ${o[4]}`); worst = Math.max(worst, e); safe++; }
    if (!(d[4] >= 0 && d[4] <= 1) || Math.abs(d[4] - r.p) > 1e-3) { garbage++; worstR = Math.max(worstR, Math.abs(d[4])); assert.ok(s > 15, set + ': R wrong at a sum of only ' + s); }
  }
  assert.ok(safe >= 30, 'safe comparisons: ' + safe); assert.ok(garbage >= 3, 'sets where R is far off: ' + garbage); assert.ok(worstR > 1e6);
  // exactness in the middle of the range, where R has no safe side: P(S <= s) + P(S <= k - s) = 1 with the p-values reflected
  for (const s of ref.sets) {
    const p = s.p.filter((x) => x >= 0 && x <= 1); if (p.length < 2) continue;
    const a = C.sumpExact(p), b = C.sumpExact(p.map((x) => 1 - x));
    assert.ok(Math.abs(a + b - 1) < 1e-11 * Math.max(1, p.length), `${s.id}: ${a} + ${b}`);
  }
  // a small sum: the answer is s^k / k! (one term). The page has it to full precision, R is 0.3% off.
  const tiny = sets.get('tiny').p, sTiny = tiny.reduce((x, y) => x + y, 0), exact = sTiny ** 4 / 24, rTiny = bySet.get('tiny').sump[4];
  assert.ok(rel(C.sumpExact(tiny), exact) < 1e-14); assert.ok(rel(rTiny, exact) > 2e-3, 'R at a sum of 1e-15: ' + rTiny + ' vs ' + exact);
  assert.ok(rel(C.sumpExact([0.1, 0.2]), 0.045) < 1e-15);
  assert.ok(Math.abs(C.sumpExact([0.5, 0.75, 0.25]) - 0.5) < 1e-16);            // s = k / 2
  assert.ok(Math.abs(C.sumpExact([0.9, 0.8, 0.7]) - (1 - 0.6 * 0.6 * 0.6 / 6)) < 1e-15);
  console.log(`    sump: ${safe} sets equal R (largest difference ${worst.toExponential(1)}); R is far off in ${garbage} sets (it printed a "probability" of ${worstR.toExponential(1)})`);
});

test('truncated product: equals R (metap + TFisher) and keeps the tail that R\'s 1 - cdf rounds away', () => {
  let n = 0, tail = 0, worst = 0;
  for (const [set, cs, stat, , p, nvalid, , warn] of ref.metap) {
    if (!/^truncated/.test(cs)) continue;
    const r = page(set, cs), t = set + ' ' + cs;
    if (p === null) { assert.ok(Number.isNaN(r.p), t); continue; }
    assert.equal(r.k, nvalid, t); assert.ok(rel(r.statistic, stat) < 1e-12 || (r.statistic === 0 && stat === 0), t + ' statistic');
    assert.deepEqual(r.warnings.slice().sort(), warn.split(' | ').filter(Boolean).sort(), t + ' warnings');
    assert.ok(Math.abs(r.p - p) < 4e-15 + 1e-10 * p, `${t}: page ${r.p} vs R ${p}`);
    if (p > 1e-6) worst = Math.max(worst, rel(r.p, p));
    if (r.p < 1e-12) { assert.ok(r.p > 0 || r.statistic > 1400, t); tail++; }   // 0 only where the true value is below 1e-300
    n++;
  }
  assert.ok(n > 120 && tail >= 10, `compared ${n}, far tail ${tail}`);
  console.log(`    truncated: ${n} results, largest relative difference ${worst.toExponential(1)} above 1e-6; ${tail} far-tail values kept that R prints as 0 or as rounding noise`);
});

test('two2one: one-sided from two-sided p-values, with and without inversion', () => {
  for (const t of ref.two2one) {
    const p = sets.get(t.set).p.map((x) => Math.min(Math.max(x, 0), 1)), k = p.length;
    const inv = p.map((_, i) => i % 2 === 0), two = p.map((_, i) => i % 3 !== 0);
    assert.deepEqual(C.two2one(p), t.a, t.set); assert.deepEqual(C.two2one(p, null, inv), t.b, t.set); assert.deepEqual(C.two2one(p, two, inv), t.c, t.set);
    assert.equal(k, t.a.length);
  }
});

test('poolr: six methods without adjustment and with the effective number of tests (nyholt, liji, gao, galwey) equal R', () => {
  let n = 0, worst = 0;
  for (const c of ref.poolr) {
    if (c.adjust === 'generalized') continue;
    const s = cors.get(c.set), r = C.poolr(c.fun, s.p, { adjust: c.adjust, R: matrix(s) }), t = [c.set, c.fun, c.adjust].join(' ');
    if (c.m !== null) assert.equal(r.m, c.m, t + ' effective number of tests');
    assert.ok(rel(r.statistic, c.stat) < 1e-10, `${t} statistic ${r.statistic} vs ${c.stat}`);
    if (c.df !== null) assert.equal(r.df, c.df, t + ' df');
    const d = rel(r.p, c.p); assert.ok(d < 1e-10, `${t} p ${r.p} vs ${c.p}`); worst = Math.max(worst, d); n++;
  }
  assert.equal(n, 14 * 30);
  console.log('    poolr none + effective number of tests: ' + n + ' results, largest relative difference ' + worst.toExponential(1));
});

test('poolr generalized (Brown, Strube): given poolr\'s own covariance sum the page gives poolr\'s p; its own covariances differ by the table\'s error', () => {
  let n = 0, worst = 0, worstSum = 0, worstP = 0;
  for (const c of ref.poolr) {
    if (c.adjust !== 'generalized') continue;
    const s = cors.get(c.set), t = [c.set, c.fun, 'side ' + c.side].join(' ');
    assert.ok(c.mineig > 0, t);
    const same = C.poolr(c.fun, s.p, { adjust: 'generalized', R: matrix(s), side: c.side, sumCov: c.sumcov });
    const d = rel(same.p, c.p); assert.ok(d < 1e-10, `${t}: page ${same.p} vs R ${c.p}`); worst = Math.max(worst, d);
    assert.ok(rel(same.statistic, c.stat) < 1e-10, t); if (c.df !== null) assert.ok(rel(same.df, c.df) < 1e-12, t);
    const own = C.poolr(c.fun, s.p, { adjust: 'generalized', R: matrix(s), side: c.side });
    const target = { fisher: 'm2lp', stouffer: 'z', invchisq: 'chisq1' }[c.fun], covs = C.mvnconv(matrix(s), target, c.side);
    const sumOwn = covs.reduce((a, row) => a + row.reduce((x, y) => x + y, 0), 0), ds = rel(sumOwn, c.sumcov);
    assert.ok(ds < 5e-3, `${t}: covariance sum ${sumOwn} vs poolr ${c.sumcov}`); worstSum = Math.max(worstSum, ds);
    worstP = Math.max(worstP, rel(own.p, c.p)); assert.ok(rel(own.p, c.p) < 0.05, t); n++;
  }
  assert.equal(n, 14 * 6);
  assert.ok(worstSum > 1e-5, 'poolr\'s table does differ from the exact covariances: ' + worstSum);
  console.log(`    poolr generalized: ${n} results; with poolr's covariance sum ${worst.toExponential(1)}; own covariance sums differ by up to ${worstSum.toExponential(1)}, p by up to ${worstP.toExponential(1)} (relative)`);
});

test('covariances of the transformed statistics: equal nested integration in R (1e-10), the closed forms, and each other by two routes', () => {
  let worst = 0;
  for (const c of ref.covx) { const [target, side] = c.name.split('_'), v = C.mvnCov(c.rho, target, Number(side)), d = Math.abs(v - c.cov); assert.ok(d < 1e-10, `${c.name} at ${c.rho}: page ${v} vs R ${c.cov}`); worst = Math.max(worst, d); }
  assert.equal(ref.covx.length, 32);
  for (const rho of [-0.99, -0.4, 0, 0.123, 0.77, 0.999]) { assert.equal(C.mvnCov(rho, 'z', 1), rho); assert.equal(C.mvnCov(rho, 'chisq1', 2), 2 * rho * rho); }
  for (const [target, side] of [['m2lp', 1], ['m2lp', 2], ['z', 2], ['chisq1', 1]]) {
    assert.ok(Math.abs(C.mvnCov(0, target, side)) < 1e-13, target + side + ' at 0');
    // Hermite series against the two-dimensional quadrature
    assert.ok(Math.abs(C.mvnCov(0.6, target, side) - C.covQuadrature(target, side, 0.6)) < 1e-12, target + side + ' series vs quadrature');
  }
  assert.ok(Math.abs(C.mvnCov(1, 'm2lp', 1) - 4) === 0 && C.mvnCov(-1, 'z', 1) === -1 && C.mvnCov(-1, 'chisq1', 2) === 2);
  // Brown (1975) cubic for one-sided -2 log p, good to about 1e-3 for positive correlations
  for (const rho of [0.1, 0.5, 0.9]) assert.ok(Math.abs(C.mvnCov(rho, 'm2lp', 1) - (3.263 * rho + 0.71 * rho * rho + 0.027 * rho ** 3)) < 3e-3);
  console.log('    covariances vs nested integrate() in R: 32 points, largest difference ' + worst.toExponential(1));
});

test('poolr\'s lookup table is the less accurate side: it misses the closed form 2 r^2 by 6e-4 and the integrals by up to 4e-3', () => {
  const names = ['m2lp_1', 'm2lp_2', 'z_1', 'z_2', 'chisq1_1', 'chisq1_2'], worst = {};
  assert.equal(ref.tableInfo.rows, 1991);
  let rows = 0;
  for (const row of ref.table) {
    const rho = row[0]; if (Math.abs(rho) > 0.98 && rho !== 0.993) continue;   // the quadrature branch is slow: one high row is enough here
    names.forEach((nm, i) => { const [target, side] = nm.split('_'), d = Math.abs(C.mvnCov(rho, target, Number(side)) - row[i + 1]); worst[nm] = Math.max(worst[nm] || 0, d); });
    rows++;
  }
  assert.ok(rows > 270);
  assert.equal(worst.z_1, 0);                                   // the table's one-sided z column is rho itself
  for (const nm of names) assert.ok(worst[nm] < 5e-3, nm + ' ' + worst[nm]);
  const closed = Math.max(...ref.table.map((row) => Math.abs(2 * row[0] * row[0] - row[6])));
  assert.ok(closed > 5e-4 && closed < 1e-3, 'table chisq1_2 vs 2 r^2: ' + closed);   // far above its 4-decimal rounding (5e-5)
  assert.ok(worst.z_2 > 3e-3 && worst.m2lp_2 > 5e-4);
  console.log('    poolr mvnlookup vs exact, ' + rows + ' rows: ' + names.map((nm) => nm + ' ' + worst[nm].toExponential(1)).join(', ') + '; chisq1_2 vs 2r^2 ' + closed.toExponential(1));
});

test('effective number of tests from eigenvalues, and input checks', () => {
  assert.equal(C.meff([[1, 0], [0, 1]], 'nyholt').m, 2);
  assert.equal(C.meff([[1, 1], [1, 1]], 'nyholt').m, 1);
  assert.equal(C.meff([[1, 1], [1, 1]], 'galwey').m, 1);
  assert.equal(C.meff([3, 1, 0.5, 0.3, 0.2], 'gao', 0.85).m, 3);
  assert.equal(C.meff([3, 1, 0.5, 0.3, 0.2], 'gao').m, 5);
  assert.throws(() => C.poolr('fisher', [0.1, 0.2], { adjust: 'nyholt' }), /correlation matrix is needed/);
  assert.throws(() => C.poolr('fisher', [0.1, 0.2], { adjust: 'nyholt', R: [[1, 0.2], [0.3, 1]] }), /symmetric/);
  assert.throws(() => C.poolr('fisher', [0.1, 0.2], { adjust: 'nyholt', R: [[1, 0.2, 0], [0.2, 1, 0], [0, 0, 1]] }), /one row and one column per p-value/);
  assert.throws(() => C.poolr('fisher', [0.1, 1.2]), /p-value 2 must lie between 0 and 1/);
  assert.throws(() => C.poolr('tippett', [0.1, 0.2], { adjust: 'generalized', R: [[1, 0.2], [0.2, 1]] }), /Fisher, Stouffer and the inverse chi-square/);
  assert.throws(() => C.sumz([0.1, 0.2], [1]), /one weight per p-value/);
  assert.throws(() => C.invchisq([0.1, 0.2]), /degrees of freedom/);
  assert.throws(() => C.votep([0.1, 0.2], 0), /alpha/);
});

test('quantiles and tails used by the panel', () => {
  const T = globalThis.AlmTail;
  assert.ok(Math.abs(C.qnormUpper(0.025) - 1.959963984540054) < 1e-14);
  assert.ok(Math.abs(C.qnormUpper(1e-100) - 21.273453560966967) < 1e-11);
  for (const p of [0.9, 0.3, 1e-5, 1e-40]) for (const df of [1, 2, 3, 7.5, 40]) assert.ok(rel(T.pchisqUpper(C.qchisqUpper(p, df), df), p) < 1e-11, `qchisq ${p} ${df}`);
  assert.ok(Math.abs(C.pbeta(0.3, 2, 5) - 0.579825) < 1e-12);     // pbeta(0.3, 2, 5)
  assert.ok(Math.abs(C.qbeta(0.05, 1, 5) - (1 - Math.pow(0.95, 0.2))) < 1e-14);
  assert.ok(Math.abs(C.pbinomUpper(3, 10, 0.2) - 0.3222004736) < 1e-12);
});
