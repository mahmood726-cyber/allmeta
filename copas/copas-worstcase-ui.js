/* copas/copas-worstcase-ui.js -- panel for copas-worstcase.js. Optional; changes nothing else on the page.
 * The random-effects estimate and tau^2 come from AlmCopasOrbbound.pools() (metagen, as the page's start value). */
(function (root) {
  'use strict';
  var NUM = /^\d+$/;
  function parseMissing(text, k) {
    var s = String(text || '').trim();
    if (s === '') return { values: [1, 2, 5, 10, k].filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; }) };
    var t = s.split(/[\s,]+/);
    if (/^,|,$|,\s*,/.test(s) || !t.every(function (x) { return NUM.test(x); })) return { error: 'enter whole numbers separated by commas or spaces.' };
    var v = t.map(Number);
    if (v.length > 50) return { error: 'at most 50 values are accepted.' };
    if (v.some(function (x) { return x > 100 * k; })) return { error: 'at most ' + 100 * k + ' unpublished studies (100 times the number published).' };
    return { values: v.sort(function (a, b) { return a - b; }) };
  }

  // -> { refused, message } or { k, est, se, tau2, crit, rows: [...], tip: { cj, anySelect, corrected } }
  function analyse(TE, seTE, methodTau, level, missing) {
    var W = root.AlmCopasWorstCase, pl;
    if (TE.length < 3) return { refused: true, message: 'at least three studies are needed.' };
    pl = root.AlmCopasOrbbound.pools(TE, seTE, methodTau);
    if (!pl.converged) return { refused: true, message: 'REML did not converge; try DerSimonian\u2013Laird.' };
    var crit = W.qnorm(1 - (1 - level) / 2);
    var out = { k: TE.length, est: pl.TE_random, se: pl.seTE_random, tau2: pl.tau2, crit: crit, level: level, method: methodTau };
    out.rows = missing.map(function (M) {
      var b = W.bounds(TE, seTE, pl.tau2, M);
      return { M: M, p: b.p, tau2Selected: b.tau2Selected, cj: b.cj, anySelect: b.anySelect, corrected: b.corrected,
               lower: out.est - b.corrected - crit * out.se, upper: out.est + b.corrected + crit * out.se };
    });
    out.tip = {};
    ['cj', 'anySelect', 'corrected'].forEach(function (key) {
      out.tip[key] = W.tipping(TE, seTE, pl.tau2, out.est, out.se, crit, key);
    });
    return out;
  }

  function rScript(TE, seTE, methodTau, level, missing) {
    return [
      '# Worst-case publication bias for assumed numbers of unpublished studies.',
      '# cj: Copas & Jackson (2004), as metasens::orbbound(); any: no assumption about selection and the SE;',
      '# corrected: any, with tau^2 allowing for the variance that selection removes.',
      'library(meta); library(metasens)',
      'y <- c(' + TE.join(', ') + ')', 's <- c(' + seTE.join(', ') + ')', 'M <- c(' + missing.join(', ') + ')',
      'm <- metagen(y, s, method.tau = "' + methodTau + '", level.ma = ' + level + ')',
      'shift <- function(p) dnorm(qnorm(p)) / p',
      'kept  <- function(p) { l <- shift(p); 1 + qnorm(1 - p) * l - l^2 }',
      'loss  <- function(z) dnorm(z) + z * pnorm(z)',
      'q     <- function(t) { w <- 1 / (s^2 + t); sum(w * (y - sum(w * y) / sum(w))^2) }',
      'tau2sel <- function(p) { g <- (length(y) - 1) * kept(p)',
      '  if (q(0) <= g) return(0)',
      '  hi <- max(s^2); while (q(hi) > g) hi <- 2 * hi',
      '  uniroot(function(t) q(t) - g, c(0, hi), tol = 1e-14)$root }',
      'alloc <- function(a, p) {',
      '  zs <- function(r) sapply(r, function(x) uniroot(function(z) log(loss(z)) - log(x), c(-30, max(1, x + 1)), tol = 1e-13)$root)',
      '  b <- log(loss(qnorm(p))) + log(range(a)) + c(-1e-6, 1e-6)',
      '  nu <- exp(uniroot(function(l) sum(1 / pnorm(zs(exp(l) / a))) - length(a) / p, b, tol = 1e-13)$root)',
      '  z <- zs(nu / a); sum(a * dnorm(z) / pnorm(z)) }',
      'w <- 1 / (s^2 + m$tau2); sw <- sum(w); crit <- qnorm(1 - (1 - ' + level + ') / 2)',
      'res <- do.call(rbind, lapply(M[M > 0], function(k) {',
      '  p <- length(y) / (length(y) + k); t2 <- max(m$tau2, tau2sel(p))',
      '  b <- c(cj = sum(w * sqrt(s^2 + m$tau2)) / sw * shift(p), any = alloc(w * sqrt(s^2 + m$tau2), p) / sw,',
      '         corrected = alloc(w * sqrt(s^2 + t2), p) / sw)',
      '  data.frame(M = k, p = p, tau2.selected = t2, t(b), lower = m$TE.random - b[["corrected"]] - crit * m$seTE.random,',
      '             upper = m$TE.random + b[["corrected"]] + crit * m$seTE.random) }))',
      'print(res, digits = 8, row.names = FALSE)',
      '# metasens gives the first of the three bounds:',
      'print(try(orbbound(m, k.suspect = M)$maxbias))', ''
    ].join('\n');
  }

  function mount(env) {
    var doc = document, host = doc.getElementById('wc-panel');
    if (!host || !root.AlmCopasWorstCase || !root.AlmCopasOrbbound) return;
    host.innerHTML =
      '<h2 id="wc-h">Worst-case publication bias (no assumption about how studies were selected)</h2>' +
      '<p style="font-size:0.8rem;color:var(--muted);margin:0.4rem 0">If this many studies were never published, how far could the pooled ' +
      'estimate be wrong? The Copas&ndash;Jackson bound assumes that larger standard errors never make publication more likely, and it uses ' +
      'the &tau;&sup2; of the published studies. The second bound drops the first assumption. The third also allows for the spread that ' +
      'selection removes: studies picked for their results look more alike than they are, so &tau;&sup2; comes out too small. ' +
      'The last bound is wider on purpose. It is a worst case, not an estimate of the bias, and it holds only for the number of studies you enter.</p>' +
      '<label for="wc-m"><span>Unpublished studies to assume (blank: 1, 2, 5, 10 and as many as were published)</span>' +
      '<input id="wc-m" type="text" autocomplete="off" spellcheck="false" placeholder="1, 2, 5, 10"></label>' +
      '<button type="button" id="wc-run" style="width:100%;margin-top:0.4rem">Calculate the worst case</button>' +
      '<div id="wc-status" role="status" aria-live="polite" style="font-size:0.8rem;margin-top:0.4rem"></div>' +
      '<div style="overflow-x:auto" tabindex="0" role="region" aria-label="Worst-case bias table"><table><thead><tr><th scope="col">Unpublished</th><th scope="col">Share published</th>' +
      '<th scope="col">Copas&ndash;Jackson</th><th scope="col">Any selection</th><th scope="col">Any selection, &tau;&sup2; corrected</th>' +
      '<th scope="col">Worst-case interval</th></tr></thead><tbody id="wc-body"></tbody></table></div>' +
      '<p id="wc-tip" style="font-size:0.85rem"></p>' +
      '<div class="actions"><button type="button" id="wc-r" disabled>Download R script</button> ' +
      '<button type="button" id="wc-csv" disabled>Download CSV</button></div>' +
      '<p style="font-size:0.75rem;color:var(--muted)">Copas &amp; Jackson, Biometrics 2004;60:146&ndash;153. Wider class of selection rules: Hu et al. 2025, ' +
      'arXiv:2508.17716. The exact solution and the &tau;&sup2; step are this project&rsquo;s own derivation, checked by simulation and not peer reviewed.</p>';
    var $ = function (id) { return doc.getElementById(id); }, last = null, sig = null;
    function f(x) { return x.toFixed(4); }
    function signature() { return JSON.stringify([env.rows().map(function (x) { return [x.te, x.se]; }), env.opts(), $('wc-m').value]); }
    function clear(msg) {
      last = null; sig = null; $('wc-body').textContent = ''; $('wc-tip').textContent = '';
      $('wc-r').disabled = $('wc-csv').disabled = true;
      $('wc-status').textContent = msg || 'Not calculated for the current input.';
    }
    function tipText(M, k) { return M === null ? 'more than ' + 100 * k : M === 0 ? '0 (it already includes zero)' : String(M); }
    function run() {
      var rows = env.rows(), o = env.opts(), te = rows.map(function (x) { return x.te; }), se = rows.map(function (x) { return x.se; });
      var m = parseMissing($('wc-m').value, te.length), r;
      if (m.error) { clear('Not calculated: ' + m.error); sig = signature(); return; }
      try { r = analyse(te, se, o.method_tau, o.level_ma, m.values); } catch (e) { r = { refused: true, message: e.message }; }
      if (r.refused) { clear('Not calculated: ' + r.message); sig = signature(); return; }
      clear();
      r.rows.forEach(function (x) {
        var tr = doc.createElement('tr');
        [String(x.M), (100 * x.p).toFixed(0) + '%', f(x.cj), f(x.anySelect), f(x.corrected), '[' + f(x.lower) + '; ' + f(x.upper) + ']'].forEach(function (t) {
          var td = doc.createElement('td'); td.textContent = t; tr.appendChild(td);
        });
        $('wc-body').appendChild(tr);
      });
      $('wc-tip').textContent = 'Unpublished studies needed before the interval could include zero: ' + tipText(r.tip.cj, r.k) +
        ' (Copas\u2013Jackson), ' + tipText(r.tip.anySelect, r.k) + ' (any selection), ' + tipText(r.tip.corrected, r.k) + ' (any selection, \u03c4\u00b2 corrected).';
      $('wc-status').textContent = 'Calculated from ' + r.k + ' studies: random-effects estimate ' + f(r.est) + ', \u03c4\u00b2 ' + f(r.tau2) + ' (' + r.method + ').';
      last = { r: r, script: rScript(te, se, o.method_tau, o.level_ma, m.values) }; sig = signature();
      $('wc-r').disabled = $('wc-csv').disabled = false;
    }
    function save(name, type, text) {
      var a = doc.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
      doc.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 0);
    }
    $('wc-run').addEventListener('click', run);
    $('wc-r').addEventListener('click', function () { if (last) save('copas-worst-case.R', 'text/plain', last.script); });
    $('wc-csv').addEventListener('click', function () {
      if (last) save('copas-worst-case.csv', 'text/csv', 'unpublished,share_published,copas_jackson,any_selection,corrected,tau2_corrected,lower,upper\n' +
        last.r.rows.map(function (x) { return [x.M, x.p, x.cj, x.anySelect, x.corrected, x.tau2Selected, x.lower, x.upper].join(','); }).join('\n') + '\n');
    });
    ['src', 'opt-tau', 'opt-level', 'wc-m'].forEach(function (id) {
      var e = $(id);
      if (e) ['input', 'change'].forEach(function (t) { e.addEventListener(t, function () { clear(); }); });
    });
    root.AlmCopasWorstCaseUI.invalidateIfChanged = function () { if (sig !== null && signature() !== sig) clear(); };
    clear();
  }
  var api = { parseMissing: parseMissing, analyse: analyse, rScript: rScript, mount: mount, invalidateIfChanged: function () {} };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmCopasWorstCaseUI = api;
})(typeof window === 'object' ? window : globalThis);
