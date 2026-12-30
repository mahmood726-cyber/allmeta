/* km-reconstructor/r-verify.js — app-local R user path for the K-M IPD reconstructor.
 *
 * "Download R script" and "Verify in R (WebR)" run ONE script, generated from the inputs the page has
 * just reconstructed from (the page re-runs first, so script and display agree). The script:
 *   1. rebuilds the analysed curve from the inputs (digitized / registry anchors / fusion, as the page);
 *   2. reconstructs the IPD in R with the method the page used:
 *      - Guyot (the default): R IPDfromKM::preprocess + getIPD on the exact points, scale and at-risk table
 *        the page handed to shared/km-guyot-v1.js (the R package the page is a port of);
 *      - the earlier midpoint heuristic: a base-R re-implementation of it (events from the survival drop
 *        between adjacent curve points, residual fall in the at-risk count as censoring, rows at the
 *        interval midpoint, optional total-events re-split) -- JavaScript's Math.round is floor(x + 0.5);
 *   3. compares R's IPD with the page's IPD (Guyot: row by row, times within 1e-9, status exact; heuristic:
 *      cell by cell), and the displayed N, total events, median and its 95% CI with survival::survfit() on R's IPD.
 * Before this change the script re-ran the heuristic whatever method the page used, so it could not check
 * the Guyot reconstruction at all (KNOWN_BUGS A3; tests/r_verify_guyot.test.cjs).
 * IPDfromKM and survival are not in the site's pinned WebR repository. In WebR the Guyot check therefore
 * ends "NOT CHECKED" (it never substitutes another algorithm); download the script and run it in R.
 * For the heuristic, WebR uses a base-R product-limit estimate with survival's median convention.
 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function rnum(x) { return (x == null || !isFinite(x)) ? "NA" : String(Number(x)); }   // shortest round-trip decimal (exact)
  function rstr(s) { return JSON.stringify(String(s)); }
  function rvecN(a) { return a.length ? "c(" + a.map(rnum).join(", ") + ")" : "numeric(0)"; }   // c() would be NULL
  function pts(name, a) { return name + " <- data.frame(t = " + rvecN(a.map(function (p) { return p.t; })) + ", s = " + rvecN(a.map(function (p) { return p.s; })) + ")"; }

  var R_BODY = [
    "@H ## ---- 1. the analysed curve (as the page builds it) ----",
    "@H fuse <- function(dig, anc) {   # shared/km-fusion-v1.js fuseCurve: anchors authoritative, then monotone repair",
    "@H   anc <- anc[order(anc$t), , drop = FALSE]; dig <- dig[order(dig$t), , drop = FALSE]",
    "@H   keep <- vapply(dig$t, function(t) !any(abs(anc$t - t) < 1e-9), logical(1))",
    "@H   m <- rbind(data.frame(t = anc$t, s = anc$s, a = rep(TRUE, nrow(anc))), data.frame(t = dig$t[keep], s = dig$s[keep], a = rep(FALSE, sum(keep))))",
    "@H   m <- m[order(m$t), , drop = FALSE]; n <- nrow(m)",
    "@H   if (n > 1) for (i in 2:n) if (m$s[i] > m$s[i - 1] && !m$a[i]) m$s[i] <- m$s[i - 1]",
    "@H   if (n > 1) for (i in (n - 1):1) if (!m$a[i] && m$s[i] < m$s[i + 1]) m$s[i] <- m$s[i + 1]",
    "@H   m[, c(\"t\", \"s\")] }",
    "@H curve <- switch(source, registry = anchors, fusion = fuse(digitized, anchors), digitized)",
    "notChecked <- NULL   # set when R cannot run the reference for this method",
    "@G ## ---- 2. the page's Guyot method, reconstructed with R IPDfromKM (the package the page is a port of) ----",
    "@G if (!requireNamespace(\"IPDfromKM\", quietly = TRUE)) {",
    "@G   notChecked <- \"NOT CHECKED: package IPDfromKM is not installed here (in R: install.packages('IPDfromKM')); the Guyot method is checked only against it\"",
    "@G   ipd <- data.frame(time = numeric(0), event = numeric(0))",
    "@G } else {",
    "@G   suppressPackageStartupMessages(library(IPDfromKM))   # 0.1.10 calls dplyr n() unqualified: it must be attached",
    "@G   gp <- data.frame(t = guyotPoints$t, s = guyotPoints$s)",
    "@G   prep <- if (nrow(risk) > 1) IPDfromKM::preprocess(gp, trisk = risk$t, nrisk = risk$n, maxy = guyotMaxy) else",
    "@G     IPDfromKM::preprocess(gp, totalpts = risk$n[1], maxy = guyotMaxy)",
    "@G   g <- suppressWarnings(IPDfromKM::getIPD(prep, armID = 1, tot.events = if (is.na(totEvents)) NULL else totEvents))$IPD",
    "@G   ipd <- data.frame(time = g$time, event = g$status)",
    "@G   cat(\"Reference: IPDfromKM\", as.character(packageVersion(\"IPDfromKM\")), \"preprocess() + getIPD()\\n\")",
    "@G }",
    "@H ## ---- 2. the page's reconstruction heuristic, in base R ----",
    "@H jsround <- function(x) floor(x + 0.5)",
    "@H # JavaScript semantics where survival reaches 0 (0/0 = NaN): Math.max(0, NaN) is NaN, a comparison with NaN is false,",
    "@H # and a loop over NaN subjects adds no rows -- so the page and this script agree on such inputs instead of R stopping",
    "@H jsmax0 <- function(x) if (is.na(x)) NaN else max(0, x)",
    "@H nrows <- function(x) if (is.finite(x) && x > 0) x else 0",
    "@H K <- nrow(curve); nr <- nrow(risk); N0 <- risk$n[1]; d <- numeric(K); cz <- numeric(K); nRisk <- N0",
    "@H for (k in seq_len(K)[-1]) {",
    "@H   tk <- curve$t[k]; idx <- 1",
    "@H   if (nr > 1) for (j in 1:(nr - 1)) if (tk >= risk$t[j] && tk < risk$t[j + 1]) idx <- j",
    "@H   if (tk >= risk$t[nr]) idx <- nr",
    "@H   targetN <- if (idx >= nr) risk$n[nr] else risk$n[idx] + (tk - risk$t[idx]) / (risk$t[idx + 1] - risk$t[idx]) * (risk$n[idx + 1] - risk$n[idx])",
    "@H   dk <- jsmax0(jsround(nRisk * (1 - curve$s[k] / curve$s[k - 1]))); if (isTRUE(dk > nRisk)) dk <- nRisk",
    "@H   ck <- jsmax0(jsround(nRisk - dk - targetN)); if (isTRUE(dk + ck > nRisk)) ck <- jsmax0(nRisk - dk)",
    "@H   d[k] <- dk; cz[k] <- ck; nRisk <- nRisk - dk - ck",
    "@H }",
    "@H if (is.finite(totEvents)) {   # re-split events / censored within each interval to hit the reported total",
    "@H   # intervals the heuristic cannot define (NaN, survival already 0) hold no subjects: leave them out of the",
    "@H   # total and never re-split them, so they cannot turn need into NaN and overwrite the intervals that are defined",
    "@H   need <- min(max(0, jsround(totEvents)), N0) - sum(d[is.finite(d)]); k <- 2",
    "@H   while (k <= K && !isTRUE(need == 0)) {",
    "@H     if (!is.finite(d[k]) || !is.finite(cz[k])) { k <- k + 1; next }",
    "@H     if (isTRUE(need > 0)) { x <- min(need, cz[k]); d[k] <- d[k] + x; cz[k] <- cz[k] - x; need <- need - x }",
    "@H     else if (isTRUE(need < 0)) { x <- min(-need, d[k]); d[k] <- d[k] - x; cz[k] <- cz[k] + x; need <- need + x }",
    "@H     k <- k + 1 } }",
    "@H time <- numeric(0); event <- numeric(0)",
    "@H for (k in seq_len(K)[-1]) { tm <- (curve$t[k - 1] + curve$t[k]) / 2",
    "@H   time <- c(time, rep(tm, nrows(d[k]) + nrows(cz[k]))); event <- c(event, rep(1, nrows(d[k])), rep(0, nrows(cz[k]))) }",
    "@H if (isTRUE(nRisk > 0)) { time <- c(time, rep(curve$t[K], nRisk)); event <- c(event, rep(0, nRisk)) }",
    "@H ipd <- data.frame(time = time, event = event)",
    "## ---- 3. K-M summaries of R's IPD ----",
    "if (nrow(ipd) == 0) {",
    "  kmN <- 0; kmEv <- 0; kmMed <- NA_real_; kmLcl <- NA_real_; kmUcl <- NA_real_; kmWhat <- \"no subjects reconstructed (survfit not called)\"",
    "} else if (requireNamespace(\"survival\", quietly = TRUE)) {",
    "  sf <- survival::survfit(survival::Surv(time, event) ~ 1, data = ipd)",
    "  kmN <- sf$n; kmEv <- sum(sf$n.event); kmMed <- unname(summary(sf)$table[\"median\"])",
    "  kmLcl <- unname(summary(sf)$table[\"0.95LCL\"]); kmUcl <- unname(summary(sf)$table[\"0.95UCL\"])",
    "  kmWhat <- paste(\"survival\", as.character(packageVersion(\"survival\")), \"survfit()\")",
    "} else {",
    "  cat(\"NOTE: package survival is not available here (it is not in the WebR bundle); N, events and median use a base-R\\n\")",
    "  cat(\"NOTE: product-limit estimate with survival's median rule. The downloadable script run in R uses survival::survfit().\\n\")",
    "  ut <- sort(unique(ipd$time)); S <- cumprod(vapply(ut, function(t) { n <- sum(ipd$time >= t); (n - sum(ipd$time == t & ipd$event == 1)) / n }, 0))",
    "  i <- which(S <= 0.5 + sqrt(.Machine$double.eps))[1]",
    "  kmMed <- if (is.na(i)) NA_real_ else if (abs(S[i] - 0.5) < sqrt(.Machine$double.eps) && any(S[-(1:i)] < S[i])) (ut[i] + ut[i + which(S[-(1:i)] < S[i])[1]]) / 2 else ut[i]",
    "  # 95% CI of the median as survfit: log transform, Greenwood variance, the median's 0.5-crossing rule on each limit",
    "  mm <- function(y, x) { tl <- sqrt(.Machine$double.eps); k <- !is.na(y) & y < 0.5 + tl; if (!any(k)) return(NA_real_); x <- x[k]; y <- y[k]",
    "    if (abs(y[1] - 0.5) < tl && any(y < y[1])) (x[1] + x[min(which(y < y[1]))]) / 2 else x[1] }",
    "  gw <- cumsum(vapply(ut, function(t) { n <- sum(ipd$time >= t); d <- sum(ipd$time == t & ipd$event == 1); if (n > d) d / (n * (n - d)) else NA_real_ }, 0))",
    "  Sx <- ifelse(S == 0, NA, S); z <- qnorm(0.975)",
    "  kmLcl <- mm(exp(log(Sx) - z * sqrt(gw)), ut); kmUcl <- mm(pmin(exp(log(Sx) + z * sqrt(gw)), 1), ut)",
    "  kmN <- nrow(ipd); kmEv <- sum(ipd$event); kmWhat <- \"base-R product-limit (survival unavailable)\"",
    "}",
    "## ---- comparison (exact for counts; tolerance 1e-6 for the median: tighter than the page's 1-decimal display) ----",
    ".q <- character(0); .p <- numeric(0); .r <- numeric(0); .e <- logical(0)",
    "# est = FALSE marks a flag or count (fitted?, refused?, rows differing): agreement on it alone is not a check",
    ".add <- function(q, page, r, est = TRUE) { .q <<- c(.q, q); .p <<- c(.p, page); .r <<- c(.r, if (length(r) == 1) r else NA_real_); .e <<- c(.e, est) }",
    "key <- function(t, e) paste(format(t, digits = 15), e)",
    "tabP <- table(key(pageIPD$time, pageIPD$event)); tabR <- table(key(ipd$time, ipd$event))",
    "cells <- union(names(tabP), names(tabR))",
    "cellDiff <- sum(vapply(cells, function(z) (if (z %in% names(tabP)) tabP[[z]] else 0) != (if (z %in% names(tabR)) tabR[[z]] else 0), logical(1)))",
    "if (method == \"guyot\") {   # IPDfromKM times are computed values: compare sorted rows with a tolerance",
    "  a <- pageIPD[order(pageIPD$time, pageIPD$event), ]; b <- ipd[order(ipd$time, ipd$event), ]",
    "  cellDiff <- if (nrow(a) != nrow(b)) NA_real_ else sum(abs(a$time - b$time) > 1e-9 * pmax(1, abs(b$time)) | a$event != b$event)",
    "}",
    ".add(if (method == \"guyot\") \"IPD rows differing (time 1e-9, status)\" else \"IPD (time,event) cells differing\", 0, cellDiff, est = FALSE)",
    ".add(\"IPD rows (page IPD vs R IPD)\", nrow(pageIPD), nrow(ipd), est = FALSE)",
    "anything <- page$n > 0 || kmN > 0   # N = 0 on both sides: nothing was reconstructed, so nothing is checked",
    ".add(\"Reconstructed N\", page$n, kmN, est = anything)",
    ".add(\"Total events\", page$events, kmEv, est = anything)",
    ".add(\"Median survival\", page$median, kmMed)",
    ".add(\"Median 95% CI, lower\", page$lcl, kmLcl)",
    ".add(\"Median 95% CI, upper\", page$ucl, kmUcl)",
    ".d <- abs(.p - .r)",
    ".ok <- (!is.na(.d) & .d <= 1e-6 * pmax(1, abs(.p))) | (is.na(.p) & is.na(.r))",
    "for (i in seq_along(.q)) cat(sprintf(\"%-34s page=%12.6f  R=%12.6f  |diff|=%9.2e  %s\\n\", .q[i], .p[i], .r[i], .d[i], if (.ok[i]) \"ok\" else \"DIFFERENT\"))",
    "cat(R.version.string, \"|\", kmWhat, \"\\n\")",
    ".nEst <- sum(.e & !is.na(.p) & !is.na(.r))   # estimates computed on BOTH sides and compared",
    "if (!is.null(notChecked)) cat(notChecked, \"\\n\") else",
    "cat(if (length(.q) > 0 && !all(.ok)) sprintf(\"MISMATCH %d/%d\\n\", sum(.ok), length(.q)) else if (.nEst == 0) \"NOT CHECKED: no estimate (nothing was reconstructed from these inputs)\\n\" else sprintf(\"MATCH %d/%d\\n\", sum(.ok), length(.q)))"
  ].join("\n");

  function buildScript() {
    var st = window.__almKmLast;
    if (!st) throw new Error("No current result on the page (the curve or at-risk table is unusable): fix the input and press Reconstruct. No R script was made.");
    var L = [];
    L.push("# R check of the Ahmadmeta Kaplan-Meier IPD Reconstructor page (km-reconstructor).");
    L.push("# Generated " + new Date().toISOString() + " from " + location.href.split("#")[0] + ".");
    L.push("# Inputs = what the page reconstructed from when this script was made (parsed: survival in 0..1).");
    var guyot = st.method !== "heuristic";
    L.push(guyot
      ? "# Method: Guyot (default). R reconstructs with IPDfromKM::preprocess + getIPD from the same points, scale and at-risk table."
      : "# Method: the earlier SIMPLIFIED midpoint heuristic, re-implemented below in base R (not Guyot's algorithm).");
    L.push("# The page's N, total events, median and median 95% CI are then checked with survival::survfit() on R's IPD.");
    L.push("method <- " + rstr(guyot ? "guyot" : "heuristic"));
    L.push("source <- " + rstr(st.source));
    L.push(guyot ? pts("guyotPoints", st.guyotPoints || []) : "guyotPoints <- NULL");
    L.push("guyotMaxy <- " + (guyot ? rnum(st.guyotMaxy) : "NA"));
    L.push(pts("digitized", st.digitized));
    L.push(pts("anchors", st.anchors));
    L.push("risk <- data.frame(t = " + rvecN(st.risk.map(function (p) { return p.t; })) + ", n = " + rvecN(st.risk.map(function (p) { return p.n; })) + ")");
    L.push("totEvents <- " + rnum(st.totEvents) + "   # NA = not supplied" + (st.calibration ? "; calibrated: reported total " + rnum(st.calibration.reported) + ", censored number chosen so that events match it, passed to getIPD as tot.events = N - censored" : ""));
    L.push("## ---- values the page displayed, and the page's IPD (Download IPD CSV), tabulated ----");
    var tab = {};
    st.ipd.forEach(function (r) { var k = r.time + "|" + r.event; tab[k] = (tab[k] || 0) + 1; });
    var keys = Object.keys(tab);
    L.push("pageIPD <- data.frame(time = rep(" + rvecN(keys.map(function (k) { return +k.split("|")[0]; })) + ", " +
      rvecN(keys.map(function (k) { return tab[k]; })) + "),");
    L.push("                      event = rep(" + rvecN(keys.map(function (k) { return +k.split("|")[1]; })) + ", " +
      rvecN(keys.map(function (k) { return tab[k]; })) + "))");
    L.push("page <- list(n = " + rnum(st.n) + ", events = " + rnum(st.events) + ", median = " + rnum(st.median) +
      ", lcl = " + rnum(st.medianLcl) + ", ucl = " + rnum(st.medianUcl) + ")");
    // only the reconstruction of the method the page used goes into the script (Guyot: IPDfromKM; heuristic: base R)
    var keep = guyot ? "@G " : "@H ";
    L.push(R_BODY.split("\n").filter(function (ln) { return !/^@[GH] /.test(ln) || ln.indexOf(keep) === 0; })
      .map(function (ln) { return ln.replace(/^@[GH] /, ""); }).join("\n"));
    return L.join("\n") + "\n";
  }

  function mount() {
    var exp = $("btn-export"), panel = exp && exp.closest("section.panel");
    var results = panel && panel.nextElementSibling;
    if (!results || $("rv-panel")) return;
    var sec = document.createElement("section");
    sec.className = "panel"; sec.id = "rv-panel"; sec.setAttribute("aria-label", "Verify in R");
    sec.innerHTML = '<h2>Check this reconstruction in R</h2>' +
      '<div class="note" style="margin:0 0 .5rem">The R script reconstructs the IPD in R with the method selected above (Guyot: R <code>IPDfromKM</code> <code>preprocess</code> + <code>getIPD</code>; heuristic: a base-R copy of it), compares R\'s IPD with the page\'s, and checks the displayed N, total events, median and its 95% CI with <code>survival::survfit()</code>, ending in <code>MATCH n/n</code>, <code>MISMATCH</code> or <code>NOT CHECKED</code>. "Verify in R" runs the same script here in WebR (first run downloads R, a few minutes); IPDfromKM is not in this site\'s pinned WebR package repository, so nothing is run in the browser for the Guyot method: it ends <code>NOT CHECKED</code>: download the script and run it in R.</div>' +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap"><button type="button" id="rv-download" class="secondary">Download R script</button>' +
      '<button type="button" id="rv-run" class="secondary">Verify in R (WebR)</button></div>' +
      '<p id="rv-status" role="status" aria-live="polite" style="margin:.5rem 0 0"></p>' +
      '<pre id="rv-out" style="white-space:pre-wrap;font-size:.72rem;max-height:28rem;overflow:auto" hidden></pre>';
    results.parentNode.insertBefore(sec, results.nextSibling);
    function rerun() { var b = $("btn-run"); if (b) b.click(); }
    $("rv-download").addEventListener("click", function () {
      try {
        rerun();
        var blob = new Blob([buildScript()], { type: "text/plain;charset=utf-8" });
        var url = URL.createObjectURL(blob), a = document.createElement("a");
        a.href = url; a.download = "km-reconstructor-check.R"; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        $("rv-status").textContent = "R script downloaded (run it with Rscript; uses IPDfromKM for the Guyot method, and survival).";
      } catch (e) { $("rv-status").textContent = e.message; }
    });
    $("rv-run").addEventListener("click", async function () {
      var btn = $("rv-run"), out = $("rv-out"), status = $("rv-status"), script;
      out.hidden = true; out.textContent = "";   // never leave an earlier verdict on screen
      try { rerun(); script = buildScript(); } catch (e) { status.textContent = e.message; return; }
      if (!window.AlmWebR || !AlmWebR.runR) { status.textContent = "WebR runner (../shared/webr-runner.js) did not load; use Download R script instead."; return; }
      // index.html run() counts reconstructions; if another one happens while R runs, this check's verdict is for
      // inputs no longer on the page and is not shown
      var gen = window.__almKmRunGen;
      var stale = function () { return window.__almKmRunGen !== gen; };
      btn.disabled = true; out.hidden = true; status.textContent = "Starting WebR...";
      try {
        // survival is not in the pinned WebR repository, so no package is requested; the script says so itself.
        var r = await AlmWebR.runR({ packages: [], script: script, onStatus: function (s) { if (!stale()) status.textContent = s; } });
        if (stale()) { out.hidden = true; out.textContent = ""; status.textContent = "The inputs were reconstructed again while R was running, so that check was discarded: press Verify in R again."; return; }
        if (!r.ok) { status.textContent = "WebR could not run the check: " + r.error + " (the downloadable R script remains the check)."; return; }
        out.textContent = r.stdout; out.hidden = false;
        var lines = r.stdout.trim().split(/\r?\n/), last = lines[lines.length - 1] || "";
        var ver = Object.keys(r.versions).map(function (k) { return k + " " + r.versions[k]; }).join("; ");
        status.textContent = (/^(MATCH|MISMATCH|NOT CHECKED)\b/.test(last) ? last : "No MATCH/MISMATCH/NOT CHECKED line in R output") + "  —  " + ver +
          (/NOTE: package survival is not available/.test(r.stdout) ? "  (package survival is not in this site's pinned WebR package repository: K-M summaries use base R here; the downloadable script uses survival::survfit)" : "");
      } catch (e) { status.textContent = "WebR error: " + (e.message || e); }
      finally { btn.disabled = false; }
    });
  }
  window.AlmKmRVerify = { buildScript: buildScript };
  if (document.readyState !== "loading") mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
