/* mh-peto/person-time.js — pooling of events with person-time at risk, as meta::metainc (meta 8.3-0).
 *
 * Input per study: events and person-time in group 1 (experimental / exposed) and group 2 (control).
 * Summary measures and common-effect methods (metainc's own):
 *   IRR  incidence rate ratio      MH (default), Cochran, Inverse
 *   IRD  incidence rate difference MH (default), Inverse
 *   IRSD square-root transformed incidence rate difference, Inverse only
 * Mantel-Haenszel (Greenland & Robins 1985), with x, y events and n, m person-time, N = n + m, t = x + y:
 *   IRR: log(sum(x m / N) / sum(y n / N)), variance sum(n m t / N^2) / (sum(x m / N) sum(y n / N))
 *   IRD: sum(n m / N * (x / n - y / m)) / sum(n m / N), variance sum((x m^2 + y n^2) / N^2) / sum(n m / N)^2
 * Cochran (IRR): mean of the study log rate ratios weighted by y n / m, variance 1 / sum(x) + 1 / sum(y).
 * Per-study estimates (for the inverse variance method, Q, tau^2 and the random-effects model), with meta's
 * defaults incr = 0.5, method.incr = "only0" (0.5 added to both event counts of a study with a zero count):
 *   IRR: log(((x + i) / n) / ((y + i) / m)), SE sqrt(1 / (x + i) + 1 / (y + i))
 *   IRD: x / n - y / m (no increment), SE sqrt((x + i) / n^2 + (y + i) / m^2)
 *   IRSD: sqrt(x / n) - sqrt(y / m), SE sqrt(1 / (4 n) + 1 / (4 m))
 * metainc keeps a study with no events in either group; for IRR its "estimate" is then log(m / n), which comes
 * from the increment alone. Option dropDoubleZero leaves such studies out (the same as subsetting in R).
 * Heterogeneity: Q around the inverse variance estimate, I^2 = max(0, (Q - df) / Q), H = max(1, sqrt(Q / df));
 * tau^2 from shared/ma-core.js (metafor's estimators); random-effects estimate with weights 1 / (se^2 + tau^2),
 * classic z or Hartung-Knapp t interval, prediction interval mu +/- t_{k-1} sqrt(SE_classic^2 + tau^2).
 * Mantel-Haenszel test of IRR = 1 as metafor::rma.mh(measure = "IRR") reports it (with and without the 0.5
 * continuity correction).
 * Browser: window.AlmMhPersonTime; Node: module.exports. Needs AlmMaCore and AlmMhRandom (distribution functions).
 */
(function (global) {
  'use strict';
  var SM = ['IRR', 'IRD', 'IRSD'];
  var METHODS_FOR = { IRR: ['MH', 'Cochran', 'Inverse'], IRD: ['MH', 'Inverse'], IRSD: ['Inverse'] };
  var TAUS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'HS', 'EB'];
  var SM_LABEL = { IRR: 'Incidence rate ratio', IRD: 'Incidence rate difference', IRSD: 'Square-root transformed incidence rate difference' };
  var METHOD_LABEL = { MH: 'Mantel-Haenszel', Cochran: 'Cochran', Inverse: 'Inverse variance' };
  var Z975 = 1.959963984540054, INCR = 0.5;
  var EXAMPLE = '# study, events 1, person-time 1, events 2, person-time 2\n' +
    '# Lung cancer deaths in smokers (group 1) and non-smokers (group 2); person-years (data set lungcancer in R package meta)\n' +
    'British Doctors, 129, 77669, 16, 191331\nMen in 9 States, 233, 144242, 85, 523758\nU.S. Veterans, 519, 248735, 180, 1063265\n' +
    'California Occupational, 138, 168794, 3, 53206\nCalifornia Legion, 98, 76754, 11, 42246\nCanadian Veterans, 317, 123766, 57, 259234\nMen in 25 States, 399, 381896, 48, 438104\n';

  function core() {
    var c = global.AlmMaCore || (typeof require === 'function' ? require('../shared/ma-core.js') : null);
    if (!c) throw new Error('shared/ma-core.js (AlmMaCore) is not loaded');
    return c;
  }
  function dist() {
    var d = global.AlmMhRandom || (typeof require === 'function' ? require('./random-effects.js') : null);
    if (!d) throw new Error('mh-peto/random-effects.js (AlmMhRandom) is not loaded');
    return d;
  }

  // ---- input ----
  // One study per line: label, events 1, person-time 1, events 2, person-time 2 (comma, semicolon or tab).
  function parse(text) {
    var rows = [], errors = [], seenData = false;
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (raw, idx) {
      var line = raw.trim();
      if (!line || line.charAt(0) === '#') return;
      var parts = line.split(line.indexOf('\t') >= 0 ? '\t' : (line.indexOf(';') >= 0 && line.indexOf(',') < 0 ? ';' : ',')).map(function (s) { return s.trim(); });
      if (parts.length !== 5) { errors.push({ line: idx + 1, text: raw, message: 'needs 5 values (label, events 1, person-time 1, events 2, person-time 2), found ' + parts.length }); return; }
      var strict = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
      var bad = [1, 2, 3, 4].filter(function (j) { return !strict.test(parts[j]); });
      if (bad.length === 4 && !seenData && rows.length === 0 && errors.length === 0) { seenData = true; return; } // header line
      seenData = true;
      if (bad.length) { errors.push({ line: idx + 1, text: raw, message: 'value ' + (bad[0] + 1) + ' ("' + parts[bad[0]] + '") is not a plain number' }); return; }
      var e1 = Number(parts[1]), t1 = Number(parts[2]), e2 = Number(parts[3]), t2 = Number(parts[4]);
      if (!Number.isSafeInteger(e1) || !Number.isSafeInteger(e2) || e1 < 0 || e2 < 0) { errors.push({ line: idx + 1, text: raw, message: 'events must be whole numbers, 0 or more' }); return; }
      if (!(t1 > 0) || !(t2 > 0) || !isFinite(t1) || !isFinite(t2)) { errors.push({ line: idx + 1, text: raw, message: 'person-time must be greater than 0' }); return; }
      rows.push({ label: parts[0] || 'Study ' + (rows.length + 1), e1: e1, t1: t1, e2: e2, t2: t2 });
    });
    return { rows: rows, errors: errors };
  }
  function cleanRows(rows) {
    if (!Array.isArray(rows)) throw new TypeError('rows must be an array of {e1, t1, e2, t2}');
    return rows.map(function (r, i) {
      if (!Number.isSafeInteger(r.e1) || !Number.isSafeInteger(r.e2) || r.e1 < 0 || r.e2 < 0 || !(r.t1 > 0) || !(r.t2 > 0) || !isFinite(r.t1) || !isFinite(r.t2))
        throw new RangeError('Study ' + (i + 1) + ' is not valid (whole-number events of 0 or more, person-time greater than 0).');
      return { label: r.label != null ? String(r.label) : 'Study ' + (i + 1), e1: r.e1, t1: r.t1, e2: r.e2, t2: r.t2 };
    });
  }

  function studyEffects(rows, sm, opts) {
    opts = opts || {};
    if (SM.indexOf(sm) < 0) throw new RangeError('sm must be IRR, IRD or IRSD');
    return cleanRows(rows).map(function (r) {
      var dz = r.e1 === 0 && r.e2 === 0, inc = (r.e1 === 0 || r.e2 === 0) ? INCR : 0;
      var o = { label: r.label, e1: r.e1, t1: r.t1, e2: r.e2, t2: r.t2, doubleZero: dz, incr: inc, included: !(dz && opts.dropDoubleZero), te: NaN, se: NaN };
      if (!o.included) { o.incr = 0; return o; }
      if (sm === 'IRR') {
        o.te = Math.log(((r.e1 + inc) / r.t1) / ((r.e2 + inc) / r.t2));
        o.se = Math.sqrt(1 / (r.e1 + inc) + 1 / (r.e2 + inc));
      } else if (sm === 'IRD') {
        o.te = r.e1 / r.t1 - r.e2 / r.t2;
        o.se = Math.sqrt((r.e1 + inc) / (r.t1 * r.t1) + (r.e2 + inc) / (r.t2 * r.t2));
      } else {
        o.te = Math.sqrt(r.e1 / r.t1) - Math.sqrt(r.e2 / r.t2);
        o.se = Math.sqrt(0.25 / r.t1 + 0.25 / r.t2);
      }
      return o;
    });
  }

  // Mantel-Haenszel test of IRR = 1 (metafor::rma.mh, measure = "IRR").
  function mhTest(used) {
    var num = 0, den = 0, tot = 0;
    used.forEach(function (x) { var T = x.t1 + x.t2, xt = x.e1 + x.e2; num += x.e1 - xt * (x.t1 / T); den += xt * (x.t1 / T) * (x.t2 / T); tot += xt; });
    if (tot === 0) return { statistic: NaN, p: NaN, statisticCorrected: NaN, pCorrected: NaN };
    var D = dist(), s0 = num * num / den, s1 = Math.pow(Math.abs(num) - 0.5, 2) / den;
    return { statistic: s0, p: D._pchisqUpper(s0, 1), statisticCorrected: s1, pCorrected: D._pchisqUpper(s1, 1) };
  }

  // opts: { sm, method ('MH' | 'Cochran' | 'Inverse'), tau (estimator), ci ('classic' | 'HK'), dropDoubleZero }
  function fit(rows, opts) {
    opts = opts || {};
    var sm = opts.sm || 'IRR', method = opts.method || (sm === 'IRSD' ? 'Inverse' : 'MH'), tauM = opts.tau || 'REML', ciM = opts.ci || 'classic';
    if (SM.indexOf(sm) < 0) throw new RangeError('sm must be IRR, IRD or IRSD');
    if (METHODS_FOR[sm].indexOf(method) < 0) throw new RangeError(METHOD_LABEL[method] ? 'The ' + METHOD_LABEL[method] + ' method is not available for ' + sm + ' (meta::metainc offers ' + METHODS_FOR[sm].join(', ') + ').' : 'Unknown method: ' + method);
    if (TAUS.indexOf(tauM) < 0) throw new RangeError('Unknown tau^2 estimator: ' + tauM);
    if (ciM !== 'classic' && ciM !== 'HK') throw new RangeError('ci must be classic or HK');
    var D = dist(), eff = studyEffects(rows, sm, opts), used = eff.filter(function (x) { return x.included; }), k = used.length, notes = [], i;
    if (k === 0) throw new RangeError('No study is left to pool.');
    var yi = used.map(function (x) { return x.te; }), vi = used.map(function (x) { return x.se * x.se; });
    var wf = vi.map(function (v) { return 1 / v; }), sw = 0, sw2 = 0, swy = 0;
    for (i = 0; i < k; i++) { sw += wf[i]; sw2 += wf[i] * wf[i]; swy += wf[i] * yi[i]; }
    var ivTe = swy / sw, ivSe = Math.sqrt(1 / sw);

    // ---- common effect ----
    var cTe, cSe, cw;
    if (method === 'Inverse') { cTe = ivTe; cSe = ivSe; cw = wf.slice(); }
    else if (method === 'MH' && sm === 'IRR') {
      var R = 0, S = 0, Dm = 0; cw = [];
      used.forEach(function (x) { var N = x.t1 + x.t2; R += x.e1 * x.t2 / N; S += x.e2 * x.t1 / N; Dm += x.t1 * x.t2 * (x.e1 + x.e2) / (N * N); cw.push(x.e2 * x.t1 / N); });
      if (!(R > 0) || !(S > 0)) throw new RangeError('The Mantel-Haenszel rate ratio cannot be estimated: there are no events at all in group ' + (R > 0 ? '2' : '1') + '.');
      cTe = Math.log(R / S); cSe = Math.sqrt(Dm / (R * S));
    } else if (method === 'MH') {
      var L = 0, S2 = 0, swt = 0; cw = [];
      used.forEach(function (x) { var N = x.t1 + x.t2, w = x.t1 * x.t2 / N; L += (x.e1 * x.t2 * x.t2 + x.e2 * x.t1 * x.t1) / (N * N); S2 += w; swt += w * x.te; cw.push(w); });
      cTe = swt / S2; cSe = Math.sqrt(L / (S2 * S2));
      if (!(cSe > 0)) throw new RangeError('The Mantel-Haenszel rate difference has no standard error: there are no events in any study.');
    } else {
      var se1 = 0, se2 = 0, swc = 0, swcy = 0; cw = [];
      used.forEach(function (x) { var w = x.e2 * x.t1 / x.t2; se1 += x.e1; se2 += x.e2; swc += w; swcy += w * x.te; cw.push(w); });
      if (!(se1 > 0) || !(se2 > 0)) throw new RangeError('The Cochran estimate cannot be calculated: there are no events at all in group ' + (se1 > 0 ? '2' : '1') + '.');
      cTe = swcy / swc; cSe = Math.sqrt(1 / se1 + 1 / se2);
    }
    var cz = cTe / cSe, cp = 2 * D._pnormUpper(Math.abs(cz));
    var cwSum = cw.reduce(function (a, b) { return a + b; }, 0);

    // ---- heterogeneity (inverse variance Q, as metagen) ----
    var df = k - 1, Q = 0;
    for (i = 0; i < k; i++) Q += wf[i] * (yi[i] - ivTe) * (yi[i] - ivTe);
    if (k === 1) Q = 0; // one study: the weighted mean is the study, up to rounding
    var tau2;
    if (typeof opts.tau2 === 'number') tau2 = opts.tau2;
    else if (k < 2) tau2 = NaN;
    else if (tauM === 'DL') tau2 = Q <= df ? 0 : (function (dlScale) { return (wf).length < 2 || !(dlScale > 0) ? 0 : (Q - df) / dlScale; })(/* dl-scale:0750af8bb7 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(wf, sw));
    else {
      var C = core(), f = { REML: C.tau2REML, PM: C.tau2PM, ML: C.tau2ML, HE: C.tau2HE, SJ: C.tau2SJ, HS: C.tau2HS, EB: C.tau2PM }[tauM];
      tau2 = f(yi, vi);
    }
    var H = k >= 2 ? Math.max(1, Math.sqrt(Q / df)) : NaN, I2 = k >= 2 ? (H * H - 1) / (H * H) : NaN;

    // ---- random effects ----
    var t2 = isFinite(tau2) ? tau2 : 0, w = vi.map(function (v) { return 1 / (v + t2); }), swr = 0, swry = 0;
    for (i = 0; i < k; i++) { swr += w[i]; swry += w[i] * yi[i]; }
    var mu = swry / swr, seClassic = Math.sqrt(1 / swr), hk = ciM === 'HK' && k >= 2, se, crit, stat, p, dfCi;
    if (ciM === 'HK' && k < 2) notes.push('Hartung-Knapp needs two or more studies.');
    if (hk) {
      var qhk = 0; for (i = 0; i < k; i++) qhk += w[i] * (yi[i] - mu) * (yi[i] - mu);
      se = Math.sqrt(qhk / df / swr); dfCi = df; crit = D._qt975(df); stat = mu / se; p = 2 * D._ptUpper(Math.abs(stat), df);
    } else { se = seClassic; dfCi = Infinity; crit = Z975; stat = mu / se; p = 2 * D._pnormUpper(Math.abs(stat)); }
    var piLo = NaN, piHi = NaN;
    if (k >= 2) { var tp = D._qt975(df), sp = Math.sqrt(seClassic * seClassic + t2); piLo = mu - tp * sp; piHi = mu + tp * sp; }

    var nDz = eff.filter(function (x) { return x.doubleZero; }).length;
    if (nDz && !opts.dropDoubleZero && sm === 'IRR') notes.push(nDz + ' stud' + (nDz === 1 ? 'y has' : 'ies have') + ' no events in either group. meta::metainc keeps ' + (nDz === 1 ? 'it' : 'them') +
      ': after 0.5 is added to both counts the study rate ratio is person-time 2 / person-time 1, which says nothing about the rates. It has no weight in the Mantel-Haenszel estimate but it does enter Q, τ² and the random-effects estimate. Tick "leave out studies with no events" to see the results without ' + (nDz === 1 ? 'it' : 'them') + '.');
    if (nDz && !opts.dropDoubleZero && sm !== 'IRR') notes.push(nDz + ' stud' + (nDz === 1 ? 'y has' : 'ies have') + ' no events in either group; kept, as in meta::metainc (estimate 0' + (sm === 'IRD' ? ', standard error from the 0.5 increment' : '') + ').');
    var nInc = used.filter(function (x) { return x.incr > 0; }).length;
    if (nInc && sm !== 'IRSD') notes.push('0.5 was added to both event counts of ' + nInc + ' stud' + (nInc === 1 ? 'y' : 'ies') + ' with a zero count (' + (sm === 'IRR' ? 'study estimate and standard error' : 'standard error only') + '; the Mantel-Haenszel and Cochran sums use the raw counts).');
    if (k === 1) notes.push('One study: there is nothing to pool. meta::metainc prints the study estimate only; the lines below repeat it.');

    var back = sm === 'IRR' ? Math.exp : function (x) { return x; };
    var ci = function (te, s, c) { return { te: te, se: s, lower: te - c * s, upper: te + c * s }; };
    var cci = ci(cTe, cSe, Z975), rci = ci(mu, se, crit);
    var ui = 0;
    var studies = eff.map(function (x) {
      if (!x.included) return Object.assign({}, x, { lower: NaN, upper: NaN, wCommon: NaN, wRandom: NaN, wCommonPct: NaN, wRandomPct: NaN });
      var j = ui++;
      return Object.assign({}, x, { lower: x.te - Z975 * x.se, upper: x.te + Z975 * x.se, wCommon: cw[j], wRandom: w[j], wCommonPct: 100 * cw[j] / cwSum, wRandomPct: 100 * w[j] / swr });
    });
    return {
      sm: sm, method: method, tauMethod: tauM, ci: hk ? 'HK' : 'classic', dropDoubleZero: !!opts.dropDoubleZero,
      k: k, kAll: eff.length, kMH: method === 'MH' ? cw.filter(function (x) { return x > 0; }).length : NaN, studies: studies,
      common: { te: cTe, se: cSe, lower: cci.lower, upper: cci.upper, stat: cz, p: cp },
      inverse: { te: ivTe, se: ivSe },
      mhTest: sm === 'IRR' ? mhTest(used) : null,
      Q: Q, dfQ: df, pQ: k >= 2 ? D._pchisqUpper(Q, df) : NaN, I2: I2, H: H, tau2: tau2, tau: Math.sqrt(tau2),
      random: { te: mu, se: se, seClassic: seClassic, lower: rci.lower, upper: rci.upper, stat: stat, p: p, df: dfCi },
      predict: { lower: piLo, upper: piHi, se: k >= 2 ? Math.sqrt(seClassic * seClassic + t2) : NaN, df: df },
      back: back, notes: notes,
    };
  }

  function rString(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"'; }
  function rCall(rows, opts) {
    opts = opts || {};
    var rr = cleanRows(rows), sm = opts.sm || 'IRR', method = opts.method || (sm === 'IRSD' ? 'Inverse' : 'MH'), tau = opts.tau || 'REML', ci = opts.ci || 'classic';
    var col = function (f) { return 'c(' + rr.map(f).join(', ') + ')'; };
    return 'library(meta)  # meta 8.3-0\n' +
      'dat <- data.frame(study = ' + col(function (r) { return rString(r.label); }) + ',\n' +
      '  e1 = ' + col(function (r) { return r.e1; }) + ', t1 = ' + col(function (r) { return r.t1; }) + ',\n' +
      '  e2 = ' + col(function (r) { return r.e2; }) + ', t2 = ' + col(function (r) { return r.t2; }) + ')\n' +
      (opts.dropDoubleZero ? 'dat <- subset(dat, !(e1 == 0 & e2 == 0))  # leave out studies with no events in either group\n' : '') +
      'm <- metainc(e1, t1, e2, t2, studlab = study, data = dat, sm = "' + sm + '", method = "' + method + '",\n' +
      '  method.tau = "' + tau + '", method.random.ci = "' + ci + '", prediction = TRUE' +
      (sm === 'IRD' && opts.scale && opts.scale !== 1 ? ', irscale = ' + opts.scale : '') +
      (tau === 'DL' ? '' : ',\n  control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)') + ')\n' +
      'summary(m)\n' +
      (sm === 'IRR' || sm === 'IRD' ? '# Mantel-Haenszel estimate' + (sm === 'IRR' ? ' and test' : '') + ' again with metafor:\n' +
        '# metafor::rma.mh(x1i = e1, t1i = t1, x2i = e2, t2i = t2, data = dat, measure = "' + sm + '")\n' : '');
  }

  function g(v) { return typeof v === 'number' ? (isFinite(v) ? String(v) : (isNaN(v) ? 'NA' : (v > 0 ? 'Inf' : '-Inf'))) : String(v); }
  function q(s) { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function csv(r) {
    var out = [['row', 'label', 'events1', 'time1', 'events2', 'time2', 'TE', 'seTE', 'lower', 'upper', 'statistic', 'pval', 'weight.common.pct', 'weight.random.pct', 'increment', 'note']];
    r.studies.forEach(function (s) {
      out.push(['study', q(s.label), s.e1, s.t1, s.e2, s.t2, g(s.te), g(s.se), g(s.lower), g(s.upper), '', '', g(s.wCommonPct), g(s.wRandomPct), s.incr, s.included ? '' : 'left out (no events in either group)']);
    });
    out.push(['common (' + r.method + ')', '', '', '', '', '', g(r.common.te), g(r.common.se), g(r.common.lower), g(r.common.upper), g(r.common.stat), g(r.common.p), '', '', '', r.sm]);
    out.push(['random (' + r.tauMethod + '; ' + r.ci + ')', '', '', '', '', '', g(r.random.te), g(r.random.se), g(r.random.lower), g(r.random.upper), g(r.random.stat), g(r.random.p), '', '', '', 'df ' + g(r.random.df)]);
    out.push(['prediction interval', '', '', '', '', '', '', g(r.predict.se), g(r.predict.lower), g(r.predict.upper), '', '', '', '', '', 't df ' + r.predict.df]);
    out.push(['heterogeneity', '', '', '', '', '', '', '', '', '', g(r.Q), g(r.pQ), '', '', '', 'Q df ' + r.dfQ + '; tau2 ' + g(r.tau2) + '; I2 ' + g(r.I2) + '; H ' + g(r.H)]);
    if (r.mhTest) out.push(['Mantel-Haenszel test', '', '', '', '', '', '', '', '', '', g(r.mhTest.statistic), g(r.mhTest.p), '', '', '', 'with 0.5 correction: ' + g(r.mhTest.statisticCorrected) + ' p ' + g(r.mhTest.pCorrected)]);
    return out.map(function (x) { return x.join(','); }).join('\n') + '\n';
  }

  var api = { SM: SM, METHODS_FOR: METHODS_FOR, TAUS: TAUS, SM_LABEL: SM_LABEL, METHOD_LABEL: METHOD_LABEL, EXAMPLE: EXAMPLE,
    parse: parse, studyEffects: studyEffects, mhTest: mhTest, fit: fit, rCall: rCall, csv: csv };

  // ---- page panel (browser only) ----
  function fmt(x, d) { return typeof x === 'number' && isFinite(x) ? Number(x).toPrecision(d || 4) : (typeof x === 'number' && isNaN(x) ? 'NA' : String(x)); }
  function fmtP(p) { return !isFinite(p) ? 'NA' : (p < 1e-4 ? p.toExponential(2) : p.toFixed(4)); }
  function install(doc) {
    var $ = function (id) { return doc.getElementById(id); };
    var panel = $('mh-pt'); if (!panel || panel.__mhptInstalled) return; panel.__mhptInstalled = true;
    var last = null;
    function methodsFor() {
      var sm = $('mhpt-sm').value, sel = $('mhpt-method'), keep = sel.value;
      sel.innerHTML = '';
      METHODS_FOR[sm].forEach(function (m) { var o = doc.createElement('option'); o.value = m; o.textContent = METHOD_LABEL[m] + (m === METHODS_FOR[sm][0] ? ' (meta default)' : ''); sel.appendChild(o); });
      sel.value = METHODS_FOR[sm].indexOf(keep) >= 0 ? keep : METHODS_FOR[sm][0];
    }
    function clear(msg) {
      last = null;
      ['mhpt-body', 'mhpt-studies-body', 'mhpt-errors', 'mhpt-notes'].forEach(function (id) { $(id).innerHTML = ''; });
      $('mhpt-out').hidden = true; $('mhpt-rcall').textContent = ''; $('mhpt-csv').disabled = true;
      $('mhpt-status').textContent = msg || 'Not calculated for the current input.';
    }
    function row(body, cells, head) {
      var tr = doc.createElement('tr');
      cells.forEach(function (c, i) { var el = doc.createElement(i === 0 && head ? 'th' : 'td'); if (i === 0 && head) { el.scope = 'row'; el.style.textTransform = 'none'; } el.textContent = c; tr.appendChild(el); });
      $(body).appendChild(tr);
    }
    function run() {
      clear();
      var parsed = parse($('mhpt-data').value);
      if (parsed.errors.length) {
        parsed.errors.forEach(function (e) { var li = doc.createElement('li'); li.textContent = 'Line ' + e.line + ': ' + e.message + ' — ' + e.text; $('mhpt-errors').appendChild(li); });
        $('mhpt-status').textContent = 'Not calculated: ' + parsed.errors.length + ' line' + (parsed.errors.length === 1 ? '' : 's') + ' cannot be used (listed below). Nothing is pooled until every line is readable.';
        return;
      }
      if (!parsed.rows.length) { $('mhpt-status').textContent = 'Not calculated: enter one study per line (label, events 1, person-time 1, events 2, person-time 2).'; return; }
      var opts = { sm: $('mhpt-sm').value, method: $('mhpt-method').value, tau: $('mhpt-tau').value, ci: $('mhpt-ci').value, dropDoubleZero: $('mhpt-drop00').checked }, r;
      try { r = fit(parsed.rows, opts); } catch (e) { $('mhpt-status').textContent = 'Not calculated: ' + e.message; return; }
      var scale = Number($('mhpt-scale').value) || 1, ratio = r.sm === 'IRR';
      opts.scale = scale;
      var sc = function (x) { return ratio ? Math.exp(x) : (r.sm === 'IRD' ? x * scale : x); };
      var unit = ratio ? '' : (r.sm === 'IRD' ? (scale === 1 ? ' per unit of person-time' : ' per ' + scale + ' units of person-time') : ' (square-root scale)');
      var ciTxt = function (o) { return fmt(sc(o.lower)) + ' to ' + fmt(sc(o.upper)); };
      row('mhpt-body', ['Common effect (' + METHOD_LABEL[r.method] + ')', fmt(sc(r.common.te)), ciTxt(r.common), 'z ' + fmt(r.common.stat) + ', p ' + fmtP(r.common.p) + (ratio ? '; log scale ' + fmt(r.common.te) + ', SE ' + fmt(r.common.se) : '; SE ' + fmt(sc(r.common.se)))], true);
      row('mhpt-body', ['Random effects (τ² ' + r.tauMethod + ', ' + (r.ci === 'HK' ? 'Hartung-Knapp t(' + r.random.df + ')' : 'z') + ')', fmt(sc(r.random.te)), ciTxt(r.random),
        (r.ci === 'HK' ? 't ' : 'z ') + fmt(r.random.stat) + ', p ' + fmtP(r.random.p) + (ratio ? '; log scale ' + fmt(r.random.te) + ', SE ' + fmt(r.random.se) : '')], true);
      row('mhpt-body', ['95% prediction interval', '', isFinite(r.predict.lower) ? ciTxt(r.predict) : 'NA', r.k >= 2 ? 't(' + r.predict.df + ')' : 'needs two or more studies'], true);
      row('mhpt-body', ['Heterogeneity', 'Q ' + fmt(r.Q) + ' (df ' + r.dfQ + ')', 'p ' + fmtP(r.pQ), 'τ² ' + fmt(r.tau2) + ', τ ' + fmt(r.tau) + ', I² ' + (isFinite(r.I2) ? (100 * r.I2).toFixed(1) + '%' : 'NA') + ', H ' + fmt(r.H) + (ratio ? ' (log scale)' : (r.sm === 'IRD' && scale !== 1 ? ' (τ² and τ per 1 unit of person-time, as meta prints them)' : ''))], true);
      if (r.mhTest) row('mhpt-body', ['Mantel-Haenszel test of equal rates', 'χ² ' + fmt(r.mhTest.statistic) + ' (df 1)', 'p ' + fmtP(r.mhTest.p), 'with 0.5 continuity correction: χ² ' + fmt(r.mhTest.statisticCorrected) + ', p ' + fmtP(r.mhTest.pCorrected)], true);
      r.studies.forEach(function (s) {
        row('mhpt-studies-body', s.included ? [s.label, s.e1 + ' / ' + s.t1, s.e2 + ' / ' + s.t2, fmt(sc(s.te)), fmt(sc(s.lower)) + ' to ' + fmt(sc(s.upper)), s.wCommonPct.toFixed(1), s.wRandomPct.toFixed(1), s.incr && r.sm !== 'IRSD' ? '0.5 added' : '']
          : [s.label, s.e1 + ' / ' + s.t1, s.e2 + ' / ' + s.t2, '', '', '', '', 'left out: no events in either group'], true);
      });
      $('mhpt-studies-cap').textContent = 'Per study: ' + SM_LABEL[r.sm] + unit + '; weights in percent';
      r.notes.forEach(function (n) { var li = doc.createElement('li'); li.textContent = n; $('mhpt-notes').appendChild(li); });
      $('mhpt-rcall').textContent = rCall(parsed.rows, opts);
      $('mhpt-out').hidden = false; $('mhpt-csv').disabled = false;
      $('mhpt-status').textContent = 'Pooled ' + r.k + ' of ' + r.kAll + ' studies: ' + SM_LABEL[r.sm] + unit + ', ' + METHOD_LABEL[r.method] + ' common effect; random effects with τ² ' + r.tauMethod + '.';
      last = r;
    }
    methodsFor();
    $('mhpt-run').addEventListener('click', run);
    $('mhpt-example').addEventListener('click', function () { $('mhpt-data').value = EXAMPLE; clear('Example loaded. Press "Pool rates" to calculate.'); });
    $('mhpt-csv').addEventListener('click', function () {
      if (!last) return;
      var blob = new Blob([csv(last)], { type: 'text/csv' }), a = doc.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'mh-person-time.csv'; doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    $('mhpt-sm').addEventListener('change', function () { methodsFor(); $('mhpt-scale').disabled = $('mhpt-sm').value !== 'IRD'; clear(); });
    ['mhpt-method', 'mhpt-tau', 'mhpt-ci', 'mhpt-drop00', 'mhpt-scale'].forEach(function (id) { $(id).addEventListener('change', function () { clear(); }); });
    $('mhpt-data').addEventListener('input', function () { clear(); });
    $('mhpt-scale').disabled = $('mhpt-sm').value !== 'IRD';
    api.last = function () { return last; };
  }
  api.install = install;
  api.last = function () { return null; };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmMhPersonTime = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { install(document); });
    else install(document);
  }
})(typeof window !== 'undefined' ? window : globalThis);
