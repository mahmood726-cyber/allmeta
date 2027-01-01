/* multilevel-ma/likelihood-panel.js: likelihood inference for the three-level model
 *   y_ij = mu + u_i + w_ij + e_ij,  u_i ~ N(0, s2b), w_ij ~ N(0, s2w), e_ij ~ N(0, v_ij),
 * i.e. metafor::rma.mv(yi, vi, random = ~ 1 | study/es_id, method = "ML" or "REML").
 *
 * Adds, beside the page's frozen MoM and REML tables:
 *   - ML or REML estimation with log-likelihood, deviance, AIC, BIC and AICc as metafor's fit.stats;
 *   - 95% profile-likelihood CIs for both variance components (metafor confint.rma.mv);
 *   - a likelihood-ratio test of each component against 0 (anova(full, reduced) with sigma2 fixed at 0);
 *   - z, or t with dfs = "residual" (k - 1) or "contain" (studies - 1), for the pooled estimate;
 *   - the multilevel I^2 split (Cheung 2014; metafor FAQ / dmetar var.comp) from this fit.
 *
 * Engine. Each study block of the marginal covariance is s2b*11' + diag(v + s2w), inverted in closed
 * form (Sherman-Morrison). The log-likelihood and its analytic gradient are exact. The maximum is
 * found by nested one-dimensional searches: for each s2w, s2b is maximised; the profile in s2w is
 * maximised using the envelope gradient. Each search scans a logarithmic grid that includes the
 * zero boundary and bisects every sign change of the derivative, keeping the best value. Profile
 * limits are bisected on the profile likelihood-ratio statistic to near machine precision.
 *
 * metafor conventions reproduced (confint.rma.mv 4.8-0):
 *   - when the profile statistic at 0 is below the chi-square cutoff the lower limit is 0;
 *   - R searches the upper limit only up to vc.max = max(10, 100 * estimate) (10 when the estimate
 *     is <= sqrt(machine eps)); beyond that it reports vc.max with ub.sign ">" (printed as ">10.0000").
 *     Here the search is not capped; rBound and beyondRBound say what R's default would print.
 *   - the LRT p-value is pchisq(LRT, 1, lower.tail = FALSE), as anova.rma; the 50:50 mixture
 *     p-value (Self and Liang 1987) is given in addition and labelled.
 */
(function (root) {
  'use strict';
  var LOG2PI = Math.log(2 * Math.PI), Q95 = 3.841458820694124, Z975 = 1.959963984540054;
  var EPS_SQRT = Math.sqrt(2.220446049250313e-16);
  var finite = Number.isFinite;

  // ---- distributions ----
  // erfc to near double precision: a positive-term series for x < 1, a Lentz continued fraction above.
  function erfc(x) {
    if (x < 0) return 2 - erfc(-x);
    if (x < 1) {
      var term = x, sum = x, n = 0;
      while (Math.abs(term) > 1e-17 * sum && n < 500) { n++; term *= 2 * x * x / (2 * n + 1); sum += term; }
      return 1 - 2 / Math.sqrt(Math.PI) * Math.exp(-x * x) * sum;
    }
    var tiny = 1e-300, f = x, C = x, D = 0;
    for (var i = 1; i < 5000; i++) {
      var a = i / 2;
      D = x + a * D; if (Math.abs(D) < tiny) D = tiny; D = 1 / D;
      C = x + a / C; if (Math.abs(C) < tiny) C = tiny;
      var delta = C * D; f *= delta;
      if (Math.abs(delta - 1) < 1e-16) break;
    }
    return Math.exp(-x * x) / Math.sqrt(Math.PI) / f;
  }
  var pchisq1Upper = function (x) { return x <= 0 ? 1 : erfc(Math.sqrt(x / 2)); };
  var pnorm2 = function (z) { return erfc(Math.abs(z) / Math.SQRT2); };
  function tTools() {
    var e = root.AlmMultilevelPlusEngine;
    if (!e || typeof e.pvalue !== 'function' || typeof e.critical !== 'function') throw Error('Student t functions (plus-engine.js) are not loaded');
    return e;
  }

  // ---- data ----
  function groups(rows) {
    if (!Array.isArray(rows) || rows.length < 3) throw Error('Need at least three effect rows');
    var m = new Map();
    rows.forEach(function (r) {
      if (!finite(r.y) || !finite(r.v) || !(r.v > 0) || r.cluster == null || r.cluster === '') throw Error('Need finite effects, positive variances and study labels');
      var key = String(r.cluster); if (!m.has(key)) m.set(key, []); m.get(key).push(r);
    });
    if (m.size < 2) throw Error('Need at least two studies: with one study the between-study variance is not identifiable');
    if (m.size === rows.length) throw Error('Every study has one effect, so the two variance components are not separately identifiable');
    // Remove a common location; the GLS estimate and every likelihood are invariant to it.
    var sw = 0, swy = 0; rows.forEach(function (r) { sw += 1 / r.v; swy += r.y / r.v; });
    var offset = swy / sw;
    var g = Array.from(m.values()).map(function (a) { return a.map(function (r) { return { y: r.y - offset, v: r.v }; }); });
    var mean = 0, n = rows.length; g.forEach(function (a) { a.forEach(function (r) { mean += r.y / n; }); });
    var ss = 0, sv = 0; g.forEach(function (a) { a.forEach(function (r) { ss += (r.y - mean) * (r.y - mean) / n; sv += r.v / n; }); });
    return { g: g, offset: offset, k: n, J: m.size, scale: Math.max(ss, sv, 1e-300), names: Array.from(m.keys()) };
  }

  // Log-likelihood (ML or REML, metafor's constants) and its gradient in (s2b, s2w).
  function evaluate(data, b, w, reml) {
    var g = data.g, J = g.length, info = 0, num = 0, i, j;
    var blocks = new Array(J);
    for (i = 0; i < J; i++) {
      var a = g[i], n = a.length, d = new Array(n), s = 0, sd2 = 0, sdy = 0, logD = 0;
      for (j = 0; j < n; j++) { var D = a[j].v + w; d[j] = 1 / D; s += d[j]; sd2 += d[j] * d[j]; sdy += d[j] * a[j].y; logD += Math.log(D); }
      var den = 1 + b * s;
      blocks[i] = { a: a, d: d, s: s, sd2: sd2, den: den, logdet: logD + Math.log(den) };
      info += s / den; num += sdy / den;
    }
    var mu = num / info, logdet = 0, rss = 0, gb = 0, gw = 0, cb = 0, cw = 0;
    for (i = 0; i < J; i++) {
      var x = blocks[i], aa = x.a, dd = x.d, rd = 0, rr = 0;
      for (j = 0; j < aa.length; j++) { var r = aa[j].y - mu; rd += dd[j] * r; rr += dd[j] * r * r; }
      var c = b * rd / x.den, vr2 = 0;
      for (j = 0; j < aa.length; j++) { var q = dd[j] * (aa[j].y - mu - c); vr2 += q * q; }
      logdet += x.logdet; rss += rr - b * rd * rd / x.den;
      var sOver = x.s / x.den, score = rd / x.den;
      gb += sOver - score * score;                       // tr(V^-1 J) - r'V^-1 J V^-1 r
      gw += x.s - b * x.sd2 / x.den - vr2;               // tr(V^-1) - r'V^-2 r
      cb += sOver * sOver; cw += x.sd2 / (x.den * x.den); // 1'V^-1 J V^-1 1, 1'V^-2 1
    }
    var k = data.k, ll;
    if (reml) {
      ll = -0.5 * ((k - 1) * LOG2PI + logdet + rss + Math.log(info)) + 0.5 * Math.log(k);
      gb -= cb / info; gw -= cw / info;
    } else {
      ll = -0.5 * (k * LOG2PI + logdet + rss);
    }
    return { ll: ll, grad: [-0.5 * gb, -0.5 * gw], mu: mu, info: info };
  }

  // Maximise a smooth function of x >= 0, given f(x) -> { ll, d } (d = derivative). Scans 0 and a
  // logarithmic grid; bisects each + to - sign change of d; returns the best point found.
  function argmax(f, scale) {
    var best = f(0); best.x = 0;
    var prev = best;
    for (var j = -45; j <= 40; j++) {
      var x = scale * Math.pow(2, j), cur = f(x); cur.x = x;
      if (cur.ll > best.ll) best = cur;
      if (prev.d > 0 && !(cur.d > 0)) {
        var lo = prev.x, hi = x;
        for (var it = 0; it < 200; it++) {
          var mid = lo + (hi - lo) / 2;
          if (mid <= lo || mid >= hi) break;
          if (f(mid).d > 0) lo = mid; else hi = mid;
          if (hi - lo <= 4e-16 * hi) break;
        }
        var root = f(lo + (hi - lo) / 2); root.x = lo + (hi - lo) / 2;
        if (root.ll > best.ll) best = root;
      }
      prev = cur;
      if (j > 0 && cur.d < 0 && cur.ll < best.ll - 60) break;
    }
    return best;
  }

  // Maximise over component `free` (0 = between, 1 = within) with the other fixed at `fixedValue`.
  function profileAt(data, comp, value, reml) {
    var other = 1 - comp;
    return argmax(function (z) {
      var b = comp === 0 ? value : z, w = comp === 0 ? z : value, r = evaluate(data, b, w, reml);
      return { ll: r.ll, d: r.grad[other], b: b, w: w };
    }, data.scale);
  }

  function maximise(data, reml) {
    var opt = argmax(function (w) {
      var inner = profileAt(data, 1, w, reml);
      var r = evaluate(data, inner.b, w, reml);
      return { ll: r.ll, d: r.grad[1], b: inner.b, w: w };
    }, data.scale);
    return { b: opt.b, w: opt.w };
  }

  function profileCI(data, comp, est, llMax, reml) {
    var stat = function (x) { return 2 * (llMax - profileAt(data, comp, x, reml).ll); };
    var bisect = function (lo, hi, rising) {
      for (var it = 0; it < 300; it++) {
        var mid = lo + (hi - lo) / 2;
        if (mid <= lo || mid >= hi) break;
        var above = stat(mid) > Q95;
        if (above === rising) hi = mid; else lo = mid;
        if (hi - lo <= 1e-15 * hi) break;
      }
      return lo + (hi - lo) / 2;
    };
    var stat0 = est > 0 ? stat(0) : 0;
    var lower = stat0 < Q95 ? 0 : bisect(0, est, false);
    var hi = Math.max(2 * est, data.scale), upper = null;
    for (var n = 0; n < 400 && finite(hi); n++) {
      if (stat(hi) > Q95) { upper = bisect(est, hi, true); break; }
      hi *= 2;
    }
    var rBound = est <= EPS_SQRT ? 10 : Math.max(10, est * 100);
    return { estimate: est, lower: lower, upper: upper, lrt: Math.max(0, stat0),
      rBound: rBound, beyondRBound: upper === null || upper > rBound };
  }

  function fit(rows, options) {
    options = options || {};
    var method = options.method === 'ML' ? 'ML' : 'REML', reml = method === 'REML';
    var test = options.test === 't-residual' || options.test === 't-contain' ? options.test : 'z';
    var data = groups(rows), k = data.k, J = data.J;
    var opt = maximise(data, reml), at = evaluate(data, opt.b, opt.w, reml), ll = at.ll;
    var mu = at.mu + data.offset, se = Math.sqrt(1 / at.info), stat = mu / se, df = null, p, crit;
    if (test === 'z') { p = pnorm2(stat); crit = Z975; }
    else {
      df = Math.max(1, test === 't-residual' ? k - 1 : J - 1);
      var t = tTools(); p = t.pvalue(stat, df); crit = t.critical(df);
    }
    var comps = [0, 1].map(function (c) {
      var ci = profileCI(data, c, c === 0 ? opt.b : opt.w, ll, reml);
      // anova(full, reduced): the reduced model is the full model with this component fixed at 0.
      var llReduced = ll - ci.lrt / 2;
      ci.llReduced = llReduced;
      ci.pLRT = pchisq1Upper(ci.lrt);
      ci.pMixture = ci.lrt > 0 ? ci.pLRT / 2 : 1;
      return ci;
    });
    // Fit statistics as metafor's fit.stats; parms = 1 coefficient + 2 variance components.
    var parms = 3, kk = reml ? k - 1 : k, logv = 0, sw = 0, cross = 0, wmax = 0;
    data.g.forEach(function (a) { a.forEach(function (r) { logv += Math.log(r.v); wmax = Math.max(wmax, 1 / r.v); }); });
    data.g.forEach(function (a) { a.forEach(function (r) { var x = 1 / r.v / wmax; cross += x * sw; sw += x; }); });
    var llQE = -0.5 * k * LOG2PI - 0.5 * logv;
    var dev = reml ? -2 * ll : -2 * (ll - llQE);
    var m = Math.max(kk, parms + 2);
    var fitStats = { logLik: ll, deviance: dev, AIC: -2 * ll + 2 * parms, BIC: -2 * ll + parms * Math.log(kk), AICc: -2 * ll + 2 * parms * m / (m - parms - 1), parms: parms };
    // Cheung (2014) typical sampling variance (k - 1) sum(w) / (sum(w)^2 - sum(w^2)), w = 1/v.
    var vTypical = (k - 1) / (2 * (cross / sw) * wmax), tot = opt.b + opt.w + vTypical;
    var reduced = comps.map(function (c) {
      return { logLik: c.llReduced, AIC: -2 * c.llReduced + 2 * (parms - 1), BIC: -2 * c.llReduced + (parms - 1) * Math.log(kk) };
    });
    return {
      status: 'ok', method: method, test: test, k: k, studies: J,
      estimate: mu, se: se, statistic: stat, df: df, p: p, ciLower: mu - crit * se, ciUpper: mu + crit * se,
      sigma2Between: opt.b, sigma2Within: opt.w,
      between: comps[0], within: comps[1], reduced: reduced,
      I2: { between: opt.b / tot, within: opt.w / tot, total: (opt.b + opt.w) / tot, sampling: vTypical / tot, typicalV: vTypical },
      fitStats: fitStats
    };
  }

  // ---- reporting ----
  function quantities(r) {
    var tl = r.test === 'z' ? 'z' : 't', q = [];
    var add = function (key, label, value) { q.push({ key: key, label: label, value: value }); };
    add('estimate', 'Pooled estimate', r.estimate);
    add('se', 'Standard error', r.se);
    add('statistic', tl + ' statistic', r.statistic);
    if (r.df !== null) add('df', 'Degrees of freedom (' + (r.test === 't-residual' ? 'residual: k − 1' : 'contain: studies − 1') + ')', r.df);
    add('p', 'Two-sided p-value', r.p);
    add('ci.lb', '95% CI lower (' + tl + ')', r.ciLower);
    add('ci.ub', '95% CI upper (' + tl + ')', r.ciUpper);
    [['between', 'Between-study variance σ² (level 3)'], ['within', 'Within-study variance σ² (level 2)']].forEach(function (pair) {
      var c = r[pair[0]], lab = pair[1];
      add(pair[0] + '.estimate', lab, c.estimate);
      add(pair[0] + '.ci.lb', lab + ': 95% profile CI lower', c.lower);
      add(pair[0] + '.ci.ub', lab + ': 95% profile CI upper', c.upper);
      add(pair[0] + '.LRT', lab + ': LRT against 0', c.lrt);
      add(pair[0] + '.pval', lab + ': LRT p-value (χ²₁, as anova)', c.pLRT);
      add(pair[0] + '.pmix', lab + ': LRT p-value (50:50 χ²₀:χ²₁ mixture)', c.pMixture);
    });
    add('I2.between', 'I² level 3 (between-study)', r.I2.between);
    add('I2.within', 'I² level 2 (within-study)', r.I2.within);
    add('I2.total', 'I² total', r.I2.total);
    add('typicalV', 'Typical sampling variance (Cheung 2014)', r.I2.typicalV);
    var m = r.method;
    add('logLik', 'log-likelihood (' + m + ')', r.fitStats.logLik);
    add('deviance', 'Deviance (' + m + ')', r.fitStats.deviance);
    add('AIC', 'AIC (' + m + ')', r.fitStats.AIC);
    add('BIC', 'BIC (' + m + ')', r.fitStats.BIC);
    add('AICc', 'AICc (' + m + ')', r.fitStats.AICc);
    return q;
  }
  function csv(r) {
    var cell = function (s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var lines = ['method,test,quantity,label,value'];
    quantities(r).forEach(function (x) { lines.push([r.method, r.test, x.key, x.label, x.value === null ? 'NA' : String(x.value)].map(cell).join(',')); });
    return lines.join('\n') + '\n';
  }
  function rCall(rows, r) {
    var num = function (a) { return 'c(' + a.join(', ') + ')'; };
    var esc = function (s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; };
    var testArgs = r.test === 'z' ? '' : ', test = "t", dfs = "' + (r.test === 't-residual' ? 'residual' : 'contain') + '"';
    var model = 'rma.mv(yi, vi, random = ~ 1 | study/es_id, data = dat, method = "' + r.method + '"' + testArgs;
    return [
      'library(metafor)',
      'dat <- data.frame(study = ' + num(rows.map(function (x) { return esc(x.cluster); })) + ',',
      '                  yi = ' + num(rows.map(function (x) { return String(x.y); })) + ',',
      '                  vi = ' + num(rows.map(function (x) { return String(x.v); })) + ')',
      'dat$es_id <- seq_len(nrow(dat))',
      'res <- ' + model + ')',
      'summary(res)        # estimate, SE, test, CI; logLik, deviance, AIC, BIC, AICc',
      'confint(res)        # profile CIs for sigma^2.1 (between) and sigma^2.2 (within)',
      'res.b0 <- ' + model + ', sigma2 = c(0, NA))',
      'res.w0 <- ' + model + ', sigma2 = c(NA, 0))',
      'anova(res, res.b0)  # LRT: between-study variance = 0',
      'anova(res, res.w0)  # LRT: within-study variance = 0',
      'W <- diag(1/dat$vi); X <- model.matrix(res)',
      'P <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W',
      '100 * res$sigma2 / (sum(res$sigma2) + (res$k - res$p) / sum(diag(P)))  # I^2 per level'
    ].join('\n');
  }

  // A p-value below the smallest positive double (z above about 38.5) is stored as 0. It is not 0: print a bound.
  var P_KEYS = /^p$|\.pval$|\.pmix$/;
  function display(key, v) {
    if (v === null) return 'not reached';
    if (!finite(v)) return String(v);
    if (v === 0 && P_KEYS.test(String(key))) return '< 1e-300';
    return Math.abs(v) >= 1e-4 || v === 0 ? Number(v.toPrecision(6)).toString() : v.toExponential(4);
  }
  var api = { display: display, fit: fit, evaluate: function (rows, b, w, method) { return evaluate(groups(rows), b, w, method !== 'ML'); },
    quantities: quantities, csv: csv, rCall: rCall, erfc: erfc, pchisq1Upper: pchisq1Upper };
  root.AlmMultilevelLikelihood = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  // ---- panel (browser only) ----
  if (typeof document === 'undefined') return;
  function mountPanel() {
    var host = document.getElementById('alm-lik'), src = document.getElementById('src');
    if (!host || !src) return;
    var el = function (tag, attrs, text) {
      var n = document.createElement(tag);
      Object.keys(attrs || {}).forEach(function (a) { n.setAttribute(a, attrs[a]); });
      if (text !== undefined) n.textContent = text; return n;
    };
    host.append(el('h2', { id: 'lik-title' }, 'Likelihood inference: ML or REML, profile CIs, LRTs, AIC/BIC'));
    host.setAttribute('aria-labelledby', 'lik-title');
    host.append(el('p', { id: 'lik-note' }, 'Optional, and separate from the tables above, which are unchanged. Fits the three-level model to the rows in the Effect sizes box (read exactly as the main analysis reads them) by maximum likelihood or REML, as metafor::rma.mv(yi, vi, random = ~ 1 | study/es_id). Gives 95% profile-likelihood intervals for both variance components (confint), a likelihood-ratio test of each component against zero (anova against the model with that component fixed at 0), the multilevel I² split, and logLik, deviance, AIC, BIC and AICc. The REML fit equals the REML table above. Likelihood-ratio tests of a variance at its boundary are conservative with the χ²₁ reference that anova uses; the 50:50 mixture p-value is shown as well.'));
    var controls = el('div', { role: 'group', 'aria-label': 'Likelihood inference options', style: 'display:flex;flex-wrap:wrap;gap:.5rem;align-items:center' });
    controls.append(el('label', { for: 'lik-method' }, 'Estimation'));
    var method = el('select', { id: 'lik-method', 'aria-describedby': 'lik-note' });
    method.append(el('option', { value: 'REML' }, 'REML (rma.mv default)'), el('option', { value: 'ML' }, 'Maximum likelihood (ML)'));
    controls.append(method, el('label', { for: 'lik-test' }, 'Test for the pooled estimate'));
    var test = el('select', { id: 'lik-test' });
    test.append(el('option', { value: 'z' }, 'z (test = "z", default)'), el('option', { value: 't-residual' }, 't, dfs = "residual" (k − 1)'), el('option', { value: 't-contain' }, 't, dfs = "contain" (studies − 1)'));
    controls.append(test);
    var run = el('button', { type: 'button', id: 'lik-run' }, 'Calculate likelihood inference');
    var dl = el('button', { type: 'button', id: 'lik-csv', disabled: '' }, 'Download likelihood CSV');
    controls.append(run, dl);
    host.append(controls);
    var status = el('p', { id: 'lik-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.');
    var warn = el('p', { id: 'lik-warn', hidden: '' });
    host.append(status, warn);
    var wrap = el('div', { style: 'overflow-x:auto' }), table = el('table', { 'aria-label': 'Three-level likelihood inference' });
    var head = el('tr'); head.append(el('th', { scope: 'col' }, 'Quantity'), el('th', { scope: 'col' }, 'Value'));
    var thead = el('thead'); thead.append(head); var body = el('tbody', { id: 'lik-body' });
    table.append(thead, body); wrap.append(table); host.append(wrap);
    var details = el('details', { id: 'lik-r' }); details.append(el('summary', {}, 'Equivalent R code (metafor)'));
    var pre = el('pre', { id: 'lik-rcode', style: 'white-space:pre-wrap;font-size:.8rem' }); details.append(pre); host.append(details);

    var last = null, key = null;
    var currentKey = function () { return src.value + '\u0000' + method.value + '\u0000' + test.value; };
    function clear(msg) {
      last = null; key = null; body.replaceChildren(); pre.textContent = ''; dl.disabled = true;
      warn.hidden = true; warn.textContent = ''; status.textContent = msg;
    }
    function show(v) {
      if (v === null) return 'not reached';
      if (!finite(v)) return String(v);
      return Math.abs(v) >= 1e-4 || v === 0 ? Number(v.toPrecision(6)).toString() : v.toExponential(4);
    }
    function calculate() {
      var parse = window.__almMlmaParse;
      var lines = src.value.trim().split(/\r?\n/), parsed = typeof parse === 'function' ? parse(src.value) : [];
      // Same reading as the main analysis; rows it drops are named, not guessed.
      var dropped = [];
      lines.forEach(function (l, i) { if (l.trim() && parse(l).length === 0) dropped.push(i + 1); });
      var rows = parsed.map(function (r) { return { cluster: r.study, y: r.te, v: r.se * r.se }; });
      key = currentKey();
      try {
        last = fit(rows, { method: method.value, test: test.value });
      } catch (e) {
        clear('Not calculated: ' + e.message); return null;
      }
      body.replaceChildren();
      quantities(last).forEach(function (x) {
        var tr = el('tr'); var th = el('th', { scope: 'row' }, x.label); var td = el('td', { 'data-quantity': x.key }, display(x.key, x.value));
        tr.append(th, td); body.append(tr);
      });
      var notes = [];
      [['between', 'between-study'], ['within', 'within-study']].forEach(function (p) {
        var c = last[p[0]];
        if (c.upper === null) notes.push('The upper profile limit of the ' + p[1] + ' variance was not reached.');
        else if (c.beyondRBound) notes.push('The upper profile limit of the ' + p[1] + ' variance exceeds ' + show(c.rBound) + ', the search limit of confint() with default control; R prints ">' + show(c.rBound) + '" there (set control = list(vc.max = ...) to obtain it).');
        if (c.lower === 0) notes.push('The lower profile limit of the ' + p[1] + ' variance is 0: the profile statistic at 0 is below the 95% cutoff (as confint reports).');
      });
      if (dropped.length) notes.unshift((dropped.length === 1 ? 'Row ' + dropped[0] + ' is' : 'Rows ' + dropped.join(', ') + ' are') + ' not read by the main analysis (it needs a study, a numeric effect and a positive SE) and are not used here either.');
      warn.textContent = notes.join(' '); warn.hidden = !notes.length;
      pre.textContent = rCall(rows, last);
      dl.disabled = false;
      status.textContent = 'Calculated: ' + last.method + ', ' + (last.test === 'z' ? 'z test' : 't test, df = ' + last.df) + ', k = ' + last.k + ' effects in ' + last.studies + ' studies.';
      return last;
    }
    run.addEventListener('click', function () {
      status.textContent = 'Calculating…'; run.disabled = true;
      setTimeout(function () { try { calculate(); } finally { run.disabled = false; } }, 0);
    });
    dl.addEventListener('click', function () {
      if (!last || key !== currentKey()) { clear('Not calculated for the current input.'); return; }
      var url = URL.createObjectURL(new Blob([csv(last)], { type: 'text/csv' }));
      var a = el('a', { href: url, download: 'multilevel-likelihood.csv' }); document.body.append(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 0);
    });
    var stale = function () { if (key !== null && key !== currentKey()) clear('Not calculated for the current input.'); };
    src.addEventListener('input', stale); method.addEventListener('change', stale); test.addEventListener('change', stale);
    setInterval(stale, 200); // programmatic edits (CSV upload, undo, URL restore) do not fire input events
    api.panel = { calculate: calculate, last: function () { return last; } };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountPanel); else mountPanel();
})(typeof window !== 'undefined' ? window : globalThis);
