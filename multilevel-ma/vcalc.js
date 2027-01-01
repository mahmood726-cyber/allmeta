/* multilevel-ma/vcalc.js: the covariance matrix of dependent effect size estimates, built from the structure of the data.
 *
 * AlmVcalc.build(rows, opts) is metafor::vcalc(vi, cluster, subgroup, obs, type, time1, time2, grp1, grp2, w1, w2, rho, phi,
 * nearpd) written out: inside a cluster (a study, or a study and subgroup) the correlation between the sampling errors of
 * two estimates is
 *
 *   [ same type ? (same obs ? 1 : rho_within[obs_i, obs_j]) : rho_between[type_i, type_j] ]
 *   x  (c11/sqrt(w1i w1j) - c12/sqrt(w1i w2j) - c21/sqrt(w2i w1j) + c22/sqrt(w2i w2j)) / (d_i d_j),
 *
 *   c_ab = (group a of i = group b of j) ? phi^|time a of i - time b of j| : 0,
 *   d_i  = sqrt(1/w1i + 1/w2i - 2 c12(i, i)/sqrt(w1i w2i)),
 *
 * and V = S R S with S = diag(sqrt(vi)). The arithmetic follows R's order of operations, so V equals R's to the last digits.
 * AlmVcalc.impute(rows, opts) is clubSandwich::impute_covariance_matrix (r, ti + ar1, smooth_vi, subgroup).
 * AlmVcalc.nearPD(R) is Matrix::nearPD(R, corr = TRUE) (Higham's alternating projections with Dykstra's correction), and
 * AlmVcalc.eigen(R) the eigenvalues by cyclic Jacobi rotations.
 *
 * Where the page differs from R, on purpose:
 * - R decides "not positive definite" by "an eigenvalue <= 2.2e-16". For a singular matrix (a correlation of exactly 1, or
 *   the same contrast entered twice) the smallest eigenvalue is rounding noise of either sign, so R's warning comes and goes
 *   with the order of the rows. The page reports the smallest eigenvalue and calls a block singular when it is below
 *   n * 2.2e-16 * the largest; R's verdict is given next to it (pdR).
 * - R returns a matrix of NaN without a message when an estimate compares a group with itself at the same time, or when
 *   phi < 0 meets a time difference that is not a whole number. The page refuses and names the row.
 */
(function (root) {
  'use strict';
  var EPS = 2.220446049250313e-16, finite = Number.isFinite;
  function fail(m) { throw Object.assign(new Error(m), { refusal: true }); }
  var FIELDS = ['subgroup', 'type', 'obs', 'grp1', 'grp2', 'time1', 'time2', 'w1', 'w2'];
  function has(rows, f) { return rows.some(function (r) { return r[f] !== undefined && r[f] !== null && String(r[f]) !== ''; }); }

  /* ---- symmetric eigen-decomposition, cyclic Jacobi; values in decreasing order, vectors in the columns of Q ---- */
  function eigen(M) {
    var n = M.length, A = M.map(function (r) { return r.slice(); }), Q = [], i, j, p, q, sweep;
    for (i = 0; i < n; i++) { Q.push([]); for (j = 0; j < n; j++) Q[i].push(i === j ? 1 : 0); }
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) { A[i][j] = A[j][i] = 0.5 * (A[i][j] + A[j][i]); }
    for (sweep = 0; sweep < 100; sweep++) {
      var off = 0, dg = 0;
      for (p = 0; p < n; p++) { dg += A[p][p] * A[p][p]; for (q = p + 1; q < n; q++) off += A[p][q] * A[p][q]; }
      if (off === 0 || off < 1e-34 * dg) break;
      for (p = 0; p < n - 1; p++) for (q = p + 1; q < n; q++) {
        if (A[p][q] === 0) continue;
        var theta = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c, k;
        for (k = 0; k < n; k++) { var akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
        for (k = 0; k < n; k++) { var apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
        A[p][q] = A[q][p] = 0;
        for (k = 0; k < n; k++) { var qkp = Q[k][p], qkq = Q[k][q]; Q[k][p] = c * qkp - s * qkq; Q[k][q] = s * qkp + c * qkq; }
      }
    }
    var order = []; for (i = 0; i < n; i++) order.push(i);
    order.sort(function (a, b) { return A[b][b] - A[a][a]; });
    return { values: order.map(function (o) { return A[o][o]; }), vectors: Q.map(function (r) { return order.map(function (o) { return r[o]; }); }) };
  }
  function normI(M) { var m = 0; M.forEach(function (r) { var s = 0; r.forEach(function (x) { s += Math.abs(x); }); if (s > m) m = s; }); return m; }

  /* ---- Matrix::nearPD(x, corr = TRUE), default settings ---- */
  function nearPD(x, o) {
    o = Object.assign({ eigTol: 1e-6, convTol: 1e-7, posdTol: 1e-8, maxit: 100 }, o || {});
    var n = x.length, i, j, X = x.map(function (r, a) { return r.map(function (v, b) { return 0.5 * (v + x[b][a]); }); }), x0 = X.map(function (r) { return r.slice(); });
    var DS = X.map(function (r) { return r.map(function () { return 0; }); }), iter = 0, converged = false, conv = Infinity, Y, R, e;
    function rebuild(Qm, d, keep) {
      var out = [], a, b, c2;
      for (a = 0; a < n; a++) { out.push([]); for (b = 0; b < n; b++) { var s = 0; for (c2 = 0; c2 < n; c2++) if (keep[c2]) s += Qm[a][c2] * d[c2] * Qm[b][c2]; out[a].push(s); } }
      return out;
    }
    while (iter < o.maxit && !converged) {
      Y = X; R = Y.map(function (r, a) { return r.map(function (v, b) { return v - DS[a][b]; }); });
      e = eigen(R);
      var keep = e.values.map(function (d) { return d > o.eigTol * e.values[0]; });
      if (!keep.some(Boolean)) fail('The correlation matrix of a cluster has no positive eigenvalue, so no nearby valid matrix exists.');
      X = rebuild(e.vectors, e.values, keep);
      DS = X.map(function (r, a) { return r.map(function (v, b) { return v - R[a][b]; }); });
      for (i = 0; i < n; i++) X[i][i] = 1;
      conv = normI(Y.map(function (r, a) { return r.map(function (v, b) { return v - X[a][b]; }); })) / normI(Y);
      iter++; converged = conv <= o.convTol;
    }
    e = eigen(X);
    var d = e.values.slice(), Eps = o.posdTol * Math.abs(d[0]);
    if (d[n - 1] < Eps) {
      for (i = 0; i < n; i++) if (d[i] < Eps) d[i] = Eps;
      var od = X.map(function (r, a) { return r[a]; }), Z = rebuild(e.vectors, d, d.map(function () { return true; }));
      var D = Z.map(function (r, a) { return Math.sqrt(Math.max(Eps, od[a]) / r[a]); });
      X = Z.map(function (r, a) { return r.map(function (v, b) { return D[a] * v * D[b]; }); });
    }
    for (i = 0; i < n; i++) X[i][i] = 1;
    // R stores the result as a symmetric matrix and reads back its upper triangle
    for (i = 0; i < n; i++) for (j = 0; j < i; j++) X[i][j] = X[j][i];
    var f = 0; for (i = 0; i < n; i++) for (j = 0; j < n; j++) f += (x0[i][j] - X[i][j]) * (x0[i][j] - X[i][j]);
    return { mat: X, iterations: iter, converged: converged, relTol: conv, normF: Math.sqrt(f), eigenvalues: d };
  }

  function judge(Rc) {
    var n = Rc.length, ev = n === 1 ? [Rc[0][0]] : eigen(Rc).values, lo = ev[n - 1], hi = ev[0];
    return { min: lo, max: hi, pdR: !(lo <= EPS), status: lo < -n * EPS * hi ? 'indefinite' : lo <= n * EPS * hi ? 'singular' : 'positive definite' };
  }

  function groupRows(rows, keyOf) {
    var m = new Map();
    rows.forEach(function (r, i) { var key = keyOf(r); if (!m.has(key)) m.set(key, []); m.get(key).push(i); });
    return Array.from(m.entries()).map(function (e) { return { label: e[0], idx: e[1] }; });
  }
  function checkBasic(rows) {
    if (!Array.isArray(rows) || rows.length < 2) fail('At least two estimates are needed.');
    rows.forEach(function (r, i) {
      if (r.cluster === undefined || r.cluster === null || String(r.cluster) === '') fail('Row ' + (i + 1) + ': the study label is missing.');
      if (!finite(r.v) || !(r.v > 0)) fail('Row ' + (i + 1) + ': the sampling variance must be a positive number.');
    });
  }
  /* A correlation setting: a number, or { names: [...], matrix: [[...]] } (a full table by label). Returns a lookup. */
  function lookup(spec, labels, what) {
    if (typeof spec === 'number') {
      if (!finite(spec) || Math.abs(spec) > 1) fail('The correlation ' + what + ' must be between -1 and 1.');
      return function () { return spec; };
    }
    if (!spec || !Array.isArray(spec.names) || !Array.isArray(spec.matrix)) fail('The correlation ' + what + ' is missing.');
    var n = spec.names.length, pos = new Map();
    spec.names.forEach(function (s, i) { if (pos.has(String(s))) fail('The correlation table ' + what + ' names "' + s + '" twice.'); pos.set(String(s), i); });
    if (spec.matrix.length !== n || spec.matrix.some(function (r) { return !Array.isArray(r) || r.length !== n; })) fail('The correlation table ' + what + ' must be square, with one row and one column per label.');
    spec.matrix.forEach(function (r, i) { r.forEach(function (x, j) {
      if (!finite(x) || Math.abs(x) > 1) fail('The correlation table ' + what + ' has a value outside -1 to 1 (row ' + (i + 1) + ', column ' + (j + 1) + ').');
      if (x !== spec.matrix[j][i]) fail('The correlation table ' + what + ' is not symmetric (' + spec.names[i] + ' and ' + spec.names[j] + ').');
    }); });
    labels.forEach(function (l) { if (!pos.has(l)) fail('The correlation table ' + what + ' has no row for "' + l + '".'); });
    return function (a, b) { return spec.matrix[pos.get(a)][pos.get(b)]; };
  }

  /* ---- metafor::vcalc ---- */
  function build(rows, opts) {
    opts = opts || {};
    checkBasic(rows);
    var k = rows.length, spec = {}, notes = [];
    FIELDS.forEach(function (f) { spec[f] = has(rows, f); });
    FIELDS.forEach(function (f) { if (spec[f]) rows.forEach(function (r, i) { if (r[f] === undefined || r[f] === null || String(r[f]) === '') fail('Row ' + (i + 1) + ': "' + f + '" is empty. A column that is used must be filled in every row.'); }); });
    if (spec.grp2 && !spec.grp1) fail('Give either only grp1, both grp1 and grp2, or neither.');
    if (spec.time2 && !spec.time1) fail('Give either only time1, both time1 and time2, or neither.');
    if (spec.time2 && !spec.grp2) fail('time2 needs grp2 (the two time points belong to the two groups of a contrast).');
    if (spec.w2 && !spec.w1) fail('Give either only w1, both w1 and w2, or neither.');
    if (spec.w2 && !spec.grp2) fail('w2 needs grp2 (the two sizes belong to the two groups of a contrast).');
    ['time1', 'time2', 'w1', 'w2'].forEach(function (f) { if (spec[f]) rows.forEach(function (r, i) { if (typeof r[f] !== 'number' || !finite(r[f])) fail('Row ' + (i + 1) + ': "' + f + '" must be a number.'); }); });
    ['w1', 'w2'].forEach(function (f) { if (spec[f]) rows.forEach(function (r, i) { if (!(r[f] > 0)) fail('Row ' + (i + 1) + ': "' + f + '" (a group size) must be positive.'); }); });
    if (spec.type && opts.rhoBetween === undefined) fail('A correlation between different types of outcome is needed when a type column is given.');
    if (spec.obs && opts.rhoWithin === undefined) fail('A correlation between repeated estimates of the same type is needed when an obs column is given.');
    var phi = 1;
    if (spec.time1) { if (opts.phi === undefined) fail('An autocorrelation (phi) is needed when a time column is given.'); phi = opts.phi; if (!finite(phi) || Math.abs(phi) > 1) fail('The autocorrelation (phi) must be between -1 and 1.'); }
    var S = function (x) { return String(x); };
    var type = rows.map(function (r) { return spec.type ? S(r.type) : '1'; }), obs = rows.map(function (r) { return spec.obs ? S(r.obs) : '1'; });
    var g1 = rows.map(function (r) { return spec.grp1 ? S(r.grp1) : '1'; }), g2 = rows.map(function (r) { return spec.grp2 ? S(r.grp2) : '2'; });
    var t1 = rows.map(function (r) { return spec.time1 ? r.time1 : 1; }), t2 = rows.map(function (r, i) { return spec.time2 ? r.time2 : t1[i]; });
    var w1 = rows.map(function (r) { return spec.w1 ? r.w1 : 1; }), w2 = rows.map(function (r, i) { return spec.w2 ? r.w2 : w1[i]; });
    var uniq = function (a) { return Array.from(new Set(a)); };
    var rw = spec.obs ? lookup(opts.rhoWithin, uniq(obs), 'between repeated estimates') : function () { return 0; };
    var rb = spec.type ? lookup(opts.rhoBetween, uniq(type), 'between types') : function () { return 0; };
    var ph = function (a, b) { return a === b ? 1 : Math.pow(phi, Math.abs(a - b)); };
    var den = function (i) { return Math.sqrt(1 / w1[i] + 1 / w2[i] - 2 * (g1[i] === g2[i] ? ph(t1[i], t2[i]) : 0) * Math.sqrt(1 / w1[i] * 1 / w2[i])); };
    var corr = function (i, j) {
      var a = type[i] === type[j] ? (obs[i] === obs[j] ? 1 : rw(obs[i], obs[j])) : rb(type[i], type[j]);
      var num = (g1[i] === g1[j] ? ph(t1[i], t1[j]) : 0) * Math.sqrt(1 / w1[i] * 1 / w1[j]) - (g1[i] === g2[j] ? ph(t1[i], t2[j]) : 0) * Math.sqrt(1 / w1[i] * 1 / w2[j])
        - (g2[i] === g1[j] ? ph(t2[i], t1[j]) : 0) * Math.sqrt(1 / w2[i] * 1 / w1[j]) + (g2[i] === g2[j] ? ph(t2[i], t2[j]) : 0) * Math.sqrt(1 / w2[i] * 1 / w2[j]);
      return a * num / (den(i) * den(j));
    };
    rows.forEach(function (r, i) {
      if (g1[i] === g2[i] && t1[i] === t2[i]) fail('Row ' + (i + 1) + ': the two groups and time points of the contrast are the same, so the estimate compares a group with itself. R gives no message here (and a matrix of NaN when the two sizes are equal).');
      if (!finite(den(i)) || !(den(i) > 0)) fail('Row ' + (i + 1) + ': the correlation cannot be worked out (with a negative autocorrelation the time difference must be a whole number).');
    });
    var clusters = groupRows(rows, function (r) { return spec.subgroup ? S(r.cluster) + '.' + S(r.subgroup) : S(r.cluster); });
    if (spec.subgroup) {   // R pastes study and subgroup with "." (vcalc: paste(cluster, subgroup, sep = ".")): two different pairs can give one label
      var pairs = new Map();
      rows.forEach(function (r) { var key = S(r.cluster) + '.' + S(r.subgroup), pk = S(r.cluster) + '\u0001' + S(r.subgroup); if (!pairs.has(key)) pairs.set(key, new Map()); if (!pairs.get(key).has(pk)) pairs.get(key).set(pk, S(r.cluster) + ' / ' + S(r.subgroup)); });
      pairs.forEach(function (m, key) { if (m.size > 1) notes.push('Study / subgroup pairs ' + Array.from(m.values()).map(function (x) { return '"' + x + '"'; }).join(' and ') + ' have the same label "' + key + '" once joined with a full stop, so they are treated as one cluster, exactly as metafor\u2019s vcalc does. Rename a study or subgroup if they are different clusters.'); });
    }
    var R = [], V = [], i, j;
    for (i = 0; i < k; i++) { R.push(new Array(k).fill(0)); V.push(new Array(k).fill(0)); }
    var warnings = [];
    clusters.forEach(function (c) {
      var n = c.idx.length, Rc = [], a, b;
      for (a = 0; a < n; a++) { Rc.push(new Array(n).fill(0)); Rc[a][a] = 1; }
      for (a = 1; a < n; a++) for (b = 0; b <= a; b++) {
        var x = corr(c.idx[a], c.idx[b]);
        if (!finite(x)) fail('Rows ' + (c.idx[b] + 1) + ' and ' + (c.idx[a] + 1) + ': the correlation cannot be worked out (with a negative autocorrelation the time differences must be whole numbers).');
        Rc[a][b] = x; if (a !== b) Rc[b][a] = x;
      }
      var jd = judge(Rc); c.eigenMin = jd.min; c.eigenMax = jd.max; c.pdR = jd.pdR; c.status = jd.status; c.repaired = false; c.original = null;
      if (!jd.pdR && opts.nearpd) {
        var np = nearPD(Rc); c.original = Rc; c.repaired = true; c.nearPD = { iterations: np.iterations, converged: np.converged, normF: np.normF };
        Rc = np.mat; var j2 = judge(Rc); c.eigenMinAfter = j2.min; c.pdRAfter = j2.pdR;
        if (!j2.pdR) warnings.push('The var-cov matrix still appears to be not positive definite in cluster ' + c.label + ' even after nearPD().');
      } else if (!jd.pdR) warnings.push('The var-cov matrix appears to be not positive definite in cluster ' + c.label + '.');
      c.R = Rc;
      for (a = 0; a < n; a++) for (b = 0; b < n; b++) R[c.idx[a]][c.idx[b]] = Rc[a][b];
    });
    var s = rows.map(function (r) { return Math.sqrt(r.v); });
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) V[i][j] = R[i][j] === 0 ? 0 : s[i] * R[i][j] * s[j];
    var bad = clusters.filter(function (c) { return c.status !== 'positive definite' && !c.repaired; });
    if (bad.length) notes.push((bad.length === 1 ? 'Cluster ' + bad[0].label + ' has' : bad.length + ' clusters (' + bad.slice(0, 5).map(function (c) { return c.label; }).join(', ') + (bad.length > 5 ? ', …' : '') + ') have') +
      ' a correlation matrix that is ' + (bad.some(function (c) { return c.status === 'indefinite'; }) ? 'not a valid correlation matrix (a negative eigenvalue)' : 'singular (two estimates, or a combination of them, are treated as perfectly correlated)') +
      (opts.nearpd ? '. The repair option is ticked, but R\u2019s own check (as metafor does) counts the matrix as positive definite, so it is not repaired, and a model cannot be fitted with it as it stands: lower the assumed correlation a little.' : '. A model cannot be fitted with it as it stands: change the assumed correlations, or tick the repair option.'));
    var rep = clusters.filter(function (c) { return c.repaired; });
    if (rep.length) notes.push((rep.length === 1 ? 'The correlation matrix of cluster ' + rep[0].label + ' was' : 'The correlation matrices of ' + rep.length + ' clusters were') + ' replaced by the nearest valid correlation matrix (Matrix::nearPD, as vcalc(nearpd = TRUE) does). The assumed correlations are therefore not exactly the ones entered.');
    return { call: 'vcalc', k: k, spec: spec, clusters: clusters, R: R, V: V, phi: spec.time1 ? phi : null, rhoWithin: spec.obs ? opts.rhoWithin : null, rhoBetween: spec.type ? opts.rhoBetween : null,
      nearpd: !!opts.nearpd, warnings: warnings, notes: notes, usable: bad.length === 0 };
  }

  /* ---- clubSandwich::impute_covariance_matrix(vi, cluster, r, ti, ar1, smooth_vi, subgroup) ---- */
  function impute(rows, opts) {
    opts = opts || {};
    checkBasic(rows);
    var k = rows.length, hasR = opts.r !== undefined && opts.r !== null, hasA = opts.ar1 !== undefined && opts.ar1 !== null, notes = [];
    if (!hasR && !hasA) fail('Give a constant correlation (r), an autocorrelation (ar1), or both.');
    if (hasR && (!finite(opts.r) || Math.abs(opts.r) > 1)) fail('The constant correlation (r) must be between -1 and 1.');
    if (hasA && (!finite(opts.ar1) || opts.ar1 < 0 || opts.ar1 > 1)) fail('The autocorrelation (ar1) must be between 0 and 1.');
    var useT = hasA, useS = has(rows, 'subgroup');
    if (useT) rows.forEach(function (r, i) { if (typeof r.time1 !== 'number' || !finite(r.time1)) fail('Row ' + (i + 1) + ': a numeric time (time1) is needed when an autocorrelation is given.'); });
    if (useS) rows.forEach(function (r, i) { if (r.subgroup === undefined || r.subgroup === null || String(r.subgroup) === '') fail('Row ' + (i + 1) + ': "subgroup" is empty.'); });
    var clusters = groupRows(rows, function (r) { return String(r.cluster); }), R = [], V = [], i;
    for (i = 0; i < k; i++) { R.push(new Array(k).fill(0)); V.push(new Array(k).fill(0)); }
    var warnings = [];
    clusters.forEach(function (c) {
      var n = c.idx.length, v = c.idx.map(function (ix) { return rows[ix].v; }), a, b, Rc = [];
      if (opts.smooth) { var m = 0; v.forEach(function (x) { m += x; }); m /= n; v = v.map(function () { return m; }); }
      var s = v.map(Math.sqrt);
      for (a = 0; a < n; a++) { Rc.push([]); for (b = 0; b < n; b++) {
        var ra = rows[c.idx[a]], rb2 = rows[c.idx[b]], f;
        if (!hasA) f = opts.r + (a === b ? 1 - opts.r : 0);
        else { var p = Math.pow(opts.ar1, Math.abs(ra.time1 - rb2.time1)); f = hasR ? opts.r + (1 - opts.r) * p : p; }
        if (useS && String(ra.subgroup) !== String(rb2.subgroup)) f = 0;
        Rc[a].push(f); R[c.idx[a]][c.idx[b]] = f; V[c.idx[a]][c.idx[b]] = f * (s[a] * s[b]);
      } }
      var jd = judge(Rc); c.R = Rc; c.eigenMin = jd.min; c.eigenMax = jd.max; c.pdR = jd.pdR; c.status = jd.status; c.repaired = false;
    });
    var bad = clusters.filter(function (c) { return c.status !== 'positive definite'; });
    if (bad.length) notes.push((bad.length === 1 ? 'Cluster ' + bad[0].label + ' has' : bad.length + ' clusters have') + ' a correlation matrix that is ' + (bad.some(function (c) { return c.status === 'indefinite'; }) ? 'not valid (a negative eigenvalue)' : 'singular') + '. A model cannot be fitted with it as it stands.');
    if (opts.smooth) notes.push('The variances inside each study were replaced by their mean (smooth_vi = TRUE), so the diagonal of V is not the entered variances.');
    return { call: 'impute_covariance_matrix', k: k, spec: { subgroup: useS, time1: useT }, clusters: clusters, R: R, V: V, r: hasR ? opts.r : null, ar1: hasA ? opts.ar1 : null, smooth: !!opts.smooth, warnings: warnings, notes: notes, usable: bad.length === 0 };
  }

  /* ---- R code and CSV ---- */
  var r17 = function (x) { return String(Number(x.toPrecision(17))); };
  var q = function (x) { return '"' + String(x).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; };
  function rVec(rows, f, numeric) { return 'c(' + rows.map(function (r) { return numeric ? r17(r[f]) : q(r[f]); }).join(', ') + ')'; }
  function rCorr(spec) {
    if (typeof spec === 'number') return r17(spec);
    return 'matrix(c(' + spec.matrix.map(function (r) { return r.map(r17).join(', '); }).join(', ') + '), nrow = ' + spec.names.length + ', dimnames = list(c(' + spec.names.map(q).join(', ') + '), c(' + spec.names.map(q).join(', ') + ')))';
  }
  function rCode(rows, res, fitOpts) {
    var L = ['library(metafor)'], cols = ['study = ' + rVec(rows, 'cluster'), 'esid = seq_len(' + rows.length + ')'];
    if (rows[0].y !== undefined) cols.push('yi = ' + rVec(rows, 'y', true));
    cols.push('vi = ' + rVec(rows, 'v', true));
    FIELDS.forEach(function (f) { if (res.spec[f]) cols.push(f + ' = ' + rVec(rows, f, typeof rows[0][f] === 'number' && (f === 'time1' || f === 'time2' || f === 'w1' || f === 'w2'))); });
    L.push('dat <- data.frame(' + cols.join(',\n                  ') + ')');
    if (res.call === 'vcalc') {
      var a = ['vi', 'cluster = study'];
      FIELDS.forEach(function (f) { if (res.spec[f]) a.push(f + ' = ' + f); });
      a.push('data = dat');
      if (res.spec.type && res.spec.obs) a.push('rho = list(' + rCorr(res.rhoWithin) + ', ' + rCorr(res.rhoBetween) + ')');
      else if (res.spec.type) a.push('rho = ' + rCorr(res.rhoBetween)); else if (res.spec.obs) a.push('rho = ' + rCorr(res.rhoWithin));
      if (res.spec.time1) a.push('phi = ' + r17(res.phi));
      if (res.nearpd) a.push('nearpd = TRUE');
      L.push('V <- vcalc(' + a.join(', ') + ')');
    } else {
      L.push('library(clubSandwich)');
      var b = ['dat$vi', 'cluster = dat$study'];
      if (res.r !== null) b.push('r = ' + r17(res.r));
      if (res.ar1 !== null) b.push('ti = dat$time1', 'ar1 = ' + r17(res.ar1));
      if (res.smooth) b.push('smooth_vi = TRUE');
      if (res.spec.subgroup) b.push('subgroup = dat$subgroup');
      b.push('return_list = FALSE');
      L.push('V <- impute_covariance_matrix(' + b.join(', ') + ')');
    }
    L.push('blsplit(V, dat$study, cov2cor)   # the correlation matrix of every study');
    if (fitOpts && rows[0].y !== undefined) {
      L.push('fit <- rma.mv(yi, V, random = ~ 1 | study' + (fitOpts.model === 'CE' ? '' : '/esid') + ', data = dat, method = "' + (fitOpts.method || 'REML') + '"' + (fitOpts.level && fitOpts.level !== 0.95 ? ', level = ' + 100 * fitOpts.level : '') + ')', 'fit',
        'library(clubSandwich)', 'coef_test(fit, vcov = "CR2", cluster = dat$study)', 'conf_int(fit, vcov = "CR2", cluster = dat$study, level = ' + (fitOpts.level || 0.95) + ')');
    }
    return L.join('\n');
  }
  // A study name that starts like a formula would be run by a spreadsheet: an apostrophe keeps it text.
  function csvText(x) { return /^[=+\-@\t\r]/.test(x) ? "'" + x : x; }

  function csvMatrix(rows, res, which) {
    var M = which === 'R' ? res.R : res.V, lab = rows.map(function (r, i) { return '"' + csvText(r.cluster + ' #' + (i + 1)).replace(/"/g, '""') + '"'; });
    var L = [[which === 'R' ? 'correlation' : 'covariance'].concat(lab).join(',')];
    M.forEach(function (r, i) { L.push([lab[i]].concat(r.map(String)).join(',')); });
    return L.join('\n') + '\n';
  }

  function csvFit(res, f) {
    var n = function (x) { return finite(x) ? String(x) : ''; }, L = ['quantity,value'];
    L.push('function,' + res.call, 'effect_sizes,' + res.k, 'clusters,' + res.clusters.length, 'clusters_not_positive_definite,' + res.clusters.filter(function (c) { return c.status !== 'positive definite'; }).length,
      'clusters_repaired,' + res.clusters.filter(function (c) { return c.repaired; }).length);
    if (f) L.push('model,' + f.model, 'method,' + f.method, 'studies,' + f.studies, 'estimate,' + n(f.mu), 'tau2_between_studies,' + n(f.tau2), 'omega2_within_studies,' + n(f.omega2), 'logLik,' + n(f.logLik),
      'se_model,' + n(f.modelBased.se), 'ci_lower_model,' + n(f.modelBased.lower), 'ci_upper_model,' + n(f.modelBased.upper), 'p_model,' + n(f.modelBased.p),
      'se_cr2,' + n(f.cr2.se), 'df_satterthwaite,' + n(f.cr2.df), 't_cr2,' + n(f.cr2.stat), 'p_cr2,' + n(f.cr2.p), 'ci_lower_cr2,' + n(f.cr2.lower), 'ci_upper_cr2,' + n(f.cr2.upper), 'level,' + f.level);
    res.notes.concat(f ? f.notes : []).forEach(function (t) { L.push('note,"' + t.replace(/"/g, '""') + '"'); });
    return L.join('\n') + '\n';
  }
  var api = { csvFit: csvFit, build: build, impute: impute, nearPD: nearPD, eigen: eigen, rCode: rCode, csvMatrix: csvMatrix, FIELDS: FIELDS, _judge: judge };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmVcalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
