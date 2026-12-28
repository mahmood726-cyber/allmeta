/* mh-peto/random-effects.js — the random-effects lines of meta::metabin(..., method = "MH").
 *
 * meta 8.3-0 metabin() with its defaults (incr = 0.5, method.incr = "only0", allstudies = FALSE,
 * MH.exact = FALSE, RR.Cochrane = FALSE, Q.Cochrane = TRUE, method.I2 = "Q", method.predict = "V")
 * passes per-study estimates to metagen(), which pools them by inverse variance:
 *   - per-study TE/seTE: 0.5 is added to every cell of a table with a zero cell (only those tables);
 *     tables with no events in both groups are left out for OR and RR, and tables with events in every
 *     participant of both groups are left out for OR; for RD every table is kept (TE is the raw risk
 *     difference, only its SE uses the 0.5 correction). For RR a table with events in every participant
 *     of both groups keeps TE = 0, and its SE has no correction in the 1/a and 1/c terms.
 *   - tau^2: metafor::rma.uni(TE, seTE, method = method.tau) for REML, PM, ML, HE, SJ, HS, EB, taken here
 *     from the audited shared/ma-core.js. For DL with method = "MH", meta's default Q.Cochrane = TRUE
 *     computes Q around the Mantel-Haenszel estimate (with the 0.5 correction, as MH.exact = FALSE) and
 *     tau^2 = max(0, (Q - df) / (sum w - sum w^2 / sum w)).
 *   - Q, I^2 = max(0, (Q - df) / Q), H = max(1, sqrt(Q / df)) from that Q (the inverse-variance Q for
 *     every other estimator).
 *   - random-effects estimate with weights 1 / (seTE^2 + tau^2); classic z interval, or Hartung-Knapp
 *     (method.random.ci = "HK"): SE^2 = sum w (TE - mu)^2 / ((k - 1) sum w), t with k - 1 df, no ad hoc floor.
 *   - prediction interval (method.predict = "V"): mu +/- t_{k-1} sqrt(SE_classic^2 + tau^2), also with HK.
 * Browser: window.AlmMhRandom; Node: module.exports. Needs AlmMaCore (shared/ma-core.js).
 */
(function (global) {
  'use strict';
  var SM = ['OR', 'RR', 'RD'];
  var METHODS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'HS', 'EB'];
  var METHOD_LABEL = { REML: 'Restricted maximum likelihood (REML, meta default)', DL: 'DerSimonian-Laird (DL)', PM: 'Paule-Mandel (PM)',
    ML: 'Maximum likelihood (ML)', HE: 'Hedges (HE)', SJ: 'Sidik-Jonkman (SJ)', HS: 'Hunter-Schmidt (HS)', EB: 'Empirical Bayes (EB)' };
  var Z975 = 1.959963984540054, INCR = 0.5;

  function core() {
    var c = global.AlmMaCore || (typeof require === 'function' ? require('../shared/ma-core.js') : null);
    if (!c) throw new Error('shared/ma-core.js (AlmMaCore) is not loaded');
    return c;
  }

  // ---- distribution functions (double precision; no dependency on the approximate qnorm in ma-core) ----
  var LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = LANCZOS[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Regularised upper incomplete gamma Q(a, x).
  function gammaQ(a, x) {
    if (!(x > 0)) return 1;
    if (!isFinite(x)) return 0;
    var lpre = -x + a * Math.log(x) - lgamma(a), n;
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (n = 0; n < 10000; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
      return 1 - sum * Math.exp(lpre);
    }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (n = 1; n < 10000; n++) {
      var an = -n * (n - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; var del2 = d * c; h *= del2;
      if (Math.abs(del2 - 1) < 1e-16) break;
    }
    return Math.exp(lpre) * h;
  }
  // P(Z > x) for the standard normal, with full relative precision in the upper tail.
  function pnormUpper(x) {
    if (isNaN(x)) return NaN;
    if (x < 0) return 1 - pnormUpper(-x);
    return 0.5 * gammaQ(0.5, x * x / 2);
  }
  function pchisqUpper(q, df) { return df >= 1 ? gammaQ(df / 2, q / 2) : NaN; }
  function betacf(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; var h = d;
    for (var m = 1; m <= 10000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  // Regularised incomplete beta I_x(a, b).
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var lbt = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x);
    if (x < (a + 1) / (a + b + 2)) return Math.exp(lbt) * betacf(a, b, x) / a;
    return 1 - Math.exp(lbt) * betacf(b, a, 1 - x) / b;
  }
  // P(T > t) for Student t with df degrees of freedom (t >= 0 keeps full tail precision).
  function ptUpper(t, df) {
    if (isNaN(t)) return NaN;
    if (t < 0) return 1 - ptUpper(-t, df);
    return 0.5 * ibeta(df / (df + t * t), df / 2, 0.5);
  }
  function qt975(df) {
    // Upper 2.5% point: bracket, then bisect to the last representable step (monotone, so exact to rounding).
    var lo = Z975, hi = Z975;
    while (ptUpper(hi, df) > 0.025) hi *= 2;
    for (var i = 0; i < 400; i++) {
      var m = 0.5 * (lo + hi);
      if (m <= lo || m >= hi) break;
      if (ptUpper(m, df) > 0.025) lo = m; else hi = m;
    }
    return Math.abs(ptUpper(lo, df) - 0.025) < Math.abs(ptUpper(hi, df) - 0.025) ? lo : hi;
  }

  function cleanRows(rows) {
    if (!Array.isArray(rows)) throw new TypeError('rows must be an array of {e1, n1, e2, n2}');
    return rows.map(function (r, i) {
      var v = [r.e1, r.n1, r.e2, r.n2];
      if (!v.every(function (x) { return Number.isSafeInteger(x) && x >= 0; }) || r.n1 < 1 || r.n2 < 1 || r.e1 > r.n1 || r.e2 > r.n2)
        throw new RangeError('Table ' + (i + 1) + ' is not a valid 2x2 table (whole-number counts, 0 <= events <= total, total >= 1).');
      return { e1: r.e1, n1: r.n1, e2: r.e2, n2: r.n2, label: r.label != null ? String(r.label) : 'Study ' + (i + 1) };
    });
  }

  // Per-study estimates exactly as metabin computes them (incl, sel, only0 increment, RR/RD rules).
  function studyEffects(rows, sm) {
    if (SM.indexOf(sm) < 0) throw new RangeError('sm must be OR, RR or RD');
    return cleanRows(rows).map(function (r) {
      var dz = r.e1 === 0 && r.e2 === 0, allev = r.e1 === r.n1 && r.e2 === r.n2;
      var out = { label: r.label, e1: r.e1, n1: r.n1, e2: r.e2, n2: r.n2, included: true, reason: '', incr: 0, te: NaN, se: NaN };
      if ((sm === 'OR' && (dz || allev)) || (sm === 'RR' && dz)) {
        out.included = false;
        out.reason = dz ? 'no events in either group (left out for ' + sm + ', allstudies = FALSE)' : 'events in every participant of both groups (left out for OR, allstudies = FALSE)';
        return out;
      }
      var a = r.e1, b = r.n1 - r.e1, c = r.e2, d = r.n2 - r.e2;
      var inc = (a === 0 || b === 0 || c === 0 || d === 0) ? INCR : 0;
      out.incr = inc;
      if (sm === 'OR') {
        out.te = Math.log(((a + inc) * (d + inc)) / ((b + inc) * (c + inc)));
        out.se = Math.sqrt(1 / (a + inc) + 1 / (b + inc) + 1 / (c + inc) + 1 / (d + inc));
      } else if (sm === 'RR') {
        var ia = allev ? 0 : inc;
        out.te = Math.log(((a + inc) / (r.n1 + inc)) / ((c + inc) / (r.n2 + inc)));
        out.se = Math.sqrt(1 / (a + ia) - 1 / (r.n1 + inc) + 1 / (c + ia) - 1 / (r.n2 + inc));
      } else {
        out.te = a / r.n1 - c / r.n2;
        out.se = Math.sqrt((a + inc) * (b + inc) / Math.pow(r.n1 + 2 * inc, 3) + (c + inc) * (d + inc) / Math.pow(r.n2 + 2 * inc, 3));
      }
      if (!(out.se > 0) || !isFinite(out.te) || !isFinite(out.se)) { out.included = false; out.reason = 'effect or standard error not estimable'; }
      return out;
    });
  }

  // meta::metabin's Mantel-Haenszel estimate with its default MH.exact = FALSE (only0 increment inside the
  // MH sums); used only as the centre of Cochran's Q for DL (Q.Cochrane = TRUE).
  function mhInexact(eff, sm) {
    var s1 = 0, s2 = 0, swt = 0, swy = 0;
    eff.forEach(function (x) {
      if (!x.included) return;
      var i = x.incr, a = x.e1 + i, b = x.n1 - x.e1 + i, c = x.e2 + i, d = x.n2 - x.e2 + i, N = x.n1 + x.n2 + 4 * i;
      if (sm === 'OR') { s1 += a * d / N; s2 += b * c / N; }
      else if (sm === 'RR') { s1 += a * (x.n2 + 2 * i) / N; s2 += c * (x.n1 + 2 * i) / N; }
      else { var w = (x.n1 + 2 * i) * (x.n2 + 2 * i) / N; swt += w; swy += w * x.te; }
    });
    return sm === 'RD' ? swy / swt : Math.log(s1 / s2);
  }

  // opts: { sm: 'OR'|'RR'|'RD', method: tau^2 estimator, ci: 'classic'|'HK', tau2: optional override (testing) }
  function fit(rows, opts) {
    opts = opts || {};
    var sm = opts.sm || 'OR', method = opts.method || 'REML', ciMethod = opts.ci || 'classic';
    if (METHODS.indexOf(method) < 0) throw new RangeError('Unknown tau^2 estimator: ' + method);
    if (ciMethod !== 'classic' && ciMethod !== 'HK') throw new RangeError('ci must be classic or HK');
    var eff = studyEffects(rows, sm), used = eff.filter(function (x) { return x.included; });
    var k = used.length, notes = [];
    if (k === 0) throw new RangeError('No table has an estimable ' + sm + ' (every table is left out), so there is no random-effects estimate.');
    var yi = used.map(function (x) { return x.te; }), vi = used.map(function (x) { return x.se * x.se; });
    var wf = vi.map(function (v) { return 1 / v; }), sw = 0, sw2 = 0, swy = 0, i;
    for (i = 0; i < k; i++) { sw += wf[i]; sw2 += wf[i] * wf[i]; swy += wf[i] * yi[i]; }
    var df = k - 1, qCochrane = method === 'DL', centre = qCochrane ? mhInexact(eff, sm) : swy / sw, Q = 0;
    if (!isFinite(centre)) throw new RangeError('The Mantel-Haenszel estimate that centres Q for DL is not finite.');
    for (i = 0; i < k; i++) Q += wf[i] * (yi[i] - centre) * (yi[i] - centre);
    var tau2;
    if (typeof opts.tau2 === 'number') tau2 = opts.tau2;
    else if (k < 2) tau2 = NaN;
    else if (qCochrane) tau2 = Q <= df ? 0 : (function (dlScale) { return (wf).length < 2 || !(dlScale > 0) ? 0 : (Q - df) / dlScale; })(/* dl-scale:a1436823c0 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(wf, sw));
    else {
      var C = core(), f = { REML: C.tau2REML, PM: C.tau2PM, ML: C.tau2ML, HE: C.tau2HE, SJ: C.tau2SJ, HS: C.tau2HS, EB: C.tau2PM }[method];
      tau2 = f(yi, vi);
    }
    var t2 = isFinite(tau2) ? tau2 : 0, w = vi.map(function (v) { return 1 / (v + t2); }), swr = 0, swry = 0;
    for (i = 0; i < k; i++) { swr += w[i]; swry += w[i] * yi[i]; }
    var mu = swry / swr, seClassic = Math.sqrt(1 / swr), hk = ciMethod === 'HK' && k >= 2, se, crit, stat, p, dfCi;
    if (ciMethod === 'HK' && k < 2) notes.push('Hartung-Knapp needs two or more studies; meta falls back to the classic z interval for one.');
    if (hk) {
      var qhk = 0; for (i = 0; i < k; i++) qhk += w[i] * (yi[i] - mu) * (yi[i] - mu);
      se = Math.sqrt(qhk / df / swr); dfCi = df; crit = qt975(df); stat = mu / se; p = 2 * ptUpper(Math.abs(stat), df);
    } else {
      se = seClassic; dfCi = Infinity; crit = Z975; stat = mu / se; p = 2 * pnormUpper(Math.abs(stat));
    }
    var H = k >= 2 ? Math.max(1, Math.sqrt(Q / df)) : NaN, I2 = k >= 2 ? (H * H - 1) / (H * H) : NaN;
    var piLo = NaN, piHi = NaN;
    if (k >= 2) { var tp = qt975(df), sp = Math.sqrt(seClassic * seClassic + t2); piLo = mu - tp * sp; piHi = mu + tp * sp; }
    var back = sm === 'RD' ? function (x) { return x; } : Math.exp;
    return {
      sm: sm, method: method, ci: hk ? 'HK' : 'classic', k: k, kAll: eff.length, excluded: eff.filter(function (x) { return !x.included; }),
      studies: eff, qCochrane: qCochrane, centreQ: centre,
      tau2: tau2, tau: Math.sqrt(tau2), Q: Q, dfQ: df, pQ: k >= 2 ? pchisqUpper(Q, df) : NaN, I2: I2, H: H,
      te: mu, se: se, seClassic: seClassic, lower: mu - crit * se, upper: mu + crit * se, stat: stat, p: p, df: dfCi,
      piLower: piLo, piUpper: piHi,
      display: { est: back(mu), lower: back(mu - crit * se), upper: back(mu + crit * se), piLower: back(piLo), piUpper: back(piHi) },
      notes: notes,
    };
  }

  function rString(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"'; }
  function rCall(rows, opts) {
    opts = opts || {};
    var rr = cleanRows(rows), sm = opts.sm || 'OR', method = opts.method || 'REML', ci = opts.ci || 'classic';
    var col = function (f) { return 'c(' + rr.map(f).join(', ') + ')'; };
    return 'library(meta)  # meta 8.3-0\n' +
      'dat <- data.frame(study = ' + col(function (r) { return rString(r.label); }) + ',\n' +
      '  e1 = ' + col(function (r) { return r.e1; }) + ', n1 = ' + col(function (r) { return r.n1; }) + ',\n' +
      '  e2 = ' + col(function (r) { return r.e2; }) + ', n2 = ' + col(function (r) { return r.n2; }) + ')\n' +
      'm <- metabin(e1, n1, e2, n2, studlab = study, data = dat, sm = "' + sm + '", method = "MH",\n' +
      '  method.tau = "' + method + '", method.random.ci = "' + ci + '", prediction = TRUE' +
      // metafor's default stopping rule leaves tau2 (and the intervals) off in the 3rd or 4th digit; DL is closed-form.
      (method === 'DL' ? '' : ',\n  control = list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)') + ')\n' +
      'summary(m)  # random-effects lines; also m$TE.random, m$lower.random, m$upper.random, m$pval.random,\n' +
      '            # m$tau2, m$I2, m$H, m$Q, m$lower.predict, m$upper.predict (OR/RR on the log scale)\n';
  }

  function csv(r) {
    var g = function (v) { return typeof v === 'number' ? (isFinite(v) ? String(v) : (isNaN(v) ? 'NA' : (v > 0 ? 'Inf' : '-Inf'))) : String(v); };
    var rows = [['sm', 'method.tau', 'method.random.ci', 'k', 'TE.random', 'seTE.random', 'lower.random', 'upper.random', 'statistic.random', 'pval.random', 'df.random',
      'tau2', 'tau', 'I2', 'H', 'Q', 'df.Q', 'pval.Q', 'lower.predict', 'upper.predict', 'estimate.display', 'lower.display', 'upper.display']];
    rows.push([r.sm, r.method, r.ci, r.k, r.te, r.se, r.lower, r.upper, r.stat, r.p, r.df, r.tau2, r.tau, r.I2, r.H, r.Q, r.dfQ, r.pQ,
      r.piLower, r.piUpper, r.display.est, r.display.lower, r.display.upper].map(g));
    return rows.map(function (x) { return x.join(','); }).join('\n') + '\n';
  }

  var api = { SM: SM, METHODS: METHODS, METHOD_LABEL: METHOD_LABEL, studyEffects: studyEffects, mhInexact: mhInexact, fit: fit, rCall: rCall, csv: csv,
    _pnormUpper: pnormUpper, _ptUpper: ptUpper, _qt975: qt975, _pchisqUpper: pchisqUpper };

  // ---- page panel (browser only) ----
  function fmt(x, d) { return typeof x === 'number' && isFinite(x) ? Number(x).toPrecision(d || 4) : (typeof x === 'number' && isNaN(x) ? 'NA' : String(x)); }
  function fmtP(p) { return !isFinite(p) ? 'NA' : (p < 1e-4 ? p.toExponential(2) : p.toFixed(4)); }
  function install(doc) {
    var $ = function (id) { return doc.getElementById(id); };
    var panel = $('mh-random'); if (!panel || panel.__mhreInstalled) return; panel.__mhreInstalled = true;
    var last = null, lastSig = null;
    function sig() { return [$('src').value, $('mhre-sm').value, $('mhre-tau').value, $('mhre-ci').value].join('\u0001'); }
    function clear(msg) {
      last = null; lastSig = null;
      $('mhre-body').innerHTML = ''; $('mhre-rcall').textContent = ''; $('mhre-r').hidden = true;
      $('mhre-excl').textContent = ''; $('mhre-csv').disabled = true;
      $('mhre-status').textContent = msg || 'Not calculated for the current input.';
    }
    function check() { if (lastSig !== null && sig() !== lastSig) clear(); }
    function row(name, a, b) {
      var tr = doc.createElement('tr'), th = doc.createElement('th'); th.scope = 'row'; th.style.textTransform = 'none'; th.textContent = name; tr.appendChild(th);
      var td = doc.createElement('td'); td.textContent = a; tr.appendChild(td);
      var td2 = doc.createElement('td'); td2.textContent = b || ''; tr.appendChild(td2);
      $('mhre-body').appendChild(tr);
    }
    function runPanel() {
      clear();
      var parsed = global.__mhValidation && global.__mhValidation.parseInput ? global.__mhValidation.parseInput($('src').value) : null;
      if (!parsed) { $('mhre-status').textContent = 'Not calculated: the page parser is not available.'; return; }
      if (parsed.errors.length) { $('mhre-status').textContent = 'Not calculated: the input has ' + parsed.errors.length + ' line(s) that cannot be used (listed above). Fix them first.'; return; }
      if (parsed.rows.length < 2) { $('mhre-status').textContent = 'Not calculated: a random-effects model needs at least two tables.'; return; }
      var opts = { sm: $('mhre-sm').value, method: $('mhre-tau').value, ci: $('mhre-ci').value }, r;
      try { r = api.fit(parsed.rows, opts); } catch (e) { $('mhre-status').textContent = 'Not calculated: ' + e.message; return; }
      var scale = r.sm === 'RD' ? '' : ' (' + r.sm + ')', ciName = r.ci === 'HK' ? 'Hartung-Knapp, t(' + r.df + ')' : 'z';
      row('Random-effects estimate' + scale, fmt(r.display.est), 'log scale ' + (r.sm === 'RD' ? 'n/a' : fmt(r.te)));
      row('95% CI (' + ciName + ')', fmt(r.display.lower) + ' to ' + fmt(r.display.upper), '');
      row(r.ci === 'HK' ? 't' : 'z', fmt(r.stat), 'SE ' + fmt(r.se));
      row('p-value', fmtP(r.p), '');
      row('τ² (' + r.method + ')', fmt(r.tau2), r.qCochrane ? 'DL with Q around the MH estimate (Q.Cochrane = TRUE)' : '');
      row('τ', fmt(r.tau), '');
      row('I²', isFinite(r.I2) ? (100 * r.I2).toFixed(1) + '%' : 'NA', '');
      row('H', fmt(r.H), '');
      row('Q (df)', fmt(r.Q) + ' (' + r.dfQ + ')', 'p ' + fmtP(r.pQ));
      row('95% prediction interval', isFinite(r.piLower) ? fmt(r.display.piLower) + ' to ' + fmt(r.display.piUpper) : 'NA', 't(' + (r.k - 1) + '), SE from the classic model');
      $('mhre-excl').textContent = (r.excluded.length ? r.excluded.length + ' of ' + r.kAll + ' tables left out as meta::metabin does: ' + r.excluded.map(function (x) { return x.label + ' (' + x.reason + ')'; }).join('; ') + '. ' : 'All ' + r.kAll + ' tables used. ') + r.notes.join(' ');
      $('mhre-rcall').textContent = api.rCall(parsed.rows, opts); $('mhre-r').hidden = false;
      $('mhre-status').textContent = 'Random-effects model for ' + r.k + ' tables: ' + r.sm + ', τ² ' + r.method + ', ' + (r.ci === 'HK' ? 'Hartung-Knapp' : 'classic z') + ' interval.';
      $('mhre-csv').disabled = false; last = r; lastSig = sig();
    }
    $('mhre-run').addEventListener('click', runPanel);
    $('mhre-csv').addEventListener('click', function () {
      if (!last) return;
      var blob = new Blob([api.csv(last)], { type: 'text/csv' }), a = doc.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'mh-random-effects.csv'; doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    ['mhre-sm', 'mhre-tau', 'mhre-ci'].forEach(function (id) { $(id).addEventListener('change', function () { if (last || lastSig !== null) clear(); }); });
    var measure = $('measure');
    if (measure) measure.addEventListener('change', function () { if (api.SM.indexOf(measure.value) >= 0) $('mhre-sm').value = measure.value; check(); });
    // Any edit, load, example, reset or undo changes the textarea: drop the stale result.
    doc.addEventListener('input', check, true); doc.addEventListener('change', check, true);
    doc.addEventListener('click', function () { setTimeout(check, 0); }, true);
    api.last = function () { if (lastSig !== null && sig() !== lastSig) clear(); return last; };
  }
  api.install = install;
  api.last = function () { return null; };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmMhRandom = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { install(document); });
    else install(document);
  }
})(typeof window !== 'undefined' ? window : globalThis);
