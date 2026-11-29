/* Intercept-only REML residuals and matrices. See PARITY_BATCH.md for formulas.
 * Reads completed page fits; never refits or modifies the existing diagnostics.
 */
(function (global) {
  'use strict';
  var fields = ['response', 'pearson', 'rstandard_resid', 'rstandard_se', 'rstandard_z', 'rstudent_resid', 'rstudent_se', 'rstudent_z'];
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function compute(rows, full, diag) {
    if (!Array.isArray(rows) || rows.length < 3) throw new Error('Residual diagnostics require at least 3 studies.');
    if (!full || !Number.isFinite(full.mu) || !Number.isFinite(full.tau2) || full.tau2 < 0) throw new Error('A finite, nonnegative full-model tau-squared and finite estimate are required.');
    if (!Array.isArray(diag) || diag.length !== rows.length) throw new Error('Deleted fits must match the input studies.');
    var variances = [], weights = [], total = 0, warnings = [];
    rows.forEach(function (r, i) {
      var prefix = 'Study ' + (i + 1) + ': ';
      if (!r || !Number.isFinite(r.te)) throw new Error(prefix + 'effect must be finite.');
      if (!Number.isFinite(r.se) || r.se <= 0) throw new Error(prefix + 'SE must be finite and strictly positive.');
      var v = r.se * r.se, marginal = v + full.tau2, w = 1 / marginal;
      if (!(v > 0) || !Number.isFinite(v) || !Number.isFinite(marginal) || !(w > 0) || !Number.isFinite(w)) throw new Error(prefix + 'variance or precision is outside the supported numeric range; rescale effects and SEs together.');
      variances.push(v); weights.push(w); total += w;
    });
    if (!Number.isFinite(total) || !(total > 0)) throw new Error('Total precision is outside the supported numeric range; rescale effects and SEs together.');
    var hats = weights.map(function (w) { return w / total; });
    var studies = rows.map(function (r, i) {
      var e = r.te - full.mu, marginal = variances[i] + full.tau2, h = hats[i];
      if (!Number.isFinite(e)) throw new Error('Study ' + (i + 1) + ': residual overflow; rescale effects and SEs together.');
      // Algebraically marginal - 1/sum(w); avoids subtracting nearly equal variances.
      var se = Math.sqrt(marginal * (1 - h));
      var z = se > 0 ? e / se : null;
      if (!Number.isFinite(z)) z = null;
      if (h >= 0.99) warnings.push('Study ' + (i + 1) + ': leverage is at least 0.99; internally standardized residuals may be unstable. Inspect its SE and units.');
      if (z === null) warnings.push('Study ' + (i + 1) + ': internally standardized residual is undefined at numerical unit leverage or overflow.');
      var d = diag[i], dr = null, ds = null, dz = null;
      if (d && Number.isFinite(d.loo_mu) && Number.isFinite(d.loo_tau2) && d.loo_tau2 >= 0 && Number.isFinite(d.loo_seMu) && d.loo_seMu > 0) {
        var candidate = r.te - d.loo_mu, candidateSE = Math.sqrt(variances[i] + d.loo_tau2 + d.loo_seMu * d.loo_seMu);
        if (Number.isFinite(candidate) && Number.isFinite(candidateSE) && candidateSE > 0 && Number.isFinite(candidate / candidateSE)) {
          dr = candidate; ds = candidateSE; dz = dr / ds;
        }
      }
      if (ds === null) warnings.push('Study ' + (i + 1) + ': deleted residual and SE unavailable because the deleted fit is invalid or outside the numeric range.');
      var pearson = e / Math.sqrt(marginal);
      if (!Number.isFinite(pearson)) throw new Error('Study ' + (i + 1) + ': Pearson residual overflow; rescale effects and SEs together.');
      return { study: String(r.label), index: i + 1, response: e, pearson: pearson,
        rstandard_resid: e, rstandard_se: se, rstandard_z: z,
        rstudent_resid: dr, rstudent_se: ds, rstudent_z: dz };
    });
    return { input: rows.map(function (r) { return { te: r.te, se: r.se, label: String(r.label) }; }),
      model: { method: 'REML', test: 'z', level: 95, intercept_only: true, estimate: full.mu, tau2: full.tau2 },
      studies: studies, weights: weights, hats: hats, warnings: warnings };
  }
  function matrix(m, type) {
    if (type !== 'hat' && type !== 'weight') throw new Error('Unknown matrix type.');
    return m.studies.map(function (_, i) { return m.studies.map(function (_, j) { return type === 'hat' ? m.hats[j] : (i === j ? m.weights[i] : 0); }); });
  }
  function cell(v) { return '<td data-value="' + (v === null ? '' : v) + '">' + (v === null ? 'undefined' : esc(Number(v.toPrecision(7)))) + '</td>'; }
  function render(m) {
    return '<p role="status">' + (m.warnings.length ? m.warnings.map(esc).join('<br>') : 'All residuals are numerically defined.') + '</p>' +
      '<div style="overflow:auto"><table><caption>Residuals for the full fitted model; exclusions do not change this panel. SEs are on the effect scale; Pearson and z columns are dimensionless.</caption>' +
      '<thead><tr><th scope="col">Study</th>' + fields.map(function (f) { return '<th scope="col">' + f + '</th>'; }).join('') + '</tr></thead><tbody>' +
      m.studies.map(function (s) { return '<tr><th scope="row">' + esc(s.study) + '</th>' + fields.map(function (f) { return cell(s[f]); }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function matrixHtml(m, type, row, col) {
    if (type !== 'hat' && type !== 'weight') throw new Error('Choose the hat or weight matrix.');
    var k = m.studies.length;
    if (![row, col].every(function (x) { return Number.isInteger(x) && x >= 1 && x <= k; })) throw new Error('Matrix starting row and column must be integers from 1 to ' + k + '.');
    var endRow = Math.min(k, row + 9), endCol = Math.min(k, col + 9), html = '<div style="overflow:auto"><table><caption>' +
      (type === 'hat' ? 'Hat matrix H (generally nonsymmetric)' : 'Weight matrix W (raw inverse variances, not percentages)') +
      ': rows ' + row + '-' + endRow + ', columns ' + col + '-' + endCol + ' of ' + k + '. Full matrices are in the JSON export.</caption><thead><tr><th scope="col">Study</th>';
    for (var j = col - 1; j < endCol; j++) html += '<th scope="col">' + (j + 1) + ': ' + esc(m.studies[j].study) + '</th>';
    html += '</tr></thead><tbody>';
    for (var i = row - 1; i < endRow; i++) {
      html += '<tr><th scope="row">' + (i + 1) + ': ' + esc(m.studies[i].study) + '</th>';
      for (j = col - 1; j < endCol; j++) html += cell(type === 'hat' ? m.hats[j] : (i === j ? m.weights[i] : 0));
      html += '</tr>';
    }
    return html + '</tbody></table></div>';
  }
  function exportObject(m, version) {
    return { schema: 'influence-residuals-v1', audit_rows: [52, 53, 55, 56, 58, 59], app_version: version || 'unknown',
      reference: 'metafor 5.2.1; R oracle verification pending', input: m.input, model: m.model, studies: m.studies,
      warnings: m.warnings, hat_matrix: matrix(m, 'hat'), weight_matrix: matrix(m, 'weight') };
  }
  function rCode() {
    return '\n# Residuals and matrices (batch 2). Printed for independent inspection; not part of the comparison count above.\n' +
      'print(rstudent(res))\nprint(rstandard(res))\nprint(residuals(res, type = "response"))\n' +
      'print(residuals(res, type = "pearson"))\nprint(hatvalues(res, type = "matrix"))\nprint(weights(res, type = "matrix"))\n';
  }
  function attach(doc, host) {
    var $ = function (id) { return doc.getElementById(id); }, root = $('parity-b2-panel'), current = null;
    if (!root) return null;
    root.innerHTML = '<summary>Residual details and model matrices</summary><p>Marginal residuals use the full fitted variance; deleted residuals use the refit without that study. Undefined values are never replaced with zero.</p>' +
      '<p id="b2-message" role="status" aria-live="polite"></p><div id="b2-results"></div>' +
      '<p><label>Matrix <select id="b2-kind"><option value="hat">Hat matrix</option><option value="weight">Weight matrix</option></select></label> ' +
      '<label>Starting row <input id="b2-row" type="number" min="1" step="1" value="1"></label> ' +
      '<label>Starting column <input id="b2-col" type="number" min="1" step="1" value="1"></label></p>' +
      '<div id="b2-matrix"></div><button type="button" id="b2-json" disabled>Download residuals and full matrices (.json)</button> ' +
      '<button type="button" id="b2-r" disabled>Download R script (.R)</button>';
    function clear(message) {
      current = null; $('b2-results').innerHTML = ''; $('b2-matrix').innerHTML = '';
      $('b2-message').textContent = message; $('b2-json').disabled = $('b2-r').disabled = true;
    }
    function drawMatrix() {
      $('b2-matrix').innerHTML = '';
      if (!current) return;
      try { $('b2-matrix').innerHTML = matrixHtml(current, $('b2-kind').value, Number($('b2-row').value), Number($('b2-col').value)); $('b2-message').textContent = ''; }
      catch (e) { $('b2-message').textContent = 'Matrix not drawn: ' + e.message; }
    }
    function refresh() {
      if (host.locked()) return;
      try {
        var state = host.read(); current = compute(state.rows, state.full, state.diag);
        $('b2-results').innerHTML = render(current);
        $('b2-json').disabled = $('b2-r').disabled = false;
        drawMatrix();
      } catch (e) { clear('Residual details unavailable: ' + e.message); }
    }
    ['b2-kind', 'b2-row', 'b2-col'].forEach(function (id) { $(id).addEventListener('input', drawMatrix); $(id).addEventListener('change', drawMatrix); });
    function download(id, name, mime, make) {
      $(id).addEventListener('click', function () {
        if (host.locked()) { $('b2-message').textContent = 'Wait until validation has finished before exporting.'; return; }
        refresh();
        if (!current) return;
        try { host.download(make(), name, mime); } catch (e) { $('b2-message').textContent = 'Not exported: ' + e.message; }
      });
    }
    download('b2-json', 'influence-residuals.json', 'application/json', function () { return JSON.stringify(exportObject(current, host.version()), null, 2) + '\n'; });
    download('b2-r', 'influence-residuals.R', 'text/plain', function () { return host.rScript(); });
    refresh();
    return { refresh: refresh, clear: clear };
  }
  function mount() {
    var doc = global.document;
    if (!doc || !doc.getElementById('parity-b2-panel')) return;
    var ui = attach(doc, {
      locked: function () { return doc.getElementById('src').disabled; },
      read: function () {
        // Batch 1 already tracks the input snapshot and corpus replay correctly.
        global.__almInfluenceParity();
        return { rows: global._almStudies(), full: global._almLastInfluence(), diag: global._almLastDiag() };
      },
      version: function () { return global.AlmBuildInfo && global.AlmBuildInfo.version; },
      rScript: function () { return global.__almInfluenceRScript(); },
      download: function (text, name, mime) {
        var url = global.URL.createObjectURL(new Blob([text], { type: mime })), a = doc.createElement('a');
        a.href = url; a.download = name; doc.body.appendChild(a); a.click(); a.remove();
        global.setTimeout(function () { global.URL.revokeObjectURL(url); }, 1000);
      }
    });
    ['input', 'change'].forEach(function (type) { doc.addEventListener(type, function (e) { if (e.target.id === 'src') ui.refresh(); }); });
    var observer = new MutationObserver(function () { ui.refresh(); });
    observer.observe(doc.getElementById('body'), { childList: true });
    observer.observe(doc.getElementById('analysis-status'), { attributes: true, attributeFilter: ['hidden'] });
    observer.observe(doc.getElementById('src'), { attributes: true, attributeFilter: ['disabled'] });
  }
  var api = { compute: compute, matrix: matrix, matrixHtml: matrixHtml, render: render, exportObject: exportObject, rCode: rCode, attach: attach };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmInfluenceBatch2 = api;
  if (global.document) {
    if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', mount);
    else mount();
  }
})(typeof window !== 'undefined' ? window : globalThis);
