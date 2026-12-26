/* shared/undo-bar.js — one "Undo" bar after a button that replaces or clears saved work.
 *
 *   AlmUndo.offer(message, current, restore)
 *     message: what just happened, e.g. "Cards reset."
 *     current: () => string, the page's data right now
 *     restore: () => void, puts the earlier data back
 *
 * Call it AFTER the data was replaced. The bar stays until it is used, dismissed, or the data is changed
 * again (an Undo then would throw away the newer work). No dialog, nothing blocks.
 */
(function (global) {
  "use strict";
  var bar = null, stillValid = null, last = null;   // last: { after, restore } of the bar on screen
  var EVENTS = ["click", "input", "change", "submit", "drop"];

  function dismiss() {
    if (bar) bar.remove();
    bar = null;
    stillValid = null;
    last = null;
    EVENTS.forEach(function (e) { document.removeEventListener(e, later, true); });
  }
  function check() { if (stillValid && !stillValid()) dismiss(); }
  // Look after the page's own handler has run.
  function later() { setTimeout(check, 0); }

  function button(label, onClick) {
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.style.cssText = "font:inherit;cursor:pointer;padding:4px 12px;border-radius:6px;border:1px solid #fff;background:transparent;color:#fff";
    b.addEventListener("click", onClick);
    return b;
  }

  function offer(message, current, restore) {
    var after = current();
    // The same button pressed twice (a double-click on Reset) leaves the same data: keep the way back to the user's own
    // work, not to the result of the first press.
    if (last && last.after === after) restore = last.restore;
    dismiss();
    last = { after: after, restore: restore };
    stillValid = function () { return current() === after; };
    bar = document.createElement("div");
    bar.id = "alm-undo-bar";
    bar.setAttribute("role", "status");
    bar.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99999;display:flex;gap:12px;" +
      "align-items:center;max-width:92vw;padding:10px 14px;border-radius:10px;background:#1c1f23;color:#fff;" +
      "font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,0.3)";
    var text = document.createElement("span");
    text.textContent = message;
    var undo = button("Undo", function () {
      var ok = stillValid && stillValid();
      dismiss();
      if (ok) restore();
    });
    undo.id = "alm-undo";
    bar.appendChild(text);
    bar.appendChild(undo);
    bar.appendChild(button("Dismiss", dismiss));
    document.body.appendChild(bar);
    EVENTS.forEach(function (e) { document.addEventListener(e, later, true); });
  }

  global.AlmUndo = { offer: offer, dismiss: dismiss };
})(window);
