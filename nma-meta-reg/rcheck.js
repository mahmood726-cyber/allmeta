/* nma-meta-reg/rcheck.js -- the page's two R user paths (app-local).
 * "Download R script" and "Verify in R (WebR)" run the SAME script, built from the inputs the page last
 * analysed (window.AlmRCheck.set(state) is called by the page's run()). The script recomputes every
 * displayed number in R, prints page value, R value and absolute difference, and ends with MATCH n/n or
 * MISMATCH. WebR runs through the unchanged shared/webr-runner.js (site-pinned packages, SHA-256 checked).
 */
(function (global) {
  "use strict";
  var FILENAME = "nma-meta-reg-check.R", PKGS = ["netmeta"], PKG_NOTE = "R netmeta::netmetareg";
  // ---- shared by this page's two R paths (download + in-page WebR); app-local copy ----
  var state = null, busy = false, gen = 0;   // gen: bumped on every set(), so a late R result can be recognised as stale
  function rnum(x) { return typeof x !== "number" || isNaN(x) ? "NA" : isFinite(x) ? String(x) : (x > 0 ? "Inf" : "-Inf"); }
  function rstr(s) { return JSON.stringify(String(s)); }
  function rvec(a, f) { return "c(" + a.map(f || rnum).join(", ") + ")"; }
  var HEAD = [
    "options(warn = 1, width = 250)",
    "cat(R.version.string, \"\n\")",
    ".chk <- data.frame(quantity = character(), page = numeric(), R = numeric(), tol = numeric(), unit = numeric(), stringsAsFactors = FALSE)",
    "# chk(): one displayed quantity -- the page's full-precision value, R's value, the tolerance and the quantity's unit.",
    "# Agreement: |page - R| <= tol * min(max(|R|, unit), 1): relative to |R|, floored at the quantity's own unit",
    "# (median SE for effects, SEs and limits -- the median, so one practically unweighted study cannot inflate it -- its square for tau^2, that over the covariate's RMS spread",
    "# for slopes, the covariate's RMS for x-bar, 1 for counts and Q), and never looser than the former absolute",
    "# tolerance (the cap at 1). An absolute tolerance alone is vacuous for data in small units (B4 C15).",
    "chk <- function(quantity, page, r, tol, unit = 1) {",
    "  r <- if (length(r) == 1 && is.numeric(r)) as.numeric(r) else NA_real_",
    "  .chk[nrow(.chk) + 1, ] <<- list(quantity, as.numeric(page), r, tol, unit)",
    "}"
  ];
  var FOOT = [
    "# identical infinities (e.g. a log-likelihood at Q = 0) agree; anything else infinite does not",
    ".chk$abs_diff <- ifelse(is.infinite(.chk$page) & .chk$page == .chk$R & !is.na(.chk$R), 0, abs(.chk$page - .chk$R))",
    ".chk$ok <- !is.na(.chk$abs_diff) & .chk$abs_diff <= .chk$tol * pmin(pmax(ifelse(is.na(.chk$R), 0, abs(.chk$R)), .chk$unit), 1)",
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
      '<p class="hint" style="margin:0 0 0.5rem">Both buttons use the same R script, generated from the inputs this page last analysed. It recomputes the counts, Q<sub>E</sub>, x&#772;, &tau;&sup2;, effects, slopes and predictions shown for that analysis with ' + PKG_NOTE + ' (the model and input the page fitted), prints each next to the page\'s value and the absolute difference, and ends with <code>MATCH n/n</code> or <code>MISMATCH</code>.</p>' +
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
      // The script prints "MISMATCH 0/0 (R did not complete the check)" when R itself stops with an error. Shown
      // alone that read as a disagreement between the page and R, although no value had been compared: say what
      // happened instead. (netmeta 3.4-0, the version in this site's WebR, always stops inside
      // netmetareg(consistency = FALSE), so no UMIE fit could ever be verified here.)
      var rerr = /^R ERROR:\s*(.*)$/m.exec(r.stdout);
      if (rerr) {
        var nm = String((r.versions || {}).netmeta || "");
        v.textContent = "R (WebR) did not complete the check: R stopped with an error (" + rerr[1].trim() + ") before the comparison was finished, so this is not a disagreement between the page and R, and not a confirmation either." +
          (state && state.page && state.page.model === "umie" && /^3\.4/.test(nm)
            ? " netmetareg(consistency = FALSE), the UMIE model, stops with this error in netmeta " + nm + ", the version in this site's WebR. Use Download R script and run it in R with a newer netmeta (the validation archive used 3.7-0)."
            : " Use Download R script to run the check in your own R.");
      } else
      v.textContent = line ? "R (WebR): " + line : "R (WebR) printed no MATCH/MISMATCH line: the check did not complete.";
      setStatus("R finished (" + vers + ").");
    } catch (e) {
      // XREV-631 A3: an error from a run the user has since superseded belongs to the earlier analysis too
      v.textContent = stale()
        ? "R stopped on an earlier analysis: the inputs changed while R was running, so that error was discarded." + (state ? " Press Verify in R again." : "")
        : "R was not run: " + (e && e.message ? e.message : String(e));
    } finally { busy = false; refresh(); }
  }

  // Models other than the default (common slope, UMIE) and arm-level input: same check pattern, written in
  // terms of netmetareg's own coefficients (names "T02", "T02:covariate", "nonref:covariate", "Ival:covariate",
  // ".comp_T01_vs_T02:Ival:covariate"); every displayed effect, slope and prediction is c'b with SE sqrt(c'Vc).
  function buildScriptExt(s) {
    var f = s.page, tr = s.treatments, m = s.method, umie = f.model === "umie", assumption = f.assumption || "independent";
    var MULTI = "multi-arm contrast not involving study baseline";
    var nMulti = f.droppedRows.filter(function (r) { return r.reason === MULTI; }).length;
    var nInvalid = f.droppedRows.length - nMulti;
    function tl(dp) { return m === "FE" ? "1e-9" : String(0.5 * Math.pow(10, -dp)); }
    var body = [
      "suppressPackageStartupMessages(library(netmeta))",
      "cat(\"netmeta\", as.character(packageVersion(\"netmeta\")), \"(the pack validates against 3.7-0)\n\")",
      "Sys.setlocale(\"LC_COLLATE\", \"C\")"
    ];
    if (s.arms) {
      var bin = s.input === "arm-binary";
      body.push("# Arm rows as entered on the page; converted with pairwise() defaults, as the page converts them.",
        "a <- data.frame(",
        "  studyId = " + rvec(s.arms.map(function (r) { return r.studyId; }), rstr) + ",",
        "  treatment = " + rvec(s.arms.map(function (r) { return r.treatment; }), rstr) + ",",
        bin ? "  events = " + rvec(s.arms.map(function (r) { return r.events; })) + "," :
          "  mean = " + rvec(s.arms.map(function (r) { return r.mean; })) + ",\n  sd = " + rvec(s.arms.map(function (r) { return r.sd; })) + ",",
        "  n = " + rvec(s.arms.map(function (r) { return r.n; })) + ",",
        "  x = " + rvec(s.arms.map(function (r) { return r.covariate; })) + ", stringsAsFactors = FALSE)",
        "lab <- unique(c(" + rvec(s.rows.map(function (r) { return r.trtA; }), rstr) + ", " + rvec(s.rows.map(function (r) { return r.trtB; }), rstr) + "))");
    } else {
      body.push("# Contrast rows as analysed by the page: yi = effect of trtB relative to trtA, so treat1 = trtB, treat2 = trtA.",
        "d <- data.frame(",
        "  studlab = " + rvec(s.rows.map(function (r) { return r.studyId; }), rstr) + ",",
        "  trtA = " + rvec(s.rows.map(function (r) { return r.trtA; }), rstr) + ",",
        "  trtB = " + rvec(s.rows.map(function (r) { return r.trtB; }), rstr) + ",",
        "  yi   = " + rvec(s.rows.map(function (r) { return r.yi; })) + ",",
        "  sei  = " + rvec(s.rows.map(function (r) { return r.sei; })) + ",",
        "  x    = " + rvec(s.rows.map(function (r) { return r.covariate; })) + ", stringsAsFactors = FALSE)",
        "input_n <- nrow(d)",
        "valid_n <- sum(is.finite(d$yi) & is.finite(d$sei) & d$sei > 0 & is.finite(d$x) & d$trtA != d$trtB)",
        "# rows without an outcome stay in as NA (netmeta keeps them in its data; UMIE counts them per comparison)",
        "d <- d[is.finite(d$x) & d$trtA != d$trtB, , drop = FALSE]",
        "ok_out <- is.finite(d$yi) & is.finite(d$sei) & d$sei > 0",
        "d$yi[!ok_out] <- NA; d$sei[!ok_out] <- NA",
        "lab <- unique(c(d$trtA[ok_out], d$trtB[ok_out]))");
    }
    body.push(
      "trts <- " + rvec(tr, rstr) + "   # page order, reference first",
      "ref <- trts[1]; method <- " + rstr(m) + "; umie <- " + (umie ? "TRUE" : "FALSE") + "; assumption <- " + rstr(assumption),
      "# Order-preserving codes T01, T02, ... (pack PREREG A2); consistency models shift the covariate by round(mean(x)) (A5),",
      "# UMIE does not (the UMIE model is not invariant to the covariate origin).",
      "ord <- lab[order(gsub(\" \", \"_\", lab, fixed = TRUE), method = \"radix\")]",
      "code <- setNames(paste0(\"T\", formatC(seq_along(ord), width = max(2, nchar(length(ord))), flag = \"0\")), ord)");
    if (s.arms) {
      body.push("shift <- if (umie) 0 else round(mean(a$x))",
        "a$treatment <- unname(code[a$treatment])",
        "pw <- pairwise(treat = treatment, " + (bin ? "event = events" : "mean = mean, sd = sd") + ", n = n, studlab = studyId, data = a, sm = " + rstr(s.sm) + ")",
        "net <- suppressWarnings(netmeta(pw, reference.group = code[[ref]], common = (method == \"FE\"), random = (method != \"FE\")))",
        "sc <- tapply(a$x, a$studyId, function(z) z[1]); net$data$covariate <- unname(sc[as.character(net$data$.studlab)]) - shift",
        "okp <- is.finite(pw$TE) & is.finite(pw$seTE); input_ok <- sum(okp)",
        "excluded_studies <- length(setdiff(unique(as.character(pw$studlab)), unique(as.character(pw$studlab[okp]))))");
    } else {
      body.push("shift <- if (umie) 0 else round(mean(d$x))",
        "dd <- data.frame(studlab = d$studlab, treat1 = unname(code[d$trtB]), treat2 = unname(code[d$trtA]),",
        "  TE = d$yi, seTE = d$sei, covariate = d$x - shift, stringsAsFactors = FALSE)",
        "net <- netmeta(TE, seTE, treat1, treat2, studlab, data = dd, sm = \"MD\", reference.group = code[[ref]],",
        "  common = (method == \"FE\"), random = (method != \"FE\"))",
        "input_ok <- sum(ok_out)");
    }
    body.push(
      "# units of the compared quantities (see chk()): effects, slopes (effect per covariate unit), covariate",
      s.arms ? "us <- median(pw$seTE[okp]); xs <- a$x" : "us <- median(d$sei[ok_out]); xs <- d$x[ok_out]",
      "ug <- us / sqrt(mean((xs - mean(xs))^2)); if (!is.finite(ug)) ug <- us; ux <- sqrt(mean(xs^2))",
      "res <- suppressWarnings(netmetareg(net, covar = covariate, method.tau = method, reference.group = code[[ref]], consistency = !umie, assumption = assumption))",
      "print(res)",
      "b <- coef(res); names(b) <- gsub(\"`\", \"\", names(b)); V <- vcov(res); dimnames(V) <- list(names(b), names(b)); z <- qnorm(0.975)",
      "xbar <- mean(res$data$covariate[res$not.na]) + shift",
      "lin <- function(w) { nm <- names(w); e <- sum(w * b[nm]); se <- sqrt(drop(t(w) %*% V[nm, nm, drop = FALSE] %*% w)); c(e, se, e - z * se, e + z * se) }",
      "slname <- function(t) if (assumption == \"common\") grep(\"^(nonref|Ival):\", names(b), value = TRUE) else paste0(code[[t]], \":covariate\")",
      "slpair <- function(p) { tt <- unname(code[p]); paste0(\".comp_\", min(tt), \"_vs_\", max(tt), \":Ival:covariate\") }",
      "w2 <- function(t1, t2, sl, x) { w <- c(); c1 <- code[[t1]]; c2 <- code[[t2]]; if (c1 %in% names(b)) w[c1] <- 1; if (c2 %in% names(b)) w[c2] <- -1; w[sl] <- x; w }",
      "eff <- function(t, x) { w <- c(1, x - shift); names(w) <- c(code[[t]], slname(t)); lin(w) }",
      "chk(\"rows used n\", " + rnum(f.n) + ", res$k, 0)",
      s.arms ? "chk(\"studies not estimable (excluded)\", " + f.input.studiesExcluded.length + ", excluded_studies, 0)" :
        "chk(\"invalid input rows excluded\", " + nInvalid + ", input_n - valid_n, 0)",
      "chk(\"dropped multi-arm contrasts\", " + nMulti + ", input_ok - res$k, 0)",
      "chk(\"parameters p\", " + rnum(f.p) + ", res$p, 0)",
      "chk(\"treatments\", " + tr.length + ", length(lab), 0)",
      "chk(\"QE\", " + rnum(f.QE) + ", res$QE, 1e-9)",
      "chk(\"QE df\", " + rnum(f.QEdf) + ", res$k - res$p, 0)",
      "chk(\"x-bar (covariate mean)\", " + rnum(f.xMean) + ", xbar, 1e-9, ux)",
      "chk(\"tau^2\", " + rnum(f.tau2) + ", if (method == \"FE\") 0 else res$tau2, " + tl(4) + ", us^2)");
    var Q = ["estimate", "SE", "CI lower", "CI upper"], K = ["estimate", "se", "ci_lo", "ci_hi"];
    function four(prefix, obj, rexpr, dps, unit) {
      body.push("r <- " + rexpr);
      K.forEach(function (k, j) { body.push("chk(" + rstr(prefix + " " + Q[j]) + ", " + rnum(obj[k]) + ", r[" + (j + 1) + "], " + tl(dps[j]) + ", " + (unit || "us") + ")"); });
    }
    function pairExpr(key) { var pp = f.comparisonPairs[key]; return "c(" + rstr(pp[0]) + ", " + rstr(pp[1]) + ")"; }
    function slopeExpr(key) {
      if (key === "common") return "grep(\"^(nonref|Ival):\", names(b), value = TRUE)";
      return umie ? "slpair(" + pairExpr(key) + ")" : "slname(" + rstr(key) + ")";
    }
    tr.slice(1).forEach(function (t) {
      if (umie) four("d at covariate 0 " + t + " vs " + tr[0], f.d0[t], "lin(setNames(1, code[[" + rstr(t) + "]]))", [4, 4, 3, 3]);
      else four("beta at x-bar " + t + " vs " + tr[0], f.beta_at_mean[t], "eff(" + rstr(t) + ", xbar)", [4, 4, 3, 3]);
    });
    Object.keys(f.gamma).forEach(function (key) {
      four("gamma " + key, f.gamma[key], "lin(setNames(1, " + slopeExpr(key) + "))", [4, 4, 3, 3], "ug");
    });
    f.predictions.forEach(function (q, i) {
      if (umie) Object.keys(q.perComparison).forEach(function (key) {
        var pp = f.comparisonPairs[key];
        four("prediction x=" + q.x + " " + key, q.perComparison[key],
          "lin(w2(" + rstr(pp[0]) + ", " + rstr(pp[1]) + ", " + slopeExpr(assumption === "common" ? "common" : key) + ", " + rnum(q.x) + "))", [3, 4, 3, 3]);
      });
      else tr.slice(1).forEach(function (t) {
        four("prediction x=" + q.x + " " + t + " vs " + tr[0], q.perTreatment[t], "eff(" + rstr(t) + ", " + rnum(q.x) + ")", [3, 4, 3, 3]);
      });
    });
    return wrap([
      "# Ahmadmeta nma-meta-reg page: R check of the numbers the page displayed.",
      "# Generated by nma-meta-reg/rcheck.js from the page's current inputs; model netmeta::netmetareg(consistency = " +
        (umie ? "FALSE" : "TRUE") + ", assumption = \"" + assumption + "\")" + (s.arms ? ", arm-level input (" + s.sm + ")" : "") + ".",
      "# Run: Rscript --vanilla " + FILENAME + "   (needs netmeta)"
    ], body);
  }

  // state: { rows: [{studyId,trtA,trtB,yi,sei,covariate}] as parsed, treatments: [ref first], method, page: <AlmNmaMetaReg.fit result> }
  function buildScript(s) {
    if (s.model || s.arms) return buildScriptExt(s);
    var f = s.page, tr = s.treatments, m = s.method;
    var MULTI = "multi-arm contrast not involving study baseline";
    var nMulti = f.droppedRows.filter(function (r) { return r.reason === MULTI; }).length;
    var nInvalid = f.droppedRows.length - nMulti;
    // FE is closed form: 1e-9. REML/ML tau^2 comes from two different optimisers on a likelihood that can be
    // flat to 1e-10, so each quantity is compared at half a unit of the last digit the page displays
    // (4 dp: 5e-5, 3 dp: 5e-4); the printed abs_diff shows the actual agreement. Each tolerance is applied
    // relative to |R| floored at the quantity's unit and capped at the former absolute value (chk(), B4 C15).
    function tl(dp) { return m === "FE" ? "1e-9" : String(0.5 * Math.pow(10, -dp)); }
    var body = [
      "suppressPackageStartupMessages(library(netmeta))",
      "cat(\"netmeta\", as.character(packageVersion(\"netmeta\")), \"(the pack validates against 3.7-0)\n\")",
      "# Contrast rows as analysed by the page: yi = effect of trtB relative to trtA, so treat1 = trtB, treat2 = trtA.",
      "d <- data.frame(",
      "  studlab = " + rvec(s.rows.map(function (r) { return r.studyId; }), rstr) + ",",
      "  trtA = " + rvec(s.rows.map(function (r) { return r.trtA; }), rstr) + ",",
      "  trtB = " + rvec(s.rows.map(function (r) { return r.trtB; }), rstr) + ",",
      "  yi   = " + rvec(s.rows.map(function (r) { return r.yi; })) + ",",
      "  sei  = " + rvec(s.rows.map(function (r) { return r.sei; })) + ",",
      "  x    = " + rvec(s.rows.map(function (r) { return r.covariate; })) + ", stringsAsFactors = FALSE)",
      "# The page's engine (shared/nma-meta-regression.js) does not analyse rows with a non-finite yi, sei or covariate,",
      "# sei <= 0, or trtA == trtB; R drops the same rows before the covariate shift and the fit (XREV-631 finding 2).",
      "input_n <- nrow(d)",
      "d <- d[is.finite(d$yi) & is.finite(d$sei) & d$sei > 0 & is.finite(d$x) & d$trtA != d$trtB, , drop = FALSE]",
      "cat(\"Invalid input rows excluded by the page and R:\", input_n - nrow(d), \"\\n\")",
      "# units of the compared quantities (see chk()): effects, slopes (effect per covariate unit), covariate",
      "us <- median(d$sei); ug <- us / sqrt(mean((d$x - mean(d$x))^2)); if (!is.finite(ug)) ug <- us; ux <- sqrt(mean(d$x^2))",
      "trts <- " + rvec(tr, rstr) + "   # page order, reference first",
      "ref <- trts[1]; method <- " + rstr(m),
      "xpred <- " + rvec(f.predictions.map(function (q) { return q.x; })),
      "# As in the pack's validation (PREREG A2): netmetareg is given order-preserving codes T01, T02, ... because",
      "# make.names() can alter labels in its design columns; A5: the covariate is shifted by round(mean(x)), a pure",
      "# reparametrisation, and results are reported on the data scale.",
      "lab <- unique(c(d$trtA, d$trtB)); ord <- lab[order(gsub(\" \", \"_\", lab, fixed = TRUE), method = \"radix\")]",
      "# zero-padded to the width of the largest code (at least 2), so codes keep lexical order beyond 99 treatments",
      "code <- setNames(paste0(\"T\", formatC(seq_along(ord), width = max(2, nchar(length(ord))), flag = \"0\")), ord)",
      "shift <- round(mean(d$x))",
      "dd <- data.frame(studlab = d$studlab, treat1 = unname(code[d$trtB]), treat2 = unname(code[d$trtA]),",
      "  TE = d$yi, seTE = d$sei, covariate = d$x - shift, stringsAsFactors = FALSE)",
      "net <- netmeta(TE, seTE, treat1, treat2, studlab, data = dd, sm = \"MD\", reference.group = code[[ref]],",
      "  common = (method == \"FE\"), random = (method != \"FE\"))",
      "res <- netmetareg(net, covar = covariate, method.tau = method, reference.group = code[[ref]], consistency = TRUE, assumption = \"independent\")",
      "print(res)",
      "b <- coef(res); V <- vcov(res); z <- qnorm(0.975)",
      "xbar <- mean(res$data$covariate) + shift   # mean covariate of the rows netmetareg used",
      "# slope coefficient name: \"T02:covariate\" (netmeta prints it with backticks in some versions)",
      "gn <- function(i) { g <- paste0(i, \":covariate\"); if (g %in% names(b)) g else paste0(\"`\", g, \"`\") }",
      "at <- function(t, x) { i <- code[[t]]; g <- gn(i); h <- x - shift",
      "  e <- b[[i]] + h * b[[g]]; se <- sqrt(V[i, i] + h^2 * V[g, g] + 2 * h * V[i, g]); c(e, se, e - z * se, e + z * se) }",
      "slope <- function(t) { g <- gn(code[[t]]); se <- sqrt(V[g, g]); c(b[[g]], se, b[[g]] - z * se, b[[g]] + z * se) }",
      "chk(\"rows used n\", " + rnum(f.n) + ", res$k, 0)",
      "chk(\"invalid input rows excluded\", " + nInvalid + ", input_n - nrow(d), 0)",
      "# the card shows only rows dropped as multi-arm contrasts not involving the study baseline",
      "chk(\"dropped multi-arm contrasts\", " + nMulti + ", nrow(d) - res$k, 0)",
      "chk(\"parameters p\", " + rnum(f.p) + ", res$p, 0)",
      "chk(\"treatments\", " + tr.length + ", length(unique(c(d$trtA, d$trtB))), 0)",
      "chk(\"QE\", " + rnum(f.QE) + ", res$QE, 1e-9)",
      "chk(\"QE df\", " + rnum(f.QEdf) + ", res$k - res$p, 0)",
      "chk(\"x-bar (covariate mean)\", " + rnum(f.xMean) + ", xbar, 1e-9, ux)",
      "chk(\"tau^2\", " + rnum(f.tau2) + ", if (method == \"FE\") 0 else res$tau2, " + tl(4) + ", us^2)"
    ];
    var Q = ["estimate", "SE", "CI lower", "CI upper"], K = ["estimate", "se", "ci_lo", "ci_hi"];
    function four(prefix, obj, rexpr, dps, unit) {
      body.push("r <- " + rexpr);
      K.forEach(function (k, j) { body.push("chk(" + rstr(prefix + " " + Q[j]) + ", " + rnum(obj[k]) + ", r[" + (j + 1) + "], " + tl(dps[j]) + ", " + (unit || "us") + ")"); });
    }
    tr.slice(1).forEach(function (t) {
      four("beta at x-bar " + t + " vs " + tr[0], f.beta_at_mean[t], "at(" + rstr(t) + ", xbar)", [4, 4, 3, 3]);
      four("gamma " + t + " vs " + tr[0], f.gamma[t], "slope(" + rstr(t) + ")", [4, 4, 3, 3], "ug");
    });
    f.predictions.forEach(function (q, i) {
      tr.slice(1).forEach(function (t) {
        four("prediction x=" + q.x + " " + t + " vs " + tr[0], q.perTreatment[t], "at(" + rstr(t) + ", xpred[" + (i + 1) + "])", [3, 4, 3, 3]);
      });
    });
    return wrap([
      "# Ahmadmeta nma-meta-reg page: R check of the numbers the page displayed.",
      "# Generated by nma-meta-reg/rcheck.js from the page's current inputs; model netmeta::netmetareg(consistency = TRUE,",
      "# assumption = \"independent\"), the model the page fits. Run: Rscript --vanilla " + FILENAME + "   (needs netmeta)"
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
