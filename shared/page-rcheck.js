/* shared/page-rcheck.js - "Check in R" panel for a page: download an R script built from what the page currently
 * shows, or run the same script in the browser (WebR via shared/webr-runner.js). The script prints each quantity
 * next to the page's value and ends with MATCH n/n or MISMATCH; shared/parity-badge.js turns that line into a badge.
 *   AlmPageRCheck.attach({ mount, getState, buildScript, filename, packages, hint })
 *   getState()  -> the page's current results object, or null when there is nothing to check
 *   buildScript(state) -> R source text
 *   AlmPageRCheck.PRELUDE: R helper that defines chk(name, r, page, tol) and verdict()
 * A verdict is shown only if the page's results are still those R was given (compared by value). That holds while
 * R is running and after it returns: once a verdict is on screen, any change to getState() (new data, another
 * estimator, a re-run) clears the verdict and output and says "R check out of date ... Press Check in R again",
 * so a green MATCH never stays beside numbers R did not check. The page is re-compared every 400 ms and after
 * every click, input or change event.
 */
(function (global) {
  'use strict';
  var PRELUDE = [
    '.alm <- new.env(); .alm$n <- 0L; .alm$ok <- 0L',
    'chk <- function(name, r, page, tol = 1e-6) {',
    '  d <- abs(r - page); ok <- isTRUE(is.finite(d) && d <= tol)',
    '  .alm$n <- .alm$n + 1L; if (ok) .alm$ok <- .alm$ok + 1L',
    '  cat(sprintf("%-26s R = %-14s page = %-14s |diff| = %-9s %s\\n", name, formatC(r, digits = 8, format = "g"), formatC(page, digits = 8, format = "g"), formatC(d, digits = 2, format = "g"), if (ok) "ok" else "DIFFERS"))',
    '}',
    'verdict <- function() {',
    '  if (.alm$n == 0L) cat("NO CHECKS (nothing on the page to compare)\\n")',
    '  else if (.alm$ok == .alm$n) cat(sprintf("MATCH %d/%d\\n", .alm$ok, .alm$n))',
    '  else cat(sprintf("MISMATCH %d/%d agree\\n", .alm$ok, .alm$n))',
    '}'
  ].join('\n');
  function download(text, name) {
    var url = URL.createObjectURL(new Blob([text], { type: 'text/x-r;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1500);
  }
  function el(tag, attrs, text) { var e = document.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text !== undefined) e.textContent = text; return e; }
  var OUT_OF_DATE = 'R check out of date: the results on the page changed after the last check, so that verdict no longer applies. Press Check in R again.';
  function attach(o) {
    var host = document.querySelector(o.mount); if (!host) return false;
    var bs = 'padding:.4rem .8rem;border:1px solid var(--border);background:var(--panel);color:var(--ink);border-radius:6px;cursor:pointer;font:inherit';
    host.textContent = '';
    host.appendChild(el('h2', { style: 'margin-top:1rem' }, 'Check in R'));
    host.appendChild(el('p', { 'class': 'hint' }, o.hint || 'Runs the same calculation in R (metafor) on the numbers on this page and compares them. First run downloads R into your browser (a few minutes); nothing is uploaded.'));
    var row = el('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap' }), dl = el('button', { type: 'button', id: 'rcheck-dl', style: bs }, 'Download R script'), run = el('button', { type: 'button', id: 'rcheck-webr', style: bs }, 'Check in R (WebR)');
    row.appendChild(dl); row.appendChild(run); host.appendChild(row);
    var status = el('div', { id: 'rcheck-status', 'class': 'note', role: 'status', style: 'margin-top:.4rem' }), out = el('pre', { id: 'rcheck-out', tabindex: '0', 'aria-label': 'R comparison output', style: 'white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.4 ui-monospace,Consolas,monospace;background:var(--input-bg);border:1px solid var(--border);border-radius:6px;padding:.5rem .7rem;max-height:22rem;overflow:auto;display:none' });
    host.appendChild(status); host.appendChild(out);
    var gen = 0, checked = null, key = function (s) { try { return JSON.stringify(s); } catch (e) { return String(Math.random()); } };
    dl.addEventListener('click', function () {
      var st = o.getState(); if (!st) { status.textContent = 'Nothing to check yet: run the analysis first.'; return; }
      download(o.buildScript(st), o.filename || 'allmeta-r-check.R');
      status.textContent = 'R script downloaded. Run it with Rscript --vanilla; its last line says MATCH n/n or MISMATCH.';
    });
    run.addEventListener('click', function () {
      var st = o.getState(); if (!st) { status.textContent = 'Nothing to check yet: run the analysis first.'; return; }
      if (!global.AlmWebR || typeof global.AlmWebR.runR !== 'function') { status.textContent = 'The in-browser R runner did not load; use Download R script instead.'; return; }
      var my = ++gen, k0 = key(st); checked = null; run.disabled = true; out.style.display = 'none'; out.textContent = '';
      global.AlmWebR.runR({ script: o.buildScript(st), packages: o.packages || ['metafor'], onStatus: function (s) { status.textContent = s; } }).then(function (r) {
        run.disabled = false;
        if (my !== gen || key(o.getState()) !== k0) { status.textContent = 'R result discarded: the results on the page changed while R was running. Press Check in R again.'; return; }
        out.style.display = 'block';
        if (!r.ok) { status.textContent = 'WebR failed: ' + r.error; out.textContent = 'WebR error: ' + r.error; return; }
        var last = r.stdout.trim().split(/\r?\n/).pop(), v = r.versions || {};
        status.textContent = 'R (WebR ' + (v.webR || '?') + ', metafor ' + (v.metafor || '?') + '): ' + last; out.textContent = r.stdout; checked = k0;
        if (global.AlmParityBadge && global.AlmParityBadge.attach) global.AlmParityBadge.attach();
      });
    });
    function refresh() {
      if (checked === null || key(o.getState()) === checked) return;
      checked = null; gen++; out.textContent = ''; out.style.display = 'none'; status.textContent = OUT_OF_DATE;
      if (global.AlmParityBadge && global.AlmParityBadge.attach && typeof document !== 'undefined' && !document.querySelector('.alm-parity-badge')) global.AlmParityBadge.attach();
    }
    if (typeof global.setInterval === 'function') global.setInterval(refresh, 400);
    if (typeof document !== 'undefined' && document.addEventListener) ['click', 'input', 'change', 'keyup'].forEach(function (ev) { document.addEventListener(ev, function () { setTimeout(refresh, 0); }, true); });
    return true;
  }
  var api = { attach: attach, PRELUDE: PRELUDE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmPageRCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
