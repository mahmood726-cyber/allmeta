// Workflow guards for the NMA Dose-Response Studio page (E2E audit 2026-12-15). Page-local, loaded after app.js.
// It computes no statistic. It reads what app.js has put on the page and in its state and adds four things:
//   1. a notice naming the treatments for which no curve was fitted (they were left out of the Model Summary
//      with "No warnings detected.");
//   2. a banner on the results when the data box no longer holds the data the results were computed from
//      (a failed parse of an empty or header-only box, or an edit that was not parsed, left every table,
//      chart and export on the previous data set with nothing on the results to say so);
//   3. a truthful export status when there is no analysis to export (the status said "Exported summary CSV."
//      although no file was produced);
//   4. the "Results" side panel, which no code ever filled (every value stayed "—" and the method "REML").
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var analysedData = null;      // rawData is replaced on acceptance, not when model options change
  var analysedText = null;      // the content of the data box when the results on screen were computed
  var qualityBase = null;       // the data-quality message as app.js last wrote it
  var timer = null;

  function state() { return window._nmaState || null; }
  function summaryRows() { var tb = $('summaryBody'); return tb ? tb.querySelectorAll('tr').length : 0; }
  function norm(s) { return String(s == null ? '' : s).replace(/\r\n?/g, '\n').trim(); }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function show(el, on) {
    if (!el) return;
    var want = on ? '' : 'none';
    if (el.style.display !== want) el.style.display = want;
    if (el.hidden !== !on) el.hidden = !on;
  }
  function panelOf(id) { var el = $(id); return el ? el.closest('.panel') : null; }
  function notice(id, cls, host, first) {
    var el = id ? $(id) : null;
    if (el || !host) return el;
    el = document.createElement('div');
    if (id) el.id = id;
    el.className = cls;
    el.setAttribute('role', 'status');
    el.style.cssText = 'display:none;margin:10px 0 0;padding:8px 12px;border-radius:8px;border:1px solid #ffb703;' +
      'background:rgba(255,183,3,0.12);font-size:13px;line-height:1.45;';
    el.hidden = true;
    if (first) host.insertBefore(el, host.firstChild);
    else host.appendChild(el);
    return el;
  }

  // ---- 1. treatments with no fitted curve -------------------------------------------------------------
  function unfitted() {
    var s = state();
    if (!s || !Array.isArray(s.treatments) || !s.treatments.length || !s.fits) return null;
    var missing = s.treatments.filter(function (t) { return !Object.prototype.hasOwnProperty.call(s.fits, t) || !s.fits[t]; });
    return { missing: missing, total: s.treatments.length };
  }
  function refreshUnfitted() {
    var u = unfitted();
    var text = '';
    if (u && u.missing.length) {
      text = 'No curve was fitted for ' + u.missing.length + ' of ' + u.total + ' treatment' + (u.total === 1 ? '' : 's') + ': ' +
        u.missing.join(', ') + '. ' + (u.missing.length === 1 ? 'It is' : 'They are') + ' not in the Model Summary, the rankings or the ' +
        'exports. Treatment names are case-sensitive, and a curve needs enough rows and distinct doses for the selected ' +
        'model: an explicit model (for example Log-linear) may fit where Auto does not.';
    }
    var box = notice('wf-unfitted', 'wf-notice', panelOf('summaryBody'));
    if (box) { setText(box, text); show(box, !!text); }
    // the Data Quality line: app.js rewrites it only when data are parsed, so the notice is kept in a child
    // element that is added and removed here as the options change
    var q = $('qualityWarnings');
    if (!q) return;
    var mine = q.querySelector('#wf-unfitted-quality');
    if (!mine) qualityBase = q.textContent;
    if (qualityBase == null) qualityBase = '';
    if (!text) {
      if (mine) { q.textContent = qualityBase; }
      return;
    }
    if (mine && mine.textContent === text) return;
    var lead = /^No warnings detected\.?$/.test(qualityBase.trim()) ? '' : qualityBase.trim() + ' ';
    q.textContent = lead;
    mine = document.createElement('span');
    mine.id = 'wf-unfitted-quality';
    mine.style.color = '#ffb703';
    mine.textContent = text;
    q.appendChild(mine);
  }

  // ---- 2. results that no longer belong to the data box ----------------------------------------------
  function refreshStale() {
    var input = $('csvInput');
    var a = notice('wf-stale-data', 'wf-notice wf-stale', panelOf('csvInput'));
    var b = notice('wf-stale-results', 'wf-notice wf-stale', panelOf('summaryBody'));
    var chart = $('chartTabs');
    var c = notice('wf-stale-charts', 'wf-notice wf-stale', chart && chart.parentNode, true);
    var d = notice('wf-stale-side-results', 'wf-notice wf-stale', $('resultsBody'), true);
    var stale = !!input && analysedText != null && norm(input.value) !== norm(analysedText);
    var text = stale ? 'The data box has changed since these results were computed. Results still displayed on ' +
      'this page belong to the previous data. Press "Parse CSV" with valid data to update the analysis, then rerun ancillary tools such as Orwin.' : '';
    [a, b, c, d].forEach(function (el) { if (el) { setText(el, text); show(el, stale); } });
  }
  function noteData() {
    var s = state(), input = $('csvInput');
    if (!s || !input || s.rawData === analysedData) return;
    analysedData = s.rawData;
    // Acceptance can produce no fitted curves and no success status (Run Analysis).
    // A refused parse can clear rawData while ancillary outputs (such as Orwin) remain.
    // Keep their provenance until valid data are accepted again.
    if (Array.isArray(analysedData) && analysedData.length) analysedText = input.value;
  }

  // ---- 3. nothing to export --------------------------------------------------------------------------
  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('#exportSummaryCsv, #exportPredCsv') : null;
    if (!btn || summaryRows() > 0) return;
    ev.stopImmediatePropagation();
    ev.preventDefault();
    setText($('exportStatus'), 'Nothing to export: there is no fitted analysis on screen. No file was produced. Load valid data first.');
  }, true);

  // ---- 4. the Results side panel ---------------------------------------------------------------------
  function columnIndex(name) {
    var tb = $('summaryBody'), table = tb ? tb.closest('table') : null;
    if (!table) return -1;
    var heads = Array.prototype.map.call(table.querySelectorAll('thead th'), function (th) { return th.textContent.trim(); });
    return heads.indexOf(name);
  }
  function refreshResults() {
    if (!$('resultPooledEffect')) return;
    var has = summaryRows() > 0;
    var s = state() || {};
    var dash = '—';
    setText($('resultPooledEffect'), has ? 'Not applicable' : dash);
    setText($('resultPooledCI'), has ? 'A dose-response network fits one curve per treatment; see the Model Summary.' : '95% CI: ' + dash);
    var i2 = $('diagI2'), t2 = $('diagTau2');
    setText($('resultI2'), has && i2 ? i2.textContent : dash);
    setText($('resultI2CI'), has ? '95% CI: not computed in this panel' : '95% CI: ' + dash);
    setText($('resultTau2'), has && t2 ? t2.textContent : dash);
    var stats = Array.isArray(s.lastStats) ? s.lastStats : [];
    var methodNames = { reml: 'REML', dl: 'DerSimonian-Laird', pm: 'Paule-Mandel', sj: 'Sidik-Jonkman',
      moment: 'Moment', pm_fixed_residuals: 'Paule-Mandel (fixed residuals)' };
    var methods = [];
    stats.forEach(function (row) {
      var method = methodNames[row.tau2Estimator] || row.tau2Estimator || 'Not reported';
      if (methods.indexOf(method) < 0) methods.push(method);
    });
    var methodLabel = (methods.length > 1 ? 'Methods: ' : 'Method: ') + (methods.join('; ') || 'Not reported');
    setText($('resultTau2Method'), !has ? 'Method: ' + dash : (s.randomEffects ? methodLabel : 'Not estimated (fixed-effect model)'));
    setText($('resultEgger'), has ? 'Not computed' : dash);
    setText($('resultEggerP'), has ? 'This panel runs no publication-bias test; see the Bias tab.' : "Egger's p: " + dash);
    var best = '', bestVal = NaN, col = columnIndex('Target');
    if (has && col >= 0) {
      var higher = $('higherBetterToggle') ? $('higherBetterToggle').checked : true;
      stats.forEach(function (row) {
        var v = row.target;
        if (!Number.isFinite(v)) return;
        if (!best || (higher ? v > bestVal : v < bestVal)) { best = row.treatment; bestVal = v; }
      });
    }
    setText($('resultBestTreatment'), best || dash);
    if (best) {
      var dose = s.targetDose;
      var bestCell = '';
      Array.prototype.forEach.call($('summaryBody').querySelectorAll('tr'), function (tr) {
        if (tr.children[0].textContent.trim() === best) bestCell = tr.children[col].textContent.trim();
      });
      setText($('resultSUCRA'), ($('higherBetterToggle') && !$('higherBetterToggle').checked ? 'Lowest' : 'Highest') + ' target effect ' + bestCell +
        ' at dose ' + dose + (s.relativeMode && s.reference ? ' relative to ' + s.reference : ' (absolute effect)') + '. Not a probability; run the bootstrap for SUCRA.');
    } else {
      setText($('resultSUCRA'), 'SUCRA: ' + dash);
    }
  }

  function refresh() {
    timer = null;
    try { refreshUnfitted(); refreshStale(); refreshResults(); } catch (e) { if (window.console) console.warn('[workflow-guards]', e); }
  }
  function schedule() { if (timer == null) timer = setTimeout(refresh, 30); }

  function start() {
    var mo = new MutationObserver(function () {
      noteData();
      schedule();
    });
    ['status', 'summaryBody', 'qualityWarnings', 'diagTau2', 'diagI2'].forEach(function (id) {
      var el = $(id);
      if (el) mo.observe(el, { childList: true, characterData: true, subtree: true });
    });
    document.addEventListener('input', schedule, true);
    document.addEventListener('change', schedule, true);
    document.addEventListener('click', schedule, false);
    noteData();
    refresh();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
