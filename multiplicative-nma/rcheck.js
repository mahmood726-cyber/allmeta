/* multiplicative-nma/rcheck.js -- the page's two R user paths (app-local).
 * "Download R script" and "Verify in R (WebR)" run the SAME script, built from the inputs the page last
 * analysed (window.AlmRCheck.set(state) is called by the page's run()). The script recomputes every
 * displayed number in R, prints page value, R value and absolute difference, and ends with MATCH n/n or
 * MISMATCH. WebR runs through the unchanged shared/webr-runner.js (site-pinned packages, SHA-256 checked).
 */
(function (global) {
  "use strict";
  var FILENAME = "multiplicative-nma-check.R", PKGS = ["netmeta"], PKG_NOTE = "R netmeta (common-effect NMA) plus base-R PM/AIC";
  // ---- shared by this page's two R paths (download + in-page WebR); app-local copy ----
  var state = null, busy = false, gen = 0;   // gen: bumped on every set(), so a late R result can be recognised as stale
  function rnum(x) { return typeof x !== "number" || isNaN(x) ? "NA" : isFinite(x) ? String(x) : (x > 0 ? "Inf" : "-Inf"); }
  function rstr(s) { return JSON.stringify(String(s)); }
  function rvec(a, f) { return "c(" + a.map(f || rnum).join(", ") + ")"; }
  var HEAD = [
    "options(warn = 1, width = 250)",
    "cat(R.version.string, \"\n\")",
    ".chk <- data.frame(quantity = character(), page = numeric(), R = numeric(), tol = numeric(), stringsAsFactors = FALSE)",
    "# chk(): one displayed quantity -- the page's full-precision value, R's value, and the tolerance it must meet.",
    "# rel is relative and k is the quantity's power of the effect unit (1: effects, SEs, CI bounds; 2: tau^2;",
    "# 0: unit-free). The tolerance is rel * min(max(|R|, .u^k), max(1, .u^k)), where .u is the data's own effect",
    "# unit (set below): relative to the quantity, floored at its unit so that a zero is still checked, and never",
    "# looser than an absolute rel while .u <= 1 (if .u^k is not a finite positive double, rel * |R|). rel = 0 is",
    "# exact; tol, when given, is used as it is.",
    ".u <- 1",
    "chk <- function(quantity, page, r, rel, k = 0, tol = NULL) {",
    "  r <- if (length(r) == 1 && is.numeric(r)) as.numeric(r) else NA_real_",
    "  fl <- .u^k",
    "  if (is.null(tol)) tol <- if (rel == 0) 0 else rel * (if (is.finite(fl) && fl > 0) min(max(abs(r), fl), max(1, fl)) else abs(r))",
    "  # an infinite R value (e.g. tau^2 overflowing a double) is matched only by the same infinity, never within Inf",
    "  if (!is.finite(tol)) tol <- 0",
    "  .chk[nrow(.chk) + 1, ] <<- list(quantity, as.numeric(page), r, tol)",
    "}"
  ];
  var FOOT = [
    "# identical infinities (e.g. a log-likelihood at Q = 0) agree; anything else infinite does not",
    ".chk$abs_diff <- ifelse(is.infinite(.chk$page) & .chk$page == .chk$R & !is.na(.chk$R), 0, abs(.chk$page - .chk$R))",
    ".chk$ok <- !is.na(.chk$abs_diff) & .chk$abs_diff <= .chk$tol",
    "print(.chk, digits = 10, row.names = FALSE)",
    ".n <- nrow(.chk); .m <- sum(.chk$ok)",
    "# Honest verdict: MATCH only when R ran to the end AND every compared quantity is within its tolerance.",
    "if (!isTRUE(.done) || .n == 0) cat(sprintf(\"MISMATCH %d/%d (R did not complete the check)\n\", .m, .n)) else",
    "  if (.m == .n) cat(sprintf(\"MATCH %d/%d\n\", .m, .n)) else cat(sprintf(\"MISMATCH %d/%d\n\", .m, .n))"
  ];
  function wrap(header, body) {
    return header.concat(HEAD, [".done <- tryCatch({"], body.map(function (l) { return "  " + l; }),
      ["  TRUE", "}, error = function(e) { cat(\"R ERROR:\", conditionMessage(e), \"\n\"); FALSE })"], FOOT).join("\n") + "\n";
  }
  function el(id) { return document.getElementById(id); }
  function setStatus(t) { var s = el("rcheck-status"); if (s) s.textContent = t; }
  function mount(after) {
    if (typeof document === "undefined" || el("rcheck-panel")) return;
    var host = document.querySelector(after);
    if (!host) return;
    var sec = document.createElement("section");
    sec.className = "panel"; sec.id = "rcheck-panel"; sec.style.gridColumn = "1 / -1";
    sec.setAttribute("aria-label", "Check this result in R");
    sec.innerHTML = '<h2>Check in R</h2>' +
      '<p class="hint" style="margin:0 0 0.5rem">Both buttons use the same R script, generated from the inputs this page last analysed. It recomputes every displayed number with ' + PKG_NOTE + ', prints each next to the page\'s value and the absolute difference, and ends with <code>MATCH n/n</code> or <code>MISMATCH</code>.</p>' +
      '<div style="display:flex;gap:0.5rem;flex-wrap:wrap">' +
      '<button type="button" id="btn-rscript" class="ghost">Download R script</button>' +
      '<button type="button" id="btn-verify-r" class="ghost">Verify in R (WebR)</button></div>' +
      '<p id="rcheck-status" class="hint" role="status" aria-live="polite" style="margin:0.5rem 0 0"></p>' +
      '<p id="rcheck-verdict" style="margin:0.4rem 0 0;font-weight:600"></p>' +
      '<pre id="rcheck-out" style="display:none;max-height:28rem;overflow:auto;font-size:0.78rem;white-space:pre;background:var(--accent-soft,#eef3f8);padding:0.6rem;border-radius:4px"></pre>';
    host.parentNode.insertBefore(sec, host.nextSibling);
    el("btn-rscript").addEventListener("click", download);
    el("btn-verify-r").addEventListener("click", verify);
    refresh();
  }
  function refresh() {
    var ok = !!state;
    ["btn-rscript", "btn-verify-r"].forEach(function (id) { var b = el(id); if (b) b.disabled = !ok || (id === "btn-verify-r" && busy); });
    if (!ok) setStatus("Run an analysis first: there is nothing to check in R yet.");
  }
  function set(s) {
    state = s || null; gen++;
    if (typeof document === "undefined") return;
    var o = el("rcheck-out"), v = el("rcheck-verdict");
    if (o) { o.style.display = "none"; o.textContent = ""; }
    // XREV-631 A3: tell the user to press Verify again only when there is an analysis to verify (the button is enabled)
    if (v) v.textContent = busy ? "The inputs changed while R was running; the result will be discarded." + (state ? " Press Verify in R again for the current analysis." : "") : "";
    if (!busy) setStatus("");
    refresh();
  }
  function current() { return state ? buildScript(state) : null; }
  function download() {
    var txt = current(); if (!txt) return;
    var blob = new Blob([txt], { type: "text/x-r;charset=utf-8" });
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = FILENAME;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 0);
    setStatus("Downloaded " + FILENAME + ": run it with Rscript --vanilla " + FILENAME + (PKGS.length ? " (needs " + PKGS.join(", ") + ")." : " (base R only)."));
  }
  async function verify() {
    var txt = current(); if (!txt || busy) return;
    var o = el("rcheck-out"), v = el("rcheck-verdict");
    if (!global.AlmWebR || typeof global.AlmWebR.runR !== "function") {
      v.textContent = "WebR could not be loaded on this page, so R was not run. Use Download R script instead.";
      return;
    }
    busy = true; refresh(); v.textContent = ""; o.style.display = "none";
    var g0 = gen, stale = function () { return gen !== g0; };
    try {
      var r = await global.AlmWebR.runR({ script: txt, packages: PKGS, onStatus: function (t) { if (!stale()) setStatus(t); } });
      if (stale()) {
        // R ran on an analysis the page no longer shows: never report its verdict next to the current one.
        v.textContent = "R finished on an earlier analysis: the inputs changed while R was running, so that result was discarded." + (state ? " Press Verify in R again." : "");
        setStatus("");
        return;
      }
      if (!r.ok) {
        var missing = /Package not in pinned repository: (\S+)/.exec(r.error || "");
        v.textContent = missing
          ? "R was not run: package " + missing[1] + " is not available in this site's WebR. Use Download R script and run it in R."
          : "R was not run: " + r.error;
        setStatus("");
        return;
      }
      var vers = Object.keys(r.versions || {}).map(function (k) { return k === "R" ? r.versions[k] : k + " " + r.versions[k]; }).join(", ");
      o.textContent = "# WebR session: " + vers + "\n" + r.stdout;
      o.style.display = "block";
      var line = r.stdout.split(/\r?\n/).filter(function (l) { return /^(MATCH|MISMATCH) /.test(l); }).pop();
      v.textContent = line ? "R (WebR): " + line : "R (WebR) printed no MATCH/MISMATCH line: the check did not complete.";
      setStatus("R finished (" + vers + ").");
    } catch (e) {
      // XREV-631 A3: an error from a run the user has since superseded belongs to the earlier analysis too
      v.textContent = stale()
        ? "R stopped on an earlier analysis: the inputs changed while R was running, so that error was discarded." + (state ? " Press Verify in R again." : "")
        : "R was not run: " + (e && e.message ? e.message : String(e));
    } finally { busy = false; refresh(); }
  }

  // state: { rows: [{trtA,trtB,yi,sei}], treatments: [ref first], exp: bool, page: <AlmMultiplicativeNMA.fit result> }
  function buildScript(s) {
    var p = s.page, tr = s.treatments, body = [
      "suppressPackageStartupMessages(library(netmeta))",
      "cat(\"netmeta\", as.character(packageVersion(\"netmeta\")), \"(the pack validates against 3.7-0)\n\")",
      "# One row per contrast as analysed by the page: yi = effect of trtB relative to trtA (analysis scale).",
      "d <- data.frame(",
      "  trtA = " + rvec(s.rows.map(function (r) { return r.trtA; }), rstr) + ",",
      "  trtB = " + rvec(s.rows.map(function (r) { return r.trtB; }), rstr) + ",",
      "  yi   = " + rvec(s.rows.map(function (r) { return r.yi; })) + ",",
      "  sei  = " + rvec(s.rows.map(function (r) { return r.sei; })) + ", stringsAsFactors = FALSE)",
      "trts <- " + rvec(tr, rstr) + "   # page order, reference first",
      "ref <- trts[1]; n <- nrow(d); p <- length(trts) - 1",
      "# The effect unit of these data: the power of two nearest the RMS SE. netmeta is not unit-free (with effects",
      "# x1e-8 its solve() is singular), so R fits the data divided by .u -- exact in floating point -- and converts",
      "# the results back; the tolerances in chk() are relative to each quantity at this unit.",
      "# (computed relative to the largest SE, so no square can overflow or underflow)",
      ".u <- local({ m <- max(d$sei); 2^round(log2(m) + 0.5 * log2(mean((d$sei / m)^2))) })",
      "if (!(is.finite(.u) && .u > 0)) stop(\"the SEs have no finite positive unit\")",
      "dn <- d; dn$yi <- d$yi / .u; dn$sei <- d$sei / .u",
      "# Each contrast is its own two-arm study (the page treats contrasts as independent).",
      "nm <- suppressWarnings(netmeta(TE = dn$yi, seTE = dn$sei, treat1 = dn$trtB, treat2 = dn$trtA, studlab = paste0(\"c\", seq_len(n)),",
      "  common = TRUE, random = FALSE, reference.group = ref, sm = \"MD\"))",
      "Q <- nm$Q; df <- nm$df.Q; phi <- if (df > 0) Q / df else 1",
      "tq <- if (df > 0) qt(0.975, df) else qnorm(0.975)",
      "cat(sprintf(\"netmeta common effect: Q = %.6f on %d df, phi = %.6f\n\", Q, df, phi))",
      "chk(\"contrasts n\", " + rnum(p.n) + ", n, 0)",
      "chk(\"basic parameters p\", " + rnum(p.p) + ", p, 0)",
      "chk(\"Q\", " + rnum(p.Q) + ", Q, 1e-9)",
      "chk(\"df\", " + rnum(p.df) + ", df, 0)",
      "chk(\"phi = Q/df\", " + rnum(p.phi) + ", phi, 1e-9)",
      "# exp-scale rows: relative to exp(effect); the page shows exp(effect) to 3 dp, so no row is looser than 5e-4",
      "etol <- function(rel, x) min(5e-4, rel * exp(x))",
      "chk(\"I^2 (fraction)\", " + rnum(p.I2) + ", if (df > 0) max(0, (Q - df) / Q) else 0, 1e-9)"
    ];
    tr.slice(1).forEach(function (t, i) {
      var e = p.effects[t], T = rstr(t);
      body.push(
        "est <- nm$TE.common[" + T + ", ref] * .u; seFE <- nm$seTE.common[" + T + ", ref] * .u; se <- seFE * sqrt(phi)",
        "lo <- if (df > 0) est - tq * se else nm$lower.common[" + T + ", ref] * .u; hi <- if (df > 0) est + tq * se else nm$upper.common[" + T + ", ref] * .u",
        "chk(" + rstr(t + " vs " + tr[0] + " estimate") + ", " + rnum(e.estimate) + ", est, 1e-9, 1)",
        "chk(" + rstr(t + " SE (fixed)") + ", " + rnum(e.seFE) + ", seFE, 1e-9, 1)",
        "chk(" + rstr(t + " SE (mult.)") + ", " + rnum(e.se) + ", se, 1e-9, 1)",
        "chk(" + rstr(t + " CI lower") + ", " + rnum(e.ciLo) + ", lo, 1e-9, 1)",
        "chk(" + rstr(t + " CI upper") + ", " + rnum(e.ciHi) + ", hi, 1e-9, 1)");
      if (s.exp) body.push(
        "chk(" + rstr("exp " + t + " estimate") + ", " + rnum(Math.exp(e.estimate)) + ", exp(est), tol = etol(1e-9, est))",
        "chk(" + rstr("exp " + t + " CI lower") + ", " + rnum(Math.exp(e.ciLo)) + ", exp(lo), tol = etol(1e-9, lo))",
        "chk(" + rstr("exp " + t + " CI upper") + ", " + rnum(Math.exp(e.ciHi)) + ", exp(hi), tol = etol(1e-9, hi))");
    });
    if (p.prefer !== "not-estimable" && p.prefer !== "degenerate") body.push(
      "# Additive (Paule-Mandel) comparison and AIC: netmeta has no network PM estimator, so (as in the pack's",
      "# validation) they are recomputed in base R on the contrast incidence design: PM tau^2 solves the",
      "# generalised Q = n - p; log-likelihoods are Gaussian with v + tau^2 (additive) and (Q/n) v (multiplicative),",
      "# each at its own maximum: the additive one at the ML tau^2, found on a fine log grid and refined by optimize().",
      "# Solved on the data divided by .u, so tau^2 is .u^2 times the root, and each log-likelihood is the one on the",
      "# divided data minus n log(.u).",
      "X <- matrix(0, n, p)",
      "for (i in seq_len(n)) { a <- match(d$trtA[i], trts); b <- match(d$trtB[i], trts)",
      "  if (a > 1) X[i, a - 1] <- -1; if (b > 1) X[i, b - 1] <- 1 }",
      "y <- dn$yi; v <- dn$sei^2",
      "Qat <- function(t2) { f <- lm.wfit(X, y, 1 / (v + t2)); sum(f$weights * f$residuals^2) }",
      "dfpm <- max(1, n - p)",
      "# The root is bracketed from the data's own scale (the mean sampling variance) and solved on log(tau^2), so",
      "# uniroot's tolerance is relative to the root, not to the width of a fixed bracket. The bracket is searched on",
      "# the same log scale, so uniroot is given exactly the end points whose signs were checked.",
      "tau2n <- if (Qat(0) <= dfpm) 0 else { fpm <- function(lt) Qat(exp(lt)) - dfpm; llo <- lhi <- log(mean(v))",
      "  while (fpm(lhi) > 0) { lhi <- lhi + log(2); if (lhi > 700) stop(\"Paule-Mandel tau^2 could not be bracketed\") }",
      "  while (fpm(llo) <= 0) { llo <- llo - log(2); if (llo < -740) stop(\"Paule-Mandel tau^2 could not be bracketed\") }",
      "  exp(uniroot(fpm, c(llo, lhi), tol = 1e-13, maxiter = 10000)$root) }",
      "tau2 <- tau2n * .u * .u",
      "llAt <- function(t2) { f <- lm.wfit(X, y, 1 / (v + t2)); sum(dnorm(y, y - f$residuals, sqrt(v + t2), log = TRUE)) }",
      "gr <- log(mean(v)) + seq(-21, log(1024 * max(1, tau2n / mean(v))), by = 0.25); lg <- vapply(gr, function(u) llAt(exp(u)), 0)",
      "o <- optimize(function(u) llAt(exp(u)), gr[which.max(lg)] + c(-0.5, 0.5), maximum = TRUE, tol = 1e-10)",
      "ffe <- lm.wfit(X, y, 1 / v)",
      "llAdd <- max(llAt(0), llAt(tau2n), o$objective) - n * log(.u)",
      "llMult <- sum(dnorm(y, y - ffe$residuals, sqrt((Q / n) * v), log = TRUE)) - n * log(.u)",
      "aicAdd <- -2 * llAdd + 2 * (p + 1); aicMult <- -2 * llMult + 2 * (p + 1); dA <- aicAdd - aicMult",
      "verdict <- if (dA >= 2) 1 else if (dA <= -2) -1 else 0",
      "cat(sprintf(\"PM tau^2 = %.6f, AICadd = %.4f, AICmult = %.4f\n\", tau2, aicAdd, aicMult))",
      "chk(\"additive PM tau^2\", " + rnum(p.additive.tau2) + ", tau2, 1e-6, 2)",
      "chk(\"AIC additive\", " + rnum(p.additive.aic) + ", aicAdd, 1e-6)",
      "chk(\"AIC multiplicative\", " + rnum(p.multiplicative.aic) + ", aicMult, 1e-6)",
      // the verdict line displays res.aicDiff itself (Delta AIC), so it is checked as stored (XREV-631 finding 1)
      "chk(\"Delta AIC (additive - multiplicative)\", " + rnum(p.aicDiff) + ", dA, 1e-6)",
      "chk(\"verdict (1 mult, 0 comparable, -1 additive)\", " + rnum(({ multiplicative: 1, comparable: 0, additive: -1 })[p.prefer]) + ", verdict, 0)"
    );
    if (p.prefer === "degenerate") body.push('cat("AIC comparison unavailable on the page: degenerate likelihood; AIC not checked.\\n")');
    return wrap([
      "# Ahmadmeta multiplicative-nma page: R check of the numbers the page displayed.",
      "# Generated by multiplicative-nma/rcheck.js from the page's current inputs.",
      "# Run: Rscript --vanilla " + FILENAME + "   (needs netmeta)"
    ], body);
  }

  var api = { set: set, buildScript: buildScript, script: current, mount: mount, _state: function () { return state; } };
  global.AlmRCheck = api;
  if (typeof document !== "undefined") {
    if (document.readyState !== "loading") mount("main > section.panel:last-of-type");
    else document.addEventListener("DOMContentLoaded", function () { mount("main > section.panel:last-of-type"); });
  }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
