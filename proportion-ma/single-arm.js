/* proportion-ma/single-arm.js — pooling of single incidence rates and single means, as meta::metarate and
 * meta::metamean (meta 8.3-0, inverse variance method).
 *
 * Rates (events, person-time), meta::metarate(method = "Inverse"):
 *   IR    raw rate                    TE = (e + i) / t,                         SE = sqrt(TE / t)
 *   IRLN  log rate (meta default)     TE = log((e + i) / t),                    SE = sqrt(1 / (e + i))
 *   IRS   square-root rate            TE = sqrt(e / t),                         SE = sqrt(1 / (4 t))
 *   IRFT  Freeman-Tukey double root   TE = (sqrt(e / t) + sqrt((e + 1) / t)) / 2, SE = sqrt(1 / (4 t))
 *   i = 0.5 for a study with no events (IR and IRLN only; method.incr = "only0").
 *   Study intervals: normal approximation on the analysis scale (method.ci = "NAsm"), or exact Poisson
 *   (lower = qgamma(0.025, e) / t, upper = qgamma(0.975, e + 1) / t).
 *   Back-transformation: IR x (negative values shown as 0), IRLN exp(x), IRS x^2 (0 for x < 0: meta squares a
 *   negative limit, which puts the lower limit above the estimate; this page shows 0, as meta does for PAS and IRFT), IRFT
 *   (1 / t - 8 x^2 + 16 t x^4) / (16 x^2 t) with t the harmonic mean of person-time for pooled values
 *   (0 below the transformed value of zero events), as meta prints.
 * Means (n, mean, sd), meta::metamean:
 *   MRAW  raw mean      TE = mean,      SE = sd / sqrt(n); study interval z or t with n - 1 df (z when n = 1, as meta)
 *   MLN   log mean      TE = log(mean), SE = sd / (mean sqrt(n)); study interval z
 * Pooling: common effect by inverse variance; Q, I^2, H; tau^2 from shared/ma-core.js; random effects with
 * classic z or Hartung-Knapp t interval; prediction interval mu +/- t_{k-1} sqrt(SE_classic^2 + tau^2).
 * Browser: window.AlmSingleArm; Node: module.exports. Needs AlmMaCore (shared/ma-core.js) and AlmTail
 * (shared/upper-tail.js).
 */
(function (global) {
  'use strict';
  var SM = { rate: ['IRLN', 'IR', 'IRS', 'IRFT'], mean: ['MRAW', 'MLN'] };
  var SM_LABEL = { IRLN: 'Log rate (IRLN, meta default)', IR: 'Raw rate (IR)', IRS: 'Square-root rate (IRS)', IRFT: 'Freeman-Tukey double square root (IRFT)',
    MRAW: 'Raw mean (MRAW, meta default)', MLN: 'Log mean (MLN)' };
  var TAUS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'HS', 'EB'];
  var Z975 = 1.959963984540054, INCR = 0.5;

  function core() {
    var c = global.AlmMaCore || (typeof require === 'function' ? require('../shared/ma-core.js') : null);
    if (!c) throw new Error('shared/ma-core.js (AlmMaCore) is not loaded');
    return c;
  }
  function tail() {
    var t = global.AlmTail || (typeof require === 'function' ? require('../shared/upper-tail.js') : null);
    if (!t) throw new Error('shared/upper-tail.js (AlmTail) is not loaded');
    return t;
  }
  // Root of a decreasing function f(x) - target on [lo, hi], by bisection to the last representable step.
  function bisectDecreasing(f, target, lo, hi) {
    for (var i = 0; i < 2000; i++) { var m = 0.5 * (lo + hi); if (m <= lo || m >= hi) break; if (f(m) > target) lo = m; else hi = m; }
    return Math.abs(f(lo) - target) < Math.abs(f(hi) - target) ? lo : hi;
  }
  var qtCache = {};
  function qt975(df) {
    if (qtCache[df]) return qtCache[df];
    var T = tail(), hi = Z975; while (T.ptUpper(hi, df) > 0.025) hi *= 2;
    return (qtCache[df] = bisectDecreasing(function (x) { return T.ptUpper(x, df); }, 0.025, Z975, hi));
  }
  // Quantile of the gamma distribution (rate 1) with upper-tail probability up.
  function qgammaUpper(up, shape) {
    var T = tail(), hi = Math.max(1, shape); while (T.pgammaUpper(hi, shape) > up) hi *= 2;
    return bisectDecreasing(function (x) { return T.pgammaUpper(x, shape); }, up, 0, hi);
  }

  // ---- input ----
  // type 'rate': label, events, person-time.  type 'mean': label, n, mean, sd.  Comma, semicolon or tab.
  function parse(text, type) {
    if (type !== 'rate' && type !== 'mean') throw new RangeError('type must be rate or mean');
    var need = type === 'rate' ? 3 : 4, what = type === 'rate' ? 'label, events, person-time' : 'label, n, mean, SD';
    var rows = [], errors = [], first = true;
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (raw, idx) {
      var line = raw.trim();
      if (!line || line.charAt(0) === '#') return;
      var parts = line.split(line.indexOf('\t') >= 0 ? '\t' : (line.indexOf(';') >= 0 && line.indexOf(',') < 0 ? ';' : ',')).map(function (s) { return s.trim(); });
      var wasFirst = first; first = false;
      if (parts.length !== need) { errors.push({ line: idx + 1, text: raw, message: 'needs ' + need + ' values (' + what + '), found ' + parts.length }); return; }
      var strict = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, bad = [];
      for (var j = 1; j < need; j++) if (!strict.test(parts[j])) bad.push(j);
      var headings = type === 'rate' ? [/^(study|label)$/i, /^events$/i, /^(time|person-time)$/i]
        : [/^(study|label)$/i, /^n$/i, /^mean$/i, /^sd$/i];
      if (wasFirst && (parts.every(function (p, j) { return headings[j].test(p); }) ||
          (bad.length === need - 1 && !parts.slice(1).some(function (p) { return /^(na|nan)$/i.test(p); })))) return;
      if (bad.length) { errors.push({ line: idx + 1, text: raw, message: 'value ' + (bad[0] + 1) + ' ("' + parts[bad[0]] + '") is not a plain number' }); return; }
      var v = parts.slice(1).map(Number), label = parts[0] || 'Study ' + (rows.length + 1);
      if (type === 'rate') {
        if (!Number.isSafeInteger(v[0]) || v[0] < 0) { errors.push({ line: idx + 1, text: raw, message: 'events must be a whole number, 0 or more' }); return; }
        if (!(v[1] > 0) || !isFinite(v[1])) { errors.push({ line: idx + 1, text: raw, message: 'person-time must be greater than 0' }); return; }
        rows.push({ label: label, events: v[0], time: v[1] });
      } else {
        if (!Number.isSafeInteger(v[0]) || v[0] < 1) { errors.push({ line: idx + 1, text: raw, message: 'n must be a whole number, 1 or more' }); return; }
        if (!isFinite(v[1])) { errors.push({ line: idx + 1, text: raw, message: 'the mean is not a finite number' }); return; }
        if (!(v[2] > 0) || !isFinite(v[2])) { errors.push({ line: idx + 1, text: raw, message: 'the SD must be greater than 0' }); return; }
        rows.push({ label: label, n: v[0], mean: v[1], sd: v[2] });
      }
    });
    return { rows: rows, errors: errors };
  }

  function typeOf(sm) { if (SM.rate.indexOf(sm) >= 0) return 'rate'; if (SM.mean.indexOf(sm) >= 0) return 'mean'; throw new RangeError('Unknown summary measure: ' + sm); }

  function studyEffects(rows, sm, opts) {
    opts = opts || {};
    var type = typeOf(sm);
    if (!Array.isArray(rows)) throw new TypeError('rows must be an array');
    return rows.map(function (r, i) {
      var label = r.label != null ? String(r.label) : 'Study ' + (i + 1), o;
      if (type === 'rate') {
        if (!Number.isSafeInteger(r.events) || r.events < 0 || !(r.time > 0) || !isFinite(r.time)) throw new RangeError('Study ' + (i + 1) + ' is not valid (whole-number events of 0 or more, person-time greater than 0).');
        var e = r.events, t = r.time, inc = (sm === 'IR' || sm === 'IRLN') && e === 0 ? INCR : 0;
        o = { label: label, events: e, time: t, incr: inc };
        if (sm === 'IR') { o.te = (e + inc) / t; o.se = Math.sqrt(o.te / t); }
        else if (sm === 'IRLN') { o.te = Math.log((e + inc) / t); o.se = Math.sqrt(1 / (e + inc)); }
        else if (sm === 'IRS') { o.te = Math.sqrt(e / t); o.se = Math.sqrt(1 / (4 * t)); }
        else { o.te = 0.5 * (Math.sqrt(e / t) + Math.sqrt((e + 1) / t)); o.se = Math.sqrt(1 / (4 * t)); }
        if (opts.studyCi === 'Poisson') {
          var lo = e === 0 ? 0 : qgammaUpper(0.975, e) / t, hi = qgammaUpper(0.025, e + 1) / t;
          var f = sm === 'IR' ? function (x) { return x; } : sm === 'IRLN' ? Math.log : sm === 'IRS' ? Math.sqrt
            : function (x) { var ev = t * x; return 0.5 * (Math.sqrt(ev / t) + Math.sqrt((ev + 1) / t)); };
          o.lower = f(lo); o.upper = f(hi);
        } else { o.lower = o.te - Z975 * o.se; o.upper = o.te + Z975 * o.se; }
      } else {
        if (!Number.isSafeInteger(r.n) || r.n < 1 || !isFinite(r.mean) || !(r.sd > 0) || !isFinite(r.sd)) throw new RangeError('Study ' + (i + 1) + ' is not valid (whole-number n of 1 or more, finite mean, SD greater than 0).');
        o = { label: label, n: r.n, mean: r.mean, sd: r.sd, incr: 0 };
        if (sm === 'MRAW') { o.te = r.mean; o.se = Math.sqrt(r.sd * r.sd / r.n); }
        else {
          if (!(r.mean > 0)) throw new RangeError('Study ' + (i + 1) + ' has a mean of ' + r.mean + '; the log mean (MLN) needs every mean to be greater than 0. Use the raw mean (MRAW).');
          o.te = Math.log(r.mean); o.se = Math.sqrt(r.sd * r.sd / (r.n * r.mean * r.mean));
        }
        var useT = sm === 'MRAW' && opts.studyCi !== 'z';
        // n = 1: a t interval has no degrees of freedom; meta::metamean then gives the normal interval
        o.zForT = useT && r.n < 2;
        var c = useT && r.n >= 2 ? qt975(r.n - 1) : Z975; o.lower = o.te - c * o.se; o.upper = o.te + c * o.se;
      }
      return o;
    });
  }

  // Back-transformation to the natural scale, as meta:::backtransf. time: harmonic mean person-time (IRFT).
  function backtransform(x, sm, time) {
    if (typeof x !== 'number' || isNaN(x)) return NaN;
    if (sm === 'IRLN' || sm === 'MLN') return Math.exp(x);
    // sqrt(rate) cannot be negative: a limit below 0 on this scale is a rate of 0 (squaring it gives a positive
    // limit above the estimate; meta 8.3-0 does that for IRS, but returns 0 for PAS, IRFT and IR)
    if (sm === 'IRS') return x < 0 ? 0 : x * x;
    if (sm === 'IR') return x < 0 ? 0 : x;
    if (sm === 'IRFT') {
      if (x < 0.5 * Math.sqrt(1 / time)) return 0;
      var r = (1 / time - 8 * x * x + 16 * time * Math.pow(x, 4)) / (16 * x * x * time);
      return r < 0 ? 0 : r;
    }
    return x;
  }

  // opts: { sm, tau, ci: 'classic' | 'HK', studyCi: rates 'NAsm' | 'Poisson'; means 't' | 'z' }
  function fit(rows, opts) {
    opts = opts || {};
    var sm = opts.sm, type = typeOf(sm), tauM = opts.tau || 'REML', ciM = opts.ci || 'classic';
    if (TAUS.indexOf(tauM) < 0) throw new RangeError('Unknown tau^2 estimator: ' + tauM);
    if (ciM !== 'classic' && ciM !== 'HK') throw new RangeError('ci must be classic or HK');
    var studyCi = type === 'rate' ? (opts.studyCi === 'Poisson' ? 'Poisson' : 'NAsm') : (sm === 'MRAW' && opts.studyCi !== 'z' ? 't' : 'z');
    var T = tail(), st = studyEffects(rows, sm, { studyCi: studyCi }), k = st.length, notes = [], i;
    if (k === 0) throw new RangeError('No study to pool.');
    var yi = st.map(function (x) { return x.te; }), vi = st.map(function (x) { return x.se * x.se; });
    var wf = vi.map(function (v) { return 1 / v; }), sw = 0, sw2 = 0, swy = 0;
    for (i = 0; i < k; i++) { sw += wf[i]; sw2 += wf[i] * wf[i]; swy += wf[i] * yi[i]; }
    var cTe = swy / sw, cSe = Math.sqrt(1 / sw), df = k - 1, Q = 0;
    for (i = 0; i < k; i++) Q += wf[i] * (yi[i] - cTe) * (yi[i] - cTe);
    if (k === 1) Q = 0; // one study: the weighted mean is the study, up to rounding
    var tau2;
    if (k < 2) tau2 = NaN;
    else if (tauM === 'DL') tau2 = Q <= df ? 0 : (function (dlScale) { return (wf).length < 2 || !(dlScale > 0) ? 0 : (Q - df) / dlScale; })(/* dl-scale:69b1a4334a */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(wf, sw));
    else { var C = core(); tau2 = { REML: C.tau2REML, PM: C.tau2PM, ML: C.tau2ML, HE: C.tau2HE, SJ: C.tau2SJ, HS: C.tau2HS, EB: C.tau2PM }[tauM](yi, vi); }
    var H = k >= 2 ? Math.max(1, Math.sqrt(Q / df)) : NaN, I2 = k >= 2 ? (H * H - 1) / (H * H) : NaN;
    var t2 = isFinite(tau2) ? tau2 : 0, w = vi.map(function (v) { return 1 / (v + t2); }), swr = 0, swry = 0;
    for (i = 0; i < k; i++) { swr += w[i]; swry += w[i] * yi[i]; }
    var mu = swry / swr, seClassic = Math.sqrt(1 / swr), hk = ciM === 'HK' && k >= 2, se, crit, dfCi;
    if (ciM === 'HK' && k < 2) notes.push('Hartung-Knapp needs two or more studies.');
    if (hk) { var qhk = 0; for (i = 0; i < k; i++) qhk += w[i] * (yi[i] - mu) * (yi[i] - mu); se = Math.sqrt(qhk / df / swr); dfCi = df; crit = qt975(df); }
    else { se = seClassic; dfCi = Infinity; crit = Z975; }
    var piLo = NaN, piHi = NaN;
    if (k >= 2) { var tp = qt975(df), sp = Math.sqrt(seClassic * seClassic + t2); piLo = mu - tp * sp; piHi = mu + tp * sp; }
    var hm = NaN;
    if (type === 'rate') { var inv = 0; st.forEach(function (x) { inv += 1 / x.time; }); hm = k / inv; }
    var bt = function (x) { return backtransform(x, sm, hm); };
    var nInc = st.filter(function (x) { return x.incr > 0; }).length;
    if (nInc) notes.push('0.5 was added to the events of ' + nInc + ' stud' + (nInc === 1 ? 'y' : 'ies') + ' with no events (meta: incr = 0.5, method.incr = "only0").');
    if (sm === 'IRFT') notes.push('Pooled Freeman-Tukey values are back-transformed with the harmonic mean of person-time (' + Number(hm).toPrecision(6) + '), as meta does; the result depends on that choice. The log rate (IRLN) has no such dependence.');
    if (sm === 'IR' && (cTe - Z975 * cSe < 0 || mu - crit * se < 0 || piLo < 0)) notes.push('A lower limit below 0 is shown as 0, as meta prints it.');
    if (sm === 'IRS' && (st.some(function (x) { return x.lower < 0; }) || cTe - Z975 * cSe < 0 || mu - crit * se < 0 || piLo < 0))
      notes.push('A limit below 0 on the square-root scale is shown as 0: a rate cannot be negative. meta squares the negative limit instead, which gives a lower limit above 0 (and can put it above the estimate).');
    var nZ = st.filter(function (x) { return x.zForT; }).length;
    if (nZ) notes.push(nZ + ' stud' + (nZ === 1 ? 'y has' : 'ies have') + ' n = 1: a t interval has no degrees of freedom there, so ' + (nZ === 1 ? 'its' : 'their') + ' interval is the normal one, as meta::metamean gives.');
    if (k === 1) notes.push('One study: there is nothing to pool; the pooled lines repeat the study.');
    st.forEach(function (x, j) {
      x.wCommonPct = 100 * wf[j] / sw; x.wRandomPct = 100 * w[j] / swr; x.wCommon = wf[j]; x.wRandom = w[j];
      var t = type === 'rate' ? x.time : NaN;
      x.display = { est: backtransform(x.te, sm, t), lower: backtransform(x.lower, sm, t), upper: backtransform(x.upper, sm, t) };
    });
    return {
      type: type, sm: sm, tauMethod: tauM, ci: hk ? 'HK' : 'classic', studyCi: studyCi, k: k, studies: st, harmonicMeanTime: hm,
      common: { te: cTe, se: cSe, lower: cTe - Z975 * cSe, upper: cTe + Z975 * cSe },
      Q: Q, dfQ: df, pQ: k >= 2 ? T.pchisqUpper(Q, df) : NaN, I2: I2, H: H, tau2: tau2, tau: Math.sqrt(tau2),
      random: { te: mu, se: se, seClassic: seClassic, lower: mu - crit * se, upper: mu + crit * se, df: dfCi },
      predict: { lower: piLo, upper: piHi, df: df },
      display: { common: bt(cTe), commonLower: bt(cTe - Z975 * cSe), commonUpper: bt(cTe + Z975 * cSe), random: bt(mu), randomLower: bt(mu - crit * se), randomUpper: bt(mu + crit * se),
        predictLower: bt(piLo), predictUpper: bt(piHi) },
      notes: notes,
    };
  }

  function rString(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"'; }
  function rCall(rows, opts) {
    opts = opts || {};
    var sm = opts.sm, type = typeOf(sm), tau = opts.tau || 'REML', ci = opts.ci || 'classic';
    var col = function (f) { return 'c(' + rows.map(f).join(', ') + ')'; };
    var ctl = tau === 'DL' ? '' : ',\n  control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)';
    var head = 'library(meta)  # meta 8.3-0\ndat <- data.frame(study = ' + col(function (r, i) { return rString(r.label != null ? r.label : 'Study ' + (i + 1)); }) + ',\n';
    if (type === 'rate') return head + '  events = ' + col(function (r) { return r.events; }) + ', time = ' + col(function (r) { return r.time; }) + ')\n' +
      'm <- metarate(events, time, studlab = study, data = dat, sm = "' + sm + '", method.ci = "' + (opts.studyCi === 'Poisson' ? 'Poisson' : 'NAsm') + '",\n' +
      '  method.tau = "' + tau + '", method.random.ci = "' + ci + '", prediction = TRUE' + (opts.scale && opts.scale !== 1 ? ', irscale = ' + opts.scale : '') + ctl + ')\nsummary(m)\n';
    return head + '  n = ' + col(function (r) { return r.n; }) + ', mean = ' + col(function (r) { return r.mean; }) + ', sd = ' + col(function (r) { return r.sd; }) + ')\n' +
      'm <- metamean(n, mean, sd, studlab = study, data = dat, sm = "' + sm + '", method.ci = "' + (sm === 'MRAW' && opts.studyCi !== 'z' ? 't' : 'z') + '",\n' +
      '  method.tau = "' + tau + '", method.random.ci = "' + ci + '", prediction = TRUE' + ctl + ')\nsummary(m)\n';
  }

  function g(v) { return typeof v === 'number' ? (isFinite(v) ? String(v) : (isNaN(v) ? 'NA' : (v > 0 ? 'Inf' : '-Inf'))) : String(v); }
  function q(s) { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  // scale: the "show rates per" multiplier chosen on the page (rates only); the *.natural columns are exported on that
  // scale and the unit column says so, so the file matches the screen. Absent or 1 = per one unit of person-time.
  function csv(r, scale) {
    var rate = r.type === 'rate';
    var k = rate && typeof scale === 'number' && isFinite(scale) && scale > 0 ? scale : 1;
    var unit = rate ? (k === 1 ? 'events per unit of person-time' : 'events per ' + k + ' units of person-time') : 'mean';
    var nat = function (v) { return g(typeof v === 'number' ? v * k : v); };
    var out = [['row', 'label'].concat(rate ? ['events', 'time'] : ['n', 'mean', 'sd']).concat(['TE', 'seTE', 'lower', 'upper', 'estimate.natural', 'lower.natural', 'upper.natural', 'weight.common.pct', 'weight.random.pct', 'note', 'unit'])];
    var pad = rate ? ['', ''] : ['', '', ''];
    r.studies.forEach(function (s) {
      out.push(['study', q(s.label)].concat(rate ? [s.events, s.time] : [s.n, s.mean, s.sd]).concat([g(s.te), g(s.se), g(s.lower), g(s.upper), nat(s.display.est), nat(s.display.lower), nat(s.display.upper), g(s.wCommonPct), g(s.wRandomPct), s.incr ? '0.5 added' : '', unit]));
    });
    var d = r.display;
    out.push(['common', ''].concat(pad).concat([g(r.common.te), g(r.common.se), g(r.common.lower), g(r.common.upper), nat(d.common), nat(d.commonLower), nat(d.commonUpper), '', '', r.sm, unit]));
    out.push(['random (' + r.tauMethod + '; ' + r.ci + ')', ''].concat(pad).concat([g(r.random.te), g(r.random.se), g(r.random.lower), g(r.random.upper), nat(d.random), nat(d.randomLower), nat(d.randomUpper), '', '', 'df ' + g(r.random.df), unit]));
    out.push(['prediction interval', ''].concat(pad).concat(['', '', g(r.predict.lower), g(r.predict.upper), '', nat(d.predictLower), nat(d.predictUpper), '', '', 't df ' + r.predict.df, unit]));
    out.push(['heterogeneity', ''].concat(pad).concat(['', '', '', '', '', '', '', '', '', 'Q ' + g(r.Q) + '; df ' + r.dfQ + '; p ' + g(r.pQ) + '; tau2 ' + g(r.tau2) + '; I2 ' + g(r.I2) + '; H ' + g(r.H), unit]));
    return out.map(function (x) { return x.join(','); }).join('\n') + '\n';
  }

  var api = { SM: SM, SM_LABEL: SM_LABEL, TAUS: TAUS, parse: parse, studyEffects: studyEffects, backtransform: backtransform, fit: fit, rCall: rCall, csv: csv,
    _qt975: qt975, _qgammaUpper: qgammaUpper, EXAMPLES: {
    rate: '# study, deaths, person-years: all-cause deaths in smokers (data set smoking in R package meta)\n' +
      'British Doctors, 1672, 77669\nMen in 9 States, 3781, 144242\nU.S. Veterans, 7236, 248735\nCalifornia Occupational, 1456, 168794\n' +
      'California Legion, 1264, 76754\nCanadian Veterans, 4001, 123766\nMen in 25 States, 6813, 381896\n',
    mean: '# study, n, mean, SD: psychiatric intervention groups (data set Fleiss1993cont in R package meta)\n' +
      'Davis, 13, 5, 4.7\nFlorell, 30, 4.9, 1.71\nGruen, 35, 22.5, 3.44\nHart, 20, 12.5, 1.47\nWilson, 8, 6.5, 0.76\n' } };

  // ---- page panel (browser only) ----
  function fmt(x, d) { return typeof x === 'number' && isFinite(x) ? Number(x).toPrecision(d || 4) : (typeof x === 'number' && isNaN(x) ? 'NA' : String(x)); }
  function install(doc) {
    var $ = function (id) { return doc.getElementById(id); };
    var panel = $('alm-single'); if (!panel || panel.__saInstalled) return; panel.__saInstalled = true;
    var last = null, lastScale = 1;
    function type() { return $('sa-type').value; }
    function setType() {
      var t = type(), sel = $('sa-sm'); sel.innerHTML = '';
      SM[t].forEach(function (m) { var o = doc.createElement('option'); o.value = m; o.textContent = SM_LABEL[m]; sel.appendChild(o); });
      var sc = $('sa-studyci'); sc.innerHTML = '';
      (t === 'rate' ? [['NAsm', 'Normal approximation (meta default)'], ['Poisson', 'Exact Poisson']] : [['t', 't with n − 1 df (meta default for raw means)'], ['z', 'Normal (z)']])
        .forEach(function (p) { var o = doc.createElement('option'); o.value = p[0]; o.textContent = p[1]; sc.appendChild(o); });
      $('sa-scale').disabled = t !== 'rate';
      $('sa-data-label').textContent = t === 'rate' ? 'Rates, one line per study: label, events, person-time' : 'Means, one line per study: label, n, mean, SD';
    }
    function clear(msg) {
      last = null;
      ['sa-body', 'sa-studies-body', 'sa-errors', 'sa-notes'].forEach(function (id) { $(id).innerHTML = ''; });
      $('sa-out').hidden = true; $('sa-rcall').textContent = ''; $('sa-csv').disabled = true;
      $('sa-status').textContent = msg || 'Not calculated for the current input.';
    }
    function row(body, cells) {
      var tr = doc.createElement('tr');
      cells.forEach(function (c, i) { var el = doc.createElement(i === 0 ? 'th' : 'td'); if (i === 0) el.scope = 'row'; el.textContent = c; tr.appendChild(el); });
      $(body).appendChild(tr);
    }
    function run() {
      clear();
      var t = type(), parsed = parse($('sa-data').value, t);
      if (parsed.errors.length) {
        parsed.errors.forEach(function (e) { var li = doc.createElement('li'); li.textContent = 'Line ' + e.line + ': ' + e.message + ' — ' + e.text; $('sa-errors').appendChild(li); });
        $('sa-status').textContent = 'Not calculated: ' + parsed.errors.length + ' line' + (parsed.errors.length === 1 ? '' : 's') + ' cannot be used (listed below). Nothing is pooled until every line is readable.';
        return;
      }
      if (!parsed.rows.length) { $('sa-status').textContent = 'Not calculated: enter one study per line.'; return; }
      var scale = t === 'rate' ? (Number($('sa-scale').value) || 1) : 1;
      var opts = { sm: $('sa-sm').value, tau: $('sa-tau').value, ci: $('sa-ci').value, studyCi: $('sa-studyci').value, scale: scale }, r;
      try { r = fit(parsed.rows, opts); } catch (e) { $('sa-status').textContent = 'Not calculated: ' + e.message; return; }
      var s = function (x) { return fmt(x * scale); }, d = r.display, tr = r.sm !== 'IR' && r.sm !== 'MRAW';
      var unit = t === 'rate' ? (scale === 1 ? 'events per unit of person-time' : 'events per ' + scale + ' units of person-time') : 'mean';
      row('sa-body', ['Common effect', s(d.common), s(d.commonLower) + ' to ' + s(d.commonUpper), tr ? 'analysis scale ' + fmt(r.common.te) + ', SE ' + fmt(r.common.se) : 'SE ' + s(r.common.se)]);
      row('sa-body', ['Random effects (τ² ' + r.tauMethod + ', ' + (r.ci === 'HK' ? 'Hartung-Knapp t(' + r.random.df + ')' : 'z') + ')', s(d.random), s(d.randomLower) + ' to ' + s(d.randomUpper), tr ? 'analysis scale ' + fmt(r.random.te) + ', SE ' + fmt(r.random.se) : 'SE ' + s(r.random.se)]);
      row('sa-body', ['95% prediction interval', '', isFinite(r.predict.lower) ? s(d.predictLower) + ' to ' + s(d.predictUpper) : 'NA', r.k >= 2 ? 't(' + r.predict.df + ')' : 'needs two or more studies']);
      row('sa-body', ['Heterogeneity', 'Q ' + fmt(r.Q) + ' (df ' + r.dfQ + ')', 'p ' + (isFinite(r.pQ) ? (r.pQ < 1e-4 ? r.pQ.toExponential(2) : r.pQ.toFixed(4)) : 'NA'),
        'τ² ' + fmt(r.tau2) + ', τ ' + fmt(r.tau) + ', I² ' + (isFinite(r.I2) ? (100 * r.I2).toFixed(1) + '%' : 'NA') + ', H ' + fmt(r.H) + (tr ? ' (analysis scale)' : (r.sm === 'IR' && scale !== 1 ? ' (τ² and τ per 1 unit of person-time, as meta prints them)' : ''))]);
      r.studies.forEach(function (x) {
        row('sa-studies-body', [x.label, t === 'rate' ? x.events + ' / ' + x.time : x.n + '; ' + x.mean + ' (' + x.sd + ')', s(x.display.est), isFinite(x.lower) ? s(x.display.lower) + ' to ' + s(x.display.upper) : 'NA',
          x.wCommonPct.toFixed(1), x.wRandomPct.toFixed(1), x.incr ? '0.5 added' : '']);
      });
      $('sa-studies-cap').textContent = 'Per study (' + unit + '); weights in percent';
      $('sa-studies-in').textContent = t === 'rate' ? 'Events / person-time' : 'n; mean (SD)';
      r.notes.forEach(function (n) { var li = doc.createElement('li'); li.textContent = n; $('sa-notes').appendChild(li); });
      $('sa-rcall').textContent = rCall(parsed.rows, opts);
      $('sa-out').hidden = false; $('sa-csv').disabled = false;
      $('sa-status').textContent = 'Pooled ' + r.k + ' stud' + (r.k === 1 ? 'y' : 'ies') + ': ' + SM_LABEL[r.sm].replace(/, meta default/, '') + ', shown as ' + unit + '; random effects with τ² ' + r.tauMethod + '.';
      last = r; lastScale = scale;
    }
    setType();
    $('sa-run').addEventListener('click', run);
    $('sa-example').addEventListener('click', function () { $('sa-data').value = api.EXAMPLES[type()]; clear('Example loaded. Press "Pool" to calculate.'); });
    $('sa-csv').addEventListener('click', function () {
      if (!last) return;
      var blob = new Blob([csv(last, lastScale)], { type: 'text/csv' }), a = doc.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'single-' + last.type + 's.csv'; doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    $('sa-type').addEventListener('change', function () { setType(); $('sa-data').value = ''; clear(); });
    ['sa-sm', 'sa-tau', 'sa-ci', 'sa-studyci', 'sa-scale'].forEach(function (id) { $(id).addEventListener('change', function () { clear(); }); });
    $('sa-data').addEventListener('input', function () { clear(); });
    api.last = function () { return last; };
  }
  api.install = install;
  api.last = function () { return null; };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmSingleArm = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { install(document); });
    else install(document);
  }
})(typeof window !== 'undefined' ? window : globalThis);
