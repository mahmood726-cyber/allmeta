/* Influence, parity batch 2a: residuals and model matrices of the page's default fit
 * (intercept-only REML random-effects model, z test, inverse-variance weights). metafor equivalents:
 *   rstudent(res)                      resid y_i - mu(-i); se sqrt(v_i + tau2(-i) + SE(mu(-i))^2); z = resid/se
 *   rstandard(res)                     resid e_i = y_i - mu; se^2 = ((I-H)M(I-H)')_ii = (v_i+tau2)(1-h_i); z = resid/se
 *   rstandard(res, type="conditional") lambda_i = v_i/(v_i+tau2): resid lambda_i e_i, se lambda_i se_marginal, same z
 *   residuals(res, type="response")    e_i;   residuals(res, type="pearson")  e_i/sqrt(v_i+tau2)
 *   hatvalues(res, type="matrix")      H[i][j] = w_j/S (every row the same; not symmetric unless weights are equal)
 *   weights(res, type="matrix")        diag(w_i), w_i = 1/(v_i+tau2) (raw, not percent)
 * Reads the completed full and leave-one-out fits of the page (never refits) and writes only into #par-resid.
 * The marginal SE is formed as sqrt((v_i+tau2) * sum_{j!=i} w_j / S): algebraically (v_i+tau2) - 1/S, but a sum of
 * positive terms, so it does not cancel when one study carries nearly all the weight (leverage near 1).
 */
(function (global) {
  'use strict';
  var FIELDS = ['rstudent_resid', 'rstudent_se', 'rstudent_z', 'rstandard_resid', 'rstandard_se', 'rstandard_z',
    'cond_resid', 'cond_se', 'cond_z', 'response', 'pearson'];
  var HEAD = [['Deleted residual', 'rstudent resid'], ['SE', 'rstudent se'], ['z', 'rstudent z'],
    ['Standardized residual', 'rstandard resid'], ['SE', 'rstandard se'], ['z', 'rstandard z'],
    ['Conditional residual', 'rstandard conditional resid'], ['SE', 'conditional se'], ['z', 'conditional z'],
    ['Raw residual', 'residuals response'], ['Pearson residual', 'residuals pearson']];
  var LEVERAGE_WARN = 0.99; // advisory only: no flag or number depends on it
  var VIEW = 10;            // matrix viewport is VIEW x VIEW
  var NOT_RUN = 'Run the analysis first.';
  var FULL_MATRIX_MAX_K = 200; // above this the export carries the exact generators (hat row, weight diagonal), not k*k entries
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function fin(x) { return typeof x === 'number' && Number.isFinite(x) ? x : null; }

  function compute(rows, full, diag) {
    if (!Array.isArray(rows) || !full || !Array.isArray(diag) || diag.length !== rows.length || !Array.isArray(full.wRE) || full.wRE.length !== rows.length) throw new Error(NOT_RUN);
    var k = rows.length;
    if (k < 3) throw new Error('Residual diagnostics need at least 3 studies.');
    if (!Number.isFinite(full.mu) || !Number.isFinite(full.tau2) || !(full.tau2 >= 0) || !(full.swRE > 0) || !Number.isFinite(full.swRE)) throw new Error('The fitted model is not usable (estimate, tau-squared or total weight not finite).');
    var w = full.wRE, S = full.swRE, warnings = [];
    var studies = rows.map(function (r, i) {
      var name = String(r.label), v = r.se * r.se, a = v + full.tau2, e = r.te - full.mu, h = w[i] / S;
      var rest = 0; for (var j = 0; j < k; j++) if (j !== i) rest += w[j];
      var se = fin(Math.sqrt(a * rest / S)), z = se !== null && se > 0 ? fin(e / se) : null, lam = v / a;
      var d = diag[i], dr = null, ds = null, dz = null;
      if (d && Number.isFinite(d.loo_mu) && Number.isFinite(d.loo_tau2) && Number.isFinite(d.loo_seMu)) {
        dr = fin(r.te - d.loo_mu); ds = fin(Math.sqrt(v + d.loo_tau2 + d.loo_seMu * d.loo_seMu)); dz = fin(d.resid);
      }
      if (dr === null || ds === null || dz === null) { dr = ds = dz = null; warnings.push(name + ': the deleted residual is undefined because the fit without this study is not usable.'); }
      if (h >= LEVERAGE_WARN) warnings.push(name + ': leverage (hat) is ' + h.toPrecision(6) + ', so this study alone nearly determines the pooled estimate; its standardized and conditional residuals are close to 0 by construction and say little about fit. Check its SE.');
      if (z === null) warnings.push(name + ': the standardized residual is undefined (its SE is 0 or not finite).');
      return { study: name, index: i + 1,
        rstudent_resid: dr, rstudent_se: ds, rstudent_z: dz,
        rstandard_resid: fin(e), rstandard_se: se, rstandard_z: z,
        cond_resid: fin(lam * e), cond_se: se === null ? null : fin(lam * se), cond_z: z,
        response: fin(e), pearson: fin(e / Math.sqrt(a)) };
    });
    return { k: k, input: rows.map(function (r) { return { study: String(r.label), yi: r.te, sei: r.se }; }),
      model: { method: 'REML', test: 'z', level: 95, weights: 'inverse-variance', estimate: full.mu, tau2: full.tau2 },
      studies: studies, w: w.slice(), S: S, warnings: warnings };
  }
  function entry(m, type, i, j) {
    if (type === 'hat') return m.w[j] / m.S;
    if (type === 'weight') return i === j ? m.w[i] : 0;
    throw new Error('Choose the hat or weight matrix.');
  }
  function matrix(m, type) {
    entry(m, type, 0, 0);
    var out = [];
    for (var i = 0; i < m.k; i++) { var row = []; for (var j = 0; j < m.k; j++) row.push(entry(m, type, i, j)); out.push(row); }
    return out;
  }
  function viewport(m, type, row, col) {
    entry(m, type, 0, 0);
    [row, col].forEach(function (x) {
      if (!Number.isInteger(x)) throw new Error('The starting row and column must be whole numbers from 1 to ' + m.k + '.');
      if (x < 1 || x > m.k) throw new Error('The starting row and column must be from 1 to ' + m.k + '.');
    });
    return { r0: row, r1: Math.min(m.k, row + VIEW - 1), c0: col, c1: Math.min(m.k, col + VIEW - 1) };
  }
  function cell(key, v, digits) {
    return '<td' + (key ? ' data-key="' + key + '"' : '') + ' data-value="' + (v === null ? '' : String(v)) + '">' + (v === null ? 'undefined' : esc(v.toFixed(digits))) + '</td>';
  }
  function tableHtml(m, digits) {
    var s = '';
    if (m.warnings.length) s += '<ul class="par-resid-warn">' + m.warnings.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    s += '<div class="par-fig"><table><caption>Residuals of the full model (k = ' + m.k + '). Undefined values are shown as "undefined", never as 0. Pearson residuals and z are on the standard-normal scale; the others on the effect scale.</caption><thead><tr><th scope="col">Study</th>' +
      HEAD.map(function (h) { return '<th scope="col" title="metafor: ' + esc(h[1]) + '">' + esc(h[0]) + '</th>'; }).join('') + '</tr></thead><tbody>';
    m.studies.forEach(function (st, i) {
      s += '<tr data-i="' + i + '"><th scope="row" class="par-resid-name">' + esc(st.study) + '</th>' + FIELDS.map(function (f) { return cell(f, st[f], digits); }).join('') + '</tr>';
    });
    return s + '</tbody></table></div>';
  }
  function matrixHtml(m, type, row, col, digits) {
    var v = viewport(m, type, row, col);
    var s = '<div class="par-fig"><table data-matrix="' + type + '" data-r0="' + v.r0 + '" data-c0="' + v.c0 + '"><caption>' +
      (type === 'hat' ? 'Hat matrix H (row i, column j = weight share of study j; every row is the same)' : 'Weight matrix W (raw inverse-variance weights 1/(v + tau-squared), not percent; off-diagonal 0)') +
      ': rows ' + v.r0 + '-' + v.r1 + ', columns ' + v.c0 + '-' + v.c1 + ' of ' + m.k + '. The full matrix is in the JSON download.</caption><thead><tr><th scope="col">Row \\ column</th>';
    for (var j = v.c0; j <= v.c1; j++) s += '<th scope="col" title="' + esc(m.studies[j - 1].study) + '">' + j + '</th>';
    s += '</tr></thead><tbody>';
    for (var i = v.r0; i <= v.r1; i++) {
      s += '<tr data-row="' + i + '"><th scope="row" title="' + esc(m.studies[i - 1].study) + '">' + i + '</th>';
      for (j = v.c0; j <= v.c1; j++) s += cell(null, entry(m, type, i - 1, j - 1), digits);
      s += '</tr>';
    }
    return s + '</tbody></table></div>';
  }
  function exportObject(m, version) {
    return { schema: 'influence-residuals-v1', audit_rows: [52, 53, 54, 55, 56, 58, 59], app_version: version || '',
      input: m.input, model: m.model, studies: m.studies.map(function (st) { var o = { study: st.study, index: st.index }; FIELDS.forEach(function (f) { o[f] = st[f]; }); return o; }),
      warnings: m.warnings.slice(),
      hat_row: m.w.map(function (x) { return x / m.S; }), weight_diagonal: m.w.slice(),
      hat_matrix: m.k <= FULL_MATRIX_MAX_K ? matrix(m, 'hat') : null, weight_matrix: m.k <= FULL_MATRIX_MAX_K ? matrix(m, 'weight') : null,
      matrices_note: m.k <= FULL_MATRIX_MAX_K ? 'hat_matrix and weight_matrix are full k x k, row-major.' :
        'k > ' + FULL_MATRIX_MAX_K + ': every row of the hat matrix equals hat_row and the weight matrix is diag(weight_diagonal) with zero off-diagonal, so the two vectors give every entry exactly.' };
  }
  // Self-checking R script: refits with metafor (same REML policy as the page's other R scripts), compares every
  // exported residual and every matrix entry at 1e-6 (normalised |app-R|/max(1,|R|)) and exits with status 1 on a difference.
  function buildR(o) {
    var num = function (x) { return x === null || x === undefined ? 'NA' : String(x); };
    var rstr = function (s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n\t]/g, ' ') + '"'; };
    var vec = function (a) { return 'c(' + a.join(', ') + ')'; };
    var L = [], p = function (s) { L.push(s); };
    p('# Residuals and model matrices: R check script generated by allmeta influence, app version ' + (o.app_version || 'unknown') + '.');
    p('# Generated ' + new Date().toISOString() + '. Tested with R 4.6.0 and metafor 5.2-1. Run: Rscript influence-residuals.R');
    p('# Refits the REML model and compares rstudent, rstandard (marginal and conditional), response and Pearson residuals,');
    p('# and the full hat and weight matrices with the app values below; exits with status 1 if any differ beyond 1e-06.');
    p('suppressMessages(library(metafor))');
    p('dat <- data.frame(study = ' + vec(o.input.map(function (r) { return rstr(r.study); })) + ',');
    p('  yi = ' + vec(o.input.map(function (r) { return num(r.yi); })) + ', sei = ' + vec(o.input.map(function (r) { return num(r.sei); })) + ')');
    p('start_tau <- function(y, v) {');
    p('  score <- function(t) {w <- 1/(v+t); mu <- sum(w*y)/sum(w); sum(w*w*(y-mu)^2) - sum(w) + sum(w*w)/sum(w)}');
    p('  if (score(0) <= 0) return(0)');
    p('  hi <- max(var(y), max(v), 1e-8); while (score(hi) > 0) hi <- hi*2');
    p('  uniroot(score, c(0, hi), tol = 1e-14, maxiter = 1000)$root');
    p('}');
    p('ctl <- list(maxiter = 10000, stepadj = 1); ctl$tau2.init <- start_tau(dat$yi, dat$sei^2); ctl$threshold <- 1e-12*max(1, ctl$tau2.init)');
    p('res <- rma(yi, sei = sei, data = dat, slab = study, method = "REML", test = "z", control = ctl)');
    p('rs <- rstudent(res); st <- rstandard(res); cd <- rstandard(res, type = "conditional")');
    p('R <- list(rstudent_resid = rs$resid, rstudent_se = rs$se, rstudent_z = rs$z, rstandard_resid = st$resid, rstandard_se = st$se, rstandard_z = st$z,');
    p('  cond_resid = cd$resid, cond_se = cd$se, cond_z = cd$z, response = residuals(res, type = "response"), pearson = residuals(res, type = "pearson"),');
    p('  hat_matrix = c(t(hatvalues(res, type = "matrix"))), weight_matrix = c(t(weights(res, type = "matrix"))))');
    p('A <- list(');
    var parts = FIELDS.map(function (f) { return '  ' + f + ' = ' + vec(o.studies.map(function (s) { return num(s[f]); })); });
    if (o.hat_matrix && o.weight_matrix) {
      parts.push('  hat_matrix = ' + vec([].concat.apply([], o.hat_matrix).map(num)));
      parts.push('  weight_matrix = ' + vec([].concat.apply([], o.weight_matrix).map(num)));
    } else { // exact generators; every one of the k*k entries is still compared
      p('hat_row <- ' + vec(o.hat_row.map(num)) + '; weight_diagonal <- ' + vec(o.weight_diagonal.map(num)));
      parts.push('  hat_matrix = rep(hat_row, ' + o.input.length + ')', '  weight_matrix = c(diag(weight_diagonal))');
    }
    p(parts.join(',\n') + ')');
    p('bad <- 0; n <- 0; worst <- 0');
    p('for (q in names(A)) { a <- as.numeric(A[[q]]); r <- as.numeric(R[[q]]); stopifnot(length(a) == length(r))');
    p('  for (i in seq_along(a)) { n <- n + 1');
    p('    ok <- if (is.na(a[i]) || is.na(r[i])) is.na(a[i]) && is.na(r[i]) else { d <- abs(a[i] - r[i]) / max(1, abs(r[i])); worst <- max(worst, d); d <= 1e-06 }');
    p('    if (!ok) { bad <- bad + 1; if (bad <= 20) cat(sprintf("DIFF %s[%d]: app %.17g, R %.17g\\n", q, i, a[i], r[i])) } } }');
    p('cat(sprintf("metafor %s, %s; largest normalised difference %.3g\\n", packageVersion("metafor"), R.version.string, worst))');
    p('if (bad == 0) cat(sprintf("ALL %d/%d app values reproduced\\n", n, n)) else { cat(sprintf("FAIL %d/%d app values differ beyond 1e-06\\n", bad, n)); quit(status = 1) }');
    return L.join('\n') + '\n';
  }

  // doc: document (or a double); host: {getRows, getFull, getDiag, isLocked, version, download, digits}
  function attach(doc, host) {
    var $ = function (id) { return doc.getElementById(id); };
    if (!$('par-resid')) return null;
    var current = null, model = null;
    function wipe() { model = null; ['par-resid-table', 'par-hat-matrix', 'par-weight-matrix'].forEach(function (id) { $(id).innerHTML = ''; }); $('par-resid-json').disabled = $('par-resid-r').disabled = true; }
    function ready() { return !!current && $('src').value === current.src; }
    function note(s) { $('par-resid-note').textContent = s; }
    function drawMatrices() {
      $('par-hat-matrix').innerHTML = $('par-weight-matrix').innerHTML = '';
      var row = Number(String($('par-matrix-row').value).trim()), col = Number(String($('par-matrix-col').value).trim()), d = host.digits();
      $('par-hat-matrix').innerHTML = matrixHtml(model, 'hat', row, col, d);
      $('par-weight-matrix').innerHTML = matrixHtml(model, 'weight', row, col, d);
    }
    function render() {
      wipe(); note('');
      if (!ready()) { note(NOT_RUN); return; }
      try {
        model = compute(host.getRows(), host.getFull(), host.getDiag());
        var d = host.digits();
        $('par-resid-table').innerHTML = tableHtml(model, d);
        $('par-resid-json').disabled = $('par-resid-r').disabled = false;
      } catch (e) { wipe(); note('Residuals not shown: ' + e.message); return; }
      try { drawMatrices(); } catch (e) { $('par-hat-matrix').innerHTML = $('par-weight-matrix').innerHTML = ''; note('Matrices not shown: ' + e.message); }
    }
    function clear() { current = null; wipe(); note(''); }
    function update() {
      clear();
      if (host.isLocked()) return; // corpus replay: nothing to show for its temporary inputs
      current = { src: $('src').value };
      render();
    }
    function saved() { return current && { src: current.src }; }
    function restore(was) { current = was || null; if (current) render(); else clear(); }
    ['input', 'change'].forEach(function (t) {
      doc.addEventListener(t, function (e) { if (e.target && e.target.id === 'src' && current && e.target.value !== current.src) { clear(); note(NOT_RUN); } }, true);
      ['par-matrix-row', 'par-matrix-col', 'par-digits'].forEach(function (id) { $(id).addEventListener(t, function () { if (ready()) render(); }); });
    });
    function exporter(id, name, type, make) {
      $(id).addEventListener('click', function () {
        if (!ready() || !model) { note(NOT_RUN); return; }
        try { host.download(make(exportObject(model, host.version())), name, type); } catch (e) { note('Not exported: ' + e.message); }
      });
    }
    exporter('par-resid-json', 'influence-residuals.json', 'application/json', function (o) { return JSON.stringify(o, null, 2) + '\n'; });
    exporter('par-resid-r', 'influence-residuals.R', 'text/plain', buildR);
    return { update: update, clear: clear, saved: saved, restore: restore };
  }

  var api = { FIELDS: FIELDS, LEVERAGE_WARN: LEVERAGE_WARN, compute: compute, matrix: matrix, viewport: viewport, tableHtml: tableHtml,
    matrixHtml: matrixHtml, exportObject: exportObject, buildR: buildR, attach: attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmInfluenceResiduals = api;
})(typeof window !== 'undefined' ? window : typeof global !== 'undefined' ? global : this);
