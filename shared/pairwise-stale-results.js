/* TruthCert PairwisePro: mark results that no longer belong to what is on screen.
   Before this, a refused Run (fewer than 2 valid studies, or an error) and any edit of the inputs left the previous
   numbers on screen unmarked. Nothing here computes or changes a result: it only watches AppState.results and the
   input controls, and labels the result panels. Load after the page's own scripts. */
(function () {
  'use strict';
  if (typeof AppState === 'undefined' || !AppState) return;
  var PANELS = ['analysis', 'ddma', 'heterogeneity', 'bias', 'clinical', 'verdict', 'hta', 'advanced', 'report', 'code'];
  var MESSAGES = {
    run: 'Out of date: these results are from an earlier Run. The last Run has not produced a new result.',
    inputs: 'Out of date: the inputs have changed since these results were computed. Press Run Analysis to recompute.'
  };
  var results = AppState.results;
  var had = !!results;      // a result has been on screen
  var shownFor = null;      // the inputs the current results belong to
  var runPending = false;   // a Run was started and no new result has been published since

  function inputs() {
    var out = [];
    document.querySelectorAll('.app-header select, .app-header input, #panel-data input, #panel-data select, #panel-data textarea')
      .forEach(function (el) {
        if (el.type === 'file') return;
        out.push((el.id || el.name || '') + '=' + (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value));
      });
    return out.join('\u0001');
  }

  function banner() {
    var el = document.getElementById('tcStaleBanner');
    if (el) return el;
    var style = document.createElement('style');
    style.textContent =
      '#tcStaleBanner{position:sticky;top:0;z-index:900;margin:0 0 12px;padding:10px 14px;border:2px solid #92400e;' +
      'border-radius:6px;background:#fef3c7;color:#451a03;font-weight:600}' +
      '.tc-results-stale{outline:3px dashed #b45309;outline-offset:2px}' +
      '.tc-results-stale::before{content:"OUT OF DATE \\2014  not the result for the current inputs";display:block;' +
      'padding:4px 10px;margin-bottom:8px;background:#fef3c7;color:#451a03;font-weight:700}';
    document.head.appendChild(style);
    el = document.createElement('div');
    el.id = 'tcStaleBanner';
    el.setAttribute('role', 'status');
    el.hidden = true;
    var tabs = document.querySelector('.tabs-nav');
    var host = tabs ? tabs.parentNode : document.body;
    host.insertBefore(el, tabs ? tabs.nextSibling : host.firstChild);
    return el;
  }

  function update() {
    var why = null, marked = PANELS;
    if (results) {
      if (runPending) why = 'run';
      else if (shownFor !== null && inputs() !== shownFor) why = 'inputs';
    } else if (had) {
      // The page withdrew the results (a refused Run). The HTA results it leaves in place are still from that earlier Run.
      var hta = document.getElementById('htaResultsSection');
      if (hta && hta.style.display !== 'none') { why = 'run'; marked = ['hta']; }
    }
    var el = banner();
    el.hidden = !why;
    el.textContent = why ? MESSAGES[why] : '';
    if (why) el.setAttribute('data-reason', why); else el.removeAttribute('data-reason');
    PANELS.forEach(function (name) {
      var panel = document.getElementById('panel-' + name);
      if (panel) panel.classList.toggle('tc-results-stale', !!why && marked.indexOf(name) >= 0);
    });
  }

  var queued = false;
  function later() {
    if (queued) return;
    queued = true;
    setTimeout(function () { queued = false; update(); }, 0);
  }

  function runStarted() {
    if (!results) return;
    runPending = true;
    update();
  }

  // Every publication of a result (a Run, or loading a saved project) assigns AppState.results.
  Object.defineProperty(AppState, 'results', {
    configurable: true,
    enumerable: true,
    get: function () { return results; },
    set: function (value) {
      results = value;
      if (value) had = true;
      runPending = false;
      shownFor = null;
      // read the inputs once the publishing code has finished (a project load fills the table around this assignment)
      setTimeout(function () { if (results === value) { shownFor = value ? inputs() : null; update(); } }, 0);
    }
  });

  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('#runAnalysisBtn')) runStarted();
    later();
  }, true);
  ['input', 'change', 'keyup'].forEach(function (type) { document.addEventListener(type, later, true); });
  var run = window.runAnalysis;
  if (typeof run === 'function') {
    window.runAnalysis = function () { runStarted(); return run.apply(this, arguments); };
  }
  var body = document.getElementById('studyTableBody');
  if (body && window.MutationObserver) new MutationObserver(later).observe(body, { childList: true, subtree: true });
})();
