/* correlation-ma/artifact-core.js — psychometric (Hunter–Schmidt) corrections for range restriction and
 * measurement error, study by study, and the meta-analysis of the corrected correlations.
 *
 * Written to reproduce two functions of the R package psychmeta 2.7.0 on complete data:
 *
 *   ma(studies, opts)        = psychmeta::ma_r_ic()   bare-bones, true-score and validity-generalisation tables
 *   correctR(type, v, opts)  = psychmeta::correct_r() the eight correlations of one study, limits, effective n
 *
 * Seven corrections: measurement error only; direct range restriction in X or in Y (Thorndike Case II);
 * indirect range restriction in X or in Y (Case IV); direct in both; indirect in both (Case V).
 *
 * opts.asR (default false). psychmeta 2.7.0 has a few slips (see validate/README-artifact.md). With
 * asR = true the functions repeat them, so that the output equals what R prints; with asR = false the
 * line is computed as the package's own formulas say it should be. The two agree except where stated.
 *
 * Browser: window.AlmArtifact. Node: module.exports. Needs shared/ma-core.js and shared/upper-tail.js.
 */
(function (global) {
  "use strict";

  function dep(name, path) {
    if (global[name]) return global[name];
    if (typeof require === "function") return require(path);
    throw new Error(name + " is not loaded");
  }
  function core() { return dep("AlmMaCore", "../shared/ma-core.js"); }
  function tail() { return dep("AlmTail", "../shared/upper-tail.js"); }

  var EPS = 2.220446049250313e-16;
  var SINGLE = ["internal_consistency", "alpha", "lambda", "lambda1", "lambda2", "lambda3", "lambda4", "lambda5", "lambda6",
    "omega", "icc", "interrater_r", "interrater_r_sb", "splithalf", "splithalf_sb"];
  var MULTI = ["multiple_administrations", "retest", "parallel", "alternate", "parallel_delayed", "alternate_delayed", "group_treatment"];
  var WT_OWN = ["sample_size", "inv_var_mean", "inv_var_sample"];
  var WT_METAFOR = ["DL", "HE", "HS", "SJ", "ML", "REML", "EB", "PM"];
  var TYPES = ["meas", "uvdrr_x", "uvdrr_y", "uvirr_x", "uvirr_y", "bvdrr", "bvirr"];
  var TYPE_LABEL = {
    none: "None", meas: "Measurement error only", uvdrr_x: "Direct RR in X (Case II)", uvdrr_y: "Direct RR in Y (Case II)",
    bvdrr: "Direct RR in X and Y", uvirr_x: "Indirect RR in X (Case IV)", uvirr_y: "Indirect RR in Y (Case IV)",
    bvirr: "Indirect RR in X and Y (Case V)"
  };

  /* ---------- quantiles (polished so that they agree with R to the last digits) ---------- */
  function qnorm(p) {
    if (p < 0.5) return -qnorm(1 - p);
    var C = core(), T = tail(), x = C._qnorm(p);
    for (var i = 0; i < 3; i++) {
      var f = T.pnormUpper(x) - (1 - p);                     // decreasing in x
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
      var f = T.ptUpper(x, df) - (1 - p);                    // decreasing in x
      var d = Math.exp(lg((df + 1) / 2) - lg(df / 2) - 0.5 * Math.log(df * Math.PI) - (df + 1) / 2 * Math.log(1 + x * x / df));
      var step = f / d;
      if (!isFinite(step)) break;
      x += step;
      if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(x))) break;
    }
    return x;
  }

  /* ---------- small helpers ---------- */
  function consistency(type) {
    if (SINGLE.indexOf(type) >= 0) return true;
    if (MULTI.indexOf(type) >= 0) return false;
    throw new Error("Unknown reliability type: " + type);
  }
  function biasR(r, n) { return r / ((2 * n - 2) / (2 * n - 1)); }
  function wmean(x, w) { var s = 0, sw = 0; for (var i = 0; i < x.length; i++) { s += x[i] * w[i]; sw += w[i]; } return s / sw; }
  function wvar(x, w, unbiased) {
    var m = wmean(x, w), s = 0, sw = 0, k = x.length;
    for (var i = 0; i < k; i++) { s += (x[i] - m) * (x[i] - m) * w[i]; sw += w[i]; }
    var v = s / sw;
    if (unbiased) v = k === 1 ? 0 : v * k / (k - 1);
    return v;
  }
  function sdOr0(v) { var s = Math.sqrt(v); return isNaN(s) ? 0 : s; }
  function adjustN(r, ve) { return ((r * r - 1) * (r * r - 1) + ve) / ve; }
  function sign(x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }

  /* ---------- artifact conversions (psychmeta estimate_artifacts.R) ---------- */
  function uxFromUt(ut, rxx, restricted) {
    return restricted ? Math.sqrt(ut * ut / (rxx * (1 + ut * ut / rxx - ut * ut))) : Math.sqrt((ut * ut - (1 - 1 / rxx)) * rxx);
  }
  function utFromUx(ux, rxx, restricted) {
    return restricted ? Math.sqrt(rxx * ux * ux / (1 + rxx * ux * ux - ux * ux)) : Math.sqrt((ux * ux - (1 - rxx)) / rxx);
  }
  function rxxaUxDrr(rxxi, ux) { return rxxi / (ux * ux * (1 + rxxi * (1 / (ux * ux) - 1))); }
  function rxxiUxDrr(rxxa, ux) { return rxxa * ux * ux / (1 + rxxa * (ux * ux - 1)); }
  // estimate_rxxa(rxxi, ux, ux_observed, indirect_rr, rxxi_type)
  function estRxxa(rxxi, u, observed, indirect, type) {
    indirect = indirect || consistency(type || "alpha");
    if (observed && indirect) return 1 - u * u * (1 - rxxi);
    if (!observed && indirect) return rxxi / (rxxi + u * u - rxxi * u * u);
    if (observed) return rxxaUxDrr(rxxi, u);
    return rxxaUxDrr(rxxi, uxFromUt(u, rxxi, true));
  }
  // estimate_rxxi(rxxa, ux, ux_observed, indirect_rr, rxxa_type)
  function estRxxi(rxxa, u, observed, indirect, type) {
    indirect = indirect || consistency(type || "alpha");
    if (observed && indirect) return 1 - (1 - rxxa) / (u * u);
    if (!observed && indirect) return 1 - (1 - rxxa) / (rxxa * (u * u - (1 - 1 / rxxa)));
    if (observed) return rxxiUxDrr(rxxa, u);
    return rxxiUxDrr(rxxa, uxFromUt(u, rxxa, false));
  }
  // The shared part of estimate_ryya / estimate_ryyi with their default arguments
  // (rxx = 1, rxx_restricted = FALSE, ux_observed = TRUE, indirect_rr = TRUE).
  function ryyFactor(rxyi, ux) {
    var rxxi = estRxxi(1, ux, true, true, "alpha"), r = rxyi / Math.sqrt(rxxi), u = utFromUx(ux, rxxi, true);
    return 1 - r * r * (1 - 1 / (u * u));
  }
  function estRyya(ryyi, rxyi, ux) { return 1 - (1 - ryyi) / ryyFactor(rxyi, ux); }
  function estRyyi(ryya, rxyi, ux) { return 1 - (1 - ryya) * ryyFactor(rxyi, ux); }

  /* ---------- the correction formulas (correct_r_internal.R) ---------- */
  function cUvdrr(rxyi, qxa, qyi, ux) { var rxpi = rxyi / qyi; return (rxpi / (ux * Math.sqrt((1 / (ux * ux) - 1) * rxpi * rxpi + 1))) / qxa; }
  function cUvirr(rxyi, qxi, qyi, ut) { var rtpi = rxyi / (qxi * qyi); return rtpi / (ut * Math.sqrt((1 / (ut * ut) - 1) * rtpi * rtpi + 1)); }
  function cBvdrr(rxyi, qxa, qya, ux, uy) {
    var v = ((rxyi * rxyi - 1) / (2 * rxyi) * ux * uy + sign(rxyi) * Math.sqrt((1 - rxyi * rxyi) * (1 - rxyi * rxyi) / (4 * rxyi * rxyi) * ux * ux * uy * uy + 1)) / (qxa * qya);
    return isNaN(v) ? 0 : v;
  }
  function lambdaBvirr(ux, uy, sxz, syz) {
    var uxp = ux > 1 / ux ? 1 / ux : ux, uyp = uy > 1 / uy ? 1 / uy : uy;
    var sx = sign(1 - ux), sy = sign(1 - uy);
    return sx * sy * sign(sxz * syz) * (sx * uxp + sy * uyp) / (uxp + uyp);
  }
  function cBvirr(rxyi, qxa, qya, ux, uy, sxz, syz) {
    var lam = lambdaBvirr(ux, uy, sxz, syz);
    return (rxyi * ux * uy + lam * Math.sqrt(Math.abs(1 - ux * ux) * Math.abs(1 - uy * uy))) / (qxa * qya);
  }

  /* ---------- sampling variances of artifacts (var_error.R) ---------- */
  function varAlpha(alpha, kItems, n) {
    var mr = (alpha / kItems) / (1 + (1 / kItems - 1) * alpha);
    var diag = 1 + mr * mr * (kItems - 1), off = mr * mr * (kItems - 2) + mr * 2;
    var sumMat = kItems + mr * (kItems * (kItems - 1)), sumSq = kItems * diag + off * (kItems * (kItems - 1));
    var tr = kItems, trSq = kItems * diag;
    return (((2 * kItems * kItems) / ((kItems - 1) * (kItems - 1) * sumMat * sumMat * sumMat)) * (sumMat * (trSq + tr * tr) - 2 * tr * sumSq)) / n;
  }
  function varQ(q, n, type, kItems) {
    if (type === "alpha" && kItems != null && isFinite(kItems)) return varAlpha(q * q, kItems, n) / (4 * q * q);
    return (1 - q * q) * (1 - q * q) / (n - 1);
  }

  /* var_error_r_bvirr() for one study. a: { rxyi, varE, n, ux, uy, qx, qy, qxRestricted, qyRestricted, qxType,
   * qyType, kx, ky, sxz, syz, meanUx, meanUy, meanQxa, meanQya } (means absent = the study's own values).
   * asR repeats the package's use of ux where uy belongs in the variance of qya. */
  function varErrBvirr(a, asR) {
    var ux = a.ux, uy = a.uy, qx = a.qx, qy = a.qy, qxa = qx, qya = qy;
    if (a.qxRestricted && qx < 1) qxa = Math.sqrt(estRxxa(qx * qx, ux, true, false, "alpha"));
    if (a.qyRestricted && qy < 1) qya = Math.sqrt(estRxxa(qy * qy, uy, true, false, "alpha"));
    var bR = (ux * uy) / (qxa * qya), ve = a.varE;
    var lam = lambdaBvirr(ux, uy, a.sxz, a.syz);
    var mUx = a.meanUx == null ? ux : a.meanUx, mUy = a.meanUy == null ? uy : a.meanUy;
    var veUx = 0.5 * mUx * mUx / (a.n - 1), veUy = 0.5 * mUy * mUy / (a.n - 1);
    var mQxa = a.meanQxa == null ? qxa : a.meanQxa, mQya = a.meanQya == null ? qya : a.meanQya;
    var mQxi = Math.sqrt(estRxxi(mQxa * mQxa, mUx, true, true, "alpha")), mQyi = Math.sqrt(estRxxi(mQya * mQya, mUy, true, true, "alpha"));
    function qPart(mQa, mQi, restricted, type, kItems, u) {
      if (!restricted) return varQ(mQa, a.n, type, kItems);
      var v = varQ(mQi, a.n, type, kItems);
      var bq = (mQi * u * u) / Math.sqrt((mQi * mQi - 1) * u * u + 1);
      return bq * bq * v;
    }
    var veQxa = qPart(mQxa, mQxi, a.qxRestricted, a.qxType, a.kx, ux);
    var veQya = qPart(mQya, mQyi, a.qyRestricted, a.qyType, a.ky, asR ? ux : uy);
    var rtpa = (a.rxyi * ux * uy + lam * Math.sqrt(Math.abs(1 - ux * ux) * Math.abs(1 - uy * uy))) / (qxa * qya);
    var bQxa = -rtpa / qxa, bQya = -rtpa / qya;
    function bU(u, v, off) {
      return (a.rxyi * v - (lam * u * (1 - u * u) * Math.sqrt(Math.abs(1 - v * v))) / Math.pow(Math.abs(1 - u * u + off), 1.5)) / (qxa * qya);
    }
    var bUx = bU(ux, uy, 0); if (isNaN(bUx)) bUx = bU(ux, uy, 0.01);
    var bUy = bU(uy, ux, 0); if (isNaN(bUy)) bUy = bU(uy, ux, 0.01);
    return bQxa * bQxa * veQxa + bQya * bQya * veQya + bUx * bUx * veUx + bUy * bUy * veUy + bR * bR * ve;
  }

  // R's zapsmall(x) == 0 for a whole vector (digits = 7).
  function zapsZero(x) {
    var mx = 0; x.forEach(function (v) { if (Math.abs(v) > mx) mx = Math.abs(v); });
    if (mx === 0) return x.map(function () { return true; });
    var dig = Math.max(0, 7 - Math.ceil(Math.log10(mx)));
    var f = Math.pow(10, dig);
    return x.map(function (v) { return Math.round(v * f) / f === 0; });
  }

  function num(x) { return typeof x === "number" && isFinite(x); }
  function refuse(reason) { return { refused: true, reason: reason }; }

  function settings(opts) {
    opts = opts || {};
    var o = {
      correctRxx: opts.correctRxx !== false, correctRyy: opts.correctRyy !== false,
      rrX: opts.rrX || "none", rrY: opts.rrY || "none",                     // "none" | "direct" | "indirect"
      rxxRestricted: opts.rxxRestricted !== false, ryyRestricted: opts.ryyRestricted !== false,
      uxObserved: opts.uxObserved !== false, uyObserved: opts.uyObserved !== false,
      rxxType: opts.rxxType || "alpha", ryyType: opts.ryyType || "alpha",
      signRxz: opts.signRxz === -1 ? -1 : 1, signRyz: opts.signRyz === -1 ? -1 : 1,
      wtType: opts.wtType || "sample_size", errorType: opts.errorType || "mean",
      correctBias: opts.correctBias !== false,
      confLevel: opts.confLevel == null ? 0.95 : opts.confLevel, credLevel: opts.credLevel == null ? 0.8 : opts.credLevel,
      confMethod: opts.confMethod || "t", credMethod: opts.credMethod || "t",
      varUnbiased: opts.varUnbiased !== false, hsOverride: !!opts.hsOverride, asR: !!opts.asR
    };
    if (o.hsOverride) { o.wtType = "sample_size"; o.errorType = "mean"; o.correctBias = true; o.confMethod = o.credMethod = "norm"; o.varUnbiased = false; }
    return o;
  }

  function tau2(method, yi, vi) {
    var C = core();
    var f = { DL: C.tau2DL, HE: C.tau2HE, HS: C.tau2HS, SJ: C.tau2SJ, ML: C.tau2ML, REML: C.tau2REML, EB: C.tau2PM, PM: C.tau2PM }[method];
    var t = f(yi, vi);
    return (t && typeof t === "object") ? t.tau2 : t;
  }

  function confInt(mean, se, k, level, method) {
    var q = (method === "t" && k > 1) ? qt(1 - (1 - level) / 2, k - 1) : qnorm(1 - (1 - level) / 2);
    return [mean - q * se, mean + q * se];
  }
  function credInt(mean, sd, k, level, method) {
    var q = method === "t" ? (k > 1 ? qt(1 - (1 - level) / 2, k - 1) : NaN) : qnorm(1 - (1 - level) / 2);
    if (isNaN(sd)) sd = 0;
    return [mean - q * sd, mean + q * sd];
  }

  /* ---------- ma_r_ic ---------- */
  // studies: [{ label, r, n, rxx?, ryy?, ux?, uy?, kx?, ky? }]
  function ma(studies, opts) {
    var o = settings(opts);
    if (!Array.isArray(studies) || studies.length < 1) return refuse("Enter at least one study (label, r, n).");
    if (WT_OWN.indexOf(o.wtType) < 0 && WT_METAFOR.indexOf(o.wtType) < 0) return refuse("Unknown weight type.");
    var k = studies.length, i;
    try { consistency(o.rxxType); consistency(o.ryyType); } catch (e) { return refuse(e.message + "."); }
    if (!(o.confLevel > 0 && o.confLevel < 1) || !(o.credLevel > 0 && o.credLevel < 1)) return refuse("Interval levels must lie between 0 and 1.");
    function col(name) { return studies.map(function (s) { return s[name]; }); }
    function has(name) { return studies.some(function (s) { return s[name] != null; }); }
    function complete(name) { return studies.every(function (s) { return num(s[name]); }); }
    var r = col("r"), n = col("n");
    for (i = 0; i < k; i++) {
      if (!num(r[i]) || Math.abs(r[i]) > 1) return refuse("Study " + studies[i].label + ": r must lie between −1 and 1.");
      if (!num(n[i]) || n[i] < 3) return refuse("Study " + studies[i].label + ": n must be 3 or more.");
    }
    var hasRxx = has("rxx"), hasRyy = has("ryy"), hasUx = has("ux"), hasUy = has("uy");
    var cRxx = o.correctRxx && hasRxx, cRyy = o.correctRyy && hasRyy;
    var crX = o.rrX !== "none" && hasUx, crY = o.rrY !== "none" && hasUy;
    var names = [["rxx", hasRxx], ["ryy", hasRyy], ["ux", hasUx], ["uy", hasUy]];
    for (i = 0; i < names.length; i++) {
      if (names[i][1] && !complete(names[i][0])) {
        return refuse("Some studies have no " + names[i][0] + ". psychmeta fills such gaps with random draws from the other studies (bootstrap imputation, seed 42); this page does not impute. Give " + names[i][0] + " for every study or leave the column out.");
      }
    }
    var rxx = hasRxx ? col("rxx") : r.map(function () { return 1; }), ryy = hasRyy ? col("ryy") : r.map(function () { return 1; });
    var ux = hasUx ? col("ux") : r.map(function () { return 1; }), uy = hasUy ? col("uy") : r.map(function () { return 1; });
    for (i = 0; i < k; i++) {
      if ((cRxx && !(rxx[i] > 0 && rxx[i] <= 1)) || (cRyy && !(ryy[i] > 0 && ryy[i] <= 1))) return refuse("Study " + studies[i].label + ": reliabilities must be above 0 and at most 1.");
      if ((hasRxx && !(rxx[i] > 0)) || (hasRyy && !(ryy[i] > 0))) return refuse("Study " + studies[i].label + ": reliabilities must be above 0.");
      if (!(ux[i] > 0) || !(uy[i] > 0)) return refuse("Study " + studies[i].label + ": u ratios must be above 0.");
    }
    var indX = crX && o.rrX === "indirect", indY = crY && o.rrY === "indirect";
    var type;
    if (crX || crY) {
      if (crX && crY) type = (indX || indY) ? "bvirr" : "bvdrr";
      else if (crX) type = indX ? "uvirr_x" : "uvdrr_x";
      else type = indY ? "uvirr_y" : "uvdrr_y";
    } else type = (cRxx || cRyy) ? "meas" : "none";
    if (type === "none") return refuse("Nothing to correct: give reliabilities (rxx, ryy) or u ratios (ux, uy) and switch the matching correction on.");
    if (type === "bvdrr") {
      var z0 = zapsZero(r);
      if (z0.some(Boolean)) return refuse("The correction for direct range restriction in both variables is not defined for a correlation of zero (psychmeta stops with the same message).");
    }
    var r0 = r.map(function (v) { return v === 0 ? EPS : v; });

    var rxxi = [], rxxa = [], ryyi = [], ryya = [], uxV = [], utV = [], uyV = [], upV = [];
    var NA = NaN, tYforA = o.asR ? o.rxxType : o.ryyType;
    for (i = 0; i < k; i++) {
      if (type === "meas") {
        rxxi.push(cRxx ? rxx[i] : 1); ryyi.push(cRyy ? ryy[i] : 1); rxxa.push(NA); ryya.push(NA);
        uxV.push(NA); utV.push(NA); uyV.push(NA); upV.push(NA);
        continue;
      }
      var xi = 1, xa = 1, yi = 1, ya = 1;
      var needXi = type === "uvirr_x" || type === "uvdrr_y" || type === "uvirr_y";
      var needXa = type === "uvdrr_x" || type === "uvirr_x" || type === "bvirr" || type === "bvdrr";
      var needYi = type === "uvirr_y" || type === "uvdrr_x" || type === "uvirr_x";
      var needYa = type === "uvdrr_y" || type === "uvirr_y" || type === "bvirr" || type === "bvdrr";
      if (cRxx) {
        xi = needXi ? (o.rxxRestricted ? rxx[i] : estRxxi(rxx[i], ux[i], o.uxObserved, indX, o.rxxType)) : NA;
        xa = needXa ? (o.rxxRestricted ? estRxxa(rxx[i], ux[i], o.uxObserved, indX, o.rxxType) : rxx[i]) : NA;
      }
      if (cRyy) {
        yi = needYi ? (o.ryyRestricted ? ryy[i] : estRxxi(ryy[i], uy[i], o.uyObserved, indY, o.ryyType)) : NA;
        ya = needYa ? (o.ryyRestricted ? estRxxa(ryy[i], uy[i], o.uyObserved, indY, tYforA) : ryy[i]) : NA;
      }
      if ((needXi && xi <= 0) || (needXa && xa <= 0) || (needYi && yi <= 0) || (needYa && ya <= 0)) {
        return refuse("Study " + studies[i].label + ": the reliability worked out for the other group is zero or negative (" + [needXi ? xi : null, needXa ? xa : null, needYi ? yi : null, needYa ? ya : null].filter(function (q) { return q != null && q <= 0; }).map(function (q) { return q.toFixed(3); }).join(", ") + "), so its square root, which the correction divides by, does not exist. The u ratio and the reliability of this study do not fit together. psychmeta carries the missing value on and prints pooled numbers that have no meaning.");
      }
      if ((needXi && isNaN(xi)) || (needXa && isNaN(xa)) || (needYi && isNaN(yi)) || (needYa && isNaN(ya))) {
        return refuse("Study " + studies[i].label + ": a reliability needed for the correction cannot be worked out from the values given (the u ratio and the reliability do not fit together). psychmeta would replace it by a random draw from the other studies.");
      }
      var uxv = (type === "uvdrr_x" || type === "bvdrr" || type === "bvirr") ? ux[i] : NA, utv = type === "uvirr_x" ? ux[i] : NA;
      var uyv = (type === "uvdrr_y" || type === "bvdrr" || type === "bvirr") ? uy[i] : NA, upv = type === "uvirr_y" ? uy[i] : NA;
      if (!isNaN(uxv) && !o.uxObserved) uxv = uxFromUt(ux[i], xa, false);
      if (!isNaN(uyv) && !o.uyObserved) uyv = uxFromUt(uy[i], ya, false);
      if (type === "uvirr_x" && o.uxObserved) utv = utFromUx(ux[i], xi, true);
      if (type === "uvirr_y" && o.uyObserved) upv = utFromUx(uy[i], yi, true);
      if ((type === "uvirr_x" && isNaN(utv)) || (type === "uvirr_y" && isNaN(upv))) {
        return refuse("Study " + studies[i].label + ": the true-score u ratio is not defined for this u ratio and reliability, so the indirect correction cannot be made. psychmeta falls back to the direct correction for such a study, with a warning.");
      }
      if ((!isNaN(uxv) || type === "uvdrr_x" || type === "bvdrr" || type === "bvirr") && !(uxv > 0)) return refuse("Study " + studies[i].label + ": the observed-score u ratio of X is not defined for the values given.");
      if ((!isNaN(uyv) || type === "uvdrr_y" || type === "bvdrr" || type === "bvirr") && !(uyv > 0)) return refuse("Study " + studies[i].label + ": the observed-score u ratio of Y is not defined for the values given.");
      rxxi.push(xi); rxxa.push(xa); ryyi.push(yi); ryya.push(ya); uxV.push(uxv); utV.push(utv); uyV.push(uyv); upV.push(upv);
    }

    var rb = o.correctBias ? r0.map(function (v, j) { return biasR(v, n[j]); }) : r0.slice();
    var rtpa = [], rxxaEst = [], ryyaEst = [], A = [], a = [];
    for (i = 0; i < k; i++) {
      var t, xe = 1, ye = 1, av = 1;
      if (type === "meas") { t = rb[i] / Math.sqrt(rxxi[i] * ryyi[i]); xe = rxxi[i]; ye = ryyi[i]; }
      else if (type === "uvdrr_x") {
        t = cUvdrr(rb[i], Math.sqrt(rxxa[i]), Math.sqrt(ryyi[i]), uxV[i]); xe = rxxa[i]; ye = estRyya(ryyi[i], rb[i], uxV[i]);
        av = 1 / ((1 / (uxV[i] * uxV[i]) - 1) * rb[i] * rb[i] + 1);
      } else if (type === "uvdrr_y") {
        t = cUvdrr(rb[i], Math.sqrt(ryya[i]), Math.sqrt(rxxi[i]), uyV[i]); ye = ryya[i]; xe = estRyya(rxxi[i], rb[i], uyV[i]);
        av = 1 / ((1 / (uyV[i] * uyV[i]) - 1) * rb[i] * rb[i] + 1);
      } else if (type === "uvirr_x") {
        t = cUvirr(rb[i], Math.sqrt(rxxi[i]), Math.sqrt(ryyi[i]), utV[i]); xe = rxxa[i]; ye = estRyya(ryyi[i], rb[i] / Math.sqrt(rxxi[i]), utV[i]);
        av = 1 / ((1 / (utV[i] * utV[i]) - 1) * rb[i] * rb[i] + 1);
      } else if (type === "uvirr_y") {
        t = cUvirr(rb[i], Math.sqrt(ryyi[i]), Math.sqrt(rxxi[i]), upV[i]); ye = ryya[i]; xe = estRyya(rxxi[i], rb[i] / Math.sqrt(ryyi[i]), upV[i]);
        av = 1 / ((1 / (upV[i] * upV[i]) - 1) * rb[i] * rb[i] + 1);
      } else if (type === "bvirr") {
        t = cBvirr(rb[i], Math.sqrt(rxxa[i]), Math.sqrt(ryya[i]), uxV[i], uyV[i], o.signRxz, o.signRyz); xe = rxxa[i]; ye = ryya[i];
      } else {
        t = cBvdrr(rb[i], Math.sqrt(rxxa[i]), Math.sqrt(ryya[i]), uxV[i], uyV[i]); xe = rxxa[i]; ye = ryya[i];
      }
      rtpa.push(t); rxxaEst.push(xe); ryyaEst.push(ye); a.push(av);
      var Av = type === "bvirr" ? 1 : rb[i] / t;
      A.push(isNaN(Av) ? 1 : Av);
    }
    if (type === "bvirr") {
      var mR = wmean(rb, n), mQxa = wmean(rxxa.map(Math.sqrt), n), mQya = wmean(ryya.map(Math.sqrt), n), mUx = wmean(uxV, n), mUy = wmean(uyV, n);
      for (i = 0; i < k; i++) {
        // psychmeta calls var_error_r(mean r, n) here with its default correct_bias = TRUE. correct_r_bias() of
        // one mean and k sample sizes returns the value for the first study and NA for all others, so the
        // package leaves A at 1 for every study but the first (asR). Without the slip: the error variance at
        // the (already bias-corrected) mean r, for every study.
        if (o.asR && i > 0) { A[i] = 1; continue; }
        var mRb = o.asR ? biasR(mR, n[i]) : mR, veB = (1 - mRb * mRb) * (1 - mRb * mRb) / (n[i] - 1);
        var vB = varErrBvirr({
          rxyi: rb[i], varE: veB, n: n[i], ux: uxV[i], uy: uyV[i], qx: Math.sqrt(rxx[i]), qy: Math.sqrt(ryy[i]),
          qxRestricted: o.rxxRestricted, qyRestricted: o.ryyRestricted, qxType: o.rxxType, qyType: o.ryyType,
          kx: studies[i].kx, ky: studies[i].ky, sxz: o.signRxz, syz: o.signRyz, meanUx: mUx, meanUy: mUy, meanQxa: mQxa, meanQya: mQya
        }, o.asR);
        var Ab = Math.sqrt(veB / vB);
        A[i] = isNaN(Ab) ? 1 : Ab;
      }
    }

    /* bare-bones (.ma_r_bb) */
    var metafor = WT_METAFOR.indexOf(o.wtType) >= 0, wt, veVec;
    function veAt(rr, j) { return (1 - rr * rr) * (1 - rr * rr) / (n[j] - 1); }
    if (!metafor) {
      if (o.wtType === "sample_size") wt = n.slice();
      else if (o.wtType === "inv_var_mean") wt = n.map(function (v) { return v - 1; });
      else wt = rb.map(function (v, j) { return 1 / veAt(v, j); });
    } else {
      var m0 = wmean(rb, n);
      var v0 = rb.map(function (v, j) { return o.errorType === "mean" ? veAt(m0, j) : veAt(v, j); });
      var t0 = k > 1 ? tau2(o.wtType, rb, v0) : 0;
      wt = v0.map(function (v) { return 1 / (v + t0); });
    }
    var meanR = wmean(rb, wt);
    veVec = rb.map(function (v, j) { return o.errorType === "mean" ? veAt(meanR, j) : veAt(v, j); });
    var varE = wmean(veVec, wt), varR = wvar(rb, wt, o.varUnbiased), varRes = varR - varE;
    var N = n.reduce(function (s, v) { return s + v; }, 0);
    function table(mean, vr, ve, kk) {
      var vres = vr - ve, sdr = Math.sqrt(vr), sde = Math.sqrt(ve), sdres = sdOr0(vres), se, ci;
      if (kk === 1) { vr = NaN; sdr = NaN; vres = NaN; sdres = NaN; se = sde; ci = confInt(mean, sde, 1, o.confLevel, "norm"); }
      else { se = sdr / Math.sqrt(kk); ci = confInt(mean, se, kk, o.confLevel, o.confMethod); }
      var cr = credInt(mean, kk === 1 ? NaN : Math.sqrt(vres), kk, o.credLevel, o.credMethod);
      return { mean: mean, var_obs: vr, var_e: ve, var_true: vres, sd_obs: sdr, se: se, sd_e: sde, sd_true: sdres, ci_lo: ci[0], ci_hi: ci[1], cr_lo: cr[0], cr_hi: cr[1] };
    }
    var bb = table(meanR, varR, varE, k);

    /* true-score table (.ma_r_ic) */
    var veTp = veVec.map(function (v, j) { return v / (A[j] * A[j]) * a[j] * a[j]; }), wtTp;
    if (!metafor) wtTp = wt.map(function (v, j) { return v * A[j] * A[j]; });
    else { var t1 = k > 1 ? tau2(o.wtType, rtpa, veTp) : 0; wtTp = veTp.map(function (v) { return 1 / (v + t1); }); }
    var meanTp = wmean(rtpa, wtTp), varTp = wvar(rtpa, wtTp, o.varUnbiased), veTpA = wmean(veTp, wtTp);
    var ts = table(meanTp, varTp, veTpA, k);
    function scaled(m) {
      var s = Math.sqrt(m), vr = ts.var_obs * m, ve = ts.var_e * m;
      return { mean: ts.mean * s, var_obs: vr, var_e: ve, var_true: vr - ve, sd_obs: Math.sqrt(vr), se: ts.se * s, sd_e: Math.sqrt(ve), sd_true: sdOr0(vr - ve),
        ci_lo: ts.ci_lo * s, ci_hi: ts.ci_hi * s, cr_lo: ts.cr_lo * s, cr_hi: ts.cr_hi * s, mean_rel: m };
    }
    var mRxxa = wmean(rxxaEst, wtTp), mRyya = wmean(ryyaEst, wtTp);
    var vgx = scaled(mRxxa), vgy = scaled(mRyya);
    function perStudy(m, isTs) {
      var s = Math.sqrt(m), f = isTs ? 1 : (o.asR ? s : m);
      return studies.map(function (st, j) {
        var yv = rtpa[j] * (isTs ? 1 : s), vv = veTp[j] * f;
        return { label: st.label, yi: yv, vi: vv, n: n[j], n_adj: adjustN(yv, vv), weight: isTs ? wtTp[j] : wtTp[j] / s, A: isTs ? A[j] : A[j] / s, a: a[j] };
      });
    }
    var beyond = rtpa.filter(function (v) { return Math.abs(v) > 1; }).length;
    return {
      refused: false, k: k, N: N, type: type, typeLabel: TYPE_LABEL[type], settings: o,
      barebones: bb, true_score: ts, vgx: vgx, vgy: vgy, n_beyond_1: beyond,
      pct_var_e_bb: bb.var_obs > 0 ? 100 * bb.var_e / bb.var_obs : null, pct_var_e_ts: ts.var_obs > 0 ? 100 * ts.var_e / ts.var_obs : null,
      studies: studies.map(function (st, j) {
        return { label: st.label, r: r[j], n: n[j], r_bias: rb[j], vi_bb: veVec[j], weight_bb: wt[j], rtpa: rtpa[j], vi: veTp[j], weight: wtTp[j], A: A[j], a: a[j],
          n_adj: adjustN(rtpa[j], veTp[j]), rxxa_est: rxxaEst[j], ryya_est: ryyaEst[j],
          rxxi: rxxi[j], rxxa: rxxa[j], ryyi: ryyi[j], ryya: ryya[j], ux: uxV[j], ut: utV[j], uy: uyV[j], up: upV[j] };
      }),
      escalc: { true_score: perStudy(1, true), vgx: perStudy(mRxxa, false), vgy: perStudy(mRyya, false) }
    };
  }

  /* ---------- correct_r ---------- */
  var CNAMES = ["rxyi", "rxpi", "rtyi", "rtpi", "rxya", "rxpa", "rtya", "rtpa"];
  // v: { r, n?, rxx, ryy, ux, uy, kx, ky } for ONE study. Returns { correlations: {name: {value, lo, hi, n_effective}}, artifacts }.
  function correctR(type, v, opts) {
    var o = settings(opts);
    opts = opts || {};
    var cb = opts.correctBias === true, level = o.confLevel;
    if (TYPES.indexOf(type) < 0) return refuse("Unknown correction.");
    var r = v.r, n = v.n, hasN = num(n);
    if (!num(r) || Math.abs(r) > 1) return refuse("r must lie between −1 and 1.");
    if (hasN && n < 3) return refuse("n must be 3 or more.");
    var rxx = v.rxx == null ? 1 : v.rxx, ryy = v.ryy == null ? 1 : v.ryy, ux = v.ux == null ? 1 : v.ux, uy = v.uy == null ? 1 : v.uy;
    if (!(rxx > 0 && rxx <= 1) || !(ryy > 0 && ryy <= 1)) return refuse("Reliabilities must be above 0 and at most 1.");
    if (!(ux > 0) || !(uy > 0)) return refuse("u ratios must be above 0.");
    if (type === "bvdrr" && Math.abs(r) < 5e-8) return refuse("The correction for direct range restriction in both variables is not defined for a correlation of zero.");
    if (r === 0) r = EPS;
    var rRaw = r;                                           // the reliabilities of Y are worked out before the bias correction
    var swap = type === "uvdrr_y" || type === "uvirr_y";
    // For the "_y" corrections psychmeta calls the X routine with the roles of X and Y exchanged.
    var A1 = swap ? { ux: uy, rxx: ryy, ryy: rxx, uObs: o.uyObserved, rxxRes: o.ryyRestricted, ryyRes: o.rxxRestricted, rxxType: o.ryyType }
      : { ux: ux, rxx: rxx, ryy: ryy, uObs: o.uxObserved, rxxRes: o.rxxRestricted, ryyRes: o.ryyRestricted, rxxType: o.rxxType };
    var ve = null, base;
    if (hasN) {
      var rbb = cb ? biasR(r, n) : r;
      ve = (1 - rbb * rbb) * (1 - rbb * rbb) / (n - 1);
      if (cb) r = rbb;
      var z = Math.atanh(r), se = n > 3 ? 1 / Math.sqrt(n - 3) : 1, q = qnorm(1 - (1 - level) / 2);
      base = [r, Math.tanh(z - q * se), Math.tanh(z + q * se)];
    } else base = [r];
    function map(f) { return base.map(f); }
    function scale(arr, d) { return arr.map(function (x) { return x / d; }); }
    var C = {}, art = {}, aRef = 1, nEffSpecial = null;
    if (type === "meas") {
      C = { rxy: base, rxp: scale(base, Math.sqrt(ryy)), rty: scale(base, Math.sqrt(rxx)), rtp: scale(scale(base, Math.sqrt(ryy)), Math.sqrt(rxx)) };
      art = { rxx: rxx, ryy: ryy };
    } else if (type === "uvdrr_x" || type === "uvdrr_y") {
      var u = A1.ux;
      if (!A1.uObs) u = uxFromUt(u, A1.rxx, A1.rxxRes);
      var xi = A1.rxx, xa = A1.rxx;
      if (A1.rxxRes) xa = estRxxa(A1.rxx, u, true, false, A1.rxxType); else xi = estRxxi(A1.rxx, u, true, false, A1.rxxType);
      var yi = A1.ryy;
      if (!A1.ryyRes) yi = estRyyi(yi, rRaw, u);
      var ya = estRyya(yi, rRaw, u);
      var rxpi = scale(base, Math.sqrt(A1.ryy)), rtpi = scale(rxpi, Math.sqrt(xi));
      // psychmeta: rtyi <- rxyi / sqrt(ryy), which is rxpi again. The value the name stands for is rxyi / sqrt(rxxi).
      var rtyi = o.asR ? scale(base, Math.sqrt(A1.ryy)) : scale(base, Math.sqrt(xi));
      var rxya = map(function (x) { return cUvdrr(x, 1, 1, u); });
      var rxpa = rxpi.map(function (x) { return cUvdrr(x, 1, 1, u); });
      var rtpa = scale(rxpa, Math.sqrt(xa)), rtya = rtpa.map(function (x) { return x * Math.sqrt(ya); });
      C = { rxyi: base, rxpi: rxpi, rtyi: rtyi, rtpi: rtpi, rxya: rxya, rxpa: rxpa, rtya: rtya, rtpa: rtpa };
      art = { rxxi: xi, rxxa: xa, ryyi: A1.ryy, ux: u };
      aRef = 1 / ((1 / (u * u) - 1) * base[0] * base[0] + 1);
    } else if (type === "uvirr_x" || type === "uvirr_y") {
      var u2 = A1.ux, ut = A1.ux;
      if (A1.uObs) ut = utFromUx(u2, A1.rxx, A1.rxxRes); else u2 = uxFromUt(u2, A1.rxx, A1.rxxRes);
      var xi2 = A1.rxx, xa2 = A1.rxx;
      if (A1.rxxRes) xa2 = estRxxa(A1.rxx, u2, true, true, A1.rxxType); else xi2 = estRxxi(A1.rxx, u2, true, true, A1.rxxType);
      var yi2 = A1.ryy;
      if (!A1.ryyRes) yi2 = estRyyi(yi2, rRaw / Math.sqrt(xi2), ut);
      var ya2 = estRyya(yi2, rRaw / Math.sqrt(xi2), ut);
      var rxpi2 = scale(base, Math.sqrt(A1.ryy)), rtyi2 = scale(base, Math.sqrt(xi2)), rtpi2 = scale(rxpi2, Math.sqrt(xi2));
      var rxya2 = map(function (x) { return cUvirr(x, 1, 1, ut); });
      var rtpa2 = rtpi2.map(function (x) { return cUvirr(x, 1, 1, ut); });
      var rxpa2 = rtpa2.map(function (x) { return x * Math.sqrt(xa2); }), rtya2 = rtpa2.map(function (x) { return x * Math.sqrt(ya2); });
      C = { rxyi: base, rxpi: rxpi2, rtyi: rtyi2, rtpi: rtpi2, rxya: rxya2, rxpa: rxpa2, rtya: rtya2, rtpa: rtpa2 };
      art = { rxxi: xi2, rxxa: xa2, ryyi: A1.ryy, ux: u2, ut: ut };
      aRef = 1 / ((1 / (ut * ut) - 1) * base[0] * base[0] + 1);
    } else {
      var bux = ux, buy = uy;
      if (!o.uxObserved) bux = uxFromUt(ux, rxx, o.rxxRestricted);
      if (!o.uyObserved) buy = uxFromUt(uy, ryy, o.ryyRestricted);
      var bxi = rxx, bxa = rxx, byi = ryy, bya = ryy;
      // estimate_rxxa / estimate_rxxi are called here with their default indirect_rr = TRUE.
      if (o.rxxRestricted) bxa = estRxxa(rxx, bux, true, true, "alpha"); else bxi = estRxxi(rxx, bux, true, true, "alpha");
      if (o.ryyRestricted) bya = estRxxa(ryy, buy, true, true, "alpha"); else byi = estRxxi(ryy, buy, true, true, "alpha");
      var bxpi = scale(base, Math.sqrt(byi)), btyi = scale(base, Math.sqrt(bxi)), btpi = scale(bxpi, Math.sqrt(bxi));
      var bxya = type === "bvirr" ? map(function (x) { return cBvirr(x, 1, 1, bux, buy, o.signRxz, o.signRyz); }) : map(function (x) { return cBvdrr(x, 1, 1, bux, buy); });
      var bxpa = scale(bxya, Math.sqrt(bya)), btya = scale(bxya, Math.sqrt(bxa)), btpa = scale(bxpa, Math.sqrt(bxa));
      C = { rxyi: base, rxpi: bxpi, rtyi: btyi, rtpi: btpi, rxya: bxya, rxpa: bxpa, rtya: btya, rtpa: btpa };
      art = { rxxi: bxi, rxxa: bxa, ryyi: byi, ryya: bya, ux: bux, uy: buy };
      if (type === "bvirr" && hasN) {
        var mk = function (qx, qy) {
          return varErrBvirr({ rxyi: base[0], varE: ve, n: n, ux: bux, uy: buy, qx: qx, qy: qy, qxRestricted: true, qyRestricted: true,
            qxType: o.rxxType, qyType: o.ryyType, kx: v.kx, ky: v.ky, sxz: o.signRxz, syz: o.signRyz }, o.asR);
        };
        nEffSpecial = { rxya: mk(1, 1), rxpa: mk(1, Math.sqrt(byi)), rtya: mk(Math.sqrt(bxi), 1), rtpa: mk(Math.sqrt(bxi), Math.sqrt(byi)) };
      }
    }
    var out = {}, keys = Object.keys(C);
    keys.forEach(function (key) {
      var c = C[key], e = { value: c[0] };
      if (hasN) {
        e.lo = c[1]; e.hi = c[2]; e.n = n;
        if (key === "rxyi" || key === "rxy") e.n_effective = n;
        else if (nEffSpecial && nEffSpecial[key] != null) e.n_effective = adjustN(c[0], nEffSpecial[key]);
        else {
          var applicant = key.charAt(key.length - 1) === "a" && type !== "bvdrr" && type !== "bvirr";
          var ratio = c[0] / base[0];
          e.n_effective = adjustN(c[0], ve * ratio * ratio * (applicant ? aRef * aRef : 1));
        }
      }
      out[key] = e;
    });
    // The names after a "_y" correction. psychmeta relabels them only when n is not given: with n the
    // relabelling loop assigns every element to itself, so the X-routine's names stay (asR).
    if (swap && !(o.asR && hasN)) {
      var sw = { rxyi: out.rxyi, rxpi: out.rtyi, rtyi: out.rxpi, rtpi: out.rtpi, rxya: out.rxya, rxpa: out.rtya, rtya: out.rxpa, rtpa: out.rtpa };
      out = sw;
    }
    var beyond = Object.keys(out).some(function (key) { return Math.abs(out[key].value) > 1; });
    return { refused: false, type: type, correlations: out, artifacts: art, beyond_1: beyond };
  }


  /* ---------- data box ---------- */
  var COLS = { label: "label", study: "label", author: "label", id: "label", sample_id: "label", name: "label",
    r: "r", rxy: "r", rxyi: "r", cor: "r", n: "n", rxx: "rxx", rxxi: "rxx", rxxa: "rxx", ryy: "ryy", ryyi: "ryy", ryya: "ryy",
    ux: "ux", ut: "ux", uy: "uy", up: "uy", kx: "kx", k_items_x: "kx", ky: "ky", k_items_y: "ky" };
  var DEFAULT_ORDER = ["label", "r", "n", "rxx", "ryy", "ux", "uy"];
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  // Returns { studies, columns, rejected: [{line, text, reason}], error }.
  function parse(text) {
    var raw = String(text == null ? "" : text).split(/\r?\n/), lines = [];
    raw.forEach(function (l, i) { var t = l.trim(); if (t && t.charAt(0) !== "#") lines.push({ no: i + 1, text: t }); });
    if (!lines.length) return { studies: [], columns: [], rejected: [], error: "Enter a heading line (label, r, n, rxx, ryy, ux, uy) and one line per study." };
    var first = lines[0].text, sep = first.indexOf("\t") >= 0 ? "\t" : first.indexOf(";") >= 0 ? ";" : ",";
    var head = first.split(sep).map(function (h) { return h.trim().toLowerCase(); }), keys, body = lines;
    var isHead = head.length > 1 && !NUM.test(head[1]);
    if (isHead) {
      keys = []; var seen = {};
      for (var j = 0; j < head.length; j++) {
        var key = COLS[head[j]];
        if (!key) return { studies: [], columns: [], rejected: [], error: 'Column ' + (j + 1) + ' of the heading line ("' + head[j] + '") is not a column this panel knows. Use: label, r, n, rxx, ryy, ux, uy, kx, ky.' };
        if (seen[key]) return { studies: [], columns: [], rejected: [], error: 'The heading line names the column "' + head[j] + '" twice.' };
        seen[key] = true; keys.push(key);
      }
      if (!seen.r || !seen.n) return { studies: [], columns: [], rejected: [], error: "The heading line must name the columns r and n." };
      body = lines.slice(1);
    } else {
      if (head.length < 3 || head.length > DEFAULT_ORDER.length) return { studies: [], columns: [], rejected: [], error: "Without a heading line the columns are read as label, r, n, rxx, ryy, ux, uy: give 3 to 7 entries per line, or add a heading line." };
      keys = DEFAULT_ORDER.slice(0, head.length);
    }
    var studies = [], rejected = [], labels = {};
    body.forEach(function (ln, q) {
      var l = ln.text, bad = function (reason) { rejected.push({ line: ln.no, text: l, reason: reason }); };
      if (sep !== "," && /\d,\d/.test(l)) return bad("a comma between digits; write decimal points");
      var t = l.split(sep).map(function (x) { return x.trim(); });
      if (t.length !== keys.length) return bad(t.length + (t.length === 1 ? " entry" : " entries") + ", expected " + keys.length + (sep === "," && t.length > keys.length ? " (if commas are decimal marks, write decimal points)" : ""));
      var st = { label: "Study " + (q + 1) }, ok = true;
      keys.forEach(function (k2, j) {
        if (!ok) return;
        if (k2 === "label") { st.label = t[j] || st.label; return; }
        if (t[j] === "" || /^(na|nan|null|\.)$/i.test(t[j])) { st[k2] = null; return; }
        if (!NUM.test(t[j])) { ok = false; return bad('"' + t[j] + '" is not a plain number'); }
        st[k2] = Number(t[j]);
      });
      if (!ok) return;
      if ((st.kx != null && !(st.kx >= 2)) || (st.ky != null && !(st.ky >= 2))) return bad("an item count (kx, ky) must be 2 or more");
      if (!num(st.r) || Math.abs(st.r) > 1) return bad("r must lie between −1 and 1");
      if (!num(st.n) || st.n < 3) return bad("n must be 3 or more");
      if (labels[st.label]) return bad("label already used on line " + labels[st.label]);
      labels[st.label] = ln.no;
      studies.push(st);
    });
    return { studies: studies, columns: keys, rejected: rejected, error: null };
  }

  /* ---------- R code that repeats the analysis ---------- */
  function rStr(x) { return '"' + String(x).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ") + '"'; }
  function rBool(b) { return b ? "TRUE" : "FALSE"; }
  function rCode(studies, res) {
    var o = res.settings, L = ["library(psychmeta)   # version 2.7.0 was used for the check"], cols = ["rxx", "ryy", "ux", "uy", "kx", "ky"];
    var have = cols.filter(function (c) { return studies.some(function (s) { return s[c] != null; }); });
    var rn = { rxx: "rxx", ryy: "ryy", ux: "ux", uy: "uy", kx: "k_items_x", ky: "k_items_y" };
    L.push("dat <- data.frame(");
    L.push("  label = c(" + studies.map(function (s) { return rStr(s.label); }).join(", ") + "),");
    L.push("  rxyi = c(" + studies.map(function (s) { return String(s.r); }).join(", ") + "),");
    L.push("  n = c(" + studies.map(function (s) { return String(s.n); }).join(", ") + ")" + (have.length ? "," : ""));
    have.forEach(function (c, j) { L.push("  " + rn[c] + " = c(" + studies.map(function (s) { return s[c] == null ? "NA" : String(s[c]); }).join(", ") + ")" + (j < have.length - 1 ? "," : "")); });
    L.push(")");
    var a = ["rxyi = dat$rxyi", "n = dat$n"];
    have.forEach(function (c) { a.push(rn[c] + " = dat$" + rn[c]); });
    a.push("correct_rxx = " + rBool(o.correctRxx), "correct_ryy = " + rBool(o.correctRyy));
    a.push("correct_rr_x = " + rBool(o.rrX !== "none"), "correct_rr_y = " + rBool(o.rrY !== "none"));
    a.push("indirect_rr_x = " + rBool(o.rrX === "indirect"), "indirect_rr_y = " + rBool(o.rrY === "indirect"));
    a.push("rxx_restricted = " + rBool(o.rxxRestricted), "ryy_restricted = " + rBool(o.ryyRestricted));
    a.push("ux_observed = " + rBool(o.uxObserved), "uy_observed = " + rBool(o.uyObserved));
    a.push("rxx_type = " + rStr(o.rxxType), "ryy_type = " + rStr(o.ryyType));
    if (res.type === "bvirr") a.push("sign_rxz = " + o.signRxz, "sign_ryz = " + o.signRyz);
    a.push("wt_type = " + rStr(o.wtType), "correct_bias = " + rBool(o.correctBias));
    var ctl = o.hsOverride ? "hs_override = TRUE, conf_level = " + o.confLevel + ", cred_level = " + o.credLevel
      : "error_type = " + rStr(o.errorType) + ", conf_level = " + o.confLevel + ", cred_level = " + o.credLevel + ", conf_method = " + rStr(o.confMethod) + ", cred_method = " + rStr(o.credMethod) + ", var_unbiased = " + rBool(o.varUnbiased);
    a.push("control = control_psychmeta(" + ctl + ")");
    L.push("res <- ma_r_ic(" + a.join(",\n               ") + ")");
    L.push("tab <- res$meta_tables[[1]]");
    L.push("tab$barebones                                        # observed correlations");
    L.push("tab$individual_correction$true_score                 # corrected: both variables free of measurement error");
    L.push("tab$individual_correction$validity_generalization_x  # X as it is measured, Y free of measurement error");
    L.push("tab$individual_correction$validity_generalization_y  # Y as it is measured, X free of measurement error");
    L.push("res$escalc[[1]]$individual_correction$true_score     # study by study");
    L.push("");
    L.push("# the eight correlations of every study, with limits and effective sample sizes");
    var c = ["correction = " + rStr(res.type), "rxyi = dat$rxyi", "n = dat$n"];
    ["ux", "uy", "rxx", "ryy"].forEach(function (k2) { if (have.indexOf(k2) >= 0) c.push(k2 + " = dat$" + k2); });
    if (res.type !== "meas") {
      c.push("ux_observed = " + rBool(o.uxObserved), "uy_observed = " + rBool(o.uyObserved), "rxx_restricted = " + rBool(o.rxxRestricted), "ryy_restricted = " + rBool(o.ryyRestricted));
      c.push("rxx_type = " + rStr(o.rxxType), "ryy_type = " + rStr(o.ryyType));
    }
    if (res.type === "bvirr") {
      c.push("sign_rxz = " + o.signRxz, "sign_ryz = " + o.signRyz);
      if (have.indexOf("kx") >= 0) c.push("k_items_x = dat$k_items_x");
      if (have.indexOf("ky") >= 0) c.push("k_items_y = dat$k_items_y");
    }
    c.push("conf_level = " + o.confLevel, "correct_bias = " + rBool(o.correctBias));
    L.push("correct_r(" + c.join(", ") + ")");
    return L.join("\n");
  }

  /* ---------- CSV ---------- */
  function csv(res, singles) {
    var q = function (x) { var t = String(x); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; }, v = function (x) { return (x == null || x !== x) ? "" : x; }, L = [];
    var o = res.settings;
    L.push("section,item,value");
    [["correction", res.typeLabel], ["k", res.k], ["N", res.N], ["weights", o.wtType], ["sampling error variance from", o.errorType === "mean" ? "mean r" : "each study's r"],
      ["small-sample bias correction of r", o.correctBias ? "yes" : "no"], ["confidence level", o.confLevel], ["credibility level", o.credLevel],
      ["confidence interval", o.confMethod], ["credibility interval", o.credMethod], ["unbiased variance", o.varUnbiased ? "yes" : "no"],
      ["numbers", o.asR ? "as psychmeta 2.7.0 prints them" : "corrected formulas (see README-artifact.md)"]].forEach(function (r) { L.push(["settings", q(r[0]), q(r[1])].join(",")); });
    L.push("");
    L.push("analysis,mean,sd_observed,sd_error,sd_true,se,ci_lower,ci_upper,cr_lower,cr_upper,var_observed,var_error,var_true");
    [["bare-bones (observed r)", res.barebones], ["true-score correlation", res.true_score], ["X as measured (validity generalisation X)", res.vgx], ["Y as measured (validity generalisation Y)", res.vgy]].forEach(function (r) {
      var t = r[1];
      L.push([q(r[0]), v(t.mean), v(t.sd_obs), v(t.sd_e), v(t.sd_true), v(t.se), v(t.ci_lo), v(t.ci_hi), v(t.cr_lo), v(t.cr_hi), v(t.var_obs), v(t.var_e), v(t.var_true)].join(","));
    });
    L.push("");
    L.push("study,r,n,r_bias_corrected,corrected_r,sampling_variance,weight,compound_attenuation_A,refinement_a,effective_n,rxxa_estimate,ryya_estimate");
    res.studies.forEach(function (s) {
      L.push([q(s.label), v(s.r), v(s.n), v(s.r_bias), v(s.rtpa), v(s.vi), v(s.weight), v(s.A), v(s.a), v(s.n_adj), v(s.rxxa_est), v(s.ryya_est)].join(","));
    });
    if (singles && singles.length) {
      L.push("");
      L.push("study,correlation,value,ci_lower,ci_upper,effective_n");
      singles.forEach(function (sg) {
        if (!sg.result || sg.result.refused) return;
        Object.keys(sg.result.correlations).forEach(function (nm) {
          var e = sg.result.correlations[nm];
          L.push([q(sg.label), nm, v(e.value), v(e.lo), v(e.hi), v(e.n_effective)].join(","));
        });
      });
    }
    return L.join("\n") + "\n";
  }

  /*EXAMPLES*/
  // written by validate/artifact-reference-build.mjs from the data sets of psychmeta 2.7.0
  var EXAMPLES = {"meas":{"r":[0.13,0.32,0.63,0.06,0.27,0.09,0.32,0.23,0.26,0.48,0.4,0.35],"n":[626,564,546,577,477,465,435,374,330,317,418,338],"rxx":[0.81,0.75,0.83,0.83,0.76,0.91,0.76,0.85,0.84,0.79,0.7,0.82],"ryy":[0.79,0.81,0.76,0.82,0.78,0.83,0.69,0.8,0.63,0.86,0.78,0.82]},"uvdrr":{"r":[0.04,0.19,0.11,0.3,0.13,0.05,0.08,0.02,0.18,0.11,0.09,0.28],"n":[78,220,176,178,386,236,457,323,120,300,110,357],"rxx":[0.36,0.64,0.7,0.56,0.64,0.65,0.61,0.59,0.27,0.69,0.61,0.72],"ryy":[0.71,0.73,0.74,0.82,0.82,0.83,0.79,0.78,0.78,0.84,0.71,0.76],"ux":[0.44,0.64,0.65,0.63,0.67,0.65,0.71,0.69,0.44,0.75,0.57,0.77]},"uvirr":{"r":[0.23,0.17,0.17,0.2,0.12,0.42,0.02,0.21,0.05,0.07,0.09,0.27,0.19,0.18,-0.05,0.12,0.02,0.13,0.14,0.23],"n":[64,222,115,44,214,66,202,92,204,271,221,186,504,281,91,70,485,159,103,465],"rxx":[0.41,0.79,0.26,0.83,0.56,0.86,0.61,0.76,0.69,0.66,0.66,0.79,0.64,0.63,0.73,0.82,0.79,0.71,0.7,0.72],"ryy":[0.8,0.47,0.47,0.32,0.64,0.82,0.69,0.63,0.6,0.52,0.66,0.64,0.31,0.46,0.4,0.32,0.76,0.68,0.67,0.72],"ux":[0.69,0.64,0.79,0.76,0.78,0.77,0.74,0.75,0.78,0.75,0.75,0.66,0.75,0.75,0.8,0.76,0.71,0.8,0.75,0.71]},"bvdrr":{"r":[0.1,0.12,0.21,0.19,0.03,0.23,0.17,0.16],"n":[356,492,416,251,370,292,377,413],"rxx":[0.86,0.58,0.9,0.76,0.38,0.29,0.37,0.19],"ryy":[0.68,0.93,0.64,0.61,0.45,0.92,0.91,0.94],"ux":[0.77,0.75,0.72,0.62,0.74,0.53,0.68,0.65],"uy":[0.58,0.72,0.67,0.61,0.57,0.83,0.66,0.75]},"bvirr":{"r":[0.06,0.33,0.2,0.26,0.38,0.26,-0.06,0.4,0.34,-0.06,0.06,-0.07],"n":[269,286,259,207,329,261,130,371,84,208,211,227],"rxx":[0.69,0.76,0.78,0.83,0.77,0.74,0.67,0.83,0.75,0.82,0.84,0.75],"ryy":[0.85,0.72,0.76,0.86,0.79,0.7,0.77,0.77,0.83,0.8,0.82,0.75],"ux":[0.96,0.96,0.98,0.98,0.88,0.96,0.99,0.99,0.93,0.91,0.9,0.97],"uy":[0.91,0.92,0.95,0.96,0.98,0.95,0.81,0.93,0.82,0.9,0.96,0.94]},"gonzalez":{"label":["Abod (2001)","Allworth & Hesketh (1999)","Avis (2001)","Avis et al. (2002)","Bergman et al. (2008)","Blickle et al. (2011)","Cellar et al. (1996)","Chan & Schmitt(2002)","Cote & Miners (2006)","Dahling et al. (2008)","Day & Silverman (1989)","Fallon (2004)","Fay & Frese (2001)","Ferris et al. (2001)","Frese et al. (2007)","Frese et al. (2007)","Frese et al. (2007)","Fritzsche et al. (1999)","Goffin et al. (2011)","Gough (1976)","Grim (2010)","Gutkowski (1997)","Hattrup et al. (1998)","Hattrup et al. (2005)","Hunthausen (2000)","Johnson (2001)","Joseph (2011)","Motowidlo & Van Scotter (1994)","Mount et al. (2008)","O'Connell et al. (2007)","Oh et al. (2006 2014)","Pulakos et al. (2002)","Roland (2010)","Schmidt (2006)","Shoss et al. (2012)","Shoss & Witt (2010)","Slaughter (2005)","Slaughter (2005)","Slaughter (2005)","Slaughter (2005)","Stokes et al. (2010)","Tews et al. (2010)","Van Scotter & Motowidlo (1996)"],"r":[0.24,0.24,0.24,0.12,0.16,-0.04,0.17,0.04,0.36,0.47,-0.01,0.09,0.33,-0.02,0.36,0.14,-0.02,0.13,0.42,-0.05,0.05,0.19,0.15,0.33,0.1,0.12,0.12,0.15,0.02,0.07,0.03,0.14,0.08,-0.01,0.19,0.29,0.21,0.3,0.02,0.12,0.31,0.31,-0.05],"n":[467,187,203,370,148,202,325,160,175,81,43,512,152,106,117,215,73,90,68,45,101,295,103,121,212,1777,577,421,133,1140,217,327,1315,457,92,262,148,79,147,65,132,139,508],"rxx":[0.85,0.9,0.82,0.72,0.72,0.9,0.82,0.79,0.74,0.9,0.84,0.9,0.74,0.9,0.69,0.96,0.67,0.9,0.94,0.83,0.95,0.85,0.49,0.78,0.9,0.83,0.83,0.94,0.86,0.79,0.73,0.94,0.94,0.9,0.9,0.9,0.85,0.85,0.85,0.85,0.9,0.9,0.94],"ryy":[0.94,0.94,0.96,0.97,0.9,0.86,0.89,0.77,0.92,0.9,0.79,0.87,0.89,0.87,0.88,0.86,0.78,0.89,1,0.77,0.98,0.84,0.89,0.83,0.96,0.98,0.91,0.95,0.8,0.87,0.72,0.97,0.89,0.89,0.86,0.9,0.96,0.96,0.96,0.96,0.91,0.79,0.9],"ux":[0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63,0.63]}};
  /*/EXAMPLES*/

  var api = {
    ma: ma, correctR: correctR, parse: parse, rCode: rCode, csv: csv, EXAMPLES: EXAMPLES, TYPES: TYPES, TYPE_LABEL: TYPE_LABEL, SINGLE: SINGLE, MULTI: MULTI, WT_OWN: WT_OWN, WT_METAFOR: WT_METAFOR, CNAMES: CNAMES,
    _qnorm: qnorm, _qt: qt, _estRxxa: estRxxa, _estRxxi: estRxxi, _uxFromUt: uxFromUt, _utFromUx: utFromUx, _estRyya: estRyya, _estRyyi: estRyyi,
    _cUvdrr: cUvdrr, _cUvirr: cUvirr, _cBvdrr: cBvdrr, _cBvirr: cBvirr, _lambdaBvirr: lambdaBvirr, _varErrBvirr: varErrBvirr, _varAlpha: varAlpha, _zapsZero: zapsZero
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmArtifact = api;
})(typeof window !== "undefined" ? window : globalThis);
