/* user-weights.js: pooling with weights chosen by the analyst, with a variance that stays
 * honest about heterogeneity. Global AlmUserWeights (browser) / module.exports (Node).
 *
 * The estimate is sum(a_i y_i) / sum(a_i) for any non-negative weights a_i, and its variance is
 * sum(a_i^2 (v_i + tau2)) / sum(a_i)^2, which is what the weighted mean really has under the
 * random-effects model. This is metafor's rma(yi, vi, weights = a, method = , test = ).
 *   a_i = 1 / v_i with the DerSimonian-Laird tau2 is the inverse variance heterogeneity
 *   (IVhet) model of Doi, Barendregt, Khan, Thalib and Williams (Contemp Clin Trials 2015).
 *   a_i = n_i is sample-size weighting; a_i = 1 is the unweighted mean.
 * Needs shared/ma-core.js (AlmMaCore) and shared/upper-tail.js (AlmTail).
 */
(function (global) {
  "use strict";

  function core() {
    var c = global.AlmMaCore || (typeof require === "function" ? require("../shared/ma-core.js") : null);
    if (!c) throw new Error("shared/ma-core.js is not loaded");
    return c;
  }
  function tail() {
    var t = global.AlmTail || (typeof require === "function" ? require("../shared/upper-tail.js") : null);
    if (!t) throw new Error("shared/upper-tail.js is not loaded");
    return t;
  }

  var METHODS = ["DL", "REML", "ML", "PM", "EB", "HE", "HS", "SJ", "GENQ", "FE"];
  var METHOD_LABEL = {
    DL: "DerSimonian-Laird", REML: "REML", ML: "maximum likelihood", PM: "Paule-Mandel", EB: "empirical Bayes",
    HE: "Hedges", HS: "Hunter-Schmidt", SJ: "Sidik-Jonkman", GENQ: "generalised Q with the chosen weights", FE: "none (tau² = 0)"
  };
  var TESTS = ["z", "t", "knha", "adhoc"];
  var SCHEMES = ["iv", "n", "unit", "custom"];

  /* ---------- quantiles to full double precision ---------- */
  function qnorm(p) {
    if (p < 0.5) return -qnorm(1 - p);
    var C = core(), T = tail(), x = C._qnorm(p);
    for (var i = 0; i < 3; i++) {
      var f = T.pnormUpper(x) - (1 - p);
      var step = f / (Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI));
      if (!isFinite(step)) break;
      x += step;
      if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(x))) break;
    }
    return x;
  }
  function qt(p, df) {
    var C = core(), T = tail(), x = C._qt(p, df);
    if (!(p > 0.5)) return x;
    var lg = T._lgamma;
    for (var i = 0; i < 3; i++) {
      var f = T.ptUpper(x, df) - (1 - p);
      var d = Math.exp(lg((df + 1) / 2) - lg(df / 2) - 0.5 * Math.log(df * Math.PI) - (df + 1) / 2 * Math.log(1 + x * x / df));
      var step = f / d;
      if (!isFinite(step)) break;
      x += step;
      if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(x))) break;
    }
    return x;
  }

  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
  function finite(x) { return typeof x === "number" && isFinite(x); }

  /* ---------- the weights ---------- */
  function buildWeights(scheme, vi, ni, custom) {
    var k = vi.length, a = new Array(k), i;
    if (scheme === "iv") { for (i = 0; i < k; i++) a[i] = 1 / vi[i]; }
    else if (scheme === "unit") { for (i = 0; i < k; i++) a[i] = 1; }
    else if (scheme === "n") {
      if (!ni || ni.length !== k) fail("Sample-size weights need a sample size for every study.");
      for (i = 0; i < k; i++) { if (!finite(ni[i]) || !(ni[i] > 0)) fail("Sample-size weights need a positive sample size for every study."); a[i] = ni[i]; }
    } else if (scheme === "custom") {
      if (!custom || custom.length !== k) fail("Your own weights need a weight for every study.");
      for (i = 0; i < k; i++) {
        if (!finite(custom[i])) fail("Your own weights need a number for every study.");
        if (custom[i] < 0) fail("Negative weights are not allowed.");
        a[i] = custom[i];
      }
    } else fail("Unknown weighting: " + scheme);
    var mx = 0; for (i = 0; i < k; i++) if (a[i] > mx) mx = a[i];
    if (!(mx > 0) || !isFinite(mx)) fail("The weights must add up to a positive, finite number.");
    return a;
  }

  /* generalised Q (method of moments) estimate of tau2 with weights a: DerSimonian and Kacker 2007.
   * Returns the raw value (can be negative); the caller truncates at 0. */
  function tau2GenQ(yi, vi, a) {
    var k = yi.length, sa = 0, say = 0, sa2 = 0, sav = 0, sa2v = 0, i;
    for (i = 0; i < k; i++) { sa += a[i]; say += a[i] * yi[i]; sa2 += a[i] * a[i]; sav += a[i] * vi[i]; sa2v += a[i] * a[i] * vi[i]; }
    var m = say / sa, rss = 0;
    for (i = 0; i < k; i++) rss += a[i] * (yi[i] - m) * (yi[i] - m);
    // tr(P) = sum a_i (1 - a_i / sum a), written so that one dominant weight does not cancel
    var trP = 0, trPV = 0;
    for (i = 0; i < k; i++) { var rest = (sa - a[i]) / sa; trP += a[i] * rest; trPV += a[i] * vi[i] * rest; }
    return { raw: (rss - trPV) / trP, rss: rss, trP: trP, trPV: trPV };
  }

  /* ---------- the fit ---------- */
  function fit(yi, vi, opts) {
    opts = opts || {};
    var C = core(), T = tail();
    var k = yi.length, i;
    if (!(k >= 1) || vi.length !== k) fail("Need one effect and one variance per study.");
    for (i = 0; i < k; i++) {
      if (!finite(yi[i]) || !finite(vi[i])) fail("Every study needs a number for the effect and for its variance.");
      if (!(vi[i] > 0)) fail("Every sampling variance must be above 0.");
    }
    var scheme = opts.scheme || "iv";
    var method = opts.method || "DL";
    var test = opts.test || "z";
    var level = finite(opts.level) ? opts.level : 0.95;
    if (METHODS.indexOf(method) < 0) fail("Unknown tau² estimator: " + method);
    if (TESTS.indexOf(test) < 0) fail("Unknown test: " + test);
    if (!(level > 0 && level < 1)) fail("The confidence level must be between 0 and 1.");
    var aRaw = buildWeights(scheme, vi, opts.ni, opts.weights);
    // the estimate and its variance do not change when every weight is multiplied by the same number: divide by the
    // largest weight first, so weights near 1e-200 or 1e200 do not underflow or overflow when squared
    var aMax = 0; for (i = 0; i < k; i++) if (aRaw[i] > aMax) aMax = aRaw[i];
    // (by a power of two, so the division is exact and the results for ordinary weights do not change at all)
    var scale2 = Math.pow(2, Math.floor(Math.log(aMax) / Math.LN2));
    if (!isFinite(scale2) || scale2 === 0) scale2 = aMax;
    var a = aRaw.map(function (x) { return x / scale2; });
    var fixed = finite(opts.tau2) && opts.tau2 >= 0 && method !== "FE";
    if (k < 2 && method !== "FE" && !fixed) fail("Need at least 2 studies to estimate tau².");
    if ((test !== "z") && k < 2) fail("The t-based intervals need at least 2 studies.");

    // tau2: the usual estimators do not look at the chosen weights; GENQ does.
    var tau2, genq = null;
    if (method === "FE") tau2 = 0;
    else if (fixed) tau2 = opts.tau2;
    else if (method === "GENQ") {
      genq = tau2GenQ(yi, vi, a);
      if (!(genq.trP > 0)) fail("The generalised Q estimator needs at least 2 studies with weight above 0.");
      tau2 = Math.max(0, genq.raw);
    } else {
      var est = { DL: C.tau2DL, PM: C.tau2PM, EB: C.tau2PM, REML: C.tau2REML, ML: C.tau2ML, HE: C.tau2HE, HS: C.tau2HS, SJ: C.tau2SJ }[method];
      tau2 = est(yi, vi);
      if (!(tau2 >= 0)) tau2 = 0;
    }

    // inverse-variance (efficient) fit at the same tau2: comparison row, and the Knapp-Hartung factor
    var sw = 0, swy = 0, sw0 = 0, sw0y = 0, cross = 0;
    for (i = 0; i < k; i++) {
      var w = 1 / (vi[i] + tau2), w0 = 1 / vi[i];
      sw += w; swy += w * yi[i]; cross += w0 * sw0; sw0 += w0; sw0y += w0 * yi[i];
    }
    var muIV = swy / sw, muFE = sw0y / sw0, rssIV = 0, Q = 0;
    for (i = 0; i < k; i++) {
      rssIV += (yi[i] - muIV) * (yi[i] - muIV) / (vi[i] + tau2);
      Q += (yi[i] - muFE) * (yi[i] - muFE) / vi[i];
    }

    // the chosen weights
    var sa = 0, say = 0, sa2m = 0, sa2v = 0, sa2 = 0;
    for (i = 0; i < k; i++) {
      sa += a[i]; say += a[i] * yi[i]; sa2 += a[i] * a[i];
      sa2m += a[i] * a[i] * (vi[i] + tau2); sa2v += a[i] * a[i] * vi[i];
    }
    var mu = say / sa, vb = sa2m / (sa * sa);
    var df = k - 1, s2w = 1;
    if (test === "knha" || test === "adhoc") {
      // as metafor: the factor comes from the inverse-variance fit, also when other weights are used
      s2w = rssIV <= 2.220446049250313e-16 ? 0 : rssIV / df;
      if (test === "adhoc" && s2w < 1) s2w = 1;
    }
    var vbIV = 1 / sw;
    var se = Math.sqrt(s2w * vb), seIV = Math.sqrt(s2w * vbIV);
    var useT = test !== "z";
    var crit = useT ? qt(1 - (1 - level) / 2, df) : qnorm(1 - (1 - level) / 2);
    function pval(stat) {
      if (isNaN(stat)) return NaN;
      if (!isFinite(stat)) return 0;
      return useT ? Math.min(1, 2 * T.ptUpper(Math.abs(stat), df)) : Math.min(1, 2 * T.pnormUpper(Math.abs(stat)));
    }
    var stat = mu / se, statIV = muIV / seIV;

    var vt = k > 1 ? (k - 1) / (2 * (cross / sw0)) : NaN;
    var I2 = k > 1 ? 100 * tau2 / (tau2 + vt) : NaN, H2 = k > 1 ? tau2 / vt + 1 : NaN;
    if (method === "FE" && k > 1) { I2 = Q > 0 ? Math.max(0, 100 * (Q - df) / Q) : 0; H2 = Q / df; }
    var QEp = k > 1 ? T.pchisqUpper(Q, df) : NaN;

    var studies = [];
    for (i = 0; i < k; i++) {
      studies.push({
        yi: yi[i], vi: vi[i], a: aRaw[i],
        weight: 100 * a[i] / sa,
        weightIV: 100 * (1 / (vi[i] + tau2)) / sw,
        weightFE: 100 * (1 / vi[i]) / sw0
      });
    }
    var out = {
      k: k, scheme: scheme, method: method, methodLabel: METHOD_LABEL[method], test: test, level: level,
      tau2: tau2, tau2Fixed: fixed, tau2Raw: genq ? genq.raw : null,
      mu: mu, se: se, stat: stat, df: useT ? df : null, p: pval(stat),
      ciLo: mu - crit * se, ciHi: mu + crit * se, crit: crit, s2w: s2w,
      // the weighted mean with no allowance for heterogeneity in its variance (what a naive weighted mean reports)
      seNaive: Math.sqrt(sa2v) / sa,
      Q: Q, Qdf: df, Qp: QEp, I2: I2, H2: H2,
      iv: { mu: muIV, se: seIV, stat: statIV, p: pval(statIV),
            ciLo: muIV - crit * seIV, ciHi: muIV + crit * seIV },
      fe: { mu: muFE, se: Math.sqrt(1 / sw0) },
      // variance of the chosen weighting relative to the inverse-variance weighting at the same tau2 (1 = no loss)
      efficiency: vb > 0 ? vbIV / vb : NaN,
      // effective number of studies carrying the estimate
      kEff: sa * sa / sa2,
      studies: studies
    };
    // sandwich variance from the scatter of the studies themselves (metafor robust(), one cluster per study)
    if (k >= 2) {
      var meat = 0;
      for (i = 0; i < k; i++) meat += a[i] * a[i] * (yi[i] - mu) * (yi[i] - mu);
      var seR = Math.sqrt(k / (k - 1) * meat) / sa, tqR = qt(1 - (1 - level) / 2, df), stR = mu / seR;
      if (seR === 0) stR = NaN;   // every study on the estimate: no scatter to judge it by (R gives NA)
      out.robust = { se: seR, stat: stR, df: df, p: isNaN(stR) ? NaN : Math.min(1, 2 * T.ptUpper(Math.abs(stR), df)),
                     ciLo: mu - tqR * seR, ciHi: mu + tqR * seR };
    }
    out.fe.ciLo = out.fe.mu - qnorm(1 - (1 - level) / 2) * out.fe.se;
    out.fe.ciHi = out.fe.mu + qnorm(1 - (1 - level) / 2) * out.fe.se;
    // prediction interval as metafor predict(): estimate +- crit * sqrt(se^2 + tau2), same reference distribution as the test
    if (method !== "FE") {
      var sp = Math.sqrt(se * se + tau2);
      out.piLo = mu - crit * sp; out.piHi = mu + crit * sp;
      // the repo standard (Cochrane Handbook): t with k - 1 df
      if (k >= 2) { var tq = qt(1 - (1 - level) / 2, df); out.piLoT = mu - tq * sp; out.piHiT = mu + tq * sp; }
    }
    return out;
  }

  /* IVhet exactly as published: inverse-variance weights, DerSimonian-Laird tau2, normal interval */
  function ivhet(yi, vi, level) { return fit(yi, vi, { scheme: "iv", method: "DL", test: "z", level: level }); }

  /* ---------- parsing ---------- */
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function num(s) { s = (s == null ? "" : String(s)).trim(); return NUM.test(s) ? Number(s) : NaN; }
  var ALIASES = {
    label: "label", study: "label", slab: "label", author: "label", name: "label", trial: "label",
    yi: "yi", effect: "yi", es: "yi", estimate: "yi", te: "yi",
    sei: "sei", se: "sei", sete: "sei",
    vi: "vi", variance: "vi", "var": "vi",
    ni: "ni", n: "ni", size: "ni",
    weight: "weight", weights: "weight", w: "weight", quality: "weight", qi: "weight"
  };
  function split(line) {
    if (line.indexOf("\t") >= 0) return line.split("\t");
    if (line.indexOf(";") >= 0) return line.split(";");
    return line.split(",");
  }
  function parse(text) {
    var lines = String(text == null ? "" : text).split(/\r?\n/);
    var cols = null, rows = [], rejected = [], sawHeader = false;
    for (var li = 0; li < lines.length; li++) {
      var raw = lines[li], t = raw.trim();
      if (!t || t.charAt(0) === "#") continue;
      var f = split(t).map(function (s) { return s.trim(); });
      if (!cols) {
        var names = f.map(function (s) { return ALIASES[s.toLowerCase().replace(/[^a-z]/g, "")]; });
        var known = names.filter(Boolean).length;
        if (known >= 2) {   // two or more known names make it a heading, whatever the other columns are called ("2020" included)
          // read by name; a column the page has no use for (year, id, ...) is skipped, never read by position
          var seen = {};
          for (var c = 0; c < names.length; c++) { if (!names[c]) continue; if (seen[names[c]]) return { rows: [], rejected: [], error: "The heading line names the column '" + names[c] + "' twice." }; seen[names[c]] = 1; }
          if (!seen.yi || !(seen.sei || seen.vi)) return { rows: [], rejected: [], error: "The heading line needs yi and one of sei or vi." };
          cols = names; sawHeader = true; continue;
        }
        if (f.every(function (s) { return isNaN(num(s)); })) return { rows: [], rejected: [], error: "The heading line is not recognised (needs yi and sei or vi by name, for example study,yi,sei,n,weight). Columns are not read by position when there is a heading." };
        cols = ["label", "yi", "sei", "ni", "weight"];
      }
      // a comma line whose fields do not fit, where reading the commas as decimal commas would: refuse it
      var commaLine = t.indexOf(";") < 0 && t.indexOf("\t") < 0;
      if (commaLine && /,\s/.test(t) && /\d,\d/.test(t)) {   // "A, 0,1, 0,2": spaced commas between values, tight commas inside them
        rejected.push({ line: li + 1, text: raw, reason: "looks like decimal commas (use a decimal point, or ; between values)" });
        continue;
      }
      if (commaLine && f.length > cols.length) {
        rejected.push({ line: li + 1, text: raw, reason: "more values than columns (decimal commas? use a decimal point, or ; between values)" });
        continue;
      }
      var r = { label: "", yi: NaN, sei: NaN, vi: NaN, ni: null, weight: null }, bad = null;
      for (var j = 0; j < cols.length; j++) {
        var v = j < f.length ? f[j] : "";
        if (!cols[j]) continue;
        if (cols[j] === "label") { r.label = v; continue; }
        if (v === "" || /^na$/i.test(v)) { if (cols[j] === "yi" || (cols[j] === "sei" && !sawHeader)) bad = "missing " + cols[j]; continue; }
        var x = num(v);
        if (isNaN(x)) { bad = "'" + v + "' is not a number"; break; }
        r[cols[j]] = x;
      }
      if (!bad) {
        if (isNaN(r.yi)) bad = "missing effect";
        else if (isNaN(r.vi) && isNaN(r.sei)) bad = "missing standard error or variance";
        else if (!isNaN(r.sei) && !(r.sei > 0)) bad = "the standard error must be above 0";
        else if (!isNaN(r.vi) && !(r.vi > 0)) bad = "the variance must be above 0";
        else if (r.ni !== null && !(r.ni > 0)) bad = "the sample size must be above 0";
        else if (r.weight !== null && r.weight < 0) bad = "the weight must not be negative";
      }
      if (bad) { rejected.push({ line: li + 1, text: raw, reason: bad }); continue; }
      if (isNaN(r.vi)) r.vi = r.sei * r.sei;
      if (!r.label) r.label = "Study " + (rows.length + 1);
      rows.push(r);
    }
    return { rows: rows, rejected: rejected, error: null, header: sawHeader };
  }

  /* ---------- R code and CSV ---------- */
  function rNum(x) { return x === null || x === undefined || (typeof x === "number" && isNaN(x)) ? "NA" : String(x); }
  function rCode(rows, opts) {
    opts = opts || {};
    var scheme = opts.scheme || "iv", method = opts.method || "DL", test = opts.test || "z";
    var level = finite(opts.level) ? opts.level : 0.95;
    var L = [];
    L.push("library(metafor)");
    L.push("dat <- data.frame(");
    L.push("  study = c(" + rows.map(function (r) { return JSON.stringify(r.label); }).join(", ") + "),");
    L.push("  yi = c(" + rows.map(function (r) { return rNum(r.yi); }).join(", ") + "),");
    var extra = [];
    if (scheme === "n") extra.push("  ni = c(" + rows.map(function (r) { return rNum(r.ni); }).join(", ") + ")");
    if (scheme === "custom") extra.push("  a = c(" + rows.map(function (r) { return rNum(r.weight); }).join(", ") + ")");
    L.push("  vi = c(" + rows.map(function (r) { return rNum(r.vi); }).join(", ") + ")" + (extra.length ? "," : ""));
    if (extra.length) L.push(extra.join(",\n"));
    L.push(")");
    var w = scheme === "iv" ? "1 / vi" : scheme === "n" ? "ni" : scheme === "unit" ? "1" : "a";
    var m = method === "FE" ? "\"FE\"" : JSON.stringify(method);
    var args = "yi, vi, weights = " + w + ", method = " + m + ", test = \"" + test + "\", level = " + (100 * level) + ", data = dat";
    if (finite(opts.tau2) && method !== "FE") args += ", tau2 = " + opts.tau2;
    if (method === "REML" || method === "ML" || method === "PM" || method === "EB" || method === "SJ")
      args += ",\n           control = list(tol = 1e-13, threshold = 1e-12, maxiter = 10000)";
    if (scheme === "iv" && method === "DL" && test === "z") L.push("# inverse variance heterogeneity (IVhet) model: inverse-variance weights, DerSimonian-Laird tau2");
    L.push("res <- rma(" + args + ")");
    L.push("res");
    if (rows.length >= 2) L.push("robust(res, cluster = seq_len(nrow(dat)), adjust = TRUE)   # sandwich row of the page (one cluster per row, t with k - 1 df)");
    L.push("predict(res)");
    L.push("weights(res)");
    return L.join("\n");
  }
  function csvCell(x) {
    if (x === null || x === undefined) return "";
    if (typeof x === "number") return isFinite(x) ? String(x) : "";
    var s = String(x);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  // One rectangular table, so read.csv / pandas / Excel read it without a ragged-row warning: the first rows are the
  // pooled results (columns 2-13), the study rows that follow fill the last six columns and leave 2-13 empty.
  function csv(rows, res) {
    var L = [], pad12 = ["", "", "", "", "", "", "", "", "", "", "", ""], pad6 = ["", "", "", "", "", ""];
    L.push(["row", "estimate", "se", "ci_lower", "ci_upper", "statistic", "p", "tau2", "I2", "Q", "Q_p", "pi_lower", "pi_upper",
      "study_yi", "study_vi", "study_weight", "study_weight_percent", "study_inverse_variance_tau2_percent", "study_common_effect_percent"].join(","));
    L.push(["chosen weights (" + res.scheme + ")", res.mu, res.se, res.ciLo, res.ciHi, res.stat, res.p, res.tau2, res.I2, res.Q, res.Qp, res.piLo, res.piHi].concat(pad6).map(csvCell).join(","));
    L.push(["inverse variance with tau2", res.iv.mu, res.iv.se, res.iv.ciLo, res.iv.ciHi, res.iv.stat, res.iv.p, res.tau2, "", "", "", "", ""].concat(pad6).map(csvCell).join(","));
    if (res.robust) L.push(["sandwich (robust)", res.mu, res.robust.se, res.robust.ciLo, res.robust.ciHi, res.robust.stat, res.robust.p, "", "", "", "", "", ""].concat(pad6).map(csvCell).join(","));
    L.push(["common effect", res.fe.mu, res.fe.se, res.fe.ciLo, res.fe.ciHi, "", "", 0, "", "", "", "", ""].concat(pad6).map(csvCell).join(","));
    for (var i = 0; i < res.studies.length; i++) {
      var s = res.studies[i];
      L.push([rows[i] ? rows[i].label : "Study " + (i + 1)].concat(pad12, [s.yi, s.vi, s.a, s.weight, s.weightIV, s.weightFE]).map(csvCell).join(","));
    }
    return L.join("\n") + "\n";
  }

  /*EXAMPLES*/
  var EXAMPLES = {"bcg":{"title":"BCG vaccine trials (log risk ratio)","scheme":"iv","labels":["Aronson 1948","Ferguson & Simes 1949","Rosenthal et al 1960","Hart & Sutherland 1977","Frimodt-Moller et al 1973","Stein & Aronson 1953","Vandiviere et al 1973","TPT Madras 1980","Coetzee & Berjak 1968","Rosenthal et al 1961","Comstock et al 1974","Comstock & Webster 1969","Comstock et al 1976"],"yi":[-0.889311,-1.58539,-1.34807,-1.44155,-0.217547,-0.786116,-1.6209,0.0119523,-0.469418,-1.37134,-0.339359,0.445913,-0.0173139],"vi":[0.325585,0.194581,0.415368,0.02001,0.0512102,0.00690562,0.223017,0.00396158,0.0564342,0.0730248,0.0124122,0.532506,0.0714047],"ni":[262,609,451,26465,10877,2992,3174,176782,14776,3381,77972,4839,34767],"weight":null},"dorn2007":{"title":"Trials with a Jadad quality score (log risk ratio)","scheme":"custom","labels":["Bensoussan 1998","Blanchard 1992","Brinkhaus 2005","Carling 1989","Davis 2006","Dew 1984","Gade 1989","Halpern 1996","Kim 2003","Leung 2006","Lu 2005","Madisch 2004","Nash 1986","Niedzielin 2001","Olesen 2000","Rees 1979","Sallon 2002","Yadav 1989","Whorwell 2006"],"yi":[0.79755,-0.08158,-0.0689929,0.387527,0.445793,1.56862,0.686179,0.268264,-0.143101,-0.230381,0.628609,0.634604,-0.268264,1.84583,-0.117283,0.955511,0.901023,0.646676,0.396415],"vi":[0.0678261,0.0320276,0.0395445,0.148567,0.17706,0.172701,0.0728681,0.0246355,0.289744,0.0524648,0.0740196,0.0381884,0.0751405,0.285965,0.026077,0.151923,0.0962354,0.0483067,0.0229866],"ni":[70,61,69,43,50,58,54,36,25,119,34,103,66,40,96,32,59,107,180],"weight":[5,3,5,3,5,2,4,5,4,5,3,4,4,3,5,1,5,5,5]},"molloy2014":{"title":"Correlations with sample sizes and a quality score (Fisher z)","scheme":"n","labels":["Axelsson et al. 2009","Axelsson et al. 2011","Bruce et al. 2010","Christensen et al. 1999","Christensen & Smith 1995","Cohen et al. 2004","Dobbels et al. 2005","Ediger et al. 2007","Insel et al. 2006","Jerant et al. 2011","Moran et al. 1997","O'Cleirigh et al. 2007","Penedo et al. 2003","Quine et al. 2012","Stilley et al. 2004","Wiebe & Christensen 1997"],"yi":[0.189227,0.16344,0.354093,0.331647,0.276864,0,0.17682,0.0500417,0.266108,0.0100003,-0.0902442,0.388423,0,0.15114,0.244774,0.0400214],"vi":[0.00943396,0.00134048,0.0192308,0.00961538,0.0144928,0.016129,0.00584795,0.00309598,0.0181818,0.00130208,0.0188679,0.0113636,0.00884956,0.00187266,0.00645161,0.016129],"ni":[109,749,55,107,72,65,174,326,58,771,56,91,116,537,158,65],"weight":[1,1,2,1,2,2,1,3,2,3,2,2,1,2,3,1]}};
  /*/EXAMPLES*/

  var api = {
    fit: fit, ivhet: ivhet, buildWeights: buildWeights, tau2GenQ: tau2GenQ, parse: parse, rCode: rCode, csv: csv,
    METHODS: METHODS, METHOD_LABEL: METHOD_LABEL, TESTS: TESTS, SCHEMES: SCHEMES, EXAMPLES: EXAMPLES,
    _qnorm: qnorm, _qt: qt
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmUserWeights = api;
})(typeof window !== "undefined" ? window : globalThis);
