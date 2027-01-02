/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metasens 1.5-3 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* copas/copas-orbbound.js -- metasens::orbbound() (metasens 1.5-3): the Copas & Jackson (2004) bound
 * for outcome reporting bias, which the copas page did not offer.
 *
 * orbbound(x, k.suspect = 1, tau = x$tau, left = NULL) on x = meta::metagen(TE, seTE) gives, for each
 * number of suspected unreported studies k.suspect (0 is always added; the values are sorted),
 *   maxbias = direction * (k + k.suspect) / k * dnorm(qnorm(k / (k + k.suspect)))
 *             * sum(1 / sqrt(seTE^2 + tau^2)) / sum(1 / (seTE^2 + tau^2)),
 * direction = -1 when left (missing on the left) and +1 otherwise, and shifts the common-effect and the
 * random-effects estimates by it, keeping their standard errors (meta:::ci(TE + maxbias, seTE, level.ma)).
 * left defaults to sign(metabias(x, method = "linreg", k.min = 3)$estimate[1]) == 1.
 *
 * Pure functions, no DOM except mount(); Node-testable (hub/shared/tests/unit/b3-copas-orbbound.test.mjs).
 * Arithmetic is AlmCopasCore's port of R's pnorm/qnorm/dnorm and meta:::ci; tau comes from the same
 * metagen() pool the page already uses as its start value (metafor's REML stopping point, or DL).
 * Reference: Copas J, Jackson D. A bound for publication bias based on the fraction of unpublished
 * studies. Biometrics 2004;60:146-153.
 */
(function (root, factory) {
  'use strict';
  var api = factory(function () {
    return root.AlmCopasCore || (typeof require === 'function' ? require('../shared/copas-core.js') : null);
  }, function () {
    return root.AlmMaCore || (typeof require === 'function' ? require('../shared/ma-core.js') : null);
  });
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmCopasOrbbound = api;
})(typeof window === 'object' ? window : globalThis, function (getCC, getMa) {
  'use strict';
  var NUM = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  var LIMIT = 1000;
  var NAMES = { k_suspect: 'Suspected unreported studies (k.suspect)', tau: 'Between-study SD (tau)',
                left: 'Direction of the bias (left)' };
  function num(s) { return NUM.test(s) ? Number(s) : NaN; }
  function fail(field, rule) { return { settings: null, error: { field: field, message: NAMES[field] + ': ' + rule } }; }

  // raw: { k_suspect, tau, left } as typed. Blank = R's default. -> { settings, error }.
  function parseSettings(raw) {
    var out = {}, s, v;
    raw = raw || {};
    s = String(raw.k_suspect === undefined ? '' : raw.k_suspect).trim();
    if (s !== '') {
      var toks = s.split(/[\s,]+/), vals = [];
      if (/^,|,$|,\s*,/.test(s)) return fail('k_suspect', 'enter numbers separated by commas or spaces, with no empty entry.');
      for (var i = 0; i < toks.length; i++) {
        v = num(toks[i]);
        if (!(Number.isFinite(v) && v >= 0))
          return fail('k_suspect', 'enter finite numbers of at least 0 (R stops on a negative value; Inf gives NaN).');
        vals.push(v);
      }
      if (vals.length > LIMIT) return fail('k_suspect', 'at most ' + LIMIT + ' values are accepted.');
      out.k_suspect = vals;
    }
    s = String(raw.tau === undefined ? '' : raw.tau).trim();
    if (s !== '') {
      v = num(s);
      if (!(Number.isFinite(v) && v >= 0)) return fail('tau', 'enter a finite number of at least 0 (R stops on a negative value).');
      out.tau = v;
    }
    s = String(raw.left === undefined ? 'auto' : raw.left).trim();
    if (s === 'true') out.left = true;
    else if (s === 'false') out.left = false;
    else if (s !== 'auto' && s !== '') return fail('left', 'choose automatic, TRUE or FALSE.');
    return { settings: out, error: null };
  }

  // metagen(TE, seTE, method.tau)'s pools, as the copas page computes its start value.
  // -> { k, TE_common, seTE_common, TE_random, seTE_random, tau2, tau, converged }
  function pools(TE, seTE, methodTau) {
    var CC = getCC(), k = TE.length, w = new Array(k), wy = new Array(k), i;
    for (i = 0; i < k; i++) { w[i] = 1 / (seTE[i] * seTE[i]); wy[i] = TE[i] * w[i]; }
    var sw = CC.rsum(w);
    var out = { k: k, TE_common: CC.rsum(wy) / sw, seTE_common: Math.sqrt(1 / sw) };
    if (k === 1) {
      // metagen() with one study: tau^2 and tau are NA and the random-effects pool is the study itself.
      out.TE_random = out.TE_common; out.seTE_random = out.seTE_common; out.tau2 = NaN; out.tau = NaN;
      out.converged = true;
    } else if (methodTau === 'DL') {
      var fit = getMa().pool(TE, seTE.map(function (s) { return s * s; }), { method: 'DL' });
      out.TE_random = fit.mu; out.seTE_random = fit.se; out.tau2 = fit.tau2; out.tau = Math.sqrt(fit.tau2);
      out.converged = true;
    } else {
      var r = CC.metaforREML(TE, seTE);
      out.TE_random = r.TE_random; out.seTE_random = r.seTE_random; out.tau2 = r.tau2; out.tau = r.tau;
      out.converged = r.converged;
    }
    return out;
  }

  /* Egger's intercept (metabias(method = "linreg")$estimate[1]: lm(TE/seTE ~ I(1/seTE)) intercept), written as
   *   sum_{i<j} (TE_i - TE_j)(seTE_i - seTE_j) / (seTE_i seTE_j)^2  /  sum_{i<j} (seTE_i - seTE_j)^2 / (seTE_i seTE_j)^2
   * and summed over the studies sorted by (seTE, TE), so it does not depend on the study order; it agrees with lm()
   * to rounding. orbbound() takes left from its sign alone. */
  function eggerIntercept(TE, seTE) {
    var idx = TE.map(function (_, i) { return i; }).sort(function (a, b) { return seTE[a] - seTE[b] || TE[a] - TE[b]; });
    var num = 0, den = 0, i, j;
    for (i = 0; i < idx.length; i++) for (j = i + 1; j < idx.length; j++) {
      var a = idx[i], b = idx[j], q = seTE[a] * seTE[b], ds = seTE[a] - seTE[b];
      num += (TE[a] - TE[b]) * ds / q / q;
      den += ds * ds / q / q;
    }
    return den > 0 ? num / den : NaN;
  }

  /* How far Egger's intercept can move through rounding alone, on the scale of the data. The intercept is
   * b0 = sum_i c_i y_i with y_i = TE_i/seTE_i, x_i = 1/seTE_i, c_i = 1/k - xbar (x_i - xbar) / Sxx (so sum c_i = 1,
   * sum c_i x_i = 0). Storing the typed decimals as doubles, forming y and x, and R's Householder QR in lm() are each
   * backward stable: they give the exact intercept of data perturbed by a relative O(k u) in every y_i and x_i
   * (u = 2^-53; Higham, Accuracy and Stability of Numerical Algorithms, 2nd ed., Thm 19.10). To first order that moves
   * b0 by at most O(k u) * S, S = sum_i |c_i| (|y_i| + |b1| |x_i|), b1 the slope. The tolerance is 32 k u S
   * (= 16 k eps S), a safety factor of about 10 over that first-order bound. An intercept inside it is 0 within
   * rounding and its sign carries no information: R itself then gives a different side for different study orders
   * (TE 0.30, 0.21, 0.38, seTE 0.1, 0.2, 0.3: -1.5e-16 to +1.6e-15, against a tolerance of about 1e-13 here). Outside
   * it the sign is fixed by the data, and R's sign and this one agree. */
  function eggerTolerance(TE, seTE) {
    var k = TE.length, x = [], y = [], xbar = 0, ybar = 0, sxx = 0, sxy = 0, i;
    for (i = 0; i < k; i++) { x.push(1 / seTE[i]); y.push(TE[i] / seTE[i]); xbar += x[i] / k; ybar += y[i] / k; }
    for (i = 0; i < k; i++) { sxx += (x[i] - xbar) * (x[i] - xbar); sxy += (x[i] - xbar) * (y[i] - ybar); }
    if (!(sxx > 0)) return NaN;
    var b1 = sxy / sxx, S = 0;
    for (i = 0; i < k; i++) S += Math.abs(1 / k - xbar * (x[i] - xbar) / sxx) * (Math.abs(y[i]) + Math.abs(b1) * Math.abs(x[i]));
    return 16 * k * Number.EPSILON * S;
  }

  /* The bound itself, given the metagen() pools.
   * p: { TE, seTE, TE_common, seTE_common, TE_random, seTE_random, tau, level_ma, k_suspect?, tau_arg?, left? }
   * -> { refused } or { k, tau, left, left_auto, egger, k_suspect, maxbias, common, random, level_ma } */
  function bound(p) {
    var CC = getCC(), k = p.TE.length, i;
    var tau = p.tau_arg !== undefined ? p.tau_arg : p.tau;
    if (!(Number.isFinite(tau) && tau >= 0))
      return { refused: 'tau', message: k === 1 ? 'with one study metagen() gives no tau (NA), so R\u2019s orbbound() stops ' +
        '("missing value where TRUE/FALSE needed"). Enter tau.' : 'tau is not a finite number of at least 0, so R\u2019s orbbound() stops.' };
    var left = p.left, egger = eggerIntercept(p.TE, p.seTE), leftAuto = left === undefined;
    if (leftAuto) {
      // R: as.logical(sign(metabias(x, method = "linreg", k.min = 3)$estimate[1]) == 1).
      if (k < 3)
        return { refused: 'left-k', message: 'with fewer than 3 studies Egger’s test is not run, so R cannot choose ' +
          'the side (orbbound() stops: "argument is of length zero"). Choose TRUE or FALSE for left.' };
      var sameSE = p.seTE.every(function (s) { return s === p.seTE[0]; });
      if (sameSE || !Number.isFinite(egger))
        return { refused: 'left-egger', message: 'Egger’s regression has no slope here (all standard errors are equal), ' +
          'so R cannot choose the side (metabias() stops: "Test for small-study effects not feasible as all studies have the same precision"). Choose TRUE or FALSE for left.' };
      var tolE = eggerTolerance(p.TE, p.seTE);
      if (!(Math.abs(egger) > tolE)) {
        // 0 within rounding: R's automatic side is then rounding noise (it changes with the study order), so the
        // panel does not pick one. It reports both sides and asks for a choice.
        var q = {}, nm;
        for (nm in p) q[nm] = p[nm];
        q.left = true; var rT = bound(q);
        q.left = false; var rF = bound(q);
        // The leading k.suspect 0 (no bias) is left out of the message, unless 0 is the only value asked for.
        var from = rT.k_suspect.length > 1 ? 1 : 0;
        var show = function (r) {
          return 'random effects ' + r.random.TE.slice(from).map(function (t) { return t.toFixed(4); }).join(', ') +
            '; common effect ' + r.common.TE.slice(from).map(function (t) { return t.toFixed(4); }).join(', ');
        };
        return { refused: 'left-undetermined', egger: egger, egger_tol: tolE, both: { left_true: rT, left_false: rF },
          message: 'direction undetermined: Egger\u2019s intercept is 0 within rounding; choose the side. Its estimate ' +
            egger.toExponential(2) + ' is within the rounding tolerance ' + tolE.toExponential(2) + ' for these data, ' +
            'so R\u2019s automatic left (the sign of that estimate) follows rounding noise and changes with the study order. ' +
            'At k.suspect ' + rT.k_suspect.slice(from).join(', ') + ': left = TRUE gives ' + show(rT) +
            '; left = FALSE gives ' + show(rF) + '. Choose TRUE or FALSE for left.' };
      }
      left = Math.sign(egger) === 1;
    }
    var ks = (p.k_suspect || [1]).slice();
    if (Math.min.apply(null, ks) !== 0) ks = [0].concat(ks);
    ks.sort(function (a, b) { return a - b; });
    var inv = new Array(k), inv2 = new Array(k);
    for (i = 0; i < k; i++) {
      var s = Math.sqrt(p.seTE[i] * p.seTE[i] + tau * tau);
      inv[i] = 1 / s; inv2[i] = 1 / (s * s);
    }
    var ratio = CC.rsum(inv) / CC.rsum(inv2), dir = left ? -1 : 1;
    var maxbias = ks.map(function (m) {
      return dir * ((k + m) / k * CC.dnorm(CC.qnorm(k / (k + m))) * ratio);
    });
    function shifted(TE0, se) {
      var o = { TE: [], seTE: se, lower: [], upper: [], statistic: [], p: [] };
      maxbias.forEach(function (b) {
        var te = TE0 + b, c = CC.ci(te, se, p.level_ma);
        o.TE.push(te); o.lower.push(c.lower); o.upper.push(c.upper); o.statistic.push(c.statistic); o.p.push(c.p);
      });
      return o;
    }
    // Additive, not part of metasens's output: the same bound under the common-effect model itself (tau = 0).
    // metasens shifts the common-effect estimate by the bound computed with the random-effects tau.
    var i1 = new Array(k), i2 = new Array(k);
    for (i = 0; i < k; i++) { i1[i] = 1 / p.seTE[i]; i2[i] = 1 / (p.seTE[i] * p.seTE[i]); }
    var ratio0 = CC.rsum(i1) / CC.rsum(i2);
    var maxbias0 = ks.map(function (m) { return dir * ((k + m) / k * CC.dnorm(CC.qnorm(k / (k + m))) * ratio0); });
    return { k: k, tau: tau, left: left, left_auto: leftAuto, egger: egger, k_suspect: ks, maxbias: maxbias,
             common: shifted(p.TE_common, p.seTE_common), random: shifted(p.TE_random, p.seTE_random),
             common_tau0: { maxbias: maxbias0, TE: maxbias0.map(function (b) { return p.TE_common + b; }) },
             level_ma: p.level_ma };
  }

  // The whole call: orbbound(metagen(TE, seTE, method.tau, level.ma), k.suspect, tau, left).
  // opts: { method_tau: 'REML' | 'DL', level_ma, settings: parseSettings().settings }
  function fit(TE, seTE, opts) {
    opts = opts || {};
    var st = opts.settings || {}, method = opts.method_tau === 'DL' ? 'DL' : 'REML';
    var level = opts.level_ma === undefined ? 0.95 : opts.level_ma;
    if (!TE.length) return { refused: 'k', message: 'no studies.' };
    var pl = pools(TE, seTE, method);
    if (!pl.converged)
      return { refused: 'reml', message: 'REML (metafor’s Fisher scoring) did not converge in 100 iterations, so ' +
        'metagen() stops in R and there is no meta-analysis to bound. Try DerSimonian–Laird.' };
    var r = bound({ TE: TE, seTE: seTE, TE_common: pl.TE_common, seTE_common: pl.seTE_common,
                    TE_random: pl.TE_random, seTE_random: pl.seTE_random, tau: pl.tau, level_ma: level,
                    k_suspect: st.k_suspect, tau_arg: st.tau, left: st.left });
    if (r.refused) return r;
    r.method_tau = method; r.tau2_metagen = pl.tau2; r.settings = st;
    r.rcall = rCall(TE, seTE, method, level, st);
    return r;
  }

  // What the common-effect table needs said beside it; null when tau is 0 (both bounds are then the same).
  function commonNote(r) {
    if (!r || r.refused || !r.common_tau0 || !(r.tau > 0)) return null;
    var from = r.k_suspect.length > 1 ? 1 : 0, f4 = function (x) { return x.toFixed(4); };
    return 'As in metasens, the common-effect estimate above is shifted by the same bound as the random-effects one, ' +
      'computed with tau = ' + f4(r.tau) + '. Under the common-effect model itself (tau = 0) the bound for k.suspect ' +
      r.k_suspect.slice(from).join(', ') + ' is ' + r.common_tau0.maxbias.slice(from).map(f4).join(', ') +
      ', giving estimates ' + r.common_tau0.TE.slice(from).map(f4).join(', ') + '.';
  }

  function rNum(x) { return String(x); }   // shortest round trip: R reads back the identical double
  function rVec(a) { return 'c(' + a.map(rNum).join(', ') + ')'; }
  function rCall(TE, seTE, method, level, st) {
    var args = [];
    if (st.k_suspect) args.push('k.suspect = ' + rVec(st.k_suspect));
    if (st.tau !== undefined) args.push('tau = ' + rNum(st.tau));
    if (st.left !== undefined) args.push('left = ' + (st.left ? 'TRUE' : 'FALSE'));
    return 'library(meta); library(metasens)\n' +
      'm <- metagen(' + rVec(TE) + ',\n             ' + rVec(seTE) + ',\n             method.tau = "' + method +
      '", level.ma = ' + rNum(level) + ')\n' +
      'orbbound(m' + (args.length ? ', ' + args.join(', ') : '') + ')';
  }

  var CSV_HEAD = 'model,k.suspect,maxbias,estimate,se,lower,upper,z,p,tau,left,level.ma,method.tau';
  function toCSV(r) {
    var lines = [CSV_HEAD];
    [['common', r.common], ['random', r.random]].forEach(function (mm) {
      for (var i = 0; i < r.k_suspect.length; i++)
        lines.push([mm[0], r.k_suspect[i], r.maxbias[i], mm[1].TE[i], mm[1].seTE, mm[1].lower[i], mm[1].upper[i],
                    mm[1].statistic[i], mm[1].p[i], r.tau, r.left ? 'TRUE' : 'FALSE', r.level_ma, r.method_tau]
          .map(function (v) { return typeof v === 'number' ? String(v) : v; }).join(','));
    });
    return lines.join('\n') + '\n';
  }

  // Page wiring. env: { rows(): [{te, se}], opts(): { method_tau, level_ma } }. Results are cleared whenever
  // the studies or any setting that changes them changes, so a stale bound is never shown.
  var _last = null, _sig = null, _check = function () {};
  function mount(env) {
    var doc = document, $ = function (id) { return doc.getElementById(id); };
    var btn = $('orb-run'), status = $('orb-status'), csv = $('orb-csv');
    if (!btn) return;
    function fmt(x) { return Number.isFinite(x) ? x.toFixed(4) : String(x); }
    function fmtP(x) { return x < 1e-4 ? x.toExponential(2) : x.toFixed(4); }
    function signature() {
      var o = env.opts();
      return JSON.stringify([env.rows().map(function (x) { return [x.te, x.se]; }), o.method_tau, o.level_ma,
                             $('orb-ks').value, $('orb-tau').value, $('orb-left').value]);
    }
    function clear(msg) {
      _last = null; _sig = null;
      ['orb-common', 'orb-random'].forEach(function (id) { $(id).textContent = ''; });
      $('orb-rcall').textContent = '';
      $('orb-meta').textContent = '';
      if ($('orb-common-note')) { $('orb-common-note').textContent = ''; $('orb-common-note').hidden = true; }
      csv.disabled = true;
      status.textContent = msg || 'Not calculated for the current input.';
    }
    function table(id, m, r) {
      var tb = $(id);
      tb.textContent = '';
      for (var i = 0; i < r.k_suspect.length; i++) {
        var tr = doc.createElement('tr');
        [String(r.k_suspect[i]), fmt(r.maxbias[i]), fmt(m.TE[i]), '[' + fmt(m.lower[i]) + '; ' + fmt(m.upper[i]) + ']',
         m.statistic[i].toFixed(2), fmtP(m.p[i])].forEach(function (t) {
          var td = doc.createElement('td'); td.textContent = t; tr.appendChild(td);
        });
        tb.appendChild(tr);
      }
    }
    function run() {
      var parsed = parseSettings({ k_suspect: $('orb-ks').value, tau: $('orb-tau').value, left: $('orb-left').value });
      // A refusal is about the input it was given, like a result: remember that input, so the message is cleared
      // when the studies are replaced without an input event (agy #870).
      if (parsed.error) { clear('Not calculated: ' + parsed.error.message); _sig = signature(); return; }
      var rows = env.rows(), o = env.opts();
      var r = fit(rows.map(function (x) { return x.te; }), rows.map(function (x) { return x.se; }),
                  { method_tau: o.method_tau, level_ma: o.level_ma, settings: parsed.settings });
      if (r.refused) { clear('Not calculated: ' + r.message); _sig = signature(); return; }
      _last = r; _sig = signature();
      table('orb-common', r.common, r);
      table('orb-random', r.random, r);
      var cn = commonNote(r), cnEl = $('orb-common-note');
      if (cnEl) { cnEl.textContent = cn || ''; cnEl.hidden = !cn; }
      $('orb-meta').textContent = 'k = ' + r.k + '; tau = ' + fmt(r.tau) + (parsed.settings.tau !== undefined ? ' (entered)' :
        ' (metagen, ' + r.method_tau + ')') + '; left = ' + (r.left ? 'TRUE' : 'FALSE') +
        (r.left_auto ? ' (sign of Egger’s bias estimate, ' + fmt(r.egger) + ')' : ' (entered)') +
        '; SE common ' + fmt(r.common.seTE) + ', SE random ' + fmt(r.random.seTE) + '; ' +
        Math.round(r.level_ma * 1000) / 10 + '% CI.';
      $('orb-rcall').textContent = r.rcall;
      csv.disabled = false;
      status.textContent = 'Calculated: ' + r.k_suspect.length + ' rows (k.suspect ' + r.k_suspect.join(', ') + ').';
    }
    btn.addEventListener('click', run);
    csv.addEventListener('click', function () {
      if (!_last) return;
      var a = doc.createElement('a');
      a.href = URL.createObjectURL(new Blob([toCSV(_last)], { type: 'text/csv' }));
      a.download = 'copas-orbbound.csv';
      doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 0);
    });
    ['src', 'opt-tau', 'opt-level', 'orb-ks', 'orb-tau', 'orb-left'].forEach(function (id) {
      var e = $(id);
      if (e) { e.addEventListener('input', function () { clear(); }); e.addEventListener('change', function () { clear(); }); }
    });
    // The page calls this whenever it refits; programmatic loads (CSV upload, examples, the bus) end there.
    _check = function () { if (_sig !== null && signature() !== _sig) clear(); };
    clear();
  }

  return { eggerTolerance: eggerTolerance, parseSettings: parseSettings, pools: pools, bound: bound, fit: fit, rCall: rCall, toCSV: toCSV, commonNote: commonNote,
           CSV_HEAD: CSV_HEAD, mount: mount, invalidateIfChanged: function () { _check(); }, last: function () { return _last; }, NAMES: NAMES };
});
