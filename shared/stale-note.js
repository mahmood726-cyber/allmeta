// shared/stale-note.js: say that the results on screen belong to earlier inputs, on pages that calculate only when a
// button is pressed. Put it at the end of the body; all settings are attributes of the script tag:
//   <script src="../shared/stale-note.js" data-run="btn-run" data-inputs="src ref" data-results="eff-body"></script>
// data-results is the element the page rewrites on every run. When an input differs from its value at that run, a note
// appears at the top of the results panel; it goes at the next run, or when the inputs are put back.
(function (global) {
  "use strict";
  var doc = global.document, cfg = doc && doc.currentScript && doc.currentScript.dataset;
  if (!cfg || !cfg.run) return;
  var run = doc.getElementById(cfg.run), out = doc.getElementById(cfg.results);
  var els = cfg.inputs.split(" ").map(function (id) { return doc.getElementById(id); }).filter(Boolean);
  if (!run || !out || !global.MutationObserver) return;
  var ran = null, pressed = null, note = null;
  function now() { return JSON.stringify(els.map(function (e) { return e.type === "checkbox" ? e.checked : e.value; })); }
  function check() {
    var stale = ran !== null && out.childElementCount > 0 && now() !== ran;
    if (stale && !note) {
      var panel = out.closest(".panel") || out.parentNode;
      note = doc.createElement("p");
      note.className = "alm-stale-note";
      note.setAttribute("role", "status");
      note.style.cssText = "margin:0 0 .75rem;padding:.6rem .8rem;border-left:4px solid var(--warn,#b05a1c);background:var(--warn-soft,#fbeee3);font-weight:600";
      note.textContent = 'The input has changed: the results below are for the earlier input. Press "' + run.textContent.trim() + '" to update them.';
      panel.insertBefore(note, panel.firstChild);
    }
    if (note) note.style.display = stale ? "block" : "none";
  }
  // The inputs a result belongs to are those at the button press (a sampler finishes later), or, when the page ran by
  // itself (at load, after "Load from bus"), those present when the result is written.
  // A press that is refused and leaves the results empty writes nothing: it must not be charged to a later run that starts
  // without a press (the button is disabled while a sampler still works on it).
  run.addEventListener("click", function () { pressed = now(); setTimeout(function () { if (!run.disabled) pressed = null; }, 0); }, true);
  new global.MutationObserver(function () { ran = pressed || now(); pressed = null; check(); }).observe(out, { childList: true });
  if (out.childElementCount > 0) ran = now();
  els.forEach(function (e) { e.addEventListener("input", check); e.addEventListener("change", check); });
})(typeof window !== "undefined" ? window : globalThis);
