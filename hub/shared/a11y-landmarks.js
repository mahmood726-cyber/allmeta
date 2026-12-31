/* a11y-landmarks.js — runtime landmark containment fixer.
 *
 * Closes the portfolio-wide axe `region` violation (66/69 apps): the shared
 * fixed `#hub-back` link and trailing `.footer-note` paragraph sit outside
 * any landmark. Each app's index.html is hand-written with no universal
 * shared script, so the fix is applied at runtime by this one file (added
 * to every app via an idempotent one-line <script> codemod).
 *
 * Zero-visual-risk technique: wrappers use `display:contents` so they
 * generate no layout box — children render byte-identically — while still
 * contributing a landmark to the accessibility tree. Idempotent: re-running
 * is a no-op (guarded by a data marker and an already-in-landmark check).
 */
(function () {
  'use strict';

  var LANDMARK_SEL =
    'main,nav,header,footer,aside,[role=main],[role=navigation],' +
    '[role=banner],[role=contentinfo],[role=complementary],' +
    '[role=region][aria-label],[role=search],form';

  function inLandmark(el) {
    return el.closest && el.closest(LANDMARK_SEL) != null;
  }

  function wrap(el, tagName, ariaLabel) {
    if (!el || el.dataset.almLandmarkWrapped === '1' || inLandmark(el)) return;
    var w = document.createElement(tagName);
    w.dataset.almLandmark = '1';
    w.style.display = 'contents'; // no box generated; visuals unchanged
    if (ariaLabel) w.setAttribute('aria-label', ariaLabel);
    el.parentNode.insertBefore(w, el);
    w.appendChild(el);
    el.dataset.almLandmarkWrapped = '1';
  }

  function fix() {
    var back = document.getElementById('hub-back');
    if (back) wrap(back, 'nav', 'Back to Ahmadmeta hub');

    var notes = document.querySelectorAll('.footer-note');
    for (var i = 0; i < notes.length; i++) wrap(notes[i], 'footer', null);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fix);
  } else {
    fix();
  }
})();

/* Pasted minus signs. A negative number copied from a PDF, Word or a web page often carries U+2212 (or an en dash) in
 * place of "-", which looks identical on screen but which no page's number reader accepts ("-0.25 is not a number").
 * This file is already on every app page, so the one fix lives here: when text is pasted into a text box, a U+2212 or
 * en dash that starts a cell (line start, or after a comma, semicolon or tab) and is followed by a digit becomes an
 * ordinary "-". After a space only U+2212 does: "0.50 \u20130.90" is a range, not a negative number. Nothing else in the
 * pasted text is touched. The listener runs after the page's own
 * paste listeners and leaves the paste alone when one of them has handled it. */
(function () {
  'use strict';
  if (window.__almPasteMinus) return;
  window.__almPasteMinus = true;
  var RE = /(^|[,;\t\n] *)[\u2212\u2012\u2013](?=\.?\d)|( )\u2212(?=\.?\d)/g;
  document.addEventListener('paste', function (e) {
    var t = e.target;
    if (e.defaultPrevented || !t || t.readOnly || t.disabled || !(t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|search|)$/.test(t.type)))) return;
    var text = e.clipboardData && e.clipboardData.getData('text/plain');
    if (!text || !/[\u2212\u2012\u2013]/.test(text)) return;
    var fixed = text.replace(RE, function (m, a, b) { return (a || b || '') + '-'; });
    if (fixed === text) return;
    e.preventDefault();
    var s = t.selectionStart, en = t.selectionEnd, v = t.value, done = false;
    try { done = !!document.execCommand && document.execCommand('insertText', false, fixed) && t.value !== v; } catch (err) { done = false; }
    if (!done) {
      t.value = v.slice(0, s) + fixed + v.slice(en);
      t.selectionStart = t.selectionEnd = s + fixed.length;
      t.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
})();

/* Phone plot readability. A wide chart (viewBox 480 px or more) shrunk to a 390 px phone screen gets 4-7 px text.
 * On a narrow screen such a chart keeps at least 80% of its drawn size, and the box around it scrolls sideways.
 * Only svg elements with a viewBox are touched; icons, buttons and navigation are left alone. */
(function () {
  'use strict';
  if (window.__almPhonePlots) return;
  window.__almPhonePlots = true;
  var busy = false, timer = 0;
  function fit() {
    if (busy) return;
    busy = true;
    try {
      var narrow = window.innerWidth <= 600;
      var list = document.querySelectorAll('svg[viewBox]');
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (s.closest('button,a,nav,[hidden]')) continue;
        var vb = s.viewBox && s.viewBox.baseVal;
        if (!vb || vb.width < 480) continue;
        var p = s.parentElement;
        if (!p) continue;
        if (narrow) {
          if (s.getAttribute('data-alm-plot-nofit') === '1') continue;
          var before = p.clientWidth, had = p.style.overflowX, fresh = p.getAttribute('data-alm-plot-scroll') !== '1';
          s.style.minWidth = Math.round(vb.width * 0.8) + 'px';
          if (fresh) { p.style.overflowX = 'auto'; p.setAttribute('data-alm-plot-scroll', '1'); }
          // Where the page layout lets the box grow with the chart, the whole page would scroll sideways instead: leave that chart as it was.
          if (p.clientWidth > before + 1) {
            s.style.minWidth = ''; s.setAttribute('data-alm-plot-nofit', '1');
            if (fresh) { p.style.overflowX = had; p.removeAttribute('data-alm-plot-scroll'); }
          }
        } else if (p.getAttribute('data-alm-plot-scroll') === '1') {
          s.style.minWidth = ''; p.style.overflowX = ''; p.removeAttribute('data-alm-plot-scroll');
        }
      }
    } finally { busy = false; }
  }
  function later() { clearTimeout(timer); timer = setTimeout(fit, 120); }
  window.addEventListener('resize', later);
  if (window.MutationObserver) {
    var start = function () { new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); fit(); };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }
})();
