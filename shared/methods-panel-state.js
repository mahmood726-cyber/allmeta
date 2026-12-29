/* Bind the shared text panel to completed page results. No statistical calculations. */
(function (global) {
  'use strict';
  function create(o) {
    var saved = new WeakMap(), pending = false, panel, renderedInputs, refreshQueued = false;
    function inputs() {
      return JSON.stringify(Array.from(document.querySelectorAll(o.inputs)).map(function (e) { return [e.id, e.value, e.checked]; }));
    }
    function refresh() { if (panel) { renderedInputs = inputs(); panel.refresh(); } }
    // Validation replays may run many synchronous fits. Render only the final state
    // once per turn; do not enqueue one DOM rebuild per replayed result.
    function later() {
      if (refreshQueued) return;
      refreshQueued = true;
      Promise.resolve().then(function () { refreshQueued = false; refresh(); });
    }
    var api = {
      inputs: inputs,
      restore: function () { pending = false; later(); },
      begin: function () { pending = true; later(); },
      capture: function (r, key, metadata) { if (r) saved.set(r, { inputs: key === undefined ? inputs() : key, metadata: metadata }); pending = false; later(); }
    };
    function getSpec() {
      var r = o.read();
      if (!r || pending) return { blocked: 'Run a valid analysis first. No completed result is available for this text.' };
      if (!saved.has(r) || saved.get(r).inputs !== inputs()) return { blocked: 'Inputs have changed. Run the analysis again before copying methods and results.' };
      return o.build(r, saved.get(r).metadata);
    }
    document.addEventListener('DOMContentLoaded', function () {
      var host = document.createElement('section');
      host.id = 'methods-panel'; host.className = 'panel';
      host.setAttribute('aria-label', 'Methods and results text'); host.setAttribute('data-alm-noautosave', '');
      host.style.cssText = 'margin:1rem clamp(1rem,3vw,3rem);min-width:0;overflow-wrap:anywhere';
      var main = document.querySelector(o.after || 'main') || document.querySelector('main');
      main.insertAdjacentElement('afterend', host);
      panel = global.AlmMethodsPanel.mount({ container: host, page: o.page, filename: o.slug + '-methods-and-results', getSpec: getSpec });
      renderedInputs = inputs();
      global.__almMethodsPanel = panel;
      ['input', 'change'].forEach(function (type) {
        document.addEventListener(type, function (e) {
          // A blur-time change event with unchanged values must not replace a button
          // between pointer-down and click (notably Copy after editing an auto-run page).
          if (e.target.matches(o.inputs) && inputs() !== renderedInputs) later();
        });
      });
    });
    return api;
  }
  global.AlmMethodsPanelState = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
