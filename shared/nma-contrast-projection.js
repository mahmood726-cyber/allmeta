/* Contrast-space projection, independently implemented from the supplied method.
 * est = t2 - t1; thetaNMA[i][j] = treatment j minus treatment i.
 * No DOM, data, or statistical-library dependency. For inferred multi-arm
 * covariance, load nma-multiarm-v1.js first in a browser (required in Node).
 * See validation/nma-contrast-projection/README.md for the numerical contract.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./nma-multiarm-v1.js'));
  } else if (typeof define === 'function' && define.amd) {
    define([], function () { return factory(root.AlmNmaMultiarm); });
  } else root.AlmNmaContrastProjection = factory(root.AlmNmaMultiarm);
}(typeof self !== 'undefined' ? self : this, function (multiarm) {
  'use strict';
  var EPS = 1e-12;
  function fail(s) { throw new RangeError(s); }
  function finite(x) { return typeof x === 'number' && isFinite(x); }
  function checked(x) { if (!finite(x)) fail('Numerical range exceeded'); return x; }
  function zeros(n, m) { var a = [], i, j; for (i = 0; i < n; i++) { a[i] = []; for (j = 0; j < m; j++) a[i][j] = 0; } return a; }
  function vec(n) { return zeros(1, n)[0]; }
  function eye(n) { var a = zeros(n, n); for (var i = 0; i < n; i++) a[i][i] = 1; return a; }
  function tr(a) { var b = zeros(a[0].length, a.length); for (var i = 0; i < a.length; i++) for (var j = 0; j < a[0].length; j++) b[j][i] = a[i][j]; return b; }
  function mm(a, b) { var c = zeros(a.length, b[0].length); for (var i = 0; i < a.length; i++) for (var k = 0; k < b.length; k++) if (a[i][k]) for (var j = 0; j < b[0].length; j++) c[i][j] += a[i][k] * b[k][j]; return c; }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return checked(s); }
  function mv(a, b) { return a.map(function (r) { return dot(r, b); }); }
  function quad(x, a) { return dot(x, mv(a, x)); }
  function minus(a, b) { return a.map(function (x, i) { return x - b[i]; }); }
  function addTo(a, b) { for (var i = 0; i < a.length; i++) for (var j = 0; j < a[i].length; j++) a[i][j] = checked(a[i][j] + b[i][j]); }
  function maxabs(a) { var s = 0; a.forEach(function (r) { r.forEach(function (v) { s = Math.max(s, Math.abs(v)); }); }); return s; }
  function close(a, b, tol, name) { if (!finite(a) || !finite(b) || Math.abs(a - b) > tol) fail(name + ' failed'); }
  function sameMatrix(a, b, tol, name) { for (var i = 0; i < a.length; i++) for (var j = 0; j < a[i].length; j++) close(a[i][j], b[i][j], tol, name); }
  function matrix(a, n, m, name) {
    if (!Array.isArray(a) || a.length !== n) fail(name + ': wrong dimensions');
    return a.map(function (r) { if (!Array.isArray(r) || r.length !== m || !r.every(finite)) fail(name + ': non-finite entries or wrong dimensions'); return r.slice(); });
  }
  // Cholesky with diagonal equilibration: scales are outcome-unit independent.
  function inverseSPD(a) {
    var n = a.length, l = zeros(n, n), scale = [], i, j, k, v;
    for (i = 0; i < n; i++) { if (!(a[i][i] > 0) || !finite(a[i][i])) fail('Singular or incoherent covariance/information matrix'); scale[i] = Math.sqrt(a[i][i]); }
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) {
      v = a[i][j] / scale[i] / scale[j];
      for (k = 0; k < j; k++) v -= l[i][k] * l[j][k];
      if (i === j) { if (!(v > EPS)) fail('Singular or ill-conditioned covariance/information matrix'); l[i][j] = Math.sqrt(v); }
      else l[i][j] = v / l[j][j];
    }
    var out = zeros(n, n);
    for (j = 0; j < n; j++) {
      var z = vec(n), x = vec(n);
      for (i = 0; i < n; i++) { v = i === j ? 1 : 0; for (k = 0; k < i; k++) v -= l[i][k] * z[k]; z[i] = v / l[i][i]; }
      for (i = n - 1; i >= 0; i--) { v = z[i]; for (k = i + 1; k < n; k++) v -= l[k][i] * x[k]; x[i] = v / l[i][i]; }
      for (i = 0; i < n; i++) out[i][j] = checked(x[i] / scale[i] / scale[j]);
    }
    // A positive pivot is not a precision certificate. Bound the roundoff
    // amplification in the equilibrated system before exposing fitted values.
    var norm = 0, invnorm = 0;
    for (i = 0; i < n; i++) {
      var rownorm = 0, invrownorm = 0;
      for (j = 0; j < n; j++) { rownorm += Math.abs(a[i][j] / scale[i] / scale[j]); invrownorm += Math.abs(out[i][j] * scale[i] * scale[j]); }
      norm = Math.max(norm, rownorm); invnorm = Math.max(invnorm, invrownorm);
    }
    if (!(8 * n * 2.220446049250313e-16 * norm * invnorm <= 1e-7)) fail('Ill-conditioned covariance/information matrix: cannot certify numerical precision; check near-dependent contrasts and covariance precision. No ridge or rank truncation applied');
    return out;
  }
  function leftInverse(a) { var at = tr(a); return mm(inverseSPD(mm(at, a)), at); }
  // For V=A C A', A full column rank, V+ = A+ ' C^-1 A+.
  // This factors the Moore-Penrose inverse without diagonalising a large V.
  function pseudoFromEmbedding(a, ci) { var l = leftInverse(a); return mm(mm(tr(l), ci), l); }
  function incidence(pairs, labels) {
    return pairs.map(function (r) { var x = vec(labels.length - 1), i = labels.indexOf(r.t1) - 1, j = labels.indexOf(r.t2) - 1; if (i >= 0) x[i]--; if (j >= 0) x[j]++; return x; });
  }
  function fullPairs(labels) { var p = []; for (var i = 0; i < labels.length; i++) for (var j = i + 1; j < labels.length; j++) p.push({ t1: labels[i], t2: labels[j] }); return p; }
  function logGamma(x) {
    var c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.505632735149312e-7];
    x--; var a = c[0], t = x + 7.5; for (var i = 1; i < c.length; i++) a += c[i] / (x + i);
    return 0.9189385332046727 + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function chiSquareUpper(q, df) {
    if (!finite(q) || q < 0 || !finite(df) || df < 0 || Math.floor(df) !== df) fail('Invalid chi-squared statistic or df');
    if (!df) return null; if (!q) return 1;
    var a = df / 2, x = q / 2, pref = Math.exp(a * Math.log(x) - x - logGamma(a)), n, delta;
    if (x < a + 1) {
      var sum = 1 / a, term = sum;
      for (n = 1; n <= 10000; n++) { term *= x / (a + n); sum += term; if (Math.abs(term) <= Math.abs(sum) * 2e-16) return Math.max(0, Math.min(1, 1 - pref * sum)); }
    } else {
      var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
      for (n = 1; n <= 10000; n++) {
        var an = -n * (n - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
        c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; delta = c * d; h *= delta;
        if (Math.abs(delta - 1) < 4e-16) return Math.max(0, Math.min(1, pref * h));
      }
    }
    fail('Incomplete gamma did not converge');
  }
  function assemble(rows, opts) {
    if (!Array.isArray(rows) || !rows.length) fail('Input must be a nonempty array; at least two treatments are required');
    var by = Object.create(null), labels = Object.create(null), blocks = [];
    rows.forEach(function (r, i) {
      if (!r || typeof r.study !== 'string' || !r.study.length || typeof r.t1 !== 'string' || typeof r.t2 !== 'string' || !r.t1.length || !r.t2.length) fail('Rows need nonempty string study and treatment labels');
      if (r.t1 === r.t2) fail('A contrast requires two different treatments');
      if (!finite(r.est) || !finite(r.se) || !(r.se > 0) || !finite(r.se * r.se) || !(r.se * r.se > 0)) fail('Every estimate must be finite and se must be finite and positive');
      if (!by[r.study]) by[r.study] = [];
      by[r.study].push({ row: r, index: i }); labels[r.t1] = true; labels[r.t2] = true;
    });
    var treatments = Object.keys(labels).sort(); if (treatments.length < 2) fail('Fewer than two treatments');
    var ref = opts.ref === undefined ? treatments[0] : opts.ref;
    if (treatments.indexOf(ref) < 0) fail('Unknown reference treatment');
    var ordered = [ref].concat(treatments.filter(function (t) { return t !== ref; }));
    Object.keys(by).sort().forEach(function (id) {
      var records = by[id], rs = records.map(function (r) { return r.row; }), ls = Object.create(null), seen = Object.create(null);
      rs.forEach(function (r) { ls[r.t1] = true; ls[r.t2] = true; var key = JSON.stringify([r.t1, r.t2].sort()); if (seen[key]) fail('Duplicate comparison in study ' + id); seen[key] = true; });
      var arms = Object.keys(ls).sort(), a = incidence(rs, arms), l = leftInverse(a), y = rs.map(function (r) { return r.est; });
      var yb = mv(l, y), supplied = opts.covariances && Object.prototype.hasOwnProperty.call(opts.covariances, id), v, cb;
      if (supplied) {
        v = matrix(opts.covariances[id], rs.length, rs.length, 'Covariance for ' + id);
        var vs = maxabs(v); sameMatrix(v, tr(v), 1e-12 * vs, 'Covariance symmetry');
        rs.forEach(function (r, i) { close(v[i][i], r.se * r.se, 1e-10 * r.se * r.se, 'Covariance diagonal versus se squared'); });
        cb = mm(mm(l, v), tr(l));
        sameMatrix(v, mm(mm(a, cb), tr(a)), 1e-10 * vs, 'Coherent contrast covariance');
      } else if (arms.length === 2) cb = [[rs[0].se * rs[0].se]];
      else {
        if (rs.length !== arms.length * (arms.length - 1) / 2) fail('Reduced multi-arm rows require an explicit covariance block: ' + id);
        if (!multiarm) fail('Load AlmNmaMultiarm to infer multi-arm covariance');
        // Reuse the neighbouring module's row-to-study and design assembly.
        // Unlike its rounding accommodation, CSP requires exact coherent effects.
        var built = multiarm.buildStudies(rs);
        if (built.errors.length) fail(built.errors.join('; '));
        var st = built.studies[0], asm = multiarm.assemble([st], arms, arms[0]); cb = asm.V;
        var cs = maxabs(cb), av = st.v;
        arms.forEach(function (t) { if (av[t] < -1e-10 * cs) fail('Incoherent independent-arm variance in study ' + id); });
        rs.forEach(function (r) { close(av[r.t1] + av[r.t2], r.se * r.se, 1e-10 * cs, 'Independent-arm covariance assumption'); });
      }
      var ys = Math.max.apply(null, y.map(Math.abs).concat([1]));
      mv(a, yb).forEach(function (v2, i) { close(v2, y[i], 1e-10 * ys, 'Coherent within-study effects'); });
      var ci = inverseSPD(cb), pairs = fullPairs(arms), f = incidence(pairs, arms);
      var bp = arms.slice(1).map(function (t) { return {t1: arms[0], t2: t}; });
      var xb = incidence(bp, ordered);
      blocks.push({id: id, arms: arms, design: JSON.stringify(arms), indices: records.map(function (r) { return r.index; }), a: a, l: l, y: y, yb: yb, cb: cb, ci: ci, xb: xb, f: f, pairs: pairs});
    });
    // Graph connectivity is checked independently of numerical inversion.
    var reached = Object.create(null); reached[ref] = true; var changed = true;
    while (changed) { changed = false; rows.forEach(function (r) { if (reached[r.t1] && !reached[r.t2]) { reached[r.t2] = true; changed = true; } if (reached[r.t2] && !reached[r.t1]) { reached[r.t1] = true; changed = true; } }); }
    if (Object.keys(reached).length !== treatments.length) fail('Disconnected network');
    return {blocks: blocks, treatments: treatments, ref: ref, ordered: ordered};
  }
  function fit(rows, opts) {
    opts = opts || {};
    if (typeof opts !== 'object' || Array.isArray(opts)) fail('Options must be an object');
    if (opts.covariances !== undefined && (!opts.covariances || typeof opts.covariances !== 'object' || Array.isArray(opts.covariances))) fail('covariances must be an object of study blocks');
    if (opts.model !== undefined && opts.model !== 'fe' && opts.model !== 're') fail('model must be fe or re');
    if (opts.tau2 !== undefined && (!finite(opts.tau2) || opts.tau2 < 0)) fail('tau2 must be finite and nonnegative');
    if (opts.model !== 're' && opts.tau2 !== undefined) fail('tau2 requires model re');
    if (opts.model === 're' && opts.tau2 === undefined && !opts.covariances) fail('Conditional RE requires supplied V(tau2) blocks or tau2');
    var built = assemble(rows, opts), blocks = built.blocks, treatments = built.treatments, n = treatments.length - 1;
    var outcomeScale = rows.reduce(function (s, r) { return Math.max(s, Math.abs(r.est)); }, 1);
    if (opts.model === 're' && opts.tau2 === undefined) blocks.forEach(function (b) { if (!Object.prototype.hasOwnProperty.call(opts.covariances, b.id)) fail('Supply V(tau2) for every study in conditional RE'); });
    var basis = opts.basis === undefined ? eye(n) : matrix(opts.basis, n, n, 'Basis transform');
    // Test full column rank before use; arbitrary invertible coordinate changes.
    leftInverse(basis);
    var info = zeros(n, n), rhs = vec(n), rankV = 0, designs = Object.create(null);
    blocks.forEach(function (b) {
      var k = b.arms.length - 1;
      if (opts.model === 're' && opts.tau2 !== undefined) {
        b.cb = b.cb.map(function (r, i) { return r.map(function (x, j) { return checked(x + opts.tau2 * (i === j ? 1 : 0.5)); }); }); b.ci = inverseSPD(b.cb);
      }
      b.x = mm(b.xb, basis); b.wX = mm(b.ci, b.x);
      addTo(info, mm(tr(b.x), b.wX)); var sy = mv(tr(b.wX), b.yb);
      for (var i = 0; i < n; i++) rhs[i] = checked(rhs[i] + sy[i]);
      rankV += k;
      if (!designs[b.design]) designs[b.design] = {info: zeros(k, k), rhs: vec(k)};
      var d = designs[b.design], wy = mv(b.ci, b.yb); addTo(d.info, b.ci);
      for (var j = 0; j < k; j++) d.rhs[j] += wy[j];
      b.wp = pseudoFromEmbedding(b.a, b.ci); b.wf = pseudoFromEmbedding(b.f, b.ci);
      b.yf = mv(b.f, b.yb); b.vf = mm(mm(b.f, b.cb), tr(b.f));
    });
    var ic = inverseSPD(info), beta = mv(ic, rhs), basic = mv(basis, beta), pD = 0;
    Object.keys(designs).forEach(function (key) { var d = designs[key]; pD += d.rhs.length; d.gamma = mv(inverseSPD(d.info), d.rhs); });
    var qnet = 0, qhet = 0, qinc = 0;
    blocks.forEach(function (b) { var yc = mv(b.x, beta), yd = designs[b.design].gamma; qnet += quad(minus(b.yb, yc), b.ci); qhet += quad(minus(b.yb, yd), b.ci); qinc += quad(minus(yd, yc), b.ci); });
    close(qnet, qhet + qinc, 1e-9 * Math.max(1, Math.abs(qnet), Math.abs(qhet) + Math.abs(qinc)), 'Q additivity');
    var dfnet = rankV - n, dfhet = rankV - pD, dfinc = pD - n;
    if (dfnet < 0 || dfhet < 0 || dfinc < 0 || dfnet !== dfhet + dfinc) fail('Invalid model degrees of freedom');
    function diagnostic(q, df) { return {Q: checked(q), df: df, p: opts.model === 're' ? null : chiSquareUpper(q, df), status: opts.model === 're' ? 'Conditional descriptive diagnostic at supplied V(tau2); no chi-squared test; tau2 uncertainty not propagated' : df ? 'Chi-squared upper-tail test' : 'no test available'}; }
    var Q = {net: diagnostic(qnet, dfnet), het: diagnostic(qhet, dfhet), inc: diagnostic(qinc, dfinc), rankV: rankV, pD: pD};
    var theta = treatments.map(function (a) { return treatments.map(function (b) { var i = built.ordered.indexOf(a), j = built.ordered.indexOf(b); return (j ? basic[j - 1] : 0) - (i ? basic[i - 1] : 0); }); });
    function contrast(a, b) {
      if (treatments.indexOf(a) < 0 || treatments.indexOf(b) < 0 || a === b) fail('Target requires two distinct known treatments');
      var x = incidence([{t1: a, t2: b}], built.ordered)[0], d = mv(tr(basis), x), u = mv(ic, d), variance = dot(d, u);
      var coefficients = vec(rows.length), studyContributions = [], edges = [], direct = [], wd = 0, cd = 0, est = 0;
      var qd = blocks.map(function (st) { return vec(st.pairs.length); }), qi = blocks.map(function (st) { return vec(st.pairs.length); });
      function edge(st, si, from, to, w) { var pair = st.pairs.filter(function (p) { return (p.t1 === from && p.t2 === to) || (p.t2 === from && p.t1 === to); })[0]; var index = st.pairs.indexOf(pair), sign = pair.t1 === from ? 1 : -1; return {from: from, to: to, study: st.id, weight: w, delta: sign * st.yf[index], block: si, index: index, sign: sign}; }
      blocks.forEach(function (st, si) {
        var z = mv(st.x, u), p = mv(st.wp, mv(st.a, z)), pf = mv(st.wf, mv(st.f, z));
        var value = dot(p, st.y); est += value;
        st.indices.forEach(function (ix, j) { coefficients[ix] = p[j]; });
        var balance = vec(st.arms.length);
        st.pairs.forEach(function (r, j) { balance[st.arms.indexOf(r.t1)] += pf[j]; balance[st.arms.indexOf(r.t2)] -= pf[j]; });
        var supply = balance.map(function (v) { return Math.max(v, 0); }), demand = balance.map(function (v) { return Math.max(-v, 0); });
        var ia = st.arms.indexOf(a), ib = st.arms.indexOf(b), w = ia < 0 || ib < 0 ? 0 : Math.min(supply[ia], demand[ib]);
        if (w <= EPS) w = 0;
        if (w > 0) { var e = edge(st, si, a, b, w); direct.push(e); qd[si][e.index] += e.sign * w; cd += w * e.delta; wd += w; supply[ia] -= w; demand[ib] -= w; }
        studyContributions.push({study: st.id, design: st.arms.slice(), contribution: value, rowIndices: st.indices.slice(), coefficients: p, fullCoefficients: pf, fullPairs: st.pairs.map(function (r) { return [r.t1, r.t2]; }), balance: balance, directWeight: w});
        // Strict maxima, then sorted UTF-16 treatment labels, fix ties.
        for (var step = 0; step < 2 * st.arms.length; step++) {
          var best = 0, bu = -1, bv = -1;
          for (var i = 0; i < supply.length; i++) for (var j = 0; j < demand.length; j++) { var w2 = Math.min(supply[i], demand[j]); if (w2 > best + EPS) { best = w2; bu = i; bv = j; } }
          if (best <= EPS) break;
          edges.push(edge(st, si, st.arms[bu], st.arms[bv], best)); supply[bu] -= best; demand[bv] -= best;
        }
        if (supply.some(function (s) { return s > 1e-10; }) || demand.some(function (s) { return s > 1e-10; })) fail('Study balance allocation failed');
      });
      edges.sort(function (e, f) { var x1 = [e.from, e.to, e.study], x2 = [f.from, f.to, f.study]; for (var i = 0; i < 3; i++) if (x1[i] !== x2[i]) return x1[i] < x2[i] ? -1 : 1; return 0; });
      var adjacency = treatments.map(function () { return []; }), startIndex = treatments.indexOf(a), endIndex = treatments.indexOf(b);
      edges.forEach(function (e) { e.fromIndex = treatments.indexOf(e.from); e.toIndex = treatments.indexOf(e.to); adjacency[e.fromIndex].push(e); });
      var paths = [], wi = 0, ci = 0;
      // Widest path (max-min Dijkstra); ties: fewest edges, then lexicographic
      // sequence of (from,to,study), found by ordered breadth-first search.
      for (var count = 0; count <= edges.length; count++) {
        var cap = vec(treatments.length), used = vec(treatments.length); cap[startIndex] = Infinity;
        for (var it = 0; it < treatments.length; it++) {
          var node = -1, bestCap = 0, ti, ei, outgoing, candidate;
          for (ti = 0; ti < treatments.length; ti++) if (!used[ti] && cap[ti] > bestCap) { node = ti; bestCap = cap[ti]; }
          if (node < 0 || bestCap <= EPS || node === endIndex) break;
          used[node] = true; outgoing = adjacency[node];
          for (ei = 0; ei < outgoing.length; ei++) {
            candidate = outgoing[ei];
            if (candidate.weight > EPS) cap[candidate.toIndex] = Math.max(cap[candidate.toIndex], Math.min(bestCap, candidate.weight));
          }
        }
        if (cap[endIndex] <= EPS) break;
        var queue = [startIndex], previous = new Array(treatments.length); previous[startIndex] = null;
        for (var pos = 0; pos < queue.length && previous[endIndex] === undefined; pos++) {
          outgoing = adjacency[queue[pos]];
          for (ei = 0; ei < outgoing.length; ei++) {
            candidate = outgoing[ei];
            if (candidate.weight >= cap[endIndex] - EPS && candidate.weight > EPS && previous[candidate.toIndex] === undefined) { previous[candidate.toIndex] = candidate; queue.push(candidate.toIndex); }
          }
        }
        if (previous[endIndex] === undefined) fail('Widest path extraction failed');
        var path = [], target = endIndex, weight = Infinity;
        while (target !== startIndex) { var pe = previous[target]; path.unshift(pe); weight = Math.min(weight, pe.weight); target = pe.fromIndex; }
        var delta = 0; path.forEach(function (e) { delta += e.delta; qi[e.block][e.index] += weight * e.sign; e.weight -= weight; });
        paths.push({weight: weight, delta: delta, contribution: weight * delta, treatments: [a].concat(path.map(function (e) { return e.to; })), segments: path.map(function (e) { return {from: e.from, to: e.to, study: e.study, delta: e.delta}; })}); wi += weight; ci += weight * delta;
      }
      if (edges.some(function (e) { return e.weight > 1e-10; })) {
        var error = new RangeError('Canonical path decomposition has residual circulation for ' + JSON.stringify([a, b]) + '. GLS remains defined (error.projection); nonnegative direct/indirect shares are unavailable. Check supplied covariance: independent-arm blocks (including shared-baseline covariance and tau2/2 additions) support acyclic flow; general correlated contrasts need a method retaining signed cycle contributions. Do not discard cycles or replace a justified covariance to force percentages');
        error.code = 'CSP_RESIDUAL_CIRCULATION';
        error.projection = {est: est, se: Math.sqrt(variance), variance: variance, coefficients: coefficients, studyContributions: studyContributions};
        error.residualEdges = edges.filter(function (e) { return e.weight > 1e-10; }).map(function (e) { return {from: e.from, to: e.to, study: e.study, weight: e.weight, delta: e.delta}; });
        throw error;
      }
      var effectScale = Math.max(outcomeScale, Math.abs(est), Math.abs(cd) + Math.abs(ci));
      close(wd + wi, 1, 1e-10, 'Direct/indirect weight normalisation'); close(est, cd + ci, 1e-10 * effectScale, 'Canonical estimate reconstruction');
      var vd = 0, vi = 0, vtotal = 0, covdi = 0;
      blocks.forEach(function (st, i) { var qt = qd[i].map(function (x2, j) { return x2 + qi[i][j]; }); vd += quad(qd[i], st.vf); vi += quad(qi[i], st.vf); covdi += dot(qd[i], mv(st.vf, qi[i])); vtotal += quad(qt, st.vf); });
      close(vtotal, variance, 1e-10 * Math.max(Math.abs(vtotal), Math.abs(variance)), 'Canonical variance reconstruction'); close(est, theta[treatments.indexOf(a)][treatments.indexOf(b)], 1e-10 * effectScale, 'Projection estimate');
      return {est: est, se: Math.sqrt(variance), variance: variance, coefficients: coefficients, studyContributions: studyContributions, paths: paths, direct: direct.map(function (e) { return {study: e.study, weight: e.weight, delta: e.delta}; }), wDirect: wd, wIndirect: wi, CDirect: cd, CIndirect: ci, thetaDirect: wd > EPS ? cd / wd : null, thetaIndirect: wi > EPS ? ci / wi : null, varDirect: wd > EPS ? vd / (wd * wd) : null, varIndirect: wi > EPS ? vi / (wi * wi) : null, varCDirect: vd, varCIndirect: vi, covCDirectCIndirect: covdi};
    }
    return {treatments: treatments, ref: built.ref, thetaNMA: theta, contrast: contrast, Q: Q, model: opts.model === 're' ? 'conditional random effects' : 'common effect', tau2: opts.tau2 === undefined ? null : opts.tau2, warnings: opts.model === 're' ? ['Conditional on V(tau2); tau2 uncertainty is not propagated; Q p-values are unavailable.'] : []};
  }
  return {fit: fit, chiSquareUpper: chiSquareUpper};
}));
