/* heterogeneity/tau2-more-panel.js -- six more tau^2 estimators that metafor offers and the page did not.
 *
 * The page's frozen output gives tau^2 by PM, REML, ML, EB, SJ, HE, HS and DL (shared/ma-core.js). metafor::rma()
 * has six further estimators; this panel computes them beside (never instead of) the frozen cards:
 *
 *   HSk    Hunter-Schmidt with the small-sample correction k/(k-1) (Brannick et al. 2019): (k/(k-1) Q - k) / sum(1/v).
 *   PMM    median-unbiased Paule-Mandel: the tau^2 at which the generalised Q equals the median of chi^2(k-1)
 *          (PM uses its mean, k-1).
 *   DLIT   iterated DerSimonian-Laird: DL recomputed with weights 1/(v + tau^2) until it stops changing.
 *   SJIT   iterated Sidik-Jonkman: tau^2 <- tau^2 * Q(tau^2)/(k-1), started at the variance of the estimates.
 *   GENQ   generalised-Q moment estimator with user weights a_i (DerSimonian & Kacker 2007; Jackson 2013):
 *          (Q_a - tr(PV)) / tr(P), P = A - a a'/sum(a). Offered with a = 1/SE (Jackson), a = 1 (this is HE) and
 *          a = 1/v (this is DL).
 *   GENQM  median-unbiased GENQ: the tau^2 at which the observed Q_a is the median of its distribution, a weighted
 *          sum of chi^2_1 variables evaluated by Farebrother's algorithm (the routine of the CI panel).
 *
 * R: metafor::rma(yi, vi, method = "HSk" | "PMM" | "DLIT" | "SJIT") and rma(yi, vi, weights = a, method = "GENQ" |
 * "GENQM"). Each row gives tau^2 (truncated at 0 as in R), metafor's standard error of tau^2, I^2 and H^2 (from
 * tau^2 and the typical within-study variance), and the pooled estimate with its standard error and z interval.
 * With GENQ and GENQM, rma() also weights the pooled estimate by a_i (its `weights` argument does both); the panel
 * shows that estimate, as R does, and says so.
 *
 * Where the page goes beyond what R prints (each said on screen):
 *   - DLIT and SJIT: metafor stops when tau^2 changes by less than 1e-5 (absolute) or fails after 100 iterations.
 *     The Paule-Mandel solution is the limit if the iteration converges (DLIT can cycle). The panel shows the
 *     iteration with threshold 1e-10 * max(vi), and the PM solution beside it. If the
 *     iteration fails, the row says "Not computed"; no PM fallback is substituted.
 *   - PMM and GENQM: by default metafor stops its root search at an absolute tolerance of 1.2e-4
 *     (.Machine$double.eps^0.25), so the printed tau^2 is good to about four decimals whatever the unit of the effect
 *     (for effects in thousandths it can be hundreds of times too large, or 0), and it searches only up to
 *     tau2.max = max(100, 10 * mad(yi)^2), stopping with "Value of 'tau2.max' too low" beyond. The panel solves the
 *     same equation with a tighter numerical tolerance on a bracket that grows; agreement with R is checked on
 *     the reference corpus and, for PMM, at 20,000 and 50,000 studies (see validate/README-tau2-more.md).
 *
 * Pure numerics are exported for Node (module.exports) and the browser (window.AlmTau2More); the DOM panel mounts
 * only in a browser page that has #tau2more-mount.
 */
(function (global) {
  "use strict";

  var Z975 = 1.959963984540054;
  var METHODS = ["HSk", "PMM", "DLIT", "SJIT", "GENQ", "GENQM"];
  var WEIGHTS = {
    invse: { label: "1/SE (Jackson 2013)", r: "1/sqrt(vi)", f: function (v) { return 1 / Math.sqrt(v); } },
    unit: { label: "equal weights (GENQ is then HE)", r: "rep(1, length(yi))", f: function () { return 1; } },
    invvar: { label: "1/variance (GENQ is then DL)", r: "1/vi", f: function (v) { return 1 / v; } }
  };
  var R_THRESHOLD = 1e-10, R_MAXITER = 10000;   // 100 is too few for this tolerance: SJIT closes in slowly near 0

  function deps() {
    var het = global.AlmHetCI, ci = global.AlmTau2CI;
    if ((!het || !ci) && typeof require === "function") {
      if (!het) het = require("../shared/heterogeneity-ci.js");
      if (!ci) ci = require("./tau2-ci-panel.js");
    }
    return { het: het, ci: ci };
  }
  function refuse(msg) { var e = new Error(msg); e.refusal = true; return e; }

  // generalised Q with weights 1/(v + t2): RSS, and the sums the standard errors need
  function qAt(yi, vi, t2) {
    var k = yi.length, sw = 0, swy = 0, sw2 = 0, sw3 = 0, swv = 0, sw2v = 0, i, w;
    for (i = 0; i < k; i++) { w = 1 / (vi[i] + t2); sw += w; swy += w * yi[i]; sw2 += w * w; sw3 += w * w * w; swv += w * vi[i]; sw2v += w * w * vi[i]; }
    var mu = swy / sw, Q = 0;
    for (i = 0; i < k; i++) { var d = yi[i] - mu; Q += d * d / (vi[i] + t2); }
    return { Q: Q, sw: sw, sw2: sw2, sw3: sw3, mu: mu, trP: sw - sw2 / sw, trPV: swv - sw2v / sw,
      sumPP: sw2 - 2 * sw3 / sw + sw2 * sw2 / (sw * sw) };
  }
  // root of Q(t2) = target (Q is decreasing in t2); 0 when Q(0) <= target
  function qRoot(yi, vi, target) {
    var ci = deps().ci, f = function (t) { return qAt(yi, vi, t).Q - target; };
    if (!(f(0) > 0)) return 0;
    var hi = 0, m = 0, i;
    for (i = 0; i < yi.length; i++) m = Math.max(m, vi[i]);
    hi = m;
    for (i = 0; i < 2000 && f(hi) > 0; i++) hi *= 4;
    if (f(hi) > 0) throw refuse("the search for tau² did not find an upper end.");
    return ci.uniroot(f, 0, hi, 0);
  }
  function typicalVar(vi) {
    var sw = 0, cross = 0, k = vi.length;
    for (var i = 0; i < k; i++) { var w = 1 / vi[i]; cross += w * sw; sw += w; }
    return (k - 1) / (2 * (cross / sw));
  }
  // pooled estimate with weights 1/(v + t2), or with user weights a (rma(weights = a)): b = sum(a y)/sum(a),
  // var(b) = sum(a^2 (v + t2)) / sum(a)^2
  function pooled(yi, vi, t2, a) {
    var k = yi.length, s = 0, sy = 0, s2 = 0;
    for (var i = 0; i < k; i++) { var w = a ? a[i] : 1 / (vi[i] + t2); s += w; sy += w * yi[i]; s2 += w * w * (vi[i] + t2); }
    var b = sy / s, se = Math.sqrt(s2) / s, z = b / se;
    return { est: b, se: se, lower: b - Z975 * se, upper: b + Z975 * se, z: z };
  }

  // the rma() iteration with a variance-scaled threshold: stop when |change| <= threshold; fail once iter exceeds maxiter
  function iterate(step, start, threshold, maxiter) {
    var t = start, iter = 0, change = threshold + 1, conv = true;
    while (change > threshold) {
      iter++;
      var old = t;
      t = step(t);
      change = Math.abs(old - t);
      if (iter > maxiter) { conv = false; break; }
    }
    return { tau2: t, iter: iter, conv: conv };
  }
  // metafor's upper end of the search for PMM and GENQM: max(100, 10 * mad(yi)^2)
  function rTau2Max(yi) {
    var med = function (x) { var s = x.slice().sort(function (a, b) { return a - b; }), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
    var m = med(yi), mad = 1.4826 * med(yi.map(function (y) { return Math.abs(y - m); }));
    return Math.max(100, 10 * mad * mad);
  }
  function tooHigh(out, yi) {
    var mx = rTau2Max(yi);
    if (out.tau2 > mx) { out.rStops = "Value of 'tau2.max' too low"; out.notes.push("rma() searches tau² only up to " + mx + " for these data and stops with an error; the value shown solves the same equation."); }
  }
  function varPop(yi) {                                         // var(yi) * (k - 1)/k
    var k = yi.length, m = 0, s = 0, i;
    for (i = 0; i < k; i++) m += yi[i];
    m /= k;
    for (i = 0; i < k; i++) s += (yi[i] - m) * (yi[i] - m);
    return s / k;
  }

  function genq(yi, vi, a) {
    var k = yi.length, sa = 0, say = 0, i, j;
    for (i = 0; i < k; i++) { sa += a[i]; say += a[i] * yi[i]; }
    var ybar = say / sa, Q = 0, trP = 0, trPV = 0;
    for (i = 0; i < k; i++) {
      Q += a[i] * (yi[i] - ybar) * (yi[i] - ybar);
      trP += a[i] - a[i] * a[i] / sa;
      trPV += a[i] * vi[i] - a[i] * a[i] * vi[i] / sa;
    }
    // sums over P o P for the standard error: P_ij = a_i [i = j] - a_i a_j / sa
    var sPVPV = 0, sPVP = 0, sPP = 0;
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) {
      var p = (i === j ? a[i] : 0) - a[i] * a[j] / sa, p2 = p * p;
      sPVPV += p2 * vi[i] * vi[j]; sPVP += p2 * vi[j]; sPP += p2;
    }
    return { a: a, Q: Q, trP: trP, trPV: trPV, sPVPV: sPVPV, sPVP: sPVP, sPP: sPP };
  }
  function genqSE(g, t2) { return Math.sqrt((2 * g.sPVPV + 4 * t2 * g.sPVP + 2 * t2 * t2 * g.sPP) / (g.trP * g.trP)); }
  // P(Q_a > observed) when the true between-study variance is t2
  function genqUpper(vi, g, t2, opts) {
    if (!(g.Q > 0)) return 1;
    var ci = deps().ci, fb = ci.farebrother(g.Q, ci.genqEigen(vi, g.a, t2), opts || { maxWork: 5e8 });
    if (fb.ifault !== 0 && !(fb.ifault === 5 && fb.Qq > -1e-6 && fb.Qq < 1 + 1e-6)) { var e = refuse("Farebrother's algorithm failed (ifault " + fb.ifault + ") at tau² = " + t2 + "."); e.ifault = fb.ifault; throw e; }
    return fb.Qq;
  }

  /* One estimator. Returns { method, tau2, se, limit?, rStops?, ... } with a variance-scaled stopping tolerance for iterative estimators. */
  function estimate(yi, vi, method, opts) {
    opts = opts || {};
    var k = yi.length, i, out = { method: method, k: k, notes: [] };
    if (k < 2) throw refuse("at least two studies are needed.");
    for (i = 0; i < k; i++) if (!(vi[i] > 0) || !isFinite(vi[i]) || !isFinite(yi[i])) throw refuse("every study needs a finite effect and a variance above 0.");
    var q0 = qAt(yi, vi, 0), het = deps().het, ci = deps().ci;
    if (method === "HSk") {
      var raw = (k / (k - 1) * q0.Q - k) / q0.sw;
      out.tau2 = Math.max(0, raw); out.raw = raw;
      out.se = k / (k - 1) * Math.sqrt((2 * (k - 1) + 4 * out.tau2 * q0.trP + 2 * out.tau2 * out.tau2 * q0.sumPP)) / q0.sw;
    } else if (method === "PMM") {
      out.target = het.chiSqQuantile(0.5, k - 1);
      out.tau2 = qRoot(yi, vi, out.target);
      out.se = Math.sqrt(2 * k * k / (k - 1)) / qAt(yi, vi, out.tau2).sw;
      tooHigh(out, yi);
    } else if (method === "DLIT" || method === "SJIT") {
      var step = method === "DLIT"
        ? function (t) { var q = qAt(yi, vi, t); return Math.max(0, (q.Q - q.trPV) / q.trP); }
        : function (t) { return t * qAt(yi, vi, t).Q / (k - 1); };
      var start = method === "DLIT" ? 0 : varPop(yi);
      var threshold = R_THRESHOLD * Math.max.apply(null, vi);
      var r = iterate(step, start, threshold, R_MAXITER);
      if (!r.conv) throw refuse("Iterative " + (method === "DLIT" ? "DL" : "SJ") + " estimator did not converge within " + R_MAXITER + " iterations; no estimate reported.");
      out.limit = qRoot(yi, vi, k - 1);                          // the Paule-Mandel solution
      out.iterations = r.iter; out.start = start;
      out.notes.push("Iteration stops at 1e-10 * max(vi), rather than metafor default 1e-5; no PM fallback.");
      out.tau2 = r.tau2;
      out.se = Math.sqrt(2 * k * k / (k - 1)) / qAt(yi, vi, out.tau2).sw;
      out.seLimit = Math.sqrt(2 * k * k / (k - 1)) / qAt(yi, vi, out.limit).sw;
      if (method === "SJIT" && !(start > 0)) out.notes.push("All estimates are equal: the iteration starts at 0 and stays there.");
    } else if (method === "GENQ" || method === "GENQM") {
      var wk = opts.weights || "invse";
      if (!WEIGHTS[wk]) throw refuse("unknown weights for " + method + ".");
      var a = vi.map(WEIGHTS[wk].f), g = genq(yi, vi, a);
      out.weights = wk; out.Qa = g.Q; out.a = a;
      if (method === "GENQ") { out.raw = (g.Q - g.trPV) / g.trP; out.tau2 = Math.max(0, out.raw); }
      else {
        var fo = opts.maxWork === undefined ? { maxWork: 5e8 } : { maxWork: opts.maxWork };
        var up = function (t) { return genqUpper(vi, g, t, fo); };
        try {
          if (up(0) > 0.5) out.tau2 = 0;                           // the observed Q_a is below its median already at tau² = 0
          else {
            var hi = 0;
            for (i = 0; i < k; i++) hi = Math.max(hi, vi[i]);
            for (i = 0; i < 400 && up(hi) < 0.5; i++) hi *= 4;
            if (up(hi) < 0.5) throw refuse("the search for tau² did not find an upper end.");
            out.tau2 = ci.uniroot(function (t) { return up(t) - 0.5; }, 0, hi, 0);
            if (out.tau2 == null) throw refuse("the search for tau² failed.");
          }
        } catch (e) {
          if (e instanceof RangeError) { var wl = refuse("Farebrother's series for " + k + " studies exceeds the panel's work limit for the automatic run."); wl.workLimit = true; throw wl; }
          throw e;
        }
        tooHigh(out, yi);
      }
      out.se = genqSE(g, out.tau2);
      out.notes.push("Pooled estimate weighted by the same weights, as rma(weights = ...) does.");
    } else throw refuse("unknown estimator " + method + ".");
    var vt = typicalVar(vi);
    out.I2 = 100 * out.tau2 / (out.tau2 + vt); out.H2 = out.tau2 / vt + 1; out.tau = Math.sqrt(out.tau2);
    out.pooled = pooled(yi, vi, out.tau2, out.a || null);
    if (out.limit !== undefined) { out.pooledLimit = pooled(yi, vi, out.limit, null); out.I2Limit = 100 * out.limit / (out.limit + vt); }
    out.Q = q0.Q;
    return out;
  }

  function compute(studies, opts) {
    opts = opts || {};
    var d = deps().ci.prep(studies), methods = opts.methods || METHODS, rows = [];
    methods.forEach(function (m) {
      try { rows.push(estimate(d.yi, d.vi, m, opts)); }
      catch (e) { if (!e.refusal) throw e; rows.push({ method: m, refused: e.message, canRetry: e.workLimit === true, notes: [], weights: /^GENQ/.test(m) ? (opts.weights || "invse") : undefined }); }
    });
    return { k: d.k, yi: d.yi, vi: d.vi, weights: opts.weights || "invse", rows: rows };
  }

  function r17(x) { return String(Number(Number(x).toPrecision(17))); }
  function rCall(row) {
    if (/^GENQ/.test(row.method)) return 'rma(yi, vi, weights = ' + WEIGHTS[row.weights].r + ', method = "' + row.method + '"' + (row.method === "GENQM" ? ', control = list(tol = 1e-12)' : '') + ')';
    if (row.method === "PMM") return 'rma(yi, vi, method = "PMM", control = list(tol = 1e-12))';
    if (row.method === "DLIT" || row.method === "SJIT") return 'rma(yi, vi, method = "' + row.method + '", control = list(threshold = 1e-10 * max(vi), maxiter = 10000))   # DLIT can cycle; no PM fallback';
    return 'rma(yi, vi, method = "' + row.method + '")';
  }
  function rScript(res) {
    return "# More tau^2 estimators, as on the page\nlibrary(metafor)\nyi <- c(" + res.yi.map(r17).join(", ") + ")\nvi <- c(" + res.vi.map(r17).join(", ") + ")\n"
      + res.rows.map(function (r) { return rCall(r); }).join("\n") + "\n";
  }
  function num(x) { return x == null || !isFinite(x) ? "NA" : String(x); }
  function toCSV(res) {
    var q = function (s) { return '"' + String(s).replace(/"/g, '""') + '"'; };
    var lines = ["method,weights,tau2,se_tau2,tau,I2_percent,H2,estimate,se,ci_lower,ci_upper,limit_of_iteration,iterations,r_call,notes"];
    res.rows.forEach(function (r) {
      if (r.refused) { lines.push([r.method, r.weights || "", "", "", "", "", "", "", "", "", "", "", "", q(rCall(r)), q("Not computed: " + r.refused)].join(",")); return; }
      lines.push([r.method, r.weights ? q(WEIGHTS[r.weights].label) : "", num(r.tau2), num(r.se), num(r.tau), num(r.I2), num(r.H2), num(r.pooled.est), num(r.pooled.se), num(r.pooled.lower), num(r.pooled.upper),
        r.limit === undefined ? "" : num(r.limit), r.iterations === undefined ? "" : r.iterations, q(rCall(r)), q(r.notes.join(" "))].join(","));
    });
    res.yi.forEach(function (y, i) { lines.push(["study " + (i + 1), "", "", "", "", "", "", r17(y), r17(Math.sqrt(res.vi[i])), "", "", "", "", "", ""].join(",")); });
    return lines.join("\n") + "\n";
  }

  var api = { estimate: estimate, compute: compute, rScript: rScript, rCall: rCall, toCSV: toCSV, METHODS: METHODS, WEIGHTS: WEIGHTS,
    _qAt: qAt, _qRoot: qRoot, _genq: genq, _iterate: iterate, _pooled: pooled, _typicalVar: typicalVar, _rTau2Max: rTau2Max };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmTau2More = api;
  if (typeof document === "undefined") return;

  // ---------------------------------------------------------------- DOM panel
  function f4(x) {
    if (x == null || !isFinite(x)) return "NA";
    if (x === 0) return "0";
    var a = Math.abs(x);
    return a >= 1e5 || a < 1e-4 ? x.toExponential(3) : String(Number(x.toPrecision(5)));
  }
  function el(tag, text, attrs) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function mount() {
    var host = document.getElementById("tau2more-mount");
    if (!host || host.dataset.ready) return;
    host.dataset.ready = "1";
    var sec = el("section", null, { "class": "tau2more-panel", "data-alm-noautosave": "", "aria-labelledby": "tau2more-title", style: "margin-top:1rem;border-top:1px solid var(--border,#ccc);padding-top:0.6rem" });
    sec.append(el("h3", "More τ² estimators: HSk, PMM, DLIT, SJIT, GENQ, GENQM", { id: "tau2more-title", style: "margin:0 0 0.3rem" }));
    sec.append(el("p", "Six further estimators of metafor's rma(), beside the eight above (which are unchanged). Uses the studies of the last analysis run. The pooled estimate in each row uses that row's τ², with a z interval.", { "class": "hint" }));
    var lab = el("label"), sel = el("select", null, { id: "t2m-weights", "aria-label": "Weights for GENQ and GENQM" });
    lab.append(el("span", "Weights for GENQ and GENQM ", { "class": "lbl" }));
    Object.keys(WEIGHTS).forEach(function (k) { sel.append(el("option", WEIGHTS[k].label, { value: k })); });
    lab.append(sel); sec.append(lab, document.createTextNode(" "));
    var runBtn = el("button", "Compute more τ² estimators", { type: "button", id: "t2m-run" }), csvBtn = el("button", "Download CSV", { type: "button", id: "t2m-csv" });
    csvBtn.disabled = true;
    sec.append(runBtn, document.createTextNode(" "), csvBtn);
    var status = el("div", "", { id: "t2m-status", role: "status", "aria-live": "polite", "class": "hint" }), out = el("div", null, { id: "t2m-out" });
    sec.append(status, out); host.append(sec);
    var last = null;
    function clear(msg) { last = null; out.replaceChildren(); csvBtn.disabled = true; status.textContent = msg || ""; }
    function current() {
      var stale = document.getElementById("analysis-stale");
      if (stale && !stale.hidden) return null;
      if (!window._almLastFE || !window._almLastFE()) return null;
      return window._almLastStudies ? window._almLastStudies() : null;
    }
    function cell(tr, text, key, value) { var td = el("td", text, { "data-key": key }); if (value !== undefined) td.setAttribute("data-value", String(value)); tr.append(td); return td; }
    function run() {
      var studies = current();
      if (!studies || studies.length < 2) { clear("Run the analysis first (at least 2 valid studies)."); return; }
      var res;
      try { res = compute(studies, { weights: sel.value }); } catch (e) { clear("Could not compute: " + (e.message || e)); return; }
      last = res; render(res);
      status.textContent = "Six more τ² estimators computed for " + res.k + " studies.";
    }
    function retry(res, idx, btn) {
      var row = res.rows[idx], job = { yi: res.yi, vi: res.vi, method: row.method, weights: res.weights, maxWork: 5e9 };
      btn.disabled = true;
      status.textContent = "Calculating " + row.method + " with the full work limit; this may take several seconds" + (typeof Worker === "undefined" ? " and this page may not respond meanwhile" : "") + "…";
      function done(est, err) {
        if (last !== res) return;                                    // inputs changed meanwhile: the result no longer belongs here
        if (err) { btn.disabled = false; status.textContent = "Could not calculate " + row.method + ": " + err; return; }
        res.rows[idx] = est; render(res);
        status.textContent = "Calculated " + row.method + " with the full work limit.";
      }
      function inline() { setTimeout(function () { var est; try { est = estimate(job.yi, job.vi, job.method, { weights: job.weights, maxWork: job.maxWork }); } catch (e) { done(null, e.message || String(e)); return; } done(est); }, 0); }
      var w = null;
      try { if (typeof Worker !== "undefined") w = new Worker("tau2-more-worker.js"); } catch (e) { w = null; }
      if (!w) { inline(); return; }
      w.onmessage = function (m) { w.terminate(); m.data.error ? done(null, m.data.error) : done(m.data.est); };
      w.onerror = function () { w.terminate(); inline(); };
      w.postMessage(job);
    }
    function render(res) {
      var wrap = el("div", null, { style: "overflow-x:auto", role: "region", tabindex: "0", "aria-label": "More tau squared estimators" });
      var table = el("table", null, { "class": "t2m-table", id: "t2m-table" });
      table.append(el("caption", "τ² by six further estimators (k = " + res.k + "). SE(τ²), I² and H² as metafor reports them; pooled estimate with 95% z interval."));
      var hr = el("tr");
      ["Estimator", "τ²", "SE(τ²)", "τ", "I² (%)", "H²", "Pooled estimate", "95% CI", "PM solution (limit if convergent)", "Notes"].forEach(function (h) { hr.append(el("th", h, { scope: "col" })); });
      var thead = el("thead"); thead.append(hr); table.append(thead);
      var tb = el("tbody", null, { id: "t2m-body" });
      res.rows.forEach(function (r) {
        var tr = el("tr", null, { "data-method": r.method });
        tr.append(el("th", r.method + (r.weights ? " (" + WEIGHTS[r.weights].label.replace(/ \(.*$/, "") + ")" : ""), { scope: "row" }));
        if (r.refused) {
          var td = el("td", "Not computed: " + r.refused + " ", { colspan: "9", "data-key": "refused" }); tr.append(td); tb.append(tr);
          if (r.canRetry) { var rb = el("button", "Calculate anyway (may take several seconds)", { type: "button", "class": "t2m-retry" }); rb.addEventListener("click", function () { retry(res, res.rows.indexOf(r), rb); }); td.append(rb); }
          return;
        }
        cell(tr, f4(r.tau2), "tau2", r.tau2); cell(tr, f4(r.se), "se", r.se); cell(tr, f4(r.tau), "tau", r.tau);
        cell(tr, r.I2.toFixed(2), "I2", r.I2); cell(tr, f4(r.H2), "H2", r.H2);
        cell(tr, f4(r.pooled.est), "estimate", r.pooled.est); cell(tr, f4(r.pooled.lower) + " to " + f4(r.pooled.upper), "ci", r.pooled.lower + " " + r.pooled.upper).style.whiteSpace = "nowrap";
        if (r.limit === undefined) cell(tr, "", "limit");
        else cell(tr, f4(r.limit) + (r.iterations == null ? "" : " (Stops after " + r.iterations + " iteration" + (r.iterations === 1 ? "" : "s") + ")"), "limit", r.limit);
        var nt = cell(tr, r.notes.join(" "), "notes"); nt.style.minWidth = "13rem"; nt.style.textAlign = "left";
        tb.append(tr);
      });
      table.append(tb); wrap.append(table);
      var det = el("details"), pre = el("pre", rScript(res), { id: "t2m-rcall" });
      det.append(el("summary", "R call"), pre);
      var hint = el("p", "DLIT and SJIT: the τ² column is what rma() prints (it stops once τ² changes by less than 0.00001). The Paule-Mandel solution is shown beside it as the limit if the iteration converges. DLIT can cycle; iterations that exceed rma()'s limit are reported as Not computed, without a PM fallback. PMM and GENQM use a tighter numerical tolerance; by default rma() stops its search at an absolute tolerance of 0.00012, so its printed τ² can differ in the fourth decimal (pass control = list(tol = 1e-12) for comparison). For example, on the sim14 data (120 equal-weight studies) metafor's default tolerance gives GENQM τ² 0.0180244 and this page 0.018037, so a plain-R comparison differs slightly.", { "class": "hint", id: "t2m-hint" });
      out.replaceChildren(wrap, hint, det);
      csvBtn.disabled = false;
    }
    runBtn.addEventListener("click", function () { status.textContent = "Computing…"; setTimeout(run, 0); });
    csvBtn.addEventListener("click", function () {
      if (!last) return;
      var blob = new Blob([toCSV(last)], { type: "text/csv" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "tau2-more-estimators.csv";
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    // Results belong to the inputs they were computed from: any change clears them.
    sel.addEventListener("change", function () { clear(); });
    ["input", "change"].forEach(function (type) {
      document.addEventListener(type, function (e) { if (e.target && e.target.id && /^f-/.test(e.target.id)) clear(); }, true);
    });
    var stats = document.getElementById("stats-wrap");
    if (stats && window.MutationObserver) new MutationObserver(function () { clear(); }).observe(stats, { childList: true, subtree: true, characterData: true });
    window.__almTau2MoreLast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})(typeof window !== "undefined" ? window : globalThis);
