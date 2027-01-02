/* nma/netmetabin-panel.js
 * Network meta-analysis of binary arm data for rare events, the page's version of netmeta::netmetabin():
 *   - "MH":  the Mantel-Haenszel method of Efthimiou, Ruecker, Schwarzer, Higgins, Egger and Salanti (Stat Med 2019),
 *   - "NCH": the common-effect non-central hypergeometric model of Stijnen, Hamza and Ozdemir (Stat Med 2010),
 *            in the form netmetabin uses.
 * Both are common-effect models on the log odds ratio and need no continuity correction.
 *
 * Same rules as R for what is left out: studies without any event (or with only events), arms without events (or with
 * only events) summed over a design, and designs left with one arm. With "pooled continuity correction" 0.5 is added to
 * every arm of such a design instead of dropping the arm (cc.pooled = TRUE).
 *
 * Where this differs from R on purpose:
 *   - NCH: R maximises the likelihood with optim(L-BFGS-B) and takes standard errors from a finite-difference Hessian.
 *     Here Newton's method with the exact gradient and Hessian is used, so estimates and standard errors are those of
 *     the exact maximum (validate/netmetabin-reference.R computes that maximum in R as well).
 *   - If the network falls apart after arms are dropped, R stops with a matrix error; here the reason is given.
 *
 * Has its own data box; nothing else on the page reads or changes it. Works under Node (module.exports) for tests.
 */
(function (global) {
  "use strict";
  var api = {};
  var Z975 = 1.959963984540054;
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function tail() { return global.AlmTail || (typeof require === "function" ? require("../shared/upper-tail.js") : null); }
  function p2(z) { var T = tail(); return isFinite(z) ? Math.min(1, 2 * T.pnormUpper(Math.abs(z))) : NaN; }
  function pchi(q, df) { var T = tail(); return df > 0 && isFinite(q) ? T.pchisqUpper(q, df) : NaN; }

  // ---- small dense linear algebra ----
  function inverse(A) {
    var n = A.length, M = A.map(function (r, i) { var x = r.slice(); for (var j = 0; j < n; j++) x.push(i === j ? 1 : 0); return x; }), i, j, k;
    for (i = 0; i < n; i++) {
      var piv = i, big = Math.abs(M[i][i]);
      for (k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > big) { big = Math.abs(M[k][i]); piv = k; }
      if (!(big > 0) || !isFinite(big)) return null;
      if (piv !== i) { var t = M[i]; M[i] = M[piv]; M[piv] = t; }
      var d = M[i][i];
      for (j = i; j < 2 * n; j++) M[i][j] /= d;
      for (k = 0; k < n; k++) if (k !== i && M[k][i] !== 0) { var fct = M[k][i]; for (j = i; j < 2 * n; j++) M[k][j] -= fct * M[i][j]; }
    }
    return M.map(function (r) { return r.slice(n); });
  }
  function zeros(n, m) { var a = []; for (var i = 0; i < n; i++) { a.push([]); for (var j = 0; j < m; j++) a[i].push(0); } return a; }

  // ---- input ----
  // one arm per line: study, treatment, events, total. Lines starting with # and a header line are skipped.
  function parse(text) {
    var arms = [], errors = [], lines = String(text == null ? "" : text).split(/\r?\n/), seen = Object.create(null), badStudy = Object.create(null);
    lines.forEach(function (raw, idx) {
      var line = raw.trim(); if (!line || line.charAt(0) === "#") return;
      var parts = line.indexOf("\t") >= 0 ? line.split("\t") : line.indexOf(";") >= 0 ? line.split(";") : line.split(",");
      parts = parts.map(function (x) { return x.trim(); });
      if (parts[0]) badStudy[parts[0]] = (badStudy[parts[0]] || 0) + 1;
      if (parts.length < 4) { errors.push("Line " + (idx + 1) + ": needs study, treatment, events, total."); return; }
      if (!arms.length && !errors.length && !/\d/.test(line) && !/^[-+]?\d/.test(parts[2]) && !/^[-+]?\d/.test(parts[3])) { badStudy[parts[0]]--; return; } // header
      // more than four fields: most often a decimal comma between comma-separated fields, which would shift every number
      var used = parts.length; while (used > 0 && parts[used - 1] === "") used--;
      if (used > 4) { errors.push("Line " + (idx + 1) + ": " + used + " fields where 4 are expected (study, treatment, events, total). Counts are whole numbers; write no decimal comma or thousands separator."); return; }
      var e = Number(parts[2]), n = Number(parts[3]);
      if (parts[2] === "" || parts[3] === "" || !isFinite(e) || !isFinite(n)) { errors.push("Line " + (idx + 1) + ": events and total must be numbers." + (!arms.length && !errors.length && (/[A-Za-z]/.test(parts[2]) && /[A-Za-z]/.test(parts[3])) ? " This first line looks like a heading that contains digits (for example event1, n1): remove it or drop the digits from the column names." : "")); return; }
      if (e < 0 || n <= 0 || e > n || Math.floor(e) !== e || Math.floor(n) !== n) { errors.push("Line " + (idx + 1) + ": events and total must be whole numbers with 0 <= events <= total and total > 0."); return; }
      if (!parts[0] || !parts[1]) { errors.push("Line " + (idx + 1) + ": study and treatment must not be empty."); return; }
      var key = parts[0] + "\u0000" + parts[1];
      if (seen[key]) { errors.push("Line " + (idx + 1) + ": study " + parts[0] + " already has an arm for " + parts[1] + "."); return; }
      seen[key] = true; badStudy[parts[0]]--;
      arms.push({ study: parts[0], treat: parts[1], event: e, n: n, line: idx + 1 });
    });
    var count = Object.create(null); arms.forEach(function (a) { count[a.study] = (count[a.study] || 0) + 1; });
    Object.keys(count).forEach(function (s) { if (count[s] < 2 && !badStudy[s]) errors.push("Study " + s + " has one arm only; a study needs at least two."); });
    return { arms: arms, errors: errors };
  }

  var SEPS = [":", "-", "_", "/", "+", ".", "|", "*"];
  function sepFor(trts) {
    for (var s = 0; s < SEPS.length; s++) if (!trts.some(function (t) { return String(t).indexOf(SEPS[s]) >= 0; })) return SEPS[s];
    throw new RangeError("Treatment names use every separator character (: - _ / + . | *), so design labels would be ambiguous. Rename a treatment so that at least one of these characters is free.");
  }

  // ---- what is kept (netmetabin's rules, in its order) ----
  function prepare(arms, opts) {
    opts = opts || {};
    var incr = opts.incr == null ? 0.5 : Number(opts.incr), cc = !!opts.ccPooled && incr > 0;
    // Plain objects would find Object.prototype for a study called "constructor" or "toString".
    var byStudy = Object.create(null), studies = [];
    arms.forEach(function (a) { if (!byStudy[a.study]) { byStudy[a.study] = []; studies.push(a.study); } byStudy[a.study].push({ study: a.study, treat: a.treat, event: a.event, nonevent: a.n - a.event, n: a.n, incr: 0 }); });
    var allTrts = []; arms.forEach(function (a) { if (allTrts.indexOf(a.treat) < 0) allTrts.push(a.treat); }); allTrts.sort(cmp);
    // A design is named by its treatments joined with ":", unless a treatment name contains ":" (then netmeta's next
    // free separator, its sep.trts rule): "X:Y" + "Z" and "X" + "Y:Z" would both be design "X:Y:Z" and their studies
    // would be pooled as one design.
    var sep = sepFor(allTrts);
    var designOf = Object.create(null);
    studies.forEach(function (s) { byStudy[s].sort(function (a, b) { return cmp(a.treat, b.treat); }); designOf[s] = byStudy[s].map(function (a) { return a.treat; }).join(sep); });
    var excluded = { studiesNoEvents: [], studiesAllEvents: [], arms: [], corrected: [], designsSingle: [], treatments: [] };
    // 1. studies without events, or with events only
    var kept = studies.filter(function (s) {
      var ev = 0, non = 0; byStudy[s].forEach(function (a) { ev += a.event; non += a.nonevent; });
      if (ev === 0) { excluded.studiesNoEvents.push(s); return false; }
      if (non === 0) { excluded.studiesAllEvents.push(s); return false; }
      return true;
    });
    // 2. arms without events (or with events only) summed over the design
    var designs = Object.create(null), dnames = [];
    kept.forEach(function (s) { var d = designOf[s]; if (!designs[d]) { designs[d] = []; dnames.push(d); } designs[d].push(s); });
    dnames.sort(cmp);
    var dropArm = Object.create(null);
    dnames.forEach(function (d) {
      var ev = Object.create(null), non = Object.create(null);
      designs[d].forEach(function (s) { byStudy[s].forEach(function (a) { ev[a.treat] = (ev[a.treat] || 0) + a.event; non[a.treat] = (non[a.treat] || 0) + a.nonevent; }); });
      var sparse = Object.keys(ev).filter(function (t) { return ev[t] === 0 || non[t] === 0; }).sort(cmp);
      if (!sparse.length) return;
      if (cc) {
        excluded.corrected.push({ design: d, treats: sparse });
        designs[d].forEach(function (s) { byStudy[s].forEach(function (a) { a.incr = incr; a.event += incr; a.nonevent += incr; a.n += 2 * incr; }); });
      } else sparse.forEach(function (t) { dropArm[d + "\u0000" + t] = true; excluded.arms.push({ design: d, treat: t, why: ev[t] === 0 ? "no events" : "events only" }); });
    });
    // 3. designs left with a single arm
    var out = [];
    dnames.forEach(function (d) {
      var trts = d.split(sep).filter(function (t) { return !dropArm[d + "\u0000" + t]; });
      var first = byStudy[designs[d][0]].map(function (a) { return a.treat; }).filter(function (t) { return !dropArm[d + "\u0000" + t]; });
      if (first.length < 2) { excluded.designsSingle.push(d); return; }
      out.push({ design: d, trts: first, studies: designs[d].slice().sort(cmp).map(function (s) {
        return { study: s, arms: byStudy[s].filter(function (a) { return !dropArm[d + "\u0000" + a.treat]; }) };
      }) });
      void trts;
    });
    var trts = []; out.forEach(function (d) { d.trts.forEach(function (t) { if (trts.indexOf(t) < 0) trts.push(t); }); }); trts.sort(cmp);
    excluded.treatments = allTrts.filter(function (t) { return trts.indexOf(t) < 0; });
    // raw (uncorrected) counts of the kept arms, for the direct Mantel-Haenszel estimates
    var raw = Object.create(null); arms.forEach(function (a) { raw[a.study + "\u0000" + a.treat] = a; });
    var nStudies = 0; out.forEach(function (d) { nStudies += d.studies.length; });
    // connected?
    var comp = Object.create(null); trts.forEach(function (t) { comp[t] = t; });
    function find(t) { while (comp[t] !== t) t = comp[t]; return t; }
    out.forEach(function (d) { for (var i = 1; i < d.trts.length; i++) comp[find(d.trts[i])] = find(d.trts[0]); });
    var roots = Object.create(null); trts.forEach(function (t) { roots[find(t)] = true; });
    return { designs: out, trts: trts, excluded: excluded, ccPooled: cc, incr: incr, raw: raw, k: nStudies, connected: Object.keys(roots).length <= 1, nSubnets: Object.keys(roots).length, allTrts: allTrts };
  }

  // ---- Mantel-Haenszel network estimate (Efthimiou et al. 2019) ----
  // For one design with T arms: log odds ratios L from C[x][y] = sum_s event_x * nonevent_y / N_s, averaged to
  // Lbar[x][y] = (sum_z L[x][z] - sum_z L[y][z]) / T, with the variance of Greenland (1989) extended to several arms.
  function designMH(d) {
    var T = d.trts.length, K = d.studies.length, s, x, y, z;
    var C = zeros(T, T), A1 = zeros(T, T), A2 = zeros(T, T);
    var ps = [0, 1, 2, 3].map(function () { var a = []; for (var i = 0; i < T; i++) a.push(zeros(T, T)); return a; });
    for (s = 0; s < K; s++) {
      var arms = d.studies[s].arms, N = 0; arms.forEach(function (a) { N += a.n; });
      var e = arms.map(function (a) { return a.event; }), f = arms.map(function (a) { return a.nonevent; }), n = arms.map(function (a) { return a.n; });
      for (x = 0; x < T; x++) for (y = 0; y < T; y++) {
        var cxy = e[x] * f[y] / N, dxy = (e[x] + f[y]) / N, cyx = e[y] * f[x] / N, dyx = (e[y] + f[x]) / N;
        C[x][y] += cxy; A1[x][y] += cxy * dxy; A2[x][y] += cxy * dyx + cyx * dxy;
        if (x !== y) for (z = 0; z < T; z++) if (z !== x && z !== y) {
          ps[0][x][y][z] += e[x] / (N * N) * f[y] * f[z];
          ps[1][x][y][z] += n[x] / (N * N) * f[y] * e[z];
          ps[2][x][y][z] += n[x] / (N * N) * e[y] * f[z];
          ps[3][x][y][z] += f[x] / (N * N) * e[y] * e[z];
        }
      }
    }
    var L = zeros(T, T), Uyy = zeros(T, T);
    for (x = 0; x < T; x++) for (y = 0; y < T; y++) if (x !== y) {
      if (!(C[x][y] > 0) || !(C[y][x] > 0)) return { ok: false, pair: [d.trts[x], d.trts[y]] };
      L[x][y] = Math.log(C[x][y] / C[y][x]);
      Uyy[x][y] = A1[x][y] / (2 * C[x][y] * C[x][y]) + A2[x][y] / (2 * C[x][y] * C[y][x]) + A1[y][x] / (2 * C[y][x] * C[y][x]);
    }
    function Uxyz(a, b, c) {
      if (a === b || a === c || b === c) return 0;
      return ps[0][a][b][c] / (3 * C[a][b] * C[a][c]) + ps[1][a][b][c] / (3 * C[a][b] * C[c][a]) + ps[2][a][b][c] / (3 * C[b][a] * C[a][c]) + ps[3][a][b][c] / (3 * C[b][a] * C[c][a]);
    }
    function Unew(a, b, c) { return (a !== b && a !== c && b !== c) ? Uxyz(a, b, c) : (a !== b && b === c ? Uyy[a][b] : 0); }
    var Uxx = [], Uxy = zeros(T, T), rowL = [];
    for (x = 0; x < T; x++) {
      var sxx = 0, sl = 0;
      for (y = 0; y < T; y++) { sxx += Uyy[x][y]; sl += L[x][y]; for (z = 0; z < T; z++) sxx += Uxyz(x, y, z); }
      Uxx.push(sxx); rowL.push(sl);
    }
    for (x = 0; x < T; x++) for (y = 0; y < T; y++) {
      var v = Unew(x, y, y);
      for (z = 0; z < T; z++) v += Unew(z, x, y) - Unew(x, y, z) - Unew(y, x, z);
      Uxy[x][y] = v;
    }
    // contrasts of the first arm against each other arm
    var yv = [], V = zeros(T - 1, T - 1);
    for (x = 1; x < T; x++) {
      yv.push((rowL[0] - rowL[x]) / T);
      for (y = 1; y < T; y++) V[x - 1][y - 1] = x === y ? (Uxx[0] - 2 * Uxy[0][x] + Uxx[x]) / (T * T) : (Uxx[0] - Uxy[0][y] - Uxy[x][0] + Uxy[x][y]) / (T * T);
    }
    return { ok: true, y: yv, V: V };
  }

  function fitMH(prep) {
    var trts = prep.trts, n = trts.length, rows = [], blocks = [], i, j, a, b;
    for (i = 0; i < prep.designs.length; i++) {
      var d = prep.designs[i], r = designMH(d);
      if (!r.ok) return { ok: false, reason: "in design " + d.design + " no study has both an event on " + r.pair[0] + " and a non-event on " + r.pair[1] + " (or the reverse), so the Mantel-Haenszel odds ratio of that pair is not finite." };
      var Vi = inverse(r.V); if (!Vi) return { ok: false, reason: "the covariance matrix of design " + d.design + " cannot be inverted." };
      blocks.push({ design: d.design, first: trts.indexOf(d.trts[0]), others: d.trts.slice(1).map(function (t) { return trts.indexOf(t); }), y: r.y, V: r.V, W: Vi });
    }
    // y = theta[second] - theta[first], theta[0] = 0; theta[k] is the log odds ratio of treatment 1 against treatment k
    var XtWX = zeros(n - 1, n - 1), XtWy = []; for (i = 0; i < n - 1; i++) XtWy.push(0);
    function xrow(bl, q) { var x = []; for (var c = 0; c < n - 1; c++) x.push(0); if (bl.first > 0) x[bl.first - 1] = -1; if (bl.others[q] > 0) x[bl.others[q] - 1] = 1; return x; }
    blocks.forEach(function (bl) {
      var X = bl.others.map(function (_, q) { return xrow(bl, q); }), m = X.length;
      for (a = 0; a < m; a++) for (b = 0; b < m; b++) {
        var w = bl.W[a][b];
        for (i = 0; i < n - 1; i++) { if (!X[a][i]) continue; XtWy[i] += X[a][i] * w * bl.y[b]; for (j = 0; j < n - 1; j++) if (X[b][j]) XtWX[i][j] += X[a][i] * w * X[b][j]; }
      }
      bl.X = X; rows.push(m);
    });
    var cov = inverse(XtWX); if (!cov) return { ok: false, reason: "the network estimate is not identified (the design matrix is singular)." };
    var theta = [0]; for (i = 0; i < n - 1; i++) { var v = 0; for (j = 0; j < n - 1; j++) v += cov[i][j] * XtWy[j]; theta.push(v); }
    var Q = 0, m = 0;
    blocks.forEach(function (bl) {
      var res = bl.y.map(function (yy, q) { var fit = 0; for (var c = 0; c < n - 1; c++) fit += bl.X[q][c] * theta[c + 1]; return yy - fit; });
      for (a = 0; a < res.length; a++) for (b = 0; b < res.length; b++) Q += res[a] * bl.W[a][b] * res[b];
      m += res.length;
    });
    var df = m - (n - 1);
    return finish(trts, theta, cov, { ok: true, method: "MH", Q: Q, df: df, pQ: df > 0 ? pchi(Q, df) : NaN, blocks: blocks });
  }

  // ---- non-central hypergeometric model (Stijnen et al. 2010), as netmetabin fits it ----
  // log L = sum_s [ sum_k r_sk x[t_sk] - R_s log( sum_k n_sk exp(x[t_sk]) ) ], x[treatment 1] = 0, R_s = events of study s.
  function nchLogLik(studies, x) {
    var v = 0;
    studies.forEach(function (st) { var den = 0, num = 0, R = 0; st.forEach(function (a) { den += a.n * Math.exp(x[a.t]); num += a.event * x[a.t]; R += a.event; }); v += num - R * Math.log(den); });
    return v;
  }
  function nchGradHess(studies, x, n) {
    var g = [], H = zeros(n, n), i; for (i = 0; i < n; i++) g.push(0);
    studies.forEach(function (st) {
      var w = st.map(function (a) { return a.n * Math.exp(x[a.t]); }), sw = 0, R = 0; w.forEach(function (q) { sw += q; }); st.forEach(function (a) { R += a.event; });
      st.forEach(function (a, p) {
        var pp = w[p] / sw; g[a.t] += a.event - R * pp; H[a.t][a.t] -= R * pp;
        st.forEach(function (b, q) { H[a.t][b.t] += R * pp * (w[q] / sw); });
      });
    });
    return { g: g.slice(1), H: H.slice(1).map(function (r) { return r.slice(1); }) };
  }
  function fitNCH(prep) {
    var trts = prep.trts, n = trts.length, studies = [];
    prep.designs.forEach(function (d) { d.studies.forEach(function (s) { studies.push(s.arms.map(function (a) { return { t: trts.indexOf(a.treat), event: a.event, n: a.n }; })); }); });
    var x = []; for (var i = 0; i < n; i++) x.push(0);
    var it = 0, ll = nchLogLik(studies, x), gh, conv = false;
    for (; it < 200; it++) {
      gh = nchGradHess(studies, x, n);
      var negH = gh.H.map(function (r) { return r.map(function (v) { return -v; }); }), inv = inverse(negH);
      if (!inv) return { ok: false, reason: "the likelihood has no unique maximum (the information matrix is singular)." };
      var step = inv.map(function (r) { var v = 0; for (var q = 0; q < r.length; q++) v += r[q] * gh.g[q]; return v; }), a = 1, xn, lln;
      for (;;) { xn = x.slice(); for (var q = 0; q < step.length; q++) xn[q + 1] = x[q + 1] + a * step[q]; lln = nchLogLik(studies, xn); if (lln >= ll - 1e-12 || a < 1e-8) break; a /= 2; }
      var big = 0; step.forEach(function (v) { big = Math.max(big, Math.abs(a * v)); });
      x = xn; ll = lln;
      if (!isFinite(ll) || x.some(function (v) { return Math.abs(v) > 30; })) return { ok: false, reason: "the likelihood has no finite maximum for these data (an odds ratio runs to 0 or infinity)." };
      if (big < 1e-13) { conv = true; it++; break; }
    }
    if (!conv) return { ok: false, reason: "Newton's method did not converge in 200 steps." };
    gh = nchGradHess(studies, x, n);
    var cov = inverse(gh.H.map(function (r) { return r.map(function (v) { return -v; }); }));
    if (!cov) return { ok: false, reason: "the information matrix at the maximum cannot be inverted." };
    var grad = 0; gh.g.forEach(function (v) { grad = Math.max(grad, Math.abs(v)); });
    // x[k] is the log odds of treatment k against treatment 1; TE[i][j] (i against j) = x[i] - x[j]
    return finish(trts, x.map(function (v) { return -v; }), cov, { ok: true, method: "NCH", Q: NaN, df: NaN, pQ: NaN, loglik: ll, grad: grad, iterations: it });
  }

  // theta[k] = TE(treatment 1 against treatment k); TE[i][j] = theta[j] - theta[i]
  function finish(trts, theta, cov, out) {
    var n = trts.length, TE = zeros(n, n), se = zeros(n, n), i, j;
    function c(a, b) { return a === 0 || b === 0 ? 0 : cov[a - 1][b - 1]; }
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (i !== j) { TE[i][j] = theta[j] - theta[i]; se[i][j] = Math.sqrt(Math.max(0, c(i, i) + c(j, j) - 2 * c(i, j))); }
    out.trts = trts; out.TE = TE; out.seTE = se; return out;
  }

  // ---- direct Mantel-Haenszel estimate of each comparison (meta::metabin, method "MH", sm "OR") ----
  // MH.exact = !ccPooled: without the pooled correction the pooled estimate uses the raw counts; the study estimates
  // behind Q, tau2 and I2 always get 0.5 in studies with a zero cell (meta's default).
  function directMH(prep) {
    var trts = prep.trts, n = trts.length, pairs = {}, list = [];
    prep.designs.forEach(function (d) {
      d.studies.forEach(function (s) {
        for (var a = 0; a < s.arms.length; a++) for (var b = a + 1; b < s.arms.length; b++) {
          var A = prep.raw[s.study + "\u0000" + s.arms[a].treat], B = prep.raw[s.study + "\u0000" + s.arms[b].treat], key = A.treat + "\u0000" + B.treat;
          if (!pairs[key]) { pairs[key] = { t1: A.treat, t2: B.treat, tabs: [] }; list.push(pairs[key]); }
          pairs[key].tabs.push({ a: A.event, n1: A.n, c: B.event, n2: B.n });
        }
      });
    });
    list.sort(function (p, q) { return cmp(p.t1, q.t1) || cmp(p.t2, q.t2); });
    list.forEach(function (p) {
      var use = p.tabs.filter(function (t) { return !((t.a === 0 && t.c === 0) || (t.a === t.n1 && t.c === t.n2)); });
      var R = 0, S = 0, PR = 0, PSQR = 0, QS = 0, sw = 0, swy = 0, swy2 = 0, sw2 = 0, dlWeights = [];
      use.forEach(function (t) {
        var sparse = t.a === 0 || t.c === 0 || t.a === t.n1 || t.c === t.n2, inc = sparse ? prep.incr : 0, im = prep.ccPooled ? inc : 0;
        var a = t.a + im, b = t.n1 - t.a + im, c = t.c + im, d = t.n2 - t.c + im, N = a + b + c + d;
        R += a * d / N; S += b * c / N; PR += (a + d) / N * a * d / N; PSQR += (a + d) / N * b * c / N + (b + c) / N * a * d / N; QS += (b + c) / N * b * c / N;
        var a2 = t.a + inc, b2 = t.n1 - t.a + inc, c2 = t.c + inc, d2 = t.n2 - t.c + inc, y = Math.log(a2 * d2 / (b2 * c2)), w = 1 / (1 / a2 + 1 / b2 + 1 / c2 + 1 / d2);
        dlWeights.push(w); sw += w; swy += w * y; swy2 += w * y * y; sw2 += w * w;
      });
      p.k = use.length;
      p.TE = R > 0 && S > 0 ? Math.log(R / S) : NaN;
      p.seTE = R > 0 && S > 0 ? Math.sqrt(PR / (2 * R * R) + PSQR / (2 * R * S) + QS / (2 * S * S)) : NaN;
      var k = use.length, Q = k > 0 ? Math.max(0, swy2 - swy * swy / sw) : NaN, Cc = /* dl-scale:12bf8e3ca1 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(dlWeights, sw);
      p.Q = Q; p.tau2 = k > 1 && Cc > 0 ? Math.max(0, (Q - (k - 1)) / Cc) : (k === 1 ? NaN : NaN);
      p.I2 = k > 1 && Q > 0 ? Math.max(0, (Q - (k - 1)) / Q) : (k > 1 ? 0 : NaN);
      p.i = trts.indexOf(p.t1); p.j = trts.indexOf(p.t2);
    });
    void n;
    return list;
  }

  // ---- the whole analysis ----
  function fit(arms, opts) {
    opts = opts || {};
    var method = opts.method === "NCH" ? "NCH" : "MH", prep = prepare(arms, opts);
    var base = { method: method, prep: prep, excluded: prep.excluded, ccPooled: prep.ccPooled };
    if (prep.trts.length < 2) return Object.assign(base, { ok: false, reason: "nothing is left to analyse after studies and arms without events are set aside." });
    var setAside = prep.excluded.studiesNoEvents.length + prep.excluded.studiesAllEvents.length + prep.excluded.arms.length + prep.excluded.designsSingle.length;
    if (!prep.connected && !setAside) return Object.assign(base, { ok: false, reason: "the network is not connected: it falls into " + prep.nSubnets + " separate parts, so not every pair of treatments can be compared. Analyse each part on its own, or add studies that link them." });
    if (!prep.connected) return Object.assign(base, { ok: false, reason: "after arms without events are set aside the network falls into " + prep.nSubnets + " separate parts, so not every pair of treatments can be compared. R stops here with a matrix error. Ticking the pooled continuity correction keeps those arms." });
    var r = method === "MH" ? fitMH(prep) : fitNCH(prep);
    if (!r.ok) return Object.assign(base, r);
    var n = r.trts.length, i, j;
    r.lower = zeros(n, n); r.upper = zeros(n, n); r.z = zeros(n, n); r.p = zeros(n, n);
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
      if (i === j) { r.z[i][j] = NaN; r.p[i][j] = NaN; continue; }
      r.lower[i][j] = r.TE[i][j] - Z975 * r.seTE[i][j]; r.upper[i][j] = r.TE[i][j] + Z975 * r.seTE[i][j];
      r.z[i][j] = r.TE[i][j] / r.seTE[i][j]; r.p[i][j] = p2(r.z[i][j]);
    }
    // direct and indirect evidence, as netmetabin reports it
    var direct = directMH(prep), comps = [];
    var dmap = {}; direct.forEach(function (d) { dmap[d.i + ":" + d.j] = d; });
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
      var d = dmap[i + ":" + j], te = r.TE[i][j], se = r.seTE[i][j], c = { t1: r.trts[i], t2: r.trts[j], i: i, j: j, TE: te, seTE: se, k: d ? d.k : 0 };
      if (n === 2) c.prop = 1;
      else c.prop = d && isFinite(d.seTE) && d.seTE > 0 ? se * se / (d.seTE * d.seTE) : 0;
      c.TEdirect = d ? d.TE : NaN; c.seDirect = d ? d.seTE : NaN; c.Qdirect = d ? d.Q : NaN; c.tau2direct = d ? d.tau2 : NaN; c.I2direct = d ? d.I2 : NaN;
      var P = c.prop;
      if (Math.abs(P - 1) < 10 * 2.220446049250313e-16 || P > 1) { c.TEindirect = NaN; c.seIndirect = NaN; c.indirectNote = P > 1 ? "direct share above 1" : "direct evidence only"; }
      else { var td = Math.abs(P) < 10 * 2.220446049250313e-16 ? 0 : c.TEdirect; c.TEindirect = (te - P * td) / (1 - P); c.seIndirect = Math.sqrt(se * se / (1 - P)); }
      comps.push(c);
    }
    return Object.assign(base, r, { comparisons: comps, k: prep.k, nDesigns: prep.designs.length });
  }

  // ---- outputs ----
  function q(v) { var s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
  function num(v) { return typeof v === "number" && isFinite(v) ? String(v) : ""; }
  function toCSV(r, ref) {
    var L = ["section,treatment_1,treatment_2,log_odds_ratio,se,odds_ratio,ci_low,ci_high,z,p,studies_direct,direct_log_or,direct_se,direct_share,indirect_log_or,indirect_se"];
    L.push(["# method", q(r.method === "MH" ? "Mantel-Haenszel (Efthimiou 2019)" : "non-central hypergeometric (Stijnen 2010), exact maximum"), q(r.ccPooled ? "pooled continuity correction 0.5" : "no continuity correction")].join(","));
    var ri = r.trts.indexOf(ref); if (ri < 0) ri = 0;
    r.trts.forEach(function (t, i) { if (i === ri) return; L.push(["against_reference", q(t), q(r.trts[ri]), num(r.TE[i][ri]), num(r.seTE[i][ri]), num(Math.exp(r.TE[i][ri])), num(Math.exp(r.lower[i][ri])), num(Math.exp(r.upper[i][ri])), num(r.z[i][ri]), num(r.p[i][ri]), "", "", "", "", "", ""].join(",")); });
    r.comparisons.forEach(function (c) { L.push(["comparison", q(c.t1), q(c.t2), num(c.TE), num(c.seTE), num(Math.exp(c.TE)), num(Math.exp(r.lower[c.i][c.j])), num(Math.exp(r.upper[c.i][c.j])), num(r.z[c.i][c.j]), num(r.p[c.i][c.j]), String(c.k), num(c.TEdirect), num(c.seDirect), num(c.prop), num(c.TEindirect), num(c.seIndirect)].join(",")); });
    if (r.method === "MH") L.push(["inconsistency_Q", "", "", num(r.Q), "", "", "", "", "", num(r.pQ), String(r.df), "", "", "", "", ""].join(","));
    var ex = r.excluded;
    ex.studiesNoEvents.forEach(function (s) { L.push(["left_out", q("study " + s), q("no events in any arm")].join(",")); });
    ex.studiesAllEvents.forEach(function (s) { L.push(["left_out", q("study " + s), q("events only")].join(",")); });
    ex.arms.forEach(function (a) { L.push(["left_out", q("arm " + a.treat + " in design " + a.design), q(a.why + " in that design")].join(",")); });
    ex.designsSingle.forEach(function (d) { L.push(["left_out", q("design " + d), q("one arm left")].join(",")); });
    ex.corrected.forEach(function (c) { L.push(["corrected", q("design " + c.design), q("0.5 added to every arm")].join(",")); });
    return L.join("\n") + "\n";
  }
  function rs(v) { return '"' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
  function rScript(arms, opts) {
    opts = opts || {};
    return ["library(netmeta)",
      "d <- data.frame(",
      "  studlab = c(" + arms.map(function (a) { return rs(a.study); }).join(", ") + "),",
      "  treat = c(" + arms.map(function (a) { return rs(a.treat); }).join(", ") + "),",
      "  event = c(" + arms.map(function (a) { return a.event; }).join(", ") + "),",
      "  n = c(" + arms.map(function (a) { return a.n; }).join(", ") + "))",
      'p <- pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR")',
      'nb <- netmetabin(p, method = "' + (opts.method === "NCH" ? "NCH" : "MH") + '", cc.pooled = ' + (opts.ccPooled ? "TRUE" : "FALSE") + (opts.reference ? ", reference.group = " + rs(opts.reference) : "") + ")",
      "print(nb, digits = 4)",
      "nb$TE.common; nb$seTE.common   # log odds ratios (row against column) and standard errors",
      opts.method === "NCH" ? "# R finds the maximum with optim() and a finite-difference Hessian and stops short of it; expect agreement to 2 or 3 decimal places." : "nb$Q.inconsistency; nb$df.Q.inconsistency; nb$pval.Q.inconsistency"].join("\n") + "\n";
  }

  api.parse = parse; api.prepare = prepare; api.designMH = designMH; api.fitMH = fitMH; api.fitNCH = fitNCH; api.directMH = directMH;
  api.fit = fit; api.toCSV = toCSV; api.rScript = rScript; api._inverse = inverse;
  // example data printed from the netmeta data sets by validate/netmetabin-reference.R (not typed by hand)
  api.EXAMPLES = {
   "Dong2013": {
    "label": "Dong 2013: deaths with inhaled drugs for COPD (41 trials, 6 treatments)",
    "text": "# study, treatment, deaths, randomised (netmeta data set Dong2013)\n1, TIO-SMI, 52, 1989\n1, Placebo, 38, 2002\n2, TIO-SMI, 35, 1337\n2, Placebo, 9, 653\n3, TIO-HH, 381, 2986\n3, Placebo, 411, 3006\n4, TIO-HH, 3, 266\n4, Placebo, 6, 288\n5, TIO-HH, 0, 117\n5, Placebo, 0, 117\n6, TIO-HH, 15, 608\n6, Placebo, 4, 305\n7, TIO-HH, 1, 69\n7, Placebo, 2, 73\n8, TIO-HH, 7, 500\n8, Placebo, 8, 510\n9, TIO-HH, 1, 55\n9, Placebo, 0, 53\n10, TIO-HH, 22, 914\n10, Placebo, 19, 915\n11, TIO-HH, 7, 550\n11, Placebo, 7, 317\n12, TIO-HH, 64, 3707\n12, LABA, 78, 3669\n13, TIO-HH, 1, 402\n13, LABA, 6, 405\n13, Placebo, 5, 400\n14, TIO-HH, 38, 665\n14, LABA-ICS, 21, 658\n15, LABA, 6, 316\n15, Placebo, 5, 318\n16, LABA, 3, 440\n16, Placebo, 0, 217\n17, LABA, 1, 201\n17, Placebo, 2, 207\n18, ICS, 5, 127\n18, Placebo, 5, 127\n19, ICS, 3, 128\n19, Placebo, 0, 132\n20, ICS, 4, 123\n20, Placebo, 0, 121\n21, ICS, 32, 376\n21, Placebo, 36, 375\n22, ICS, 8, 634\n22, Placebo, 10, 643\n23, ICS, 4, 145\n23, Placebo, 5, 145\n24, ICS, 0, 142\n24, Placebo, 2, 139\n25, ICS, 0, 434\n25, Placebo, 0, 206\n26, LABA-ICS, 6, 479\n26, LABA, 0, 239\n27, LABA-ICS, 4, 394\n27, LABA, 6, 403\n28, LABA-ICS, 6, 394\n28, LABA, 3, 388\n29, LABA-ICS, 7, 507\n29, LABA, 9, 487\n30, LABA-ICS, 2, 189\n30, LABA, 4, 184\n31, LABA-ICS, 5, 92\n31, LABA, 7, 94\n32, LABA-ICS, 7, 988\n32, LABA, 4, 495\n32, Placebo, 4, 481\n33, LABA-ICS, 1, 131\n33, LABA, 0, 131\n33, Placebo, 0, 125\n34, LABA-ICS, 2, 297\n34, Placebo, 0, 148\n35, LABA-ICS, 7, 845\n35, LABA, 1, 284\n35, ICS, 2, 275\n35, Placebo, 1, 300\n36, LABA-ICS, 193, 1546\n36, LABA, 205, 1542\n36, ICS, 246, 1552\n36, Placebo, 231, 1544\n37, LABA-ICS, 0, 178\n37, LABA, 0, 177\n37, ICS, 0, 183\n37, Placebo, 0, 185\n38, LABA-ICS, 2, 358\n38, LABA, 3, 372\n38, ICS, 3, 374\n38, Placebo, 7, 361\n39, LABA-ICS, 5, 254\n39, LABA, 13, 255\n39, ICS, 6, 257\n39, Placebo, 5, 256\n40, LABA-ICS, 6, 208\n40, LABA, 6, 201\n40, ICS, 5, 198\n40, Placebo, 9, 205\n41, LABA-ICS, 0, 165\n41, LABA, 0, 160\n41, ICS, 0, 168\n41, Placebo, 3, 181"
   },
   "Gurusamy2011": {
    "label": "Gurusamy 2011: deaths in trials of blood-loss reduction in liver transplantation (14 trials, 7 treatments)",
    "text": "# study, treatment, deaths, patients (netmeta data set Gurusamy2011)\nFindlay 2001, Control/Placebo, 1, 30\nFindlay 2001, Aprotonin, 0, 33\nGarcia-Huete 1997, Control/Placebo, 3, 41\nGarcia-Huete 1997, Aprotonin, 1, 39\nPorte 2000, Control/Placebo, 4, 48\nPorte 2000, Aprotonin, 5, 89\nBoylan 1996, Control/Placebo, 3, 20\nBoylan 1996, Tranexamic acid, 0, 25\nDalmau 2000, Control/Placebo, 2, 20\nDalmau 2000, Tranexamic acid, 3, 42\nDalmau 2000, EACA, 3, 42\nKaspar 1997, Control/Placebo, 0, 16\nKaspar 1997, Tranexamic acid, 1, 16\nBaudo 1992, Control/Placebo, 2, 16\nBaudo 1992, Antithrombin III, 0, 13\nLodge 2005, Control/Placebo, 1, 62\nLodge 2005, rFVIIa, 3, 121\nPlaninsic 2005, Control/Placebo, 1, 19\nPlaninsic 2005, rFVIIa, 5, 64\nPugliese 2007, Control/Placebo, 0, 10\nPugliese 2007, rFVIIa, 0, 10\nHimmelreich 1992, Control/Placebo, 0, 10\nHimmelreich 1992, Aprotonin, 0, 13\nWilliamson 1999, Control/Placebo, 0, 13\nWilliamson 1999, Solvent detergent plasma, 0, 12\nDalmau 2004, Aprotonin, 1, 63\nDalmau 2004, Tranexamic acid, 4, 64\nIckx 2006, Aprotonin, 0, 24\nIckx 2006, Tranexamic acid, 2, 27"
   }
  };

  // ---- panel ----
  function mount() {
    var doc = global.document, host = doc.getElementById("alm-netbin");
    if (!host || host.__nbMounted) return; host.__nbMounted = true;
    var exNames = Object.keys(api.EXAMPLES);
    host.innerHTML =
      "<style>#alm-netbin{min-width:0}#alm-netbin .table-wrap{overflow-x:auto;max-width:100%}#alm-netbin select{max-width:100%;overflow:hidden;text-overflow:ellipsis}#alm-netbin .actions>*{min-width:0}#alm-netbin pre{max-width:100%}#alm-netbin li,#alm-netbin p{overflow-wrap:anywhere}</style>" +
      '<h2 id="nb-title">Rare events: network meta-analysis of event counts (netmeta::netmetabin)</h2>' +
      '<p class="note" id="nb-note">For networks where events are rare and some arms have none. Works on the counts of each arm instead of on odds ratios with 0.5 added, by the Mantel-Haenszel method (Efthimiou 2019) or the non-central hypergeometric model (Stijnen 2010). Both assume one common effect per comparison. ' +
      "This panel has its own data and does not change the analysis above.</p>" +
      '<label for="nb-data">Arm data, one line per arm: study, treatment, events, total</label>' +
      '<textarea id="nb-data" rows="8" spellcheck="false" data-alm-noautosave style="width:100%;font-family:ui-monospace,monospace"></textarea>' +
      '<div class="actions" style="flex-wrap:wrap;gap:0.6rem;align-items:flex-end">' +
      '<label for="nb-example">Example <select id="nb-example">' + exNames.map(function (k) { return '<option value="' + k + '">' + api.EXAMPLES[k].label + "</option>"; }).join("") + "</select></label>" +
      '<button type="button" id="nb-load" class="secondary">Load arm-count example</button>' +
      '<label for="nb-method">Method <select id="nb-method"><option value="MH" selected>Mantel-Haenszel</option><option value="NCH">Non-central hypergeometric</option></select></label>' +
      '<label for="nb-ref">Reference treatment <select id="nb-ref"><option value="">first in alphabet</option></select></label>' +
      '<label for="nb-cc"><input type="checkbox" id="nb-cc"> Add 0.5 to designs with an arm without events, instead of dropping the arm</label>' +
      '<button type="button" id="nb-run" class="secondary">Analyse arm counts</button>' +
      '<button type="button" id="nb-csv" class="secondary" disabled>Download rare-event results (CSV)</button></div>' +
      '<p id="nb-status" role="status" aria-live="polite" class="note">Not calculated.</p>' +
      '<ul id="nb-errors" class="note"></ul>' +
      '<ul id="nb-excluded" class="note"></ul>' +
      '<div id="nb-out" hidden>' +
      '<div class="table-wrap" role="region" tabindex="0" aria-label="Odds ratios against the reference (scrolls sideways on a narrow screen)"><table id="nb-ref-table"><caption id="nb-ref-cap">Odds ratios against the reference</caption><thead><tr><th scope="col">Treatment</th><th scope="col">Odds ratio</th><th scope="col">95% CI</th><th scope="col">z</th><th scope="col">p</th></tr></thead><tbody id="nb-ref-body"></tbody></table></div>' +
      '<p class="note" id="nb-q"></p>' +
      '<div class="table-wrap" role="region" tabindex="0" aria-label="Every comparison (scrolls sideways on a narrow screen)"><table id="nb-comp"><caption>Every comparison: network, direct (Mantel-Haenszel) and indirect odds ratios</caption><thead><tr><th scope="col">Comparison</th><th scope="col">Network OR (95% CI)</th><th scope="col">Studies</th><th scope="col">Direct OR (95% CI)</th><th scope="col">Direct share</th><th scope="col">Indirect OR (95% CI)</th></tr></thead><tbody id="nb-comp-body"></tbody></table></div>' +
      '<p class="note" id="nb-method-note"></p>' +
      '<details><summary>R code that reproduces this</summary><pre style="white-space:pre-wrap;font-size:0.78rem;overflow-x:auto"><code id="nb-r"></code></pre></details></div>';
    var $ = function (id) { return doc.getElementById(id); }, last = null, shown = false;
    function fmt(x) { return typeof x === "number" && isFinite(x) ? Number(x).toPrecision(4) : "NA"; }
    function fp(p) { return typeof p === "number" && isFinite(p) ? (p < 1e-4 ? p.toExponential(2) : p.toFixed(4)) : "NA"; }
    function orci(te, se) { return isFinite(te) && isFinite(se) ? fmt(Math.exp(te)) + " (" + fmt(Math.exp(te - Z975 * se)) + " to " + fmt(Math.exp(te + Z975 * se)) + ")" : "not estimable"; }
    function tr(body, cells) { var r = doc.createElement("tr"); cells.forEach(function (c, i) { var e = doc.createElement(i ? "td" : "th"); if (!i) e.scope = "row"; e.textContent = c; r.appendChild(e); }); $(body).appendChild(r); }
    function li(list, text) { var e = doc.createElement("li"); e.textContent = text; $(list).appendChild(e); }
    function clear(msg) {
      last = null; shown = false; $("nb-out").hidden = true; ["nb-ref-body", "nb-comp-body", "nb-excluded", "nb-errors"].forEach(function (id) { $(id).innerHTML = ""; });
      $("nb-q").textContent = ""; $("nb-method-note").textContent = ""; $("nb-r").textContent = ""; $("nb-csv").disabled = true;
      $("nb-status").textContent = msg || "Inputs changed. Analyse the arm counts again.";
    }
    function refOptions(trts, keep) {
      var sel = $("nb-ref"); sel.innerHTML = '<option value="">first in alphabet</option>';
      trts.forEach(function (t) { var o = doc.createElement("option"); o.value = t; o.textContent = t; sel.appendChild(o); });
      if (keep && trts.indexOf(keep) >= 0) sel.value = keep;
    }
    function showExcluded(ex) {
      ex.studiesNoEvents.forEach(function (s) { li("nb-excluded", "Study " + s + " has no event in any arm and is left out (it carries no information on an odds ratio)."); });
      ex.studiesAllEvents.forEach(function (s) { li("nb-excluded", "Study " + s + " has events only and is left out."); });
      ex.arms.forEach(function (a) { li("nb-excluded", "Arm " + a.treat + " of design " + a.design + " has " + a.why + " across that design and is left out."); });
      ex.designsSingle.forEach(function (d) { li("nb-excluded", "Design " + d + " is left with one arm and is left out."); });
      ex.corrected.forEach(function (c) { li("nb-excluded", "Design " + c.design + ": 0.5 added to events and non-events of every arm (" + c.treats.join(", ") + " had an empty cell)."); });
      ex.treatments.forEach(function (t) { li("nb-excluded", "Treatment " + t + " is no longer in the network."); });
    }
    function run() {
      var keep = $("nb-ref").value; clear("Calculating."); shown = true;
      var parsed = parse($("nb-data").value);
      if (parsed.errors.length) { parsed.errors.forEach(function (e) { li("nb-errors", e); }); $("nb-status").textContent = "Analysis refused: " + parsed.errors.length + " problem(s) in the data, listed below."; return; }
      if (!parsed.arms.length) { $("nb-status").textContent = "Analysis refused: no arm data."; return; }
      var opts = { method: $("nb-method").value, ccPooled: $("nb-cc").checked }, r;
      try { r = fit(parsed.arms, opts); } catch (e) { $("nb-status").textContent = "Analysis refused: " + e.message; return; }
      if (!r.ok) { showExcluded(r.excluded); $("nb-status").textContent = "Analysis refused: " + r.reason; return; }
      refOptions(r.trts, keep);
      var ref = $("nb-ref").value || r.trts[0], ri = r.trts.indexOf(ref);
      showExcluded(r.excluded);
      $("nb-ref-cap").textContent = "Odds ratios against " + ref + " (" + (r.method === "MH" ? "Mantel-Haenszel" : "non-central hypergeometric") + ", common effect)";
      r.trts.forEach(function (t, i) { if (i !== ri) tr("nb-ref-body", [t, fmt(Math.exp(r.TE[i][ri])), fmt(Math.exp(r.lower[i][ri])) + " to " + fmt(Math.exp(r.upper[i][ri])), fmt(r.z[i][ri]), fp(r.p[i][ri])]); });
      r.comparisons.forEach(function (c) {
        tr("nb-comp-body", [c.t1 + " vs " + c.t2, orci(c.TE, c.seTE), String(c.k), c.k ? orci(c.TEdirect, c.seDirect) : "none", c.k ? fmt(c.prop) : "0",
          isFinite(c.TEindirect) ? orci(c.TEindirect, c.seIndirect) : (c.indirectNote === "direct share above 1" ? "not given (direct share above 1; R prints NA)" : "none")]);
      });
      $("nb-q").textContent = r.method === "MH"
        ? "Inconsistency between designs: Q = " + fmt(r.Q) + " on " + r.df + " degrees of freedom" + (r.df > 0 ? ", p = " + fp(r.pQ) + "." : " (no test: the network has no closed loop of designs).")
        : "The non-central hypergeometric model has no inconsistency test in netmetabin. Log-likelihood at the maximum " + fmt(r.loglik) + ", reached in " + r.iterations + " Newton steps (largest gradient " + r.grad.toExponential(1) + ").";
      $("nb-method-note").textContent = (r.method === "NCH" ? "R maximises this likelihood with optim() and reads standard errors off a finite-difference Hessian, and stops short of the maximum: its log odds ratios can differ from these in the third decimal place (up to 0.006 in the reference networks); these are at the exact maximum. " : "") +
        "Direct estimates are Mantel-Haenszel odds ratios of the studies that compare the two treatments. The direct share is the network variance divided by the direct variance, as netmetabin reports it.";
      $("nb-r").textContent = rScript(parsed.arms, { method: opts.method, ccPooled: opts.ccPooled, reference: $("nb-ref").value });
      $("nb-out").hidden = false; $("nb-csv").disabled = false; last = { fit: r, ref: ref, arms: parsed.arms };
      $("nb-status").textContent = (r.method === "MH" ? "Mantel-Haenszel" : "Non-central hypergeometric") + " network meta-analysis: " + r.trts.length + " treatments, " + r.k + (r.k === 1 ? " study, " : " studies, ") + r.nDesigns + (r.nDesigns === 1 ? " design." : " designs.");
    }
    $("nb-run").addEventListener("click", run);
    $("nb-load").addEventListener("click", function () { var ex = api.EXAMPLES[$("nb-example").value]; if (!ex) return; $("nb-data").value = ex.text; refOptions([], ""); clear("Example loaded: " + ex.label + ". Not calculated."); });
    ["nb-method", "nb-cc"].forEach(function (id) { $(id).addEventListener("change", function () { if (shown) clear(); }); });
    $("nb-ref").addEventListener("change", function () { if (last) run(); });
    $("nb-data").addEventListener("input", function () { if (shown) clear(); });
    $("nb-csv").addEventListener("click", function () {
      if (!last) return;
      var blob = new Blob([toCSV(last.fit, last.ref)], { type: "text/csv" }), a = doc.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "nma-rare-events.csv"; doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    api.last = function () { return last; };
  }
  api.mount = mount;

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNetBin = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
})(typeof window !== "undefined" ? window : globalThis);
