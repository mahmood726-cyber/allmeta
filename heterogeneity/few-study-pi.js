/* Few-study prediction interval (and CI) for the heterogeneity page: CD-Edgington predictive distribution (PCD-full),
 * Kronthaler & Held, arXiv:2510.13216 (prediction) and arXiv:2510.12301 (estimation); engine shared/cd-edgington.js, seeded Monte Carlo.
 * Shown on request (it costs a few hundred ms), for 3 to 20 studies, beside the page's own t-based PI. The coverage figures in the note
 * come from benchmark/beyond-r/few-study-ci/ (simulation, not a guarantee for real data). */
(function () {
  "use strict";
  if (typeof document === "undefined" || typeof document.getElementById !== "function") return;
  var Ed = window.AlmCdEdgington, get = window._almLastStudies; if (!Ed || typeof get !== "function") return;
  var mount = document.getElementById("fewpi-mount"); if (!mount) return;
  var B = 5000, SEED = 20261221, MIN_K = 3, MAX_K = 20, shownKey = null;
  mount.innerHTML = '<details><summary>Few-study prediction interval (Edgington confidence distribution)</summary>' +
    '<p class="hint">With few studies and moderate heterogeneity the usual t-based prediction interval is too narrow: in a simulation of 50 settings (k = 3 to 10, two designs) the t(k&minus;1) interval on the unadjusted model SE covered 0.86 to 0.94 of new true effects at k &ge; 5 and I&sup2; of 30 to 60% (nominal 0.95; 4000 simulated datasets per setting). Above 10 studies neither interval was simulated. The interval below, built from the Edgington confidence distribution, covered 0.93 to 0.95 in those settings (1000 datasets per setting), at the price of a wider interval (about 10 to 26% there). It is a Monte Carlo result: it uses ' + B + ' seeded draws, so it is reproducible, with about 1% sampling noise in its ends. Not validated against an R package (no R implementation is known to be released); the engine follows the arXiv papers.</p>' +
    '<button type="button" id="fewpi-run">Compute few-study interval</button> <span id="fewpi-status" role="status" class="hint"></span><div id="fewpi-out" aria-live="polite"></div></details>';
  var btn = document.getElementById("fewpi-run"), st = document.getElementById("fewpi-status"), out = document.getElementById("fewpi-out");
  function fmt(x) { return (Math.abs(x) >= 100 ? x.toFixed(1) : x.toFixed(3)); }
  function key(S) { return JSON.stringify(S.map(function (s) { return [s.est, s.v]; })); }
  function clear() { out.textContent = ""; st.textContent = ""; shownKey = null; }
  btn.addEventListener("click", function () {
    var S = get() || [], k = S.length; clear();
    if (k < MIN_K) { st.textContent = "Needs at least " + MIN_K + " studies."; return; }
    if (k > MAX_K) { st.textContent = "This method is slow above " + MAX_K + " studies and was simulated only for 3 to 10; use the interval above."; return; }
    var r;
    try { r = Ed.cdEdgington(S.map(function (s) { return s.est; }), S.map(function (s) { return s.v; }), { B: B, seed: SEED, predict: true }); }
    catch (e) { st.textContent = "Could not compute: " + e.message; return; }
    shownKey = key(S);
    out.innerHTML = '<p><strong>95% prediction interval (Edgington): [' + fmt(r.piLo) + ', ' + fmt(r.piHi) + ']</strong></p>' +
      '<p>Pooled effect (Edgington confidence distribution): ' + fmt(r.estimate) + ', 95% CI [' + fmt(r.lo) + ', ' + fmt(r.hi) + '] &middot; &tau;&sup2; median ' + fmt(r.tau2Median) + ' (95% interval ' + fmt(r.tau2Lo) + ' to ' + fmt(r.tau2Hi) + ')</p>' +
      '<p class="hint">' + k + ' studies, ' + B + ' draws, seed ' + SEED + '. On the effect scale of the pasted data.</p>';
  });
  // a result belongs to the data it was computed from: remove it as soon as the data change
  if (typeof setInterval === "function") setInterval(function () { if (shownKey !== null && key(get() || []) !== shownKey) clear(); }, 500);
})();
