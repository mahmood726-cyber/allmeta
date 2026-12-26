/* robma/r-check.js -- "Download R script" + in-page "Verify in R (WebR)" for this page (lane pa8).
 * Recomputes the four-model sub-ensemble the page displays with the deterministic base-R reference
 * with the stated priors; prints R next to each page value and MATCH n/n or MISMATCH. */
(function () {
  "use strict";
  // ---- R check (app-local; lane pa8). A downloadable R script that recomputes every
  // headline number this page displays from the inputs it analysed, prints R next to the
  // page value with |diff|, and ends with an honest "MATCH n/n" or "MISMATCH m/n"; the
  // in-page "Verify in R (WebR)" runs the SAME script with the unchanged shared/webr-runner.js.
  function rNum(x) {                       // a JS number as an exact R literal (shortest round-trip)
    if (x === null || x === undefined || (typeof x === "number" && isNaN(x))) return "NA";
    if (x === Infinity) return "Inf"; if (x === -Infinity) return "-Inf";
    return String(+x);
  }
  function rVec(a) { return "c(" + a.map(rNum).join(", ") + ")"; }
  function rStr(s) { return JSON.stringify(String(s)); }
  function rStrVec(a) { return "c(" + a.map(rStr).join(", ") + ")"; }
  var R_HELPERS = [
    "## ---- comparison helpers -------------------------------------------------",
    "## chk(): |R - page| <= min(tol * max(1, |page|), 5e-4) with tol = 1e-6, so never looser than the",
    "## page's displayed precision (3-4 decimals). A quantity the page shows as undefined (\"--\") matches",
    "## only an undefined R value of the same kind (NA/NaN with NA/NaN, Inf with the same signed Inf).",
    ".res <- data.frame(quantity = character(0), ok = logical(0), stringsAsFactors = FALSE)",
    "## half: half a unit of the digits the page shows for this quantity (default 5e-4 = 3 decimals); the cap",
    "## is never looser than the display, also for values shown to 4 decimals or as exp(log value).",
    "chk <- function(q, r, page, tol = 1e-6, half = 5e-4) {",
    "  r <- as.numeric(r); page <- as.numeric(page)",
    "  if (!is.finite(page) || !is.finite(r)) { ok <- (is.na(page) && is.na(r)) || identical(page, r); d <- NA_real_ }",
    "  else { d <- abs(r - page); ok <- d <= min(tol * max(1, abs(page)), half) }",
    "  cat(sprintf(\"%-36s R = %-18.12g page = %-18.12g |diff| = %-9s %s\\n\", q, r, page,",
    "              if (is.na(d)) \"-\" else sprintf(\"%.2e\", d), if (ok) \"ok\" else \"DIFFERS\"))",
    "  .res[nrow(.res) + 1, ] <<- list(q, ok); invisible(ok) }",
    "finish <- function() { n <- nrow(.res); m <- sum(.res$ok)",
    "  cat(if (n > 0 && m == n) sprintf(\"MATCH %d/%d\\n\", n, n) else sprintf(\"MISMATCH %d/%d agree\\n\", m, n)) }",
    ""
  ].join("\n");

  var STALE = "R result discarded: the analysis on the page changed while R was running, so the verdict R returned (for the earlier analysis) is not shown. Press Verify in R again.";
  function attachRCheck(cfg) {
    var verifyGen = 0;   // a later Verify, or a re-run of the analysis, makes an earlier run's answer stale
    var mount = document.querySelector(cfg.mount);
    if (!mount) return;
    var box = document.createElement("div");
    box.className = "alm-rcheck";
    box.style.cssText = "margin-top:0.6rem;display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center";
    box.innerHTML =
      '<button type="button" id="btn-r-script" title="Download an R script that compares stored numerical results from the inputs this page analysed and prints MATCH or MISMATCH.">Download R script</button>' +
      '<button type="button" id="btn-r-webr" title="Run the same R script in this browser with WebR (downloads R on first use) and show its output.">Verify this analysis in R (WebR)</button>' +
      '<span class="note">MATCH compares stored numerical results; it does not verify rendered text, input parsing or model suitability. WebR needs a compatible browser and a deployed runtime; download the script for offline R.</span>' +
      '<span id="r-check-status" role="status" aria-live="polite" style="font-size:0.85rem"></span>' +
      '<pre id="r-check-out" tabindex="0" aria-label="R verification output" hidden style="flex-basis:100%;max-height:28rem;overflow:auto;font-size:0.75rem;white-space:pre-wrap;border:1px solid #ccc;border-radius:6px;padding:0.5rem;margin:0"></pre>';
    mount.parentNode.insertBefore(box, mount.nextSibling);
    var st = box.querySelector("#r-check-status"), out = box.querySelector("#r-check-out");
    // A COMPLETED verdict belongs to the analysis it was computed for. When an edit re-runs the analysis
    // (the page replaces its result object), clear that verdict and its output instead of leaving
    // "R says: MATCH" beside numbers R never saw. (A pending run is discarded on completion: STALE.)
    var shownFor = null;
    function invalidate() {
      if (!shownFor) return;
      var now = cfg.getInputs();
      if (now && now.page === shownFor) return;
      shownFor = null; out.textContent = ""; out.hidden = true; window.__almRCheckLast = null;
      st.textContent = "The analysis changed since the last R check, so its verdict was cleared. Press Verify in R again.";
    }
    document.addEventListener("input", invalidate); document.addEventListener("change", invalidate);
    function current() {
      var inp = cfg.getInputs();
      if (!inp) { st.textContent = cfg.refuse || "Nothing to check: the page shows no result for the current input."; return null; }
      return inp;
    }
    box.querySelector("#btn-r-script").addEventListener("click", function () {
      var inp = current(); if (!inp) return;
      var code = cfg.buildScript(inp);
      var blob = new Blob([code], { type: "text/x-r;charset=utf-8" });
      var url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = cfg.filename; document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      st.textContent = "Saved " + cfg.filename + " - run it with Rscript; it ends with MATCH n/n or MISMATCH.";
    });
    box.querySelector("#btn-r-webr").addEventListener("click", async function () {
      var inp = current(); if (!inp) return;
      if (!window.AlmWebR || typeof window.AlmWebR.runR !== "function") { st.textContent = "WebR runner (shared/webr-runner.js) did not load; use Download R script."; return; }
      var btn = this; btn.disabled = true; out.hidden = false;
      var my = ++verifyGen, snap = inp.page;   // the page's result object: replaced on every new analysis
      out.textContent = (cfg.webrNote ? cfg.webrNote(inp) + "\n" : "") + "Starting WebR...\n";
      var pk = cfg.packages(inp), res;
      shownFor = null;
      // A runner that rejects (instead of resolving { ok: false }) must not leave Verify disabled for good.
      try { res = await window.AlmWebR.runR({ script: cfg.buildScript(inp), packages: pk, onStatus: function (s) { st.textContent = s; out.textContent += s + "\n"; } }); }
      catch (e) { res = { ok: false, error: String((e && e.message) || e) }; }
      finally { btn.disabled = false; }
      // R answered for the analysis it was given; if the page has moved on, never show that answer beside the new one.
      var now = cfg.getInputs();
      if (my !== verifyGen || !now || now.page !== snap) { st.textContent = STALE; out.textContent = STALE + "\n"; return; }
      if (!res.ok) { st.textContent = "R did not run: " + res.error; out.textContent += "R did not run: " + res.error + "\n"; return; }
      var v = res.versions || {};
      out.textContent += "---- R output (verbatim) ----\n" + res.stdout + "\n---- versions: " + Object.keys(v).map(function (k) { return k + " " + v[k]; }).join("; ") + "\n";
      var m = /^(MATCH \d+\/\d+|MISMATCH \d+\/\d+ agree)\s*$/m.exec(res.stdout);
      st.textContent = m ? "R says: " + m[1] : "R ran but printed no MATCH/MISMATCH line - see output.";
      window.__almRCheckLast = { stdout: res.stdout, versions: v, verdict: m ? m[1] : null };
      shownFor = snap;
    });
  }

  // A deterministic base-R reference for the four
  // effect x heterogeneity models (mu ~ N(0, 1), tau ~ Half-Normal(0, 1), prior 1/4 each), log
  // marginal likelihoods with mu integrated in closed form and tau by integrate() split at the mode.
  // Base R only, so the same script runs in WebR. (The separate "Download full RoBMA R script"
  // button is the publication-bias ensemble by MCMC: a different, larger model.)
  var ORACLE_R = [
    "S0 <- 1; TAUSD <- 1   # prior SD of mu, prior scale of tau (as the page states)",
    "lse <- function(x) { m <- max(x); if (!is.finite(m)) return(m); m + log(sum(exp(x - m))) }",
    "l0 <- function(y, v, t2) sum(dnorm(y, 0, sqrt(v + t2), log = TRUE))",
    "## lC: log of the integral over mu of prod N(y_i; mu, v_i + t2) N(mu; 0, S0^2), in closed form, and E[mu | t2].",
    "## Completed square: sum w y^2 - B^2/A = sum w (y - m)^2 + m^2/S0^2 with m = B/A, a sum of non-negative terms.",
    "## Written as l0 + B^2/(2A) it subtracts two numbers of size sum w y^2 (2^61 for y = c(1, 1), se = 2^-30), which",
    "## cancel catastrophically and erase the log-determinant. So residuals are taken about the most precise study y_r",
    "## and the shift d = m - y_r is formed from the shifted data (the N(0, S0^2) prior is a pseudo-study at 0).",
    "lC <- function(y, v, t2) { w <- 1 / (v + t2); r <- which.max(w); yr <- y[r]; A <- sum(w) + 1 / S0^2",
    "  d <- (sum(w * (y - yr)) + (0 - yr) / S0^2) / A; sd <- sqrt(v + t2)",
    "  q <- sum((((y - yr) - d) / sd)^2) + (((0 - yr) - d) / S0)^2",
    "  c(l = -sum(log(sd)) - 0.5 * length(y) * log(2 * pi) - 0.5 * log(S0^2 * A) - 0.5 * q, m = yr + d) }",
    "lprior_tau <- function(tau) log(2) + dnorm(tau, 0, TAUSD, log = TRUE)",
    "## int_tau: log of the integral of exp(g(tau)) over [0, Inf), integrated in u = log(tau) (integrand exp(g(e^u) + u)).",
    "## On the tau scale a study with se ~ 1e-9 puts structure at tau ~ 1e-9, far below any fixed grid, and the",
    "## integrand can be a spike at 0 over a long low plateau; on the u scale both are smooth and of unit width. The",
    "## u range runs from 40 units below the smallest se (or 1e-6) to 3 units above 10 x the tau prior scale, cut at",
    "## every unit and around the located mode, each piece integrated to relative tolerance rel.",
    "int_tau <- function(g, rel = 1e-10) {",
    "  h <- function(u) vapply(u, function(x) g(exp(x)) + x, 0)",
    "  u0 <- log(min(sei, 1e-6)) - 40; u1 <- log(10 * TAUSD) + 3",
    "  ug <- seq(u0, u1, length.out = 1201); hg <- h(ug)",
    "  if (all(!is.finite(hg))) return(-Inf)",
    "  j <- which.max(hg); M <- hg[j]; md <- ug[j]",
    "  o <- optimize(h, ug[c(max(1, j - 1), min(length(ug), j + 1))], maximum = TRUE, tol = 1e-12)",
    "  if (is.finite(o$objective) && o$objective > M) { M <- o$objective; md <- o$maximum }",
    "  f <- function(u) exp(h(u) - M)",
    "  br <- sort(unique(c(-Inf, seq(u0, u1, by = 1), md + c(-0.3, -0.1, -0.03, -0.01, 0, 0.01, 0.03, 0.1, 0.3), Inf)))",
    "  s <- 0; for (i in seq_len(length(br) - 1))",
    "    s <- s + integrate(f, br[i], br[i + 1], rel.tol = rel, abs.tol = 1e-15, subdivisions = 2000L)$value",
    "  M + log(s) }",
    "v <- sei^2",
    "lml <- c(H0FE = l0(yi, v, 0), H1FE = lC(yi, v, 0)[[\"l\"]],",
    "         H0RE = int_tau(function(t) l0(yi, v, t^2) + lprior_tau(t)),",
    "         H1RE = int_tau(function(t) lC(yi, v, t^2)[[\"l\"]] + lprior_tau(t)))",
    "mH1FE <- lC(yi, v, 0)[[\"m\"]]",
    "## E[mu | H1RE]: the conditional mean may change sign, so integrate its positive and negative parts",
    "lpos <- int_tau(function(t) { z <- lC(yi, v, t^2); z[[\"l\"]] + lprior_tau(t) + log(max(z[[\"m\"]], 0)) })",
    "lneg <- int_tau(function(t) { z <- lC(yi, v, t^2); z[[\"l\"]] + lprior_tau(t) + log(max(-z[[\"m\"]], 0)) })",
    "mH1RE <- (if (is.finite(lpos)) exp(lpos - lml[[\"H1RE\"]]) else 0) - (if (is.finite(lneg)) exp(lneg - lml[[\"H1RE\"]]) else 0)",
    "lp <- lml + log(0.25); post <- exp(lp - lse(lp))",
    "logBFe <- lse(lml[c(\"H1FE\", \"H1RE\")]) - lse(lml[c(\"H0FE\", \"H0RE\")])",
    "logBFh <- lse(lml[c(\"H0RE\", \"H1RE\")]) - lse(lml[c(\"H0FE\", \"H1FE\")])",
    ""
  ].join("\n");

  function buildScript(c) {
    var p = c.page, L = [];
    L.push("## allmeta robma -- R check of stored numerical results (four-model sub-ensemble)");
    L.push("## Generated " + new Date().toISOString() + " from the inputs the page analysed (k = " + c.yi.length + ").");
    L.push("## Run: Rscript robma-check.R   (base R only; no packages needed)");
    L.push("");
    L.push(R_HELPERS);
    L.push("yi  <- " + rVec(c.yi));
    L.push("sei <- " + rVec(c.sei));
    L.push("## stored numerical results (not rendered text; full precision; marginal likelihoods and Bayes factors on the log scale)");
    L.push("page <- list(logml = " + rVec([p.logMarginal.H0FE, p.logMarginal.H1FE, p.logMarginal.H0RE, p.logMarginal.H1RE]) +
           ", post = " + rVec([p.postProb.H0FE, p.postProb.H1FE, p.postProb.H0RE, p.postProb.H1RE]) +
           ", logBFe = " + rNum(p.logBfEffect) + ", logBFh = " + rNum(p.logBfHetero) +
           ", pEff = " + rNum(p.pInclEffect) + ", pHet = " + rNum(p.pInclHetero) + ", muMA = " + rNum(p.muMA) + ")");
    L.push("");
    L.push(ORACLE_R);
    L.push("cat(\"robma R check:\", length(yi), \"studies; models H0FE H1FE H0RE H1RE\\n\")");
    L.push("## The page shows the marginal likelihoods as exp(log value) to 4 significant digits and each BF as");
    L.push("## exp(log BF) to 2 decimals (4 significant digits from 1e21 up, and below 0.005): half a displayed unit, on the log scale.");
    L.push("half_sig4 <- function(L) { l10 <- L / log(10); 5e-4 / 10^(l10 - floor(l10)) }");
    L.push("half_bf <- function(L) if (!is.finite(L)) 5e-4 else if (L >= log(1e21) || sprintf(\"%.2f\", exp(L)) == \"0.00\") half_sig4(L) else 0.005 / exp(L)");
    L.push("for (j in 1:4) chk(paste(\"log marginal lik.\", names(lml)[j]), lml[[j]], page$logml[j], half = half_sig4(page$logml[j]))");
    L.push("for (j in 1:4) chk(paste(\"posterior prob.\", names(lml)[j]), post[[j]], page$post[j])");
    L.push("chk(\"log BF10 (effect)\", logBFe, page$logBFe, half = half_bf(page$logBFe))");
    L.push("chk(\"log BF (heterogeneity)\", logBFh, page$logBFh, half = half_bf(page$logBFh))");
    L.push("chk(\"P(effect)\", post[[\"H1FE\"]] + post[[\"H1RE\"]], page$pEff)");
    L.push("chk(\"P(tau > 0)\", post[[\"H0RE\"]] + post[[\"H1RE\"]], page$pHet)");
    L.push("chk(\"model-averaged effect\", post[[\"H1FE\"]] * mH1FE + post[[\"H1RE\"]] * mH1RE, page$muMA, half = 5e-5)   # shown to 4 decimals");
    L.push("## A BF as text, from its log (exp(L) is Inf above 709.78 and prints 0.00 below -5.3): 2 decimals below 1e5, else d.ddde+x.");
    L.push("bf_txt <- function(L) { if (!is.finite(L)) return(as.character(exp(L))); b <- exp(L)");
    L.push("  if (is.finite(b) && b < 1e5 && sprintf(\"%.2f\", b) != \"0.00\") return(sprintf(\"%.2f\", b))");
    L.push("  l10 <- L / log(10); e <- floor(l10); m <- sprintf(\"%.3f\", 10^(l10 - e)); if (m == \"10.000\") { e <- e + 1; m <- \"1.000\" }");
    L.push("  paste0(m, \"e\", if (e >= 0) \"+\" else \"-\", format(abs(e), scientific = FALSE)) }");
    L.push("cat(sprintf(\"BF10 = %s, BF(heterogeneity) = %s (from the log BFs; numeric summary, not a rendered-string check)\\n\", bf_txt(logBFe), bf_txt(logBFh)))");
    L.push("cat(\"R:\", R.version.string, \"\\n\")");
    L.push("finish()");
    return L.join("\n") + "\n";
  }
  window.__almRoBMARScript = function () { var c = window.__almRCheckInputs && window.__almRCheckInputs(); return c ? buildScript(c) : null; };
  function ready(fn) { if (document.readyState !== "loading") fn(); else document.addEventListener("DOMContentLoaded", fn); }
  ready(function () {
    attachRCheck({
      mount: "#r-note", filename: "robma-check.R",
      getInputs: function () { return window.__almRCheckInputs ? window.__almRCheckInputs() : null; },
      refuse: "Nothing to check: the page needs at least 2 studies.",
      buildScript: buildScript,
      packages: function () { return []; },
    });
  });
})();
