/* Pure page-local presentation decisions, shared by UI and Node tests. */
(function (g) {
  'use strict';
  function sweepStatus(parsed, res) {
    if (res && res.status === 'ok') return 'Sweep not run for the current data.';
    return (parsed && parsed.rows.length >= 2 ? 'Main bivariate fit refused; a sweep can replace the input covariances. ' : 'Sweep unavailable: ') + (res ? res.reason : 'no data');
  }
  function buildIdentity(sha) { return typeof sha === 'string' && /^[a-f0-9]{40}$/i.test(sha) && !/^0+$/.test(sha) ? sha : null; }
  function exportResults(s, last, meta) {
    return { _schema: 'multivariate-ma-plus-export-v1', build: meta.build,
      analysis: { status: s.res ? s.res.status : 'refused', reason: s.res && s.res.reason || null },
      rawInput: meta.rawInput, methodsText: meta.methodsText, resultsText: meta.resultsText, input: s.parsed && { mode: s.parsed.mode, rhoW: s.parsed.rhoW, outcomes: s.parsed.outcomes, rows: s.parsed.rows, omitted: s.parsed.omitted },
      result: last, univariate: s.res && s.res.univariate || null, varRatio: s.res && s.res.varRatio || null,
      sweep: s.sweep && s.sweep.map(function (x) { return x.status === 'ok' ? { rhoW: x.rhoW, status: 'ok', mu: x.fit.mu, muSE: x.fit.muSE, muVcov: x.fit.muVcov, G: x.fit.G, rho: x.fit.rho, logLik: x.fit.logLik, z: x.tests.map(function (t) { return t.z; }), p: x.tests.map(function (t) { return t.p; }), boundary: x.boundary, optimizer: x.fit.optimizer, diagnostic: x.fit.diagnostic } : x; }) || null };
  }
  function copyStatus(ok) { return ok ? 'Copied' : 'Copy failed; select and copy the text'; }
  // Dependencies are supplied by the page so denied and absent APIs can be tested without a browser.
  async function copyText(text, clipboard, fallback) {
    try { if (clipboard && typeof clipboard.writeText === 'function') { await clipboard.writeText(text); return true; } } catch (error) { /* Try the selected-text fallback. */ }
    try { return fallback() === true; } catch (error) { return false; }
  }
  function studyMarker(label, x, y, ink) {
    var name = ('Study: ' + label).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;').replace(/"/g, '&quot;');
    return "<circle tabindex='0' role='img' aria-label='" + name + "' cx='" + x + "' cy='" + y + "' r='4' fill='#2c5e8a' fill-opacity='0.55' stroke='" + ink + "' stroke-width='0.6'><title>" + name + "</title></circle>";
  }
  var api = { studyMarker: studyMarker, copyText: copyText, copyStatus: copyStatus, sweepStatus: sweepStatus, buildIdentity: buildIdentity, exportResults: exportResults };
  g.AlmMvPageTools = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
