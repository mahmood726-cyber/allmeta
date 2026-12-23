'use strict';
// B10 cinema-auto. Rules are the author's reading of the CINeMA papers (UNVERIFIED against the manual); these tests pin
// OUR implementation, not CINeMA's. Run: node --test tests/b10_cinema_auto.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const A = require(path.join(root, 'shared', 'cinema-auto.js'));
const E = require(path.join(root, 'shared', 'cinema-nma-engine.js'));
const R = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'fixtures', 'b4-nma-inconsistency-reference.json'), 'utf8'));
const range = { lo: -0.2, hi: 0.2 };
const ci = (lower, upper) => ({ lower, upper });

test('zones: every boundary of the closed equivalence range', () => {
  const z = (l, u) => A.zonesOf(l, u, range).join('+');
  assert.equal(z(-0.1, 0.1), 'equivalence');
  assert.equal(z(-0.2, 0.2), 'equivalence');                 // ends exactly on the limits: inside (closed range)
  assert.equal(z(-0.2000001, 0.1), 'left+equivalence');
  assert.equal(z(-0.1, 0.2000001), 'equivalence+right');
  assert.equal(z(0.2, 0.5), 'equivalence+right');            // touches the upper limit
  assert.equal(z(0.2000001, 0.5), 'right');
  assert.equal(z(-0.5, -0.2), 'left+equivalence');
  assert.equal(z(-0.5, -0.2000001), 'left');
  assert.equal(z(-0.5, 0.5), 'left+equivalence+right');
  assert.equal(z(0.3, 0.3), 'right');                        // degenerate interval
  assert.equal(z(0, 0), 'equivalence');
  assert.throws(() => A.zonesOf(0.5, 0.1, range), RangeError);
  assert.throws(() => A.zonesOf(NaN, 0.1, range), RangeError);
  assert.throws(() => A.zonesOf(0, 1, { lo: 0.3, hi: 0.1 }), RangeError);
  assert.throws(() => A.zonesOf(0, 1, null), RangeError);
});

test('imprecision: 1 / 2 / 3 zones -> none / some / major', () => {
  const r = (l, u) => A.rateImprecision(ci(l, u), range).rating;
  assert.equal(r(-0.1, 0.1), 'none');
  assert.equal(r(0.3, 0.9), 'none');                         // wholly in one clinically important zone
  assert.equal(r(-0.9, -0.3), 'none');
  assert.equal(r(-0.1, 0.25), 'some');
  assert.equal(r(-0.25, 0.1), 'some');
  assert.equal(r(0.1, 0.9), 'some');
  assert.equal(r(-0.25, 0.25), 'major');
  assert.equal(r(-0.2, 0.2), 'none');
  assert.equal(r(-0.2, 0.2000001), 'some');
  assert.match(A.rateImprecision(ci(-0.25, 0.25), range).reason, /3 zones.*Major concerns/);
});

test('heterogeneity: extra zones reached by the PI beyond the CI', () => {
  const r = (c, p) => A.rateHeterogeneity(c, p, range).rating;
  assert.equal(r(ci(-0.1, 0.1), ci(-0.1, 0.1)), 'none');
  assert.equal(r(ci(-0.1, 0.1), ci(-0.19, 0.19)), 'none');   // wider PI, same zone
  assert.equal(r(ci(-0.1, 0.1), ci(-0.1, 0.3)), 'some');     // 1 -> 2
  assert.equal(r(ci(-0.1, 0.1), ci(-0.5, 0.5)), 'major');    // 1 -> 3
  assert.equal(r(ci(-0.1, 0.3), ci(-0.5, 0.5)), 'some');     // 2 -> 3
  assert.equal(r(ci(-0.25, 0.25), ci(-0.9, 0.9)), 'none');   // already all 3
  assert.equal(r(ci(0.3, 0.5), ci(0.1, 0.6)), 'some');       // right -> equivalence+right
  assert.equal(r(ci(0.3, 0.5), ci(-0.3, 0.6)), 'major');
  assert.equal(r(ci(0.3, 0.5), ci(0.25, 0.6)), 'none');
  assert.equal(A.rateHeterogeneity(ci(0, 1), null, range).rating, null);
});

test('incoherence: p-value cut-offs and boundaries (0.10 and 0.01 -> some)', () => {
  const r = p => A.rateIncoherence(p, 'side').rating;
  assert.equal(r(0.9), 'none'); assert.equal(r(0.1000001), 'none');
  assert.equal(r(0.1), 'some'); assert.equal(r(0.05), 'some'); assert.equal(r(0.01), 'some');
  assert.equal(r(0.0099999), 'major'); assert.equal(r(0), 'major');
  assert.equal(r(NaN), null); assert.equal(r(null), null);
  assert.equal(A.rateIncoherence(0.2, 'global', { some: 0.3 }).rating, 'some');
  assert.match(A.rateIncoherence(0.0004, 'side').reason, /Node-splitting \(SIDE\) p = < 0\.001.*Major/);
  assert.match(A.rateIncoherence(0.5, 'global').reason, /Global design-by-treatment/);
});

test('t quantile matches published table values', () => {
  const ref = [[1, 12.7062047362], [2, 4.30265272991], [5, 2.57058183564], [10, 2.22813885199], [30, 2.04227245630], [120, 1.97993040]];
  for (const [df, q] of ref) assert.ok(Math.abs(A.qt(0.975, df) - q) < 1e-6, 'df ' + df);
  assert.ok(Math.abs(A.qt(0.5, 7)) < 1e-6);
  assert.ok(Number.isNaN(A.qt(0.975, 0)));
});

test('engine copy is a verbatim, current slice of nma-inconsistency (no second NMA engine)', () => {
  const { build } = require(path.join(root, 'validation', 'b10-cinema-auto', 'build-engine.cjs'));
  assert.equal(fs.readFileSync(path.join(root, 'shared', 'cinema-nma-engine.js'), 'utf8'), build());
});

const csv = rows => rows.map(r => [r.A, r.B, r.te, r.se, r.study].join(',')).join('\n');
const lookup = (res, a, b) => res.comparisons.find(c => c.a === a && c.b === b);

test('R reference (netmeta 3.6.1 fixture): network estimates, tau2 and SIDE/global p reproduced; ratings equal ratings from the R numbers', () => {
  const rows = E.parse(csv(R.rows));
  for (const model of ['FE', 'DL']) {
    const rc = R.cases.find(c => c.scale === 1 && c.model === model);
    const res = A.compute(E, rows, { range, tauMethod: model });
    assert.ok(Math.abs(res.tau2 - rc.tau2) < 1e-9, model + ' tau2');
    for (const c of res.comparisons) {
      const ea = rc.network[c.a], eb = rc.network[c.b];
      assert.ok(Math.abs(c.est - (ea.est - eb.est)) < 1e-9, model + ' est ' + c.key);
    }
    for (const t of Object.keys(rc.network)) if (rc.network[t].est !== 0) {
      const c = lookup(res, Object.keys(rc.network).sort()[0], t) || lookup(res, t, Object.keys(rc.network).sort()[0]);
      assert.ok(Math.abs(c.se - rc.network[t].se) < 1e-9, model + ' se vs reference ' + t);   // contrasts against the radix-first treatment
    }
    for (const s of rc.splits) {
      const c = lookup(res, s.a, s.b);
      assert.equal(c.evidence, 'mixed');
      assert.equal(c.incoherence.source, 'side');
      assert.ok(Math.abs(c.incoherence.p - s.p) < 1e-9, model + ' SIDE p ' + s.label);
      assert.equal(c.incoherence.rating, A.rateIncoherence(s.p, 'side').rating, 'rating from R p');
    }
    assert.ok(Math.abs(res.global.p - rc.global.p) < 1e-9, model + ' global p');
  }
});

// ---- independent second implementation of the intervals (graph Laplacian, Simpson-integrated t) ----
function laplacianIntervals(rows, tau2, df, pairs) {
  const trts = [...new Set(rows.flatMap(r => [r.A, r.B]))].sort(), n = trts.length;
  const ix = Object.fromEntries(trts.map((t, i) => [t, i]));
  const L = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  for (const r of rows) {
    const w = 1 / (r.se * r.se + tau2), i = ix[r.A], j = ix[r.B];
    L[i][i] += w; L[j][j] += w; L[i][j] -= w; L[j][i] -= w;
    b[i] += w * r.te; b[j] -= w * r.te;                      // te = A minus B
  }
  // ground node 0: solve L' x = b' by Gauss-Jordan; Var(x_a - x_b) via solving for the unit-contrast vector
  const m = n - 1, Lg = L.slice(1).map(r => r.slice(1));
  function solve(rhs) {
    const M = Lg.map((r, i) => r.concat([rhs[i]]));
    for (let c = 0; c < m; c++) {
      let p = c; for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < m; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= m; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[m] / r[i]);
  }
  const x = [0, ...solve(b.slice(1))];
  const tdens = (t, v) => Math.exp(Math.log(Math.sqrt(v) * Math.sqrt(Math.PI)) * 0 + (lg((v + 1) / 2) - lg(v / 2)) - 0.5 * Math.log(v * Math.PI) - ((v + 1) / 2) * Math.log(1 + t * t / v));
  function lg(z) { // Stirling series with recurrence shift, independent of the module's Lanczos
    let s = 0; while (z < 12) { s -= Math.log(z); z += 1; }
    return s + (z - 0.5) * Math.log(z) - z + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * z) - 1 / (360 * z ** 3) + 1 / (1260 * z ** 5) - 1 / (1680 * z ** 7);
  }
  function qtSimpson(v) { // solve P(0<T<q)=0.475 by Simpson integration + bisection
    const cdfHalf = q => { const N = 4000, h = q / N; let s = tdens(0, v) + tdens(q, v); for (let i = 1; i < N; i++) s += tdens(i * h, v) * (i % 2 ? 4 : 2); return s * h / 3; };
    let lo = 0, hi = 200; for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (cdfHalf(mid) < 0.475) lo = mid; else hi = mid; } return (lo + hi) / 2;
  }
  const tq = tau2 > 0 ? qtSimpson(df) : null, out = {};
  for (const [a, c] of pairs) {
    const e = new Array(m).fill(0); if (ix[a] > 0) e[ix[a] - 1] += 1; if (ix[c] > 0) e[ix[c] - 1] -= 1;
    const v = solve(e).reduce((s, y, i) => s + y * e[i], 0), est = x[ix[a]] - x[ix[c]], se = Math.sqrt(v);
    out[a + '|' + c] = { est, se, ci: [est - 1.959963984540054 * se, est + 1.959963984540054 * se],
      pi: tq ? [est - tq * Math.sqrt(v + tau2), est + tq * Math.sqrt(v + tau2)] : null };
  }
  return out;
}

test('independent re-derivation (Laplacian + Simpson t) of CI/PI on the fixture network, with netmeta tau2 as input', () => {
  const rows = E.parse(csv(R.rows));
  for (const model of ['FE', 'DL']) {
    const rc = R.cases.find(c => c.scale === 1 && c.model === model);
    const res = A.compute(E, rows, { range, tauMethod: model });
    const pairs = res.comparisons.map(c => [c.a, c.b]);
    const ind = laplacianIntervals(R.rows, rc.tau2, res.piDf, pairs);   // tau2 from the R reference, not from our estimator
    for (const c of res.comparisons) {
      const d = ind[c.a + '|' + c.b];
      assert.ok(Math.abs(c.est - d.est) < 1e-9, 'est'); assert.ok(Math.abs(c.se - d.se) < 1e-9, 'se');
      assert.ok(Math.abs(c.ci.lower - d.ci[0]) < 1e-9 && Math.abs(c.ci.upper - d.ci[1]) < 1e-9, 'ci');
      if (d.pi) { assert.ok(Math.abs(c.pi.lower - d.pi[0]) < 1e-6 && Math.abs(c.pi.upper - d.pi[1]) < 1e-6, 'pi ' + model + ' ' + c.key); }
      else assert.deepEqual(c.pi, c.ci);
    }
  }
});

function load(file, name) { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), { window: w }); return w[name]; }
const fixtureNetworks = () => {
  const inco = load('nma-inconsistency/plus-examples.js', 'AlmIncoExamples'), nma = load('nma/example-datasets.js', 'NMA_EXAMPLES');
  const senn = nma.Senn2013.data.split('\n').map(l => { const p = l.split(',').map(s => s.trim()); return [p[1], p[2], p[3], p[4], p[0]].join(','); }).join('\n');
  return [
    { id: 'Baker2009 (log OR, 2-arm subset)', text: inco.find(e => e.id === 'Baker2009').text, range: { lo: Math.log(0.8), hi: Math.log(1.25) } },
    { id: 'Linde2015 (log OR, 2-arm subset)', text: inco.find(e => e.id === 'Linde2015').text, range: { lo: Math.log(0.8), hi: Math.log(1.25) } },
    { id: 'Senn2013 (HbA1c MD, %)', text: senn, range: { lo: -0.2, hi: 0.2 } },
    { id: 'b4 netmeta fixture (4 treatments)', text: csv(R.rows), range }
  ];
};

test('>=3 fixture networks: every comparison gets three domains with reasoning; invariants hold', () => {
  const nets = fixtureNetworks(); assert.ok(nets.length >= 3);
  for (const n of nets) {
    const rows = E.parse(n.text);
    const res = A.compute(E, rows, { range: n.range });
    assert.ok(res.comparisons.length >= 3, n.id);
    for (const c of res.comparisons) {
      for (const d of ['imprecision', 'heterogeneity', 'incoherence']) {
        assert.ok(['none', 'some', 'major', null].includes(c[d].rating), n.id + d);
        assert.ok(c[d].reason.length > 20, 'reasoning text ' + n.id + c.key + d);
      }
      assert.ok(c.pi.lower <= c.ci.lower + 1e-12 && c.pi.upper >= c.ci.upper - 1e-12, 'PI contains CI');
      if (res.tau2 === 0) assert.equal(c.heterogeneity.rating, 'none');
    }
  }
});

test('input guards: bad range, disconnected network', () => {
  assert.throws(() => A.compute(E, E.parse('A,B,0.1,0.1\nB,C,0.1,0.1\nA,C,0.1,0.1'), { range: { lo: 1, hi: 0 } }), RangeError);
  assert.throws(() => A.compute(E, E.parse('A,B,0.1,0.1\nB,C,0.1,0.1\nD,E,0.1,0.1'), { range }), /disconnected/);
});

test('unverified list is exported and the file header says so', () => {
  assert.ok(A.UNVERIFIED.length >= 5);
  assert.match(fs.readFileSync(path.join(root, 'shared', 'cinema-auto.js'), 'utf8'), /UNVERIFIED AGAINST THE CINeMA MANUAL/);
});
