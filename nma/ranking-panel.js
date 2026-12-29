/* nma/ranking-panel.js
 * Ranking probabilities for a network that allow for the uncertainty in tau2.
 *
 * The usual multivariate normal ranking uses one estimated tau2, as if it were known. Here each draw first
 * takes a tau2 from the distribution that the generalised Q statistic gives it (nma/prediction-panel.js), then the effects given that
 * tau2. The tau2 values are taken at evenly spaced quantiles, the normal draws from a fixed seed: the same data give the same table.
 *
 * Browser: window.AlmNmaRanking; Node: module.exports (needs AlmNmaMultiarm and AlmNmaPrediction).
 */
(function (global) {
  "use strict";
  var api = {}, N = 20000;
  function draws(n, K, seed) {   // n x K standard normal draws (mulberry32, Box-Muller)
    var a = seed >>> 0, z = new Float64Array(n * K);
    function u() { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    for (var i = 0; i < z.length; i++) z[i] = Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
    return z;
  }
  function chol(C) {
    var n = C.length, L = C.map(function (r) { return r.map(function () { return 0; }); });
    for (var i = 0; i < n; i++) for (var j = 0; j <= i; j++) { var s = C[i][j]; for (var k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 0)) : (L[j][j] > 0 ? s / L[j][j] : 0); }
    return L;
  }
  // mix: [{ p, d, C }] (d, C: effects against the reference, first in the order). Returns P[treatment][rank], rank 0 = best.
  api.probabilities = function (mix, z, smaller) {
    var K = mix[0].d.length, n = z.length / K, T = K + 1, P = [], m, i, k, x = new Float64Array(T), sg = smaller ? 1 : -1, c = 0, at = -1, L, d;
    for (i = 0; i < T; i++) P.push(new Array(T).fill(0));
    for (m = 0; m < n; m++) {
      var u = (m + 0.5) / n;   // draw m uses the component that holds this quantile
      while (at < 0 || (c < u && at < mix.length - 1)) { at++; c += mix[at].p; L = null; }
      if (!L) { L = chol(mix[at].C); d = mix[at].d; }
      x[0] = 0; for (i = 0; i < K; i++) { var s = d[i], Li = L[i]; for (k = 0; k <= i; k++) s += Li[k] * z[m * K + k]; x[i + 1] = sg * s; }
      for (i = 0; i < T; i++) { var r = 0; for (k = 0; k < T; k++) if (x[k] < x[i] || (x[k] === x[i] && k < i)) r++; P[i][r]++; }
    }
    return P.map(function (r) { return r.map(function (y) { return y / n; }); });
  };
  function sucra(p) { var s = 0, c = 0; for (var i = 0; i < p.length - 1; i++) { c += p[i]; s += c; } return s / (p.length - 1); }

  // rows as the page passes them to its engine. opts: ref, smaller (default true: a smaller effect is better), draws, seed.
  api.analyse = function (rows, opts) {
    opts = opts || {};
    var n = opts.draws == null ? N : opts.draws, seed = opts.seed == null ? 20261223 : opts.seed;
    if (!Number.isSafeInteger(n) || n < 1 || n > 1000000) throw new Error("draws must be an integer from 1 to 1000000.");
    var E = global.AlmNmaMultiarm, Pr = global.AlmNmaPrediction; if (!E || !Pr) throw new Error("the network engine is not loaded.");
    var r = Pr.analyse(rows, { ref: opts.ref }), f = E.fit(rows, { model: "re", method: "DL", ref: opts.ref || undefined }), asm = E.assemble(E.buildStudies(rows).studies, f.treatments, f.refTreat);
    var grid = Pr.tauGrid(asm, asm.y || asm.Y, f.df).filter(function (g) { return g.p > 0; }), K = r.treatments.length - 1, z = draws(n, K, seed), smaller = opts.smaller !== false;
    var A = api.probabilities(grid, z, smaller), B = api.probabilities([{ p: 1, d: f.d, C: f.cov }], z, smaller);
    var out = r.treatments.map(function (t, i) { return { treatment: t, best: A[i][0], sucra: sucra(A[i]), ranks: A[i], plainBest: B[i][0], plainSucra: sucra(B[i]), plainRanks: B[i] }; });
    return { rows: rows, base: r, smaller: smaller, k: r.k, multiArm: r.multiArm, tau2: r.tau2, treatments: out, draws: n };
  };

  api.rScript = function (r) {
    // the lines that build the distribution of tau2 are the same as for the prediction intervals
    var L = global.AlmNmaPrediction.rScript(r.base).split("\n"), cut = L.findIndex(function (x) { return x.indexOf("L <- t(combn") === 0; });
    if (cut < 0) throw new Error("the R code of the prediction panel has changed.");
    var v = function (k) { return r.treatments.map(function (t) { return t[k]; }).join(", "); };
    return ["# Ranking probabilities averaged over the distribution of tau^2 given by the generalised Q statistic. Base R only."].concat(L.slice(1, cut), [
      "set.seed(1); n <- 1e5; z <- matrix(rnorm(n * K), n); at <- pmin(findInterval((seq_len(n) - 0.5) / n, cumsum(p)) + 1, length(p))",
      "x <- matrix(0, n, K + 1); for (i in unique(at)) { j <- at == i; x[j, -1] <- sweep(z[j, , drop = FALSE] %*% chol(g[[i]]$P), 2, g[[i]]$b, `+`) }",
      "rk <- t(apply(" + (r.smaller ? "x" : "-x") + ", 1, rank))   # rank 1 = best: a " + (r.smaller ? "smaller" : "larger") + " effect is better",
      "res <- data.frame(treatment = trt, best = colMeans(rk == 1), sucra = (K + 1 - colMeans(rk)) / K); print(res, digits = 4, row.names = FALSE)",
      "page <- cbind(best = c(" + v("best") + "), sucra = c(" + v("sucra") + "))",
      "# both use random draws, so they agree to about 0.01, not exactly",
      "dif <- max(abs(as.matrix(res[, -1]) - page)); cat(if (dif < 0.02) \"MATCH\" else \"MISMATCH\", \": largest difference from the page,\", format(dif, digits = 2), \"\\n\")",
      "# The comparison column uses the full covariance at one DL estimate of tau^2.",
      "# It is not netmeta::rankogram's independent-treatment ranking model."]).join("\n") + "\n";
  };
  function q(s) { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) || s[0] === "'" ? '"' + s.replace(/"/g, '""') + '"' : s; }
  api.csv = function (r) {
    return ["treatment,P(best),SUCRA,P(best) one tau2,SUCRA one tau2," + r.treatments.map(function (_, i) { return "P(rank " + (i + 1) + ")"; }).join(",")].concat(r.treatments.map(function (t) {
      return [q(t.treatment), t.best, t.sucra, t.plainBest, t.plainSucra].concat(t.ranks).join(","); })).join("\n") + "\n";
  };
  api._draws = draws;

  function mount() {
    var doc = global.document, host = doc.getElementById("alm-ranking"); if (!host || host.firstChild) return;
    host.innerHTML = '<h2 id="rk-title">Ranking that allows for uncertain heterogeneity</h2>' +
      '<p class="note">How sure can we be which treatment is best? These probabilities average over the distribution of τ² given by the generalised Q statistic, allowing for uncertainty in heterogeneity. The comparison uses one DerSimonian–Laird estimate of τ² and the full covariance of the effects. Uses the data, reference and direction above; always a random-effects analysis. At least 2 degrees of freedom for heterogeneity are needed. A high rank does not mean a large or a certain benefit: read it with the league table.</p>' +
      '<div class="actions"><button type="button" id="rk-run" class="secondary">Calculate ranking</button><button type="button" id="rk-csv" class="secondary" disabled>Download ranking (CSV)</button></div>' +
      '<p id="rk-status" role="status" aria-live="polite" class="note">Not calculated.</p><div id="rk-out" hidden>' +
      '<div class="table-wrap" tabindex="0" role="region" aria-label="Table of ranking probabilities"><table id="rk-table"><caption>Random effects, highest SUCRA first</caption><thead><tr><th scope="col">Treatment</th><th scope="col">Probability of being best</th><th scope="col">Same, one τ² (DL)</th><th scope="col">SUCRA</th><th scope="col">Same, one τ² (DL)</th></tr></thead><tbody id="rk-body"></tbody></table></div>' +
      '<p class="note">From 20,000 random draws with a fixed seed; differences of less than 1 percentage point can be noise.</p>' +
      '<details><summary>R code that reproduces this</summary><pre tabindex="0" style="white-space:pre-wrap;font-size:0.78rem;overflow-x:auto"><code id="rk-r"></code></pre></details></div>';
    var $ = function (id) { return doc.getElementById(id); }, last = null, pc = function (x) { return (100 * x).toFixed(1) + "%"; };
    function clear(m) { last = null; $("rk-out").hidden = true; $("rk-body").innerHTML = ""; $("rk-r").textContent = ""; $("rk-csv").disabled = true; $("rk-status").textContent = m || "Inputs changed. Calculate again."; }
    $("rk-run").addEventListener("click", function () {
      clear("Calculating.");
      var val = function (id) { var e = $(id); return e ? e.value : ""; };
      try {
        if (typeof global.__almNmaCompute !== "function") throw new Error("the page's analysis is not available.");
        var base = global.__almNmaCompute(val("f-data"), val("f-ref"), { tau: "DL", randomCi: "classic" });
        if (!base || !base.rows || !base.rows.length) throw new Error((base && base.error) || "the page has no usable data.");
        last = api.analyse(base.rows, { ref: val("f-ref"), smaller: val("f-dir") !== "undesirable" });
      } catch (e) { clear("Not calculated: " + e.message); return; }
      last.treatments.slice().sort(function (a, b) { return b.sucra - a.sucra; }).forEach(function (t) {
        var tr = doc.createElement("tr");
        [t.treatment, pc(t.best), pc(t.plainBest), pc(t.sucra), pc(t.plainSucra)].forEach(function (x, i) { var e = doc.createElement(i ? "td" : "th"); if (!i) e.scope = "row"; e.textContent = x; tr.appendChild(e); });
        $("rk-body").appendChild(tr);
      });
      $("rk-r").textContent = api.rScript(last); $("rk-out").hidden = false; $("rk-csv").disabled = false;
      $("rk-status").textContent = last.k + " trials (" + last.multiArm + " multi-arm), " + last.treatments.length + " treatments. A " + (last.smaller ? "smaller" : "larger") + " effect is better.";
    });
    $("rk-csv").addEventListener("click", function () {
      if (!last) return; var a = doc.createElement("a"); a.href = URL.createObjectURL(new Blob([api.csv(last)], { type: "text/csv;charset=utf-8" })); a.download = "nma-ranking.csv"; doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    var stale = function (ev) { if (ev && ev.target && /^f-/.test(ev.target.id || "") && last) clear(); };
    doc.addEventListener("input", stale, true); doc.addEventListener("change", stale, true);
    var league = $("league-host");
    if (league && typeof MutationObserver === "function") new MutationObserver(function () { if (last) clear(); }).observe(league, { childList: true, subtree: true });
  }
  api.mount = mount;

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNmaRanking = api;
  if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount(); }
})(typeof window !== "undefined" ? window : globalThis);
