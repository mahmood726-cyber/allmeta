/* nma-dose-response-app/r-model-check.js
 * "Download R script" and "Verify in R (WebR)" for the Model Summary.
 * The script is generated from the page's CURRENT analysed inputs (window._nmaState.rawData and the
 * analysed settings), refits the selected joint network in R and prints, for every quantity the Model Summary shows,
 * the page's value, R's value, |difference| and MATCH / MISMATCH / NOT CHECKED, then one final line
 * "MATCH n/n" or "MISMATCH k of n quantities differ" computed in R. The tolerance is half a unit in the
 * last digit the page displays (the page shows 1-3 decimals; app.js formatNumber).
 * In-browser R uses the unchanged shared/webr-runner.js (pinned same-origin webR); base R only.
 * App-local; no shared file is changed. The R code below is the R_ENGINE string.
 */
(function () {
  'use strict';

  var R_ENGINE = String.raw`# Independent base-R refit of the selected joint network model.
# Model types, FP powers and spline knots are supplied specifications, not checked selections.
# No fitted coefficients, offsets, tau2 or summary values are used to estimate the R model.
fmt_page <- function(v) {          # the page's formatNumber()
  if (length(v) != 1 || is.na(v) || !is.finite(v)) return("-")
  a <- abs(v)
  if (a >= 1000) sprintf("%.1f", v) else if (a >= 10) sprintf("%.2f", v) else sprintf("%.3f", v)
}
dp_page <- function(v) { a <- abs(v); if (a >= 1000) 1 else if (a >= 10) 2 else 3 }
MODEL_LABELS <- c(emax = "Emax", hill = "Sigmoid Emax", log_linear = "Log-linear", rcs = "RCS spline", fp = "Fractional poly")

wmean <- function(y, w) { s <- sum(w); if (s != 0) sum(w * y) / s else 0 }

weighted_stats <- function(y, w, pred, k) {   # computeWeightedStats()
  n <- length(y); m <- wmean(y, w)
  sse <- sum(w * (y - pred)^2); sst <- sum(w * (y - m)^2)
  rmse <- sqrt(sse / max(n, 1))
  r2 <- if (sst != 0) 1 - sse / sst else NaN
  aic <- if (is.finite(sse) && sse > 0 && n > 0) n * log(sse / n) + 2 * k else NaN
  aicc <- if (!is.finite(aic)) NaN else if (n <= k + 1) NaN else aic + 2 * k * (k + 1) / (n - k - 1)
  bic <- if (is.finite(sse) && sse > 0 && n > 0) n * log(sse / n) + k * log(n) else NaN
  list(sse = sse, rmse = rmse, r2 = r2, aic = aic, aicc = aicc, bic = bic, df = n - k)
}

rcs_basis <- function(d, knots, intercept) {   # unnormalised restricted cubic spline (Harrell; Hmisc::rcspline.eval norm = 0)
  K <- length(knots); last <- knots[K]; lm1 <- knots[K - 1]
  den <- if (last - lm1 != 0) last - lm1 else 1
  cols <- list()
  if (intercept) cols[[length(cols) + 1]] <- rep(1, length(d))
  cols[[length(cols) + 1]] <- d
  for (j in seq_len(K - 2)) {
    kj <- knots[j]
    cols[[length(cols) + 1]] <- pmax(d - kj, 0)^3 - pmax(d - lm1, 0)^3 * ((last - kj) / den) + pmax(d - last, 0)^3 * ((lm1 - kj) / den)
  }
  do.call(cbind, cols)
}
curve_design <- function(f, d, fb) {
  if (f$model %in% c("emax", "hill")) {
    h <- if (f$model == "hill") f$hill else 1
    x <- ifelse(d > 0, plogis(h * (log(d) - log(f$ed50))), 0)
    return(if (fb) cbind(1, x) else cbind(x))
  }
  if (f$model == "log_linear") {
    x <- log1p(d / f$shift)
    return(if (fb) cbind(1, x) else cbind(x))
  }
  if (f$model == "rcs") return(rcs_basis(d, f$knots, fb))
  term <- function(x, p) if (p == 0) log(x) else x^p
  at <- function(d) {
    x <- (d + f$shift) / f$doseScale
    a <- term(x, f$powers[1]); B <- cbind(a)
    if (length(f$powers) == 2) B <- cbind(B, if (f$powers[2] == f$powers[1]) a * log(x) else term(x, f$powers[2]))
    B
  }
  B <- sweep(at(d), 2, as.vector(at(0)), "-")
  if (fb) cbind(1, B) else B
}
predict_fit <- function(f, d) {
  if (is.null(f)) return(rep(0, length(d)))
  if (f$model %in% c("emax", "hill")) {
    h <- if (f$model == "hill") f$hill else 1
    return(f$e0 + f$emax * ifelse(d > 0, plogis(h * (log(d) - log(f$ed50))), 0))
  }
  if (f$model == "log_linear") return(f$e0 + f$slope * log1p(d / f$shift))
  as.vector(curve_design(f, d, f$includeIntercept) %*% f$betas)
}

# residual heterogeneity of y = X b + u + e, var(e) = v (the page's residualTau2; textbook DL, REML, PM/EB, SJ)
residual_tau2 <- function(y, v, X, method) {
  k <- length(y)
  scale <- sqrt(colSums(X^2)); scale[scale == 0] <- 1
  X <- sweep(X, 2, scale, "/")
  q <- qr(X, tol = 1e-7); p <- q$rank
  if (k <= p) return(0)
  X <- X[, q$pivot[seq_len(p)], drop = FALSE]
  Pm <- function(t2) { W <- diag(1 / (v + t2), k); if (p == 0) return(W); WX <- W %*% X; W - WX %*% solve(crossprod(X, WX), t(WX)) }
  rss <- function(t2) { P <- Pm(t2); drop(t(y) %*% P %*% y) }
  bracket <- function(f) { hi <- 1; while (f(hi) > 0 && hi < 1e300) hi <- hi * 2; if (f(hi) > 0) NA else hi }
  root <- function(f) {
    hi <- bracket(f)
    if (is.na(hi)) stop("No heterogeneity root bracketed; no verdict")
    # Locate the root's scale before uniroot, including outcomes in very small units.
    while (hi / 2 > 0 && f(hi / 2) <= 0) hi <- hi / 2
    uniroot(f, c(0, hi), tol = max(.Machine$double.xmin, 1e-13 * hi), maxiter = 2000)$root
  }
  if (method == "dl") { P <- Pm(0); return(max(0, (drop(t(y) %*% P %*% y) - (k - p)) / sum(diag(P)))) }
  if (method %in% c("pm", "eb")) { if (rss(0) <= k - p) return(0); return(root(function(t) rss(t) - (k - p))) }
  if (method == "sj") { t0 <- sum((y - mean(y))^2) / k; if (!(t0 > 0)) return(0); return(max(0, t0 * rss(t0) / (k - p))) }
  if (method == "reml") {
    score <- function(t2) { P <- Pm(t2); Py <- P %*% y; sum(Py^2) - sum(diag(P)) }
    if (score(0) <= 0) return(0)
    return(root(score))
  }
  residual_tau2(y, v, X, "dl")
}
joint_design <- function(rows, fits, fb, covariate = FALSE, jacobian = FALSE) {
  S <- outer(rows$study, unique(rows$study), "==") * 1
  blocks <- lapply(unique(rows$treatment), function(t) {
    f <- fits[[t]]; d <- rows$dose
    B <- curve_design(f, d, fb)
    if (jacobian && f$model %in% c("emax", "hill")) {
      h <- if (f$model == "hill") f$hill else 1
      g <- curve_design(f, d, FALSE)[, 1]; z <- g * (1 - g)
      doses <- rows$dose[rows$treatment == t & rows$dose > 0]
      near <- function(x, b) abs(x / b - 1) <= 512 * .Machine$double.eps
      ed_bound <- !length(doses) || near(f$ed50, 0.01 * min(doses)) || near(f$ed50, 5 * max(doses))
      h_bound <- !length(doses) || near(h, 0.1) || near(h, 100)
      B <- cbind(g)
      if (!ed_bound) B <- cbind(B, -f$emax * h * z)
      if (f$model == "hill" && !h_bound) B <- cbind(B, ifelse(d > 0, f$emax * h * z * log(d / f$ed50), 0))
      if (fb) B <- cbind(1, B)
    }
    B[rows$treatment != t, ] <- 0
    B
  })
  X <- cbind(S, do.call(cbind, blocks))
  if (covariate) X <- cbind(X, rows$cov)
  list(X = X, widths = vapply(blocks, ncol, 0L))
}

joint_linear <- function(rows, fits, fb, covariate, tau = 0) {
  design <- joint_design(rows, fits, fb, covariate)
  X <- design$X; w <- 1 / (1 / rows$bw + tau)
  # Scale columns before QR to preserve rank decisions across dose units.
  scale <- sqrt(colSums(X^2 * w)); scale[scale == 0] <- 1
  fit <- lm.wfit(sweep(X, 2, scale, "/"), rows$effect, w, tol = 1e-10)
  b <- fit$coefficients / scale; b[is.na(b)] <- 0
  studies <- unique(rows$study); trts <- unique(rows$treatment)
  offsets <- setNames(b[seq_along(studies)], studies)
  pos <- length(studies)
  for (j in seq_along(trts)) {
    t <- trts[j]; f <- fits[[t]]; width <- design$widths[j]
    cf <- unname(b[pos + seq_len(width)]); pos <- pos + width
    if (f$model %in% c("emax", "hill", "log_linear")) {
      f$e0 <- if (fb) cf[1] else 0
      if (f$model == "log_linear") f$slope <- tail(cf, 1) else f$emax <- tail(cf, 1)
    } else f$betas <- cf
    fits[[t]] <- f
  }
  list(fits = fits, offsets = offsets, beta = if (covariate) tail(b, 1) else 0,
       rss = sum(w * fit$residuals^2), rank = fit$rank)
}

joint_solve <- function(rows, fits, fb, covariate, tau = 0) {
  search <- names(fits)[vapply(names(fits), function(t)
    fits[[t]]$model %in% c("emax", "hill") && any(rows$dose[rows$treatment == t] > 0), FALSE)]
  lower <- upper <- start <- numeric(0); slots <- list()
  for (t in search) {
    pos <- rows$dose[rows$treatment == t & rows$dose > 0]; unit <- max(pos)
    lo <- log(min(pos) / unit) + log(0.01); hi <- log(5)
    hill <- fits[[t]]$model == "hill"
    slots[[t]] <- list(index = length(start) + seq_len(if (hill) 2 else 1), unit = unit)
    start <- c(start, if (is.null(fits[[t]]$ed50)) (lo + hi) / 2 else log(fits[[t]]$ed50 / unit),
               if (hill) if (is.null(fits[[t]]$hill)) 0 else log(fits[[t]]$hill))
    lower <- c(lower, lo, if (hill) log(0.1)); upper <- c(upper, hi, if (hill) log(100))
  }
  unpack <- function(x) {
    out <- fits
    for (t in search) {
      s <- slots[[t]]; out[[t]]$ed50 <- exp(x[s$index[1]]) * s$unit
      if (length(s$index) == 2) out[[t]]$hill <- exp(x[s$index[2]])
    }
    out
  }
  objective <- function(x) {
    if (any(x < lower | x > upper)) return(1e100)
    joint_linear(rows, unpack(x), fb, covariate, tau)$rss
  }
  if (length(start)) {
    start <- pmin(upper, pmax(lower, start))
    # Independent profile search: grid each curve, then refine all nonlinear parameters.
    for (pass in 1:3) for (t in search) {
      ix <- slots[[t]]$index
      grid <- expand.grid(seq(lower[ix[1]], upper[ix[1]], length.out = 41),
                          if (length(ix) == 2) c(-0.9, -0.5, 0, 0.5, 0.9, 1.3, 1.7, 2.5) else 0)
      best <- objective(start)
      for (j in seq_len(nrow(grid))) {
        x <- start; x[ix] <- as.numeric(grid[j, seq_along(ix)])
        val <- objective(x)
        if (val < best) { start <- x; best <- val }
      }
    }
    if (length(start) == 1) {
      o <- optimize(function(x) objective(x), c(lower, upper), tol = 1e-12)
      if (o$objective < objective(start)) start <- o$minimum
    } else for (restart in 1:5) {
      o <- optim(start, objective, method = "Nelder-Mead", control = list(reltol = 1e-13, maxit = 10000))
      if (o$value < objective(start)) start <- o$par else break
    }
    o <- optim(start, objective, method = "L-BFGS-B", lower = lower, upper = upper,
               control = list(factr = 1, pgtol = 0, maxit = 3000, ndeps = rep(1e-5, length(start))))
    if (o$value < objective(start)) start <- o$par
    for (j in seq_along(start)) for (end in c(lower[j], upper[j])) {
      x <- start; x[j] <- end
      if (objective(x) <= objective(start)) start <- x
    }
    fits <- unpack(start)
  }
  joint_linear(rows, fits, fb, covariate, tau)
}

fit_network <- function(base, cfg, fits) {
  rows <- base[base$treatment %in% names(fits), ]
  if (!nrow(rows)) stop("No fitted treatments")
  fb <- cfg$freeBaseline
  covariate <- cfg$useCovariate && sum(is.finite(rows$covariate)) >= 3
  cm <- if (covariate) weighted.mean(rows$covariate[is.finite(rows$covariate)], rows$bw[is.finite(rows$covariate)]) else 0
  rows$cov <- ifelse(is.finite(rows$covariate), rows$covariate - cm, 0)
  for (t in names(fits)) {
    f <- fits[[t]]; d <- rows$dose[rows$treatment == t]
    f$n <- length(d)
    if (f$model %in% c("emax", "hill")) {
      if (!any(d > 0)) { f$ed50 <- 1; if (f$model == "hill") f$hill <- 1; f$unidentified <- TRUE }
      f$k <- if (f$model == "hill") 3 + fb else 2 + fb
    } else f$k <- ncol(curve_design(f, d, fb))
    fits[[t]] <- f
  }
  tau <- 0; converged <- FALSE
  for (round in seq_len(if (cfg$randomEffects) 100 else 1)) {
    joint <- joint_solve(rows, fits, fb, covariate, tau)
    fits <- joint$fits
    X <- joint_design(rows, fits, fb, covariate, jacobian = TRUE)$X
    next_tau <- residual_tau2(rows$effect, 1 / rows$bw, X, cfg$tau2Method)
    if (!cfg$randomEffects) { converged <- TRUE; break }
    if (round > 1 && abs(next_tau - tau) <= 1e-10 * max(next_tau, 1e-12)) { converged <- TRUE; break }
    tau <- next_tau
  }
  if (!converged) stop("Joint random-effects refit did not converge; no verdict")
  # Summary statistics use the actual fitted weights. Heterogeneity is also reported for fixed effects.
  adjusted <- base
  off <- unname(joint$offsets[base$study]); off[is.na(off)] <- 0
  ca <- if (covariate) ifelse(is.finite(base$covariate), joint$beta * (base$covariate - cm), 0) else 0
  adjusted$value <- base$effect - off - ca
  adjusted$weight <- 1 / (1 / base$bw + if (cfg$randomEffects) tau else 0)
  for (t in names(fits)) {
    f <- fits[[t]]; i <- adjusted$treatment == t
    fits[[t]] <- modifyList(f, weighted_stats(adjusted$value[i], adjusted$weight[i], predict_fit(f, adjusted$dose[i]), f$k))
  }
  list(fits = fits, treatments = unique(base$treatment), data = adjusted,
       tau2 = setNames(rep(next_tau, length(fits)), names(fits)))
}

model_summary <- function(dat, cfg) {
  dat$bw0 <- ifelse(is.finite(dat$baseWeight), dat$baseWeight, ifelse(is.finite(dat$se) & dat$se > 0, 1 / dat$se^2, 1))
  arms <- tapply(dat$treatment, dat$study, function(x) max(1, length(unique(x))))
  base <- dat[dat$dose >= 0, ]
  base$bw <- if (cfg$multiArm) base$bw0 / arms[base$study] else base$bw0
  base$bw <- as.numeric(base$bw)
  net <- fit_network(base, cfg, specs)
  fits <- net$fits; fb <- cfg$freeBaseline
  minD <- min(net$data$dose); maxD <- max(net$data$dose); if (maxD == minD) maxD <- minD + 1
  td <- min(cfg$targetDose, max(net$data$dose))
  ref <- if (nzchar(cfg$reference)) fits[[cfg$reference]] else NULL
  out <- list()
  grid <- minD + (maxD - minD) * (0:80) / 80
  for (t in net$treatments) {
    f <- fits[[t]]; if (is.null(f)) next
    cur <- function(x) predict_fit(f, x) - (if (!is.null(ref)) predict_fit(ref, x) else 0)
    avg <- function(x) if (cfg$model == "auto") rep(NaN, length(x)) else cur(x)
    v <- cur(grid); va <- vapply(grid, avg, 0); dx <- diff(grid)
    target <- cur(td); tc <- NaN
    tau2 <- if (!is.na(net$tau2[t]) && is.finite(net$tau2[t])) unname(net$tau2[t]) else 0
    rad <- NaN  # current page withholds prediction intervals
    nz <- function(x) if (is.null(x)) NaN else x
    out[[t]] <- list(model = unname(MODEL_LABELS[f$model]), detail = if (is.null(f$detail)) "-" else f$detail, n = f$n,
      e0 = nz(f$e0), emax = if (!is.null(f$emax) && is.finite(f$emax)) f$emax else nz(f$slope), ed50 = nz(f$ed50), hill = nz(f$hill),
      aic = f$aic, aicc = f$aicc, bic = f$bic, q = f$sse, df = f$df, qdf = if (is.finite(f$df) && f$df != 0) f$sse / f$df else NaN,
      tau2 = tau2, pi_low = target - rad, pi_high = target + rad, rmse = f$rmse, r2 = f$r2,
      auc = sum((v[-1] + v[-length(v)]) * 0.5 * dx), auc_ma = sum((va[-1] + va[-length(va)]) * 0.5 * dx),
      target = target, target_ma = avg(td), target_copas = tc, unidentified = isTRUE(f$unidentified))
  }
  out
}

# ------------------------------- comparison ---------------------------------
compare_summary <- function(r, page) {
  n_ok <- 0; n_bad <- 0; n_nc <- 0
  cat(sprintf("%-10s %-16s %-16s %-16s %-11s %s\n", "treatment", "quantity", "page (shown)", "R", "|diff|", "verdict"))
  for (i in seq_len(nrow(page))) {
    t <- page$treatment[i]; qn <- page$quantity[i]; shown <- page$shown[i]; pv <- page$value[i]
    if (page$kind[i] == "nc") {
      cat(sprintf("%-10s %-16s %-16s %-16s %-11s %s\n", t, qn, shown, "-", "-", paste0("NOT CHECKED (", page$why[i], ")"))); n_nc <- n_nc + 1; next
    }
    rr <- r[[t]]
    if (is.null(rr)) { cat(sprintf("%-10s %-16s %-16s %-16s %-11s %s\n", t, qn, shown, "(no R fit)", "-", "MISMATCH")); n_bad <- n_bad + 1; next }
    if (isTRUE(rr$unidentified) && qn %in% c("emax", "ed50", "hill") && shown != "-") {
      # no positive dose: these parameters change no fitted value, so any value is a least-squares solution
      cat(sprintf("%-10s %-16s %-16s %-16s %-11s %s\n", t, qn, shown, "-", "-", "NOT CHECKED (not identified: no positive dose)")); n_nc <- n_nc + 1; next
    }
    rv <- rr[[qn]]
    if (page$kind[i] == "text") {
      rs <- as.character(rv); ok <- identical(rs, shown); d <- "-"
    } else {
      rs <- fmt_page(rv)
      if (shown == "-" || !is.finite(pv)) { ok <- (rs == "-") && (shown == "-"); d <- "-" }
      else if (!is.finite(rv)) { ok <- FALSE; d <- "-" }
      else { tol <- 0.5 * 10^(-dp_page(pv)); dd <- abs(rv - pv); ok <- dd <= tol; d <- sprintf("%.2e", dd) }
      rs <- if (is.finite(rv)) sprintf("%.10g", rv) else "-"
    }
    if (ok) n_ok <- n_ok + 1 else n_bad <- n_bad + 1
    cat(sprintf("%-10s %-16s %-16s %-16s %-11s %s\n", t, qn, shown, rs, d, if (ok) "MATCH" else "MISMATCH"))
  }
  n <- n_ok + n_bad
  cat(sprintf("\nchecked %d displayed quantities (tolerance: half a unit in the last digit the page shows); %d NOT CHECKED\n", n, n_nc))
  if (n > 0 && n_bad == 0) cat(sprintf("MATCH %d/%d\n", n_ok, n)) else cat(sprintf("MISMATCH %d of %d quantities differ\n", n_bad, n))
  invisible(n_bad == 0 && n > 0)
}
`;

  // Model Summary columns, in table order (index.html #summaryBody; app.js updateSummary)
  var COLS = ['treatment', 'model', 'detail', 'n', 'e0', 'emax', 'ed50', 'hill', 'aic', 'aicc', 'bic', 'q', 'df', 'qdf',
    'tau2', 'pi', 'rmse', 'r2', 'auc', 'auc_ma', 'target', 'target_ma', 'target_copas', 'target_ci', 'sucra', 'pbest'];
  var STAT_KEY = { e0: 'e0', emax: 'emax', ed50: 'ed50', hill: 'hill', aic: 'aic', aicc: 'aicc', bic: 'bic', q: 'q', df: 'df',
    qdf: 'dispersion', tau2: 'tau2', rmse: 'rmse', r2: 'r2', auc: 'auc', auc_ma: 'aucAvg', target: 'target',
    target_ma: 'targetAvg', target_copas: 'targetCopas' };
  var NOT_CHECKED = { model: "Model", detail: "Model detail", target_copas: "Target Copas", target_ci: 'Target 95% CI', sucra: 'SUCRA', pbest: 'P(best)' };

  function rNum(v) {
    if (typeof v !== 'number' || !isFinite(v)) return 'NA';
    return String(v);                       // shortest round-trip decimal: R reads back the same double
  }
  function rStr(s) { return JSON.stringify(String(s == null ? '' : s)); }
  function rVec(arr, f) { return 'c(' + arr.map(f).join(', ') + ')'; }

  // The text of each cell of a Model Summary row, read from the row's HTML (app.js updateSummary writes it
  // with innerHTML), so the same reader works in a browser and in the Node test harness.
  function cellTexts(tr) {
    var html = String(tr.innerHTML || '');
    var out = [];
    var re = /<td\b[^>]*>([\s\S]*?)<\/td>/gi, m;
    while ((m = re.exec(html))) {
      out.push(m[1].replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
        .replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim());
    }
    return out;
  }

  // Reads the page as it is now. Returns { script } or { refusal }.
  function buildScript() {
    var st = window._nmaState;
    if (!st || !Array.isArray(st.rawData) || !st.rawData.length) return { refusal: 'No data loaded: load or paste data and run the analysis first.' };
    var stats = Array.isArray(st.lastStats) ? st.lastStats : [];
    var body = document.getElementById('summaryBody');
    var trs = body ? Array.prototype.slice.call(body.children) : [];
    if (!stats.length || trs.length !== stats.length || trs.some(function (tr) { return cellTexts(tr).length !== COLS.length; })) return { refusal: 'The Model Summary is empty or out of date: run the analysis first.' };

    var rows = [];   // treatment, quantity, kind, value, shown, why
    stats.forEach(function (s, i) {
      var cells = cellTexts(trs[i]);
      COLS.forEach(function (c, j) {
        if (c === 'treatment') return;
        var shown = cells[j] == null ? '' : cells[j];
        if (NOT_CHECKED[c]) {
          rows.push([s.treatment, NOT_CHECKED[c], 'nc', NaN, shown, c === 'model' || c === 'detail' ? 'selected model/basis supplied to R; selection not checked' : c === 'target_copas' ? 'selection-bias sensitivity refit not checked' : 'bootstrap resampling not checked']);
        } else if (c === 'n') {
          rows.push([s.treatment, c, 'text', NaN, shown, '']);
        } else if (c === 'pi') {
          var parts = shown === '-' ? ['-', '-'] : shown.split(' to ');
          rows.push([s.treatment, 'pi_low', 'num', s.piLow, parts[0] || '-', '']);
          rows.push([s.treatment, 'pi_high', 'num', s.piHigh, parts[1] || '-', '']);
        } else {
          rows.push([s.treatment, c, 'num', s[STAT_KEY[c]], shown, '']);
        }
      });
    });

    var raw = st.rawData;
    var L = [];
    L.push('# NMA Dose Response Studio: Model Summary checked in R');
    L.push('# Generated by the page on ' + new Date().toISOString() + ' from the data and settings it is analysing now.');
    L.push('# Run in a fresh R session:  Rscript nma-dose-model-check.R   (base R only; no package is needed)');
    L.push('# Checks the selected joint fit. Model/basis selection, bootstrap and Copas sensitivity are NOT CHECKED.');
    L.push('');
    L.push('cfg <- list(model = ' + rStr(st.modelChoice) + ', freeBaseline = ' + (st.freeBaseline ? 'TRUE' : 'FALSE') +
      ', randomEffects = ' + (st.randomEffects ? 'TRUE' : 'FALSE') + ', tau2Method = ' + rStr(st.tau2Method || 'dl') +
      ', multiArm = ' + (st.multiArmAdjust ? 'TRUE' : 'FALSE') + ', useCovariate = ' + (st.useCovariate ? 'TRUE' : 'FALSE') +
      ', reference = ' + rStr(st.relativeMode ? (st.reference || '') : '') + ', targetDose = ' + rNum(st.targetDose) +
      ', selectionBias = ' + rStr(st.selectionBias || 'none') + ')');
    L.push('dat <- data.frame(');
    L.push('  study = ' + rVec(raw, function (r) { return rStr(r.study); }) + ',');
    L.push('  treatment = ' + rVec(raw, function (r) { return rStr(r.treatment); }) + ',');
    L.push('  dose = ' + rVec(raw, function (r) { return rNum(r.dose); }) + ',');
    L.push('  effect = ' + rVec(raw, function (r) { return rNum(r.effect); }) + ',');
    L.push('  se = ' + rVec(raw, function (r) { return rNum(r.se); }) + ',');
    L.push('  covariate = ' + rVec(raw, function (r) { return rNum(r.covariate); }) + ',');
    L.push('  baseWeight = ' + rVec(raw, function (r) { return rNum(r.baseWeight); }) + ',');
    L.push('  stringsAsFactors = FALSE)');
    // Only model specifications cross into the R fit: never coefficients, offsets or heterogeneity estimates.
    var names = Object.keys(st.fits);
    function spec(f) {
      var entries = ['model = ' + rStr(f.model), 'includeIntercept = ' + (st.freeBaseline ? 'TRUE' : 'FALSE')];
      ['shift', 'doseScale'].forEach(function (k) { if (Number.isFinite(f[k])) entries.push(k + ' = ' + rNum(f[k])); });
      ['knots', 'powers'].forEach(function (k) { if (Array.isArray(f[k])) entries.push(k + ' = ' + rVec(f[k], rNum)); });
      return 'list(' + entries.join(', ') + ')';
    }
    L.push('specs <- setNames(list(' + names.map(function (t) { return spec(st.fits[t]); }).join(', ') + '), ' + rVec(names, rStr) + ')');
    L.push('# the Model Summary as the page shows it: full-precision value and the displayed text');
    L.push('page <- data.frame(');
    L.push('  treatment = ' + rVec(rows, function (r) { return rStr(r[0]); }) + ',');
    L.push('  quantity = ' + rVec(rows, function (r) { return rStr(r[1]); }) + ',');
    L.push('  kind = ' + rVec(rows, function (r) { return rStr(r[2]); }) + ',');
    L.push('  value = ' + rVec(rows, function (r) { return rNum(r[3]); }) + ',');
    L.push('  shown = ' + rVec(rows, function (r) { return rStr(r[4]); }) + ',');
    L.push('  why = ' + rVec(rows, function (r) { return rStr(r[5]); }) + ',');
    L.push('  stringsAsFactors = FALSE)');
    L.push('');
    L.push(R_ENGINE.trim());
    L.push('');
    L.push('cat("R:", R.version.string, "\\n")');
    L.push('cat("settings: model =", cfg$model, "| free baseline =", cfg$freeBaseline, "| random effects =", cfg$randomEffects,');
    L.push('    "| tau2 =", cfg$tau2Method, "| multi-arm adjust =", cfg$multiArm, "| reference =", if (nzchar(cfg$reference)) cfg$reference else "(none)",');
    L.push('    "| target dose =", cfg$targetDose, "| rows =", nrow(dat), "\\n\\n")');
    L.push('res <- model_summary(dat, cfg)');
    L.push('compare_summary(res, page)');
    return { script: L.join('\n') + '\n', key: L.slice(2).join('\n') };
  }

  var _runnerPromise = null;
  function loadRunner() {
    if (window.AlmWebR && typeof window.AlmWebR.runR === 'function') return Promise.resolve(window.AlmWebR);
    if (!_runnerPromise) _runnerPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = '../shared/webr-runner.js';
      s.onload = function () {
        if (window.AlmWebR && typeof window.AlmWebR.runR === 'function') resolve(window.AlmWebR);
        else reject(new Error('shared/webr-runner.js loaded but AlmWebR is missing'));
      };
      s.onerror = function () { reject(new Error('Could not load ../shared/webr-runner.js')); };
      document.head.appendChild(s);
    }).catch(function (e) { _runnerPromise = null; throw e; });
    return _runnerPromise;
  }

  function el(id) { return document.getElementById(id); }
  function setStatus(text) { var s = el('rModelCheckStatus'); if (s) s.textContent = text; }
  function showOutput(text) { var o = el('rModelCheckOutput'); if (o) { o.textContent = text; o.hidden = !text; } }
  function verdictLine(stdout) {
    var lines = String(stdout || '').split(/\r?\n/).filter(function (l) { return /^(MATCH \d+\/\d+|MISMATCH )/.test(l); });
    return lines.length ? lines[lines.length - 1] : '';
  }

  function download() {
    var b = buildScript();
    if (b.refusal) { setStatus(b.refusal); return; }
    var blob = new Blob([b.script], { type: 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'nma-dose-model-check.R';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    setStatus('Script downloaded (nma-dose-model-check.R). Run it with Rscript; it prints MATCH or MISMATCH.');
  }

  var busy = false;
  async function verify() {
    if (busy) return;
    var b = buildScript();
    if (b.refusal) { setStatus(b.refusal); return; }
    var btn = el('rModelCheckRun');
    busy = true; if (btn) btn.disabled = true;
    window.__nmaRModelCheckLast = null;
    showOutput('');
    try {
      setStatus('Loading the pinned same-origin WebR runner...');
      var runner = await loadRunner();
      var res = await runner.runR({ script: b.script, packages: [], onStatus: setStatus });
      if (buildScript().key !== b.key) {
        setStatus('The analysis changed while R was running. Run the check again for the current Model Summary.');
        showOutput('');
        return;
      }
      if (!res.ok) throw new Error(res.error);
      var v = verdictLine(res.stdout);
      window.__nmaRModelCheckLast = { stdout: res.stdout, verdict: v, versions: res.versions, key: b.key };
      showOutput(res.stdout);
      setStatus(v ? ('R (' + res.versions.R + ', webR ' + res.versions.webR + '): ' + v) : 'R ran but printed no MATCH/MISMATCH line; see the output.');
    } catch (e) {
      window.__nmaRModelCheckLast = { error: String(e && e.message || e) };
      setStatus('R could not run in the browser: ' + (e && e.message || e) + '. The downloadable script is the check.');
    } finally {
      busy = false; if (btn) btn.disabled = false;
    }
  }

  function wire() {
    var d = el('rModelCheckDownload'); if (d) d.addEventListener('click', download);
    var r = el('rModelCheckRun'); if (r) r.addEventListener('click', verify);
    var body = el('summaryBody');
    if (body && typeof MutationObserver === 'function') {
      new MutationObserver(function () {
        var last = window.__nmaRModelCheckLast;
        if (last && last.key && buildScript().key !== last.key) {
          window.__nmaRModelCheckLast = null;
          showOutput('');
          setStatus('The Model Summary changed. Run the R check again.');
        }
      }).observe(body, { childList: true, subtree: true, characterData: true });
    }
  }
  window.NmaRModelCheck = { buildScript: buildScript };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
