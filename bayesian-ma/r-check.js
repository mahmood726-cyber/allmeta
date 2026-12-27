/* bayesian-ma/r-check.js -- "Download R script" + in-page "Verify in R (WebR)" for this page (lane pa8).
 * The script recomputes the numbers on screen: the Paule-Mandel plug-in tau^2 with metafor (the R
 * package the P47 pack validates this page against) and the conjugate normal posterior in closed form
 * (base R: posterior precision = 1/tau0^2 + sum 1/(v_i + tau^2)). When the full Bayesian panel has been run on
 * the same studies, the script repeats it too: in base R, and with bayesmeta where that package is installed
 * (it is not in the R that runs in the browser). */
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
    "## chk(): |R - page| <= min(tol * max(min(1, scale), |page|), 5e-4) with tol = 1e-6, so never looser than the",
    "## page's displayed precision (3-4 decimals). scale is the size of the quantity's units in the data (default 1):",
    "## with max(1, |page|) the tolerance was an ABSOLUTE 1e-6 below 1, so on data in tiny units (1e-8) a mean or",
    "## CrI passed whatever the page showed; min(1, scale) only ever tightens it (review, lane minors).",
    "## A quantity the page shows as undefined (\"--\") matches",
    "## only an undefined R value of the same kind (NA/NaN with NA/NaN, Inf with the same signed Inf).",
    ".res <- data.frame(quantity = character(0), ok = logical(0), stringsAsFactors = FALSE)",
    "## half: half a unit of the digits the page shows for this quantity (default 5e-4 = 3 decimals); the cap",
    "## is never looser than the display, also for values shown to 4 decimals or as exp(log value).",
    "chk <- function(q, r, page, tol = 1e-6, half = 5e-4, scale = 1) {",
    "  r <- as.numeric(r); page <- as.numeric(page)",
    "  if (!is.finite(page) || !is.finite(r)) { ok <- (is.na(page) && is.na(r)) || identical(page, r); d <- NA_real_ }",
    "  else { d <- abs(r - page); ok <- d <= min(tol * max(min(1, scale), abs(page)), half) }",
    "  cat(sprintf(\"%-36s R = %-18.12g page = %-18.12g |diff| = %-9s %s\\n\", q, r, page,",
    "              if (is.na(d)) \"-\" else sprintf(\"%.2e\", d), if (ok) \"ok\" else \"DIFFERS\"))",
    "  .res[nrow(.res) + 1, ] <<- list(q, ok); invisible(ok) }",
    "finish <- function() { n <- nrow(.res); m <- sum(.res$ok)",
    "  cat(if (n > 0 && m == n) sprintf(\"MATCH %d/%d\\n\", n, n) else sprintf(\"MISMATCH %d/%d agree\\n\", m, n)) }",
    ""
  ].join("\n");

  var STALE = "R result discarded: the analysis on the page changed while R was running, so the verdict R returned (for the earlier analysis) is not shown. Press Verify in R again.";
  function attachRCheck(cfg) {
    var guard = window.BayesUI.revisionGuard();   // a later Verify, or a re-run of the analysis, makes an earlier run's answer stale
    var mount = document.querySelector(cfg.mount);
    if (!mount) return;
    var box = document.createElement("div");
    box.className = "alm-rcheck";
    box.style.cssText = "margin-top:0.6rem;display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center";
    box.innerHTML =
      '<button type="button" id="btn-r-script" title="Download an R script that recomputes every number shown here from the inputs this page analysed and prints MATCH or MISMATCH.">Download R script</button>' +
      '<button type="button" id="btn-r-webr" title="Run the same R script in this browser with WebR (downloads R on first use) and show its output.">Verify this analysis in R (WebR)</button>' +
      '<span id="r-check-status" role="status" aria-live="polite" style="font-size:0.85rem"></span>' +
      '<pre id="r-check-out" hidden style="flex-basis:100%;max-height:28rem;overflow:auto;font-size:0.75rem;white-space:pre-wrap;border:1px solid #ccc;border-radius:6px;padding:0.5rem;margin:0"></pre>';
    mount.parentNode.insertBefore(box, mount.nextSibling);
    var st = box.querySelector("#r-check-status"), out = box.querySelector("#r-check-out");
    window.addEventListener("bayesian-ma:analysis-change", function () {
      guard.invalidate();
      window.__almRCheckLast = null;
      st.textContent = "Analysis changed; verify again.";
      out.textContent = ""; out.hidden = true;
    });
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
      var my = guard.invalidate(), snap = inp.page;   // the page's result object: replaced on every new analysis
      out.textContent = (cfg.webrNote ? cfg.webrNote(inp) + "\n" : "") + "Starting WebR...\n";
      var pk = cfg.packages(inp);
      var res = await window.AlmWebR.runR({ script: cfg.buildScript(inp), packages: pk, onStatus: function (s) { if (guard.current(my)) { st.textContent = s; out.textContent += s + "\n"; } } });
      btn.disabled = false;
      // R answered for the analysis it was given; if the page has moved on, never show that answer beside the new one.
      var now = cfg.getInputs();
      if (!guard.current(my) || !now || now.page !== snap) { st.textContent = STALE; out.textContent = STALE + "\n"; return; }
      if (!res.ok) { st.textContent = "R did not run: " + res.error; out.textContent += "R did not run: " + res.error + "\n"; return; }
      var v = res.versions || {};
      out.textContent += "---- R output (verbatim) ----\n" + res.stdout + "\n---- versions: " + Object.keys(v).map(function (k) { return k + " " + v[k]; }).join("; ") + "\n";
      var m = /^(MATCH \d+\/\d+|MISMATCH \d+\/\d+ agree)\s*$/m.exec(res.stdout);
      st.textContent = m ? "R says: " + m[1] : "R ran but printed no MATCH/MISMATCH line - see output.";
      window.__almRCheckLast = { stdout: res.stdout, versions: v, verdict: m ? m[1] : null };
    });
  }

  // R code that repeats the full Bayesian panel; its inputs and the page's numbers are written above it.
  var FULL_R = [
    "",
    "## ==== Full Bayesian panel (tau integrated out) ============================================",
    "## Two independent repeats of the panel:",
    "##  1. base R: the posterior of tau on a grid of log(tau) (Simpson's rule); mu, theta new and the study",
    "##     effects are mixtures of normals over that grid. Always run and counted.",
    "##  2. bayesmeta (Roever), the R package for this model: run and counted if it is installed.",
    "cat(\"\\nFull Bayesian panel\\n\")",
    "fscale <- function(o) if (is.finite(o$upper - o$lower) && o$upper > o$lower) (o$upper - o$lower) / 3.92 else 1",
    "## tolerance: a share of the posterior's own spread, so it means the same in any unit of the outcome",
    "chkf <- function(q, r, page, tol, scale) {",
    "  r <- as.numeric(r); page <- as.numeric(page); d <- abs(r - page); ok <- is.finite(d) && d <= tol * scale",
    "  cat(sprintf(\"%-36s R = %-18.12g page = %-18.12g |diff| = %-9s %s\\n\", q, r, page, if (is.na(d)) \"-\" else sprintf(\"%.2e\", d), if (ok) \"ok\" else \"DIFFERS\"))",
    "  .res[nrow(.res) + 1, ] <<- list(q, ok); invisible(ok) }",
    "say <- function(...) cat(\"  note:\", ..., \"\\n\")",
    "flat <- is.na(mu_prior[1]); A0 <- if (flat) 0 else 1 / mu_prior[2]^2; m0 <- if (flat) 0 else mu_prior[1]",
    "pl <- (1 - level) / 2; what_ci <- function(s) sprintf(\"%s%% CrI %s\", format(100 * level, digits = 8), s)",
    "s2f <- sei^2; rms <- sqrt(mean(s2f)); kf <- length(yi)",
    "ltau <- function(t) switch(tau_prior$type,",
    "  halfnormal = log(2) + dnorm(t, 0, tau_prior$scale, log = TRUE),",
    "  halfcauchy = log(2) + dcauchy(t, 0, tau_prior$scale, log = TRUE),",
    "  halft = log(2) + dt(t / tau_prior$scale, tau_prior$df, log = TRUE) - log(tau_prior$scale),",
    "  uniform = ifelse(t <= tau_prior$upper * (1 + 1e-12), -log(tau_prior$upper), -Inf),   # exp(log(upper)) can round to just above upper",
    "  exponential = dexp(t, tau_prior$rate, log = TRUE),",
    "  lognormal = dlnorm(t, tau_prior$meanlog, tau_prior$sdlog, log = TRUE),",
    "  jeffreys = 0.5 * log(rowSums(outer(t, s2f, function(a, v) (a / (v + a^2))^2))),",
    "  dumouchel = { s0 <- sqrt(kf / sum(1 / s2f)); log(s0) - 2 * log(s0 + t) },",
    "  conventional = log(t) - 1.5 * rowMeans(outer(t, s2f, function(a, v) log(v + a^2))))   # not normalised, see below",
    "## the posterior of tau falls like tau^-tail_b: its mean exists if tail_b > 2, its SD if tail_b > 3. So do those of",
    "## theta new, and of mu under a flat effect prior; a normal effect prior and the study effects always have both.",
    "tail_b <- switch(tau_prior$type, halfcauchy = 2, halft = tau_prior$df + 1, jeffreys = 1, dumouchel = 2, conventional = 2, Inf) + kf - flat",
    "lse <- function(l) { m <- max(l); if (is.finite(m)) m + log(sum(exp(l - m))) else m }",
    "grid <- function(lo, hi, n) { u <- seq(lo, hi, length.out = 2 * n + 1); list(u = u, lw = log((hi - lo) / (6 * n) * c(1, rep(c(4, 2), n - 1), 4, 1))) }",
    "moments <- function(t) { V <- outer(t^2, s2f, \"+\"); P <- A0 + rowSums(1 / V); m <- (A0 * m0 + rowSums(sweep(1 / V, 2, yi, \"*\"))) / P",
    "  ll <- -0.5 * rowSums(log(2 * pi * V) + sweep(-sweep(matrix(m, length(t), kf), 2, yi), 1, 0)^2 / V) + 0.5 * log(2 * pi / P)",
    "  if (!flat) ll <- ll + dnorm(m, m0, mu_prior[2], log = TRUE)",
    "  list(m = m, s2 = 1 / P, ll = ll) }",
    "ulo <- log(rms) - 40; uhi <- if (tau_prior$type == \"uniform\") log(tau_prior$upper) else log(rms) + 80",
    "g <- grid(ulo, uhi, 8000); tg <- exp(g$u); M <- moments(tg); lp <- ltau(tg)",
    "lnorm0 <- if (tau_prior$type == \"conventional\") lse(g$lw + g$u + lp) else 0",
    "lpost <- g$lw + g$u + lp - lnorm0 + M$ll; lZ <- lse(lpost); w <- exp(lpost - lZ)",
    "## tau: distribution function by the same rule up to t, from where the posterior starts (a narrow posterior needs a fine grid)",
    "flo <- g$u[max(1, which(w > 1e-20 * max(w))[1] - 1)]",
    "Ftau <- function(t) { h <- grid(flo, log(t), 2000); tt <- exp(h$u); exp(lse(h$lw + h$u + ltau(tt) - lnorm0 + moments(tt)$ll) - lZ) }",
    "us <- g$u[w > 1e-14 * max(w)]",
    "qtau <- function(p) exp(uniroot(function(u) Ftau(exp(u)) - p, c(max(flo + 1e-9, min(us) - 1), min(uhi, max(us) + 1)), tol = 1e-12)$root)",
    "use <- w > 1e-18 * max(w)",
    "qmix <- function(p, m, s) { f <- function(x) sum(w[use] * pnorm((x - m[use]) / s[use])) - p",
    "  a <- min(m[use] - 9 * s[use]); b <- max(m[use] + 9 * s[use]); c0 <- sum(w[use] * m[use]); st <- min(s[use])",
    "  lo <- c0 - st; while (f(lo) > 0) lo <- max(a, c0 - (c0 - lo) * 2); hi <- c0 + st; while (f(hi) < 0) hi <- min(b, c0 + (hi - c0) * 2)",
    "  uniroot(f, c(lo, hi), tol = 1e-13 * (hi - lo))$root }",
    "## a moment that exists must be on the page, and one that does not exist must not be",
    "moment <- function(what, r, page, need, tb, s) {",
    "  if (tb <= need) { if (is.na(page)) say(what, \"does not exist for this prior, as the page says\") else chkf(paste(what, \"(does not exist)\"), NA, page, 1e-5, s) }",
    "  else if (is.na(page) || tb > need + 0.3) chkf(what, r, page, 1e-5, s)",
    "  else say(what, \"barely exists for this prior: its integral converges too slowly to be a check; not compared\") }",
    "base_check <- function(name, o, mean, sd, q, tb = tail_b) {",
    "  ## the spread of the middle half too: with a heavy tail the interval is far wider than the bulk of the posterior",
    "  s <- min(fscale(o), (q(0.75) - q(0.25)) / 1.35)",
    "  chkf(paste(name, \"median\"), q(0.5), o$median, 1e-5, s)",
    "  chkf(paste(name, what_ci(\"lower\")), q(pl), o$lower, 1e-5, s); chkf(paste(name, what_ci(\"upper\")), q(1 - pl), o$upper, 1e-5, s)",
    "  moment(paste(name, \"mean\"), mean, o$mean, 2, tb, s); moment(paste(name, \"SD\"), sd, o$sd, 3, tb, s) }",
    "wsd <- function(x, v = 0) { e <- sum(w * x); sqrt(sum(w * ((x - e)^2 + v))) }",
    "cat(\"Base R\\n\")",
    "base_check(\"tau\", full$tau, sum(w * tg), wsd(tg), qtau)",
    "base_check(\"mu\", full$mu, sum(w * M$m), wsd(M$m, M$s2), function(p) qmix(p, M$m, sqrt(M$s2)), if (flat) tail_b else Inf)",
    "base_check(\"theta new\", full$pred, sum(w * M$m), wsd(M$m, M$s2 + tg^2), function(p) qmix(p, M$m, sqrt(M$s2 + tg^2)))",
    "for (i in seq_len(kf)) { B <- s2f[i] / (s2f[i] + tg^2); m <- B * M$m + (1 - B) * yi[i]; v <- (1 - B) * s2f[i] + B^2 * M$s2",
    "  base_check(paste(\"study\", i), full$shrink[[i]], sum(w * m), wsd(m, v), function(p) qmix(p, m, sqrt(v)), Inf) }",
    "if (!prior_proper) say(\"Bayes factors: the page gives none, because this tau prior is improper\") else {",
    "  chkf(\"log BF for tau = 0\", moments(0)$ll - lZ, full$lbf_tau, 1e-6, max(1, abs(full$lbf_tau)))",
    "  if (flat) say(\"BF for mu = 0 and marginal likelihood: need a proper effect prior; the page gives none\") else {",
    "    l0 <- lse(g$lw + g$u + lp - lnorm0 - 0.5 * rowSums(log(2 * pi * outer(tg^2, s2f, \"+\")) + sweep(1 / outer(tg^2, s2f, \"+\"), 2, yi^2, \"*\")))",
    "    chkf(\"log BF for mu = 0\", l0 - lZ, full$lbf_mu, 1e-6, max(1, abs(full$lbf_mu)))",
    "    chkf(\"log marginal likelihood\", lZ, full$logml, 1e-6, max(1, abs(full$logml))) } }",
    "",
    "cat(\"bayesmeta\\n\")",
    "if (!requireNamespace(\"bayesmeta\", quietly = TRUE)) {",
    "  say(\"bayesmeta is not installed, so the panel was NOT repeated with it. The base R lines above are counted.\")",
    "  say(\"The modes and the shortest intervals are checked only with bayesmeta: install.packages(\\\"bayesmeta\\\"), then run this script again.\")",
    "} else {",
    "  ## bayesmeta finds modes and shortest intervals with fixed absolute tolerances, so its answer depends on the",
    "  ## unit of the outcome (it can stop at very small units). It is therefore run on the estimates divided by a",
    "  ## power of 2 that brings the median standard error near 0.1, with the priors in the same unit; results are",
    "  ## multiplied back. A power of 2 is exact, and the model is the same in any unit.",
    "  u <- 2^round(log2(median(sei) / 0.1))",
    "  prior <- switch(tau_prior$type, jeffreys = \"Jeffreys\", dumouchel = \"DuMouchel\", conventional = \"conventional\", function(t) u * exp(ltau(u * t)))",
    "  args <- list(y = yi / u, sigma = sei / u, labels = label, tau.prior = prior, mu.prior = c(mean = mu_prior[1], sd = mu_prior[2]) / u, interval.type = \"central\")",
    "  fitb <- function(extra) tryCatch(do.call(bayesmeta::bayesmeta, c(args, extra)), error = function(e) e)",
    "  bm <- fitb(list(delta = 1e-4, epsilon = 1e-7)); bt <- 1",
    "  ## where bayesmeta cannot be run that finely, its default grid is used: 5 times the tolerance, 0.01 posterior SDs",
    "  if (inherits(bm, \"error\")) { bm <- fitb(list()); bt <- 5; if (!inherits(bm, \"error\")) say(\"bayesmeta stopped at the fine grid, so its default grid is used and compared with 5 times the tolerance\") }",
    "  if (inherits(bm, \"error\")) { say(\"bayesmeta stopped with an error, so the panel was NOT repeated with it:\", conditionMessage(bm)); say(\"The base R lines above are counted.\") } else {",
    "    get <- function(...) tryCatch(u * as.numeric(...), error = function(e) NA_real_)",
    "    ## bayesmeta's own approximations: compared to 0.002 posterior SDs, its SDs to 1%, modes to 0.01 SDs",
    "    bm_check <- function(name, o, col, q, int, show_mode = TRUE) {",
    "      s <- fscale(o); one <- function(what, r, p, tol) if (is.na(r)) say(name, paste0(what, \": bayesmeta gives nothing here; not compared\")) else chkf(paste(name, what), r, p, bt * tol, s)",
    "      one(\"median\", q(0.5), o$median, 0.002); one(what_ci(\"lower\"), q(pl), o$lower, 0.002); one(what_ci(\"upper\"), q(1 - pl), o$upper, 0.002)",
    "      if (is.na(o$mean)) say(name, \"mean: does not exist for this prior;\", \"bayesmeta prints\", format(u * col[[\"mean\"]], digits = 6), \"(not compared)\") else if (tail_b > 2.3) one(\"mean\", u * col[[\"mean\"]], o$mean, 0.002)",
    "      if (is.na(o$sd)) say(name, \"SD: does not exist for this prior;\", \"bayesmeta prints\", format(u * col[[\"sd\"]], digits = 6), \"(not compared)\") else if (tail_b > 3.3) one(\"SD\", u * col[[\"sd\"]], o$sd, 0.01)",
    "      if (o$multimodal) say(name, \"mode and shortest interval: more than one mode, where bayesmeta may report another one; not compared\") else {",
    "        if (show_mode) one(\"mode\", u * col[[\"mode\"]], o$mode, 0.01)",
    "        ci <- int(); one(\"shortest interval lower\", ci[1], o$slower, 0.002); one(\"shortest interval upper\", ci[2], o$supper, 0.002) } }",
    "    S <- bm$summary",
    "    bm_check(\"tau\", full$tau, S[, \"tau\"], function(p) get(bm$qposterior(tau.p = p)), function() get(bm$post.interval(tau.level = level, method = \"shortest\")))",
    "    bm_check(\"mu\", full$mu, S[, \"mu\"], function(p) get(bm$qposterior(mu.p = p)), function() get(bm$post.interval(mu.level = level, method = \"shortest\")))",
    "    bm_check(\"theta new\", full$pred, S[, \"theta\"], function(p) get(bm$qposterior(theta.p = p, predict = TRUE)), function() get(bm$post.interval(theta.level = level, method = \"shortest\", predict = TRUE)))",
    "    tail_b <- Inf",
    "    for (i in seq_len(kf)) bm_check(paste(\"study\", i), full$shrink[[i]], bm$theta[, i], function(p) get(bm$qposterior(theta.p = p, individual = i)), function() get(bm$post.interval(theta.level = level, method = \"shortest\", individual = i)), show_mode = FALSE)   # the page shows no mode for the study effects",
    "    if (!is.na(full$lbf_tau)) { BF <- bm$bayesfactor[\"actual\", ]",
    "      ## bayesmeta gives Bayes factors and the marginal likelihood themselves, not their logs: far out they underflow to 0 or overflow",
    "      lchk <- function(what, x, add, page) if (is.finite(x) && x > 1e-300) chkf(what, log(x) + add, page, bt * 1e-4, max(1, abs(page))) else say(what, \"is\", format(x), \"in bayesmeta, outside the range of R's numbers; not compared (the base R line above is)\")",
    "      if (is.na(BF[[\"tau=0\"]])) say(\"BF for tau = 0: bayesmeta gives NA\", if (flat) \"with a flat effect prior, because it needs a proper one; the page shows it with a note\" else \"here\", \"(not compared)\")",
    "      else lchk(\"log BF for tau = 0\", BF[[\"tau=0\"]], 0, full$lbf_tau)",
    "      if (!flat && !is.na(BF[[\"mu=0\"]])) lchk(\"log BF for mu = 0\", BF[[\"mu=0\"]], 0, full$lbf_mu)",
    "      if (!flat) lchk(\"log marginal likelihood\", bm$marginal.likelihood, -kf * log(u), full$logml) }",
    "    cat(\"bayesmeta\", as.character(packageVersion(\"bayesmeta\")), \"\\n\") } }"
  ].join("\n");
  // The panel's last fit, if it was made on the studies that the page now shows.
  function fullFit(c) {
    var r = window.BayesFull && window.BayesFull.last, s = c.studies;
    return r && r.options && r.y.length === s.length && s.every(function (x, i) { return x.est === r.y[i] && x.se === r.se[i]; }) ? r : null;
  }
  function fullInputs(r) {
    function q(o) {
      return "list(" + ["mode", "median", "mean", "sd", "lower", "upper", "slower", "supper"].map(function (k) { return k + " = " + rNum(o[k]); }).join(", ") +
        ", multimodal = " + (o.multimodal ? "TRUE" : "FALSE") + ")";
    }
    var t = r.options.tauPrior, m = r.options.muPrior;
    return ["tau_prior <- list(type = " + rStr(t.type) + ["scale", "df", "upper", "rate", "meanlog", "sdlog"].filter(function (k) { return t[k] !== undefined; })
        .map(function (k) { return ", " + k + " = " + rNum(t[k]); }).join("") + ")",
      "mu_prior <- " + (r.flatMu ? "c(NA_real_, NA_real_)   # flat (improper) prior for the overall effect" : rVec([m.mean, m.sd]) + "   # normal prior for the overall effect: mean, SD"),
      "level <- " + rNum(r.level),
      "prior_proper <- " + (r.priorProper === false ? "FALSE" : "TRUE") + "   # an improper tau prior has no Bayes factor",
      "full <- list(tau = " + q(r.tau) + ",", "  mu = " + q(r.mu) + ",", "  pred = " + q(r.pred) + ",",
      "  lbf_tau = " + rNum(r.log_bf_tau0) + ", lbf_mu = " + rNum(r.log_bf_mu0) + ", logml = " + rNum(r.logml) + ",",
      "  shrink = list(", r.shrink.map(function (o) { return "    " + q(o); }).join(",\n") + "))"].join("\n");
  }

  function buildScript(c) {
    var p = c.page, s = c.studies, L = [];
    L.push("## Ahmadmeta bayesian-ma -- R check of the numbers this page displayed");
    L.push("## Generated " + new Date().toISOString() + " from the inputs the page analysed (k = " + s.length + ").");
    L.push("## Run: Rscript bayesian-ma-check.R   (needs metafor only for the Paule-Mandel tau^2;");
    L.push("##      bayesmeta, if installed, also repeats the full Bayesian panel)");
    L.push("");
    L.push(R_HELPERS);
    L.push("label <- " + rStrVec(s.map(function (x) { return x.label; })));
    L.push("yi    <- " + rVec(s.map(function (x) { return x.est; })));
    L.push("sei   <- " + rVec(s.map(function (x) { return x.se; })));
    L.push("mu0 <- " + rNum(c.mu0) + "; tau0 <- " + rNum(c.tau0) + "   # normal prior on theta");
    L.push("tau_method <- " + rStr(c.tauMethod) + "   # \"PM\" plug-in Paule-Mandel, \"0\" fixed effect, \"manual\"");
    L.push("tau2_manual <- " + rNum(c.tau2Manual));
    L.push("threshold <- " + rNum(c.threshold) + "; rope <- " + rNum(c.rope));
    L.push("## values the page displayed (full precision)");
    L.push("page <- list(k = " + rNum(p.k) + ", tau2 = " + rNum(p.tau2) + ", mu = " + rNum(p.mu) + ", lo = " + rNum(p.lo) + ", hi = " + rNum(p.hi) +
           ", pLess = " + rNum(p.pLess) + ", pInside = " + rNum(p.pInside) + ")");
    L.push("");
    L.push("v <- sei^2; k <- length(yi)");
    L.push("tau2 <- if (tau_method == \"0\") 0 else if (tau_method == \"manual\") {");
    L.push("  if (is.finite(tau2_manual) && tau2_manual >= 0) tau2_manual else 0   # not reached: the page refuses an invalid manual entry");
    L.push("} else if (k < 2) 0 else {");
    L.push("  suppressPackageStartupMessages(library(metafor))");
    L.push("  ## upper end of the root search: the page doubles its bracket from 1 until Q(hi) <= k - 1 (shared/ma-core.js");
    L.push("  ## tau2PM). metafor's default tau2.max is the larger of 100 and 10 * mad(yi)^2 and it stops when the root lies");
    L.push("  ## above that (e.g. mad(yi) = 0 with one far study), so the page's bracket is passed to it as tau2.max.");
    L.push("  Qgen <- function(t2) { w <- 1 / (v + t2); sum(w * (yi - sum(w * yi) / sum(w))^2) }");
    L.push("  hi <- 1; n2 <- 0; while (Qgen(hi) > k - 1) { hi <- 2 * hi; n2 <- n2 + 1; if (n2 > 1100 || !is.finite(hi)) stop(\"PM tau2 could not be bracketed\") }");
    L.push("  ## tight convergence so R reaches the PM root the page solves for (metafor's default tol stops ~1e-4 short)");
    L.push("  ## metafor's tol is ABSOLUTE in tau^2 units, so on data in tiny units it stops far from the root (tau^2 ~ 1e-16");
    L.push("  ## vs tol 1e-12). Fit on yi and sei divided by a power of 2 near the SEs: exact in floating point, and the PM");
    L.push("  ## tau^2 of the rescaled data is tau^2 / sc^2, so the root is found to the same relative accuracy at any scale.");
    L.push("  ## Q is unchanged by that rescaling, so the page's bracket hi becomes hi / sc^2 in the rescaled units.");
    L.push("  sc <- 2^round(log2(median(sei)))");
    L.push("  rma(yi / sc, sei = sei / sc, method = \"PM\", control = list(tol = 1e-12, maxiter = 10000, tau2.max = hi / sc^2))$tau2 * sc^2");
    L.push("}");
    L.push("prec <- 1 / tau0^2 + sum(1 / (v + tau2))");
    L.push("post_mu <- (mu0 / tau0^2 + sum(yi / (v + tau2))) / prec; post_sd <- sqrt(1 / prec)");
    L.push("z <- qnorm(0.975)");
    L.push("S <- max(abs(c(yi, sei)))   # the size of the data's units: mu and the CrI are on it, tau^2 on its square");
    L.push("cat(\"bayesian-ma R check:\", k, \"studies; tau^2 strategy\", tau_method, \"\\n\")");
    L.push("chk(\"k\", k, page$k, 0)");
    L.push("chk(\"tau^2 (plug-in)\", tau2, page$tau2, half = 5e-5, scale = S^2)   # shown to 4 decimals");
    L.push("chk(\"posterior mean\", post_mu, page$mu, scale = S)");
    L.push("chk(\"95% CrI lower\", post_mu - z * post_sd, page$lo, scale = S)");
    L.push("chk(\"95% CrI upper\", post_mu + z * post_sd, page$hi, scale = S)");
    L.push("if (is.finite(threshold)) chk(sprintf(\"P(theta < %g)\", threshold), pnorm((threshold - post_mu) / post_sd), page$pLess)");
    L.push("if (is.finite(rope) && rope >= 0) chk(sprintf(\"P(|theta| < %g)\", rope), if ((-rope - post_mu) > 0) pnorm((post_mu + rope) / post_sd) - pnorm((post_mu - rope) / post_sd) else pnorm((rope - post_mu) / post_sd) - pnorm((-rope - post_mu) / post_sd), page$pInside)");
    var full = fullFit(c);
    if (full) L.push("", "## the full Bayesian panel: its options and the values it displayed (full precision)", fullInputs(full), FULL_R, "");
    else L.push("cat(\"The full Bayesian panel had not been run on these studies, so this script does not cover it.\\n\")");
    L.push("cat(\"R:\", R.version.string, if (tau_method == \"PM\" && k >= 2) paste(\"| metafor\", packageVersion(\"metafor\")) else \"\", \"\\n\")");
    L.push("finish()");
    return L.join("\n") + "\n";
  }
  window.__almBayesMARScript = function () { var c = window.__almRCheckInputs && window.__almRCheckInputs(); return c ? buildScript(c) : null; };
  function ready(fn) { if (document.readyState !== "loading") fn(); else document.addEventListener("DOMContentLoaded", fn); }
  ready(function () {
    attachRCheck({
      mount: ".actions", filename: "bayesian-ma-check.R",
      getInputs: function () { return window.__almRCheckInputs ? window.__almRCheckInputs() : null; },
      refuse: "Nothing to check: the page shows no posterior (enter studies and a prior SD > 0).",
      buildScript: buildScript,
      webrNote: function (c) { return fullFit(c) ? "The full Bayesian panel is repeated here in base R. bayesmeta is not part of the R that runs in the browser: download the script and run it in R with bayesmeta installed to repeat the panel with that package too." : "The full Bayesian panel has not been run on these studies, so only the plug-in result is checked."; },
      packages: function (c) { return c.tauMethod === "PM" && c.studies.length >= 2 ? ["metafor"] : []; },
    });
  });
})();
