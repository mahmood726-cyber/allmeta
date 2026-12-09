/* Influence v2: build a standalone metafor script that reproduces the page's analysis and checks
 * the displayed model, leave-one-out and influence numbers against R (the Baujat and radial plots are redrawn by R
 * for inspection only; their values are not compared). The script embeds the app's values, refits with metafor using the
 * global REML likelihood selection, prints the R output, and ends with
 *   "ALL n/n app values reproduced"   (exit status 0)  or
 *   "FAIL m/n app values differ ..."  (exit status 1).
 * Tolerances (archive rule, normalized |app-R|/max(1,|R|)): REML-dependent 1e-6; Q, Q p-value, df 1e-9;
 * influential flags and k exact.
 */
(function (global) {
  'use strict';
  function num(x) {
    if (x === null || x === undefined) return 'NA';
    if (typeof x === 'boolean') return x ? '1' : '0';
    if (!Number.isFinite(x)) throw new Error('Non-finite app value cannot be exported to R');
    return String(x); // shortest round-trip representation: exact double
  }
  function rstr(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n\t]/g, ' ') + '"'; }
  function vec(a, f) { return 'c(' + a.map(f || num).join(', ') + ')'; }

  // Global REML selection + fixed-tau2 refit shared by build() and buildParity(), so both
  // exported scripts fit the same tau2 mode as the app (never a local Fisher-scoring start).
  function remlFitter(p) {
    p('# Select REML independently from the data, never from the embedded app values.');
    p('# The REML terms use P = diag(w) - w w\'/W, w = 1/(v+t), written as sums of');
    p('# non-negative pairwise terms, so variances many decades apart keep their');
    p('# relative precision (no eigenvalues, no difference of large sums). Compare');
    p('# boundary and interior modes using adaptive score/likelihood bounds, not a');
    p('# fixed grid or one root.');
    p('reml_tau <- function(y, v) {');
    p('  k <- length(y)');
    p('  stopifnot(length(v) == k, all(is.finite(y)), all(is.finite(v)), all(v > 0))');
    p('  if (k < 2L) return(0)');
    p('  y <- y - y[which.min(v)]');
    p('  scale <- max(sqrt(max(v)), abs(y)); y <- y/scale; v <- (v/scale)/scale');
    p('  unscale <- function(t) { ans <- t*scale*scale; stopifnot(is.finite(ans)); ans }');
    p('  upper <- sum((y-mean(y))^2)');
    p('  if (upper == 0) return(0)');
    p('  if (k == 2L) return(unscale(max(0, ((y[1]-y[2])^2-sum(v))/2)))');
    p('  if (all(v == v[1])) return(unscale(max(0, upper/(k-1)-v[1])))');
    p('  dy <- outer(y, y, "-")');
    p('  others <- function(x) { s <- c(0, cumsum(x)); r <- rev(c(0, cumsum(rev(x)))); s[seq_len(k)] + r[-1L] }');
    p('  # upper = y\'(I-11\'/k)y: the score y\'P^2y-tr(P) is negative for t >= upper.');
    p('  evaluations <- 0L; eps <- 64*.Machine$double.eps*(k+1)');
    p('  at <- function(t) {');
    p('    evaluations <<- evaluations + 1L');
    p('    if (evaluations > 100000L) stop("REML global likelihood search did not resolve")');
    p('    # P = diag(w) - w w\'/W is the Laplacian of the pair weights G_ij = w_i w_j/W = q_i w_j, each at');
    p('    # most min(w_i, w_j); every term below is a sum of non-negative pair terms in G. Powers of w');
    p('    # overflowed (vi 1e-80 with 1) and powers of q = w/W underflowed (se 1e-90 with 1; round 2).');
    p('    d <- v+t; w <- 1/d; W <- sum(w); q <- w/W');
    p('    G <- outer(q, w); G <- (G+t(G))/2; diag(G) <- 0');
    p('    pd <- q*others(w)  # diag(P) = row sums of G');
    p('    u <- rowSums(G*dy); du <- outer(u, u, "-")  # u = Py');
    p('    A <- sum(u*u); B <- sum(pd)  # y\'P^2y and tr(P)');
    p('    C <- sum(G*du*du)/2  # y\'P^3y');
    p('    D <- sum(pd*pd) + sum(G*G)  # tr(P^2)');
    p('    Q <- sum(G*dy*dy)/2  # y\'Py');
    p('    # log det of the contrast covariance = sum(log(d)) + log(W) - log(k).');
    p('    ans <- list(t=t, ll=-(sum(log(d)) + log(W) - log(k) + Q)/2, A=A, B=B, s=(A-B)/2, C=C, D=D)');
    p('    if (any(!is.finite(unlist(ans)))) stop("REML search exceeds numerical precision")');
    p('    ans');
    p('  }');
    p('  boundary <- at(0); best <- boundary');
    p('  take <- function(p) {');
    p('    if (p$ll > best$ll || (best$t == 0 && boundary$s > 0 && p$t > 0 &&');
    p('        p$ll >= best$ll-eps*max(1, abs(best$ll)))) best <<- p');
    p('  }');
    p('  polish <- function(a, b) {');
    p('    # Bisect until the bracket is two adjacent doubles: a fixed 200 steps stopped above a mode below');
    p('    # 2^-200*upper, and that unpolished point then hid the mode (round 2).');
    p('    repeat {');
    p('      mid <- a$t+(b$t-a$t)/2');
    p('      if (mid == a$t || mid == b$t) break');
    p('      m <- at(mid); if (m$s > 0) a <- m else b <- m');
    p('    }');
    p('    take(at(a$t+(b$t-a$t)/2))');
    p('  }');
    p('  stack <- list(list(boundary, at(upper)))');
    p('  while (length(stack)) {');
    p('    interval <- stack[[length(stack)]]; stack[[length(stack)]] <- NULL');
    p('    a <- interval[[1]]; b <- interval[[2]]; width <- b$t-a$t');
    p('    # A(t) and B(t) decrease, bounding the score throughout [a,b].');
    p('    sLo <- (b$A-a$B-eps*(b$A+a$B))/2');
    p('    sHi <- (a$A-b$B+eps*(a$A+b$B))/2');
    p('    if (a$t > 0 && a$s == 0) take(a)');
    p('    if (b$s == 0) take(b)');
    p('    if (sLo > 0 || sHi < 0) next');
    p('    if (a$s > 0 && b$s < 0 && !(best$t > 0 && a$t <= best$t && best$t <= b$t)) polish(a, b)');
    p('    # ll\'\' = D/2-C. Strict concavity certifies the bracketed maximum.');
    p('    if (a$D*(1+eps)/2 < b$C*(1-eps)) next');
    p('    # Integrating either score bound limits every possible interior gain.');
    p('    riseA <- width*max(0, sHi); riseB <- width*max(0, -sLo)');
    p('    bound <- min(a$ll+riseA+eps*(abs(a$ll)+riseA), b$ll+riseB+eps*(abs(b$ll)+riseB))');
    p('    if (bound <= best$ll + 1e-11 + eps*max(k, abs(best$ll))) next');
    p('    floor <- min(v) # every contrast eigenvalue is at least min(v) (interlacing)');
    p('    mid <- if (b$t+floor > 4*(a$t+floor)) sqrt(a$t+floor)*sqrt(b$t+floor)-floor else a$t+width/2');
    p('    if (mid <= a$t || mid >= b$t) next');
    p('    m <- at(mid); stack <- c(stack, list(list(a, m), list(m, b)))');
    p('  }');
    p('  unscale(best$t)');
    p('}');
    p('# Fix tau2 only after selecting it for THIS subset. This prevents metafor\'s');
    p('# local optimizer/boundary check from replacing the selected mode.');
    p('rma_fit <- metafor::rma.uni  # the unpatched fitter (see with_code below)');
    p('refit <- function(...) {');
    p('  args <- list(...); keep <- if (is.null(args$subset)) seq_along(args$yi) else args$subset');
    p('  args$tau2 <- reml_tau(args$yi[keep], args$vi[keep])');
    p('  # Tight convergence, kept in model$control: a metafor without code2 (4.x) refits each');
    p('  # deletion itself with x$control, so its local REML search starts here and stops at 1e-12.');
    p('  if (is.null(args$control)) args$control <- list(tau2.init = args$tau2, threshold = 1e-12*max(1, args$tau2), maxiter = 10000L)');
    p('  model <- do.call(rma_fit, args)');
    p('  # tau2 was estimated above. Restore estimated-model metadata and the');
    p('  # metafor parameter penalties, retaining its likelihood and tau2 SE.');
    p('  # Diagnostic outlist results contain no fit.stats to repair.');
    p('  if (!is.null(model$fit.stats)) {');
    p('    model$tau2.fix <- FALSE; model$parms <- model$parms + 1L');
    p('    n <- c(ML=model$k, REML=model$k-model$p)');
    p('    for (est in names(n)) {');
    p('      ll <- model$fit.stats["ll", est]; q <- model$parms');
    p('      model$fit.stats["AIC", est] <- -2*ll + 2*q');
    p('      model$fit.stats["BIC", est] <- -2*ll + q*log(n[est])');
    p('      m <- max(n[est], q+2)');
    p('      model$fit.stats["AICc", est] <- -2*ll + 2*q*m/(m-q-1)');
    p('    }');
    p('  }');
    p('  model');
    p('}');
    p('fit <- function(y, v, slab) refit(yi=y, vi=v, slab=slab, method="REML", test="z")');
    p('# The existing code2 hooks bind the subset fitter locally in each diagnostic.');
    p('# They do not mutate the full model or hold its tau2 fixed across deletions.');
    p('code <- "rma.uni <- refit"');
    p('# metafor 4.x has no code2 hook. There the same substitution is made by binding rma.uni to');
    p('# refit inside the metafor namespace for the duration of the call, then restoring it, so every');
    p('# deletion refit uses the global REML search on any metafor version.');
    p('has_code2 <- "code2" %in% names(formals(metafor:::leave1out.rma.uni))');
    p('with_code <- function(f, ...) {');
    p('  if (has_code2) return(f(..., code2 = code))');
    p('  ns <- asNamespace("metafor"); unlockBinding("rma.uni", ns)');
    p('  assign("rma.uni", refit, envir = ns)');
    p('  on.exit({ assign("rma.uni", rma_fit, envir = ns); lockBinding("rma.uni", ns) })');
    p('  f(...)');
    p('}');
  }
  // state: {rows:[{te,se,label}], full, diag, excluded:[0-based], kept: summary or null, version}
  function build(state) {
    var rows = state.rows, full = state.full, diag = state.diag, ex = state.excluded || [];
    if (!rows || rows.length < 3 || !full || !diag || diag.length !== rows.length) throw new Error('Run the analysis first (at least 3 studies).');
    var L = [];
    var p = function (s) { L.push(s); };
    p('# Influence diagnostics: R reproduction script generated by allmeta influence' + (state.version ? ' ' + state.version : '') + '.');
    p('# Generated ' + new Date().toISOString() + '. Tested with R 4.6.0 and metafor 5.2-1.');
    p('# Run with:  Rscript influence-analysis.R   (needs the metafor package).');
    p('# It refits the REML random-effects model, leave1out(), influence(), baujat() and radial(),');
    p('# then compares the model, leave-one-out and influence values with R and exits with status 1 if any differ.');
    p('# The Baujat and radial values are drawn by R for inspection only and are not compared.');
    p('suppressMessages(library(metafor))');
    p('dat <- data.frame(study = ' + vec(rows, function (r) { return rstr(r.label); }) + ',');
    p('  yi = ' + vec(rows.map(function (r) { return r.te; })) + ',');
    p('  sei = ' + vec(rows.map(function (r) { return r.se; })) + ')');
    p('dat$vi <- dat$sei^2');
    remlFitter(p);
    p('res <- fit(dat$yi, dat$vi, dat$study)');
    p('print(res)');
    p('loo <- with_code(leave1out, res)');
    p('print(loo)');
    p('inf <- with_code(influence, res)');
    p('print(inf)');
    p('pdf("influence-plots.pdf")');
    p('plot(inf); with_code(baujat, res); radial(rma(dat$yi, dat$vi, method = "FE"))');
    p('invisible(dev.off())');
    p('excluded <- ' + (ex.length ? vec(ex.map(function (i) { return i + 1; })) : 'integer(0)') + '  # 1-based rows excluded in the app');
    p('if (length(excluded)) {');
    p('  res_ex <- fit(dat$yi[-excluded], dat$vi[-excluded], dat$study[-excluded])');
    p('  cat("\\nRe-fit excluding:", paste(dat$study[excluded], collapse = "; "), "\\n"); print(res_ex)');
    p('}');
    p('');
    p('# ---- App values (as computed in the browser) -------------------------------------------');
    var app = [], R = [], tol = [];
    function add(name, appValue, rExpr, t) { app.push(appValue); R.push(rExpr); tol.push(t); names.push(name); }
    var names = [];
    var T6 = 1e-6, T9 = 1e-9;
    add('full.mu', full.mu, 'as.numeric(coef(res))', T6);
    add('full.se', full.seMu, 'res$se', T6);
    add('full.ci.lb', full.ciLo, 'res$ci.lb', T6);
    add('full.ci.ub', full.ciHi, 'res$ci.ub', T6);
    add('full.zval', full.z, 'res$zval', T6);
    add('full.pval', full.p, 'res$pval', T6);
    add('full.tau2', full.tau2, 'res$tau2', T6);
    add('full.I2', full.I2, 'res$I2', T6);
    add('full.H2', full.H2, 'res$H2', T6);
    add('full.QE', full.Q, 'res$QE', T9);
    add('full.QEp', full.Qp, 'res$QEp', T9);
    add('full.k', rows.length, 'res$k', 0);
    var per = [
      ['loo.estimate', 'loo_mu', 'loo$estimate', T6], ['loo.se', 'loo_seMu', 'loo$se', T6],
      ['loo.ci.lb', 'loo_ciLo', 'loo$ci.lb', T6], ['loo.ci.ub', 'loo_ciHi', 'loo$ci.ub', T6],
      ['loo.zval', 'loo_z', 'loo$zval', T6], ['loo.pval', 'loo_p', 'loo$pval', T6],
      ['loo.tau2', 'loo_tau2', 'loo$tau2', T6], ['loo.I2', 'loo_I2', 'loo$I2', T6], ['loo.H2', 'loo_H2', 'loo$H2', T6],
      ['loo.Q', 'loo_Q', 'loo$Q', T9], ['loo.Qp', 'loo_Qp', 'loo$Qp', T9],
      ['inf.rstudent', 'resid', 'inf$inf$rstudent', T6], ['inf.dffits', 'dffits', 'inf$inf$dffits', T6],
      ['inf.cook.d', 'cooksD', 'inf$inf$cook.d', T6], ['inf.cov.r', 'covRatio', 'inf$inf$cov.r', T6],
      ['inf.hat', 'hat', 'inf$inf$hat', T6], ['inf.weight', 'weight', 'inf$inf$weight', T6],
      ['inf.dfbetas', 'dfbetas', 'inf$dfbs$intrcpt', T6], ['inf.is.infl', 'influential', 'as.numeric(inf$is.infl)', 0]
    ];
    var perApp = [];
    per.forEach(function (q) { perApp.push([q[0], diag.map(function (d) { return d[q[1]]; }), q[2], q[3]]); });
    var kept = state.kept;
    if (ex.length && kept) {
      [['excl.mu', kept.mu, 'as.numeric(coef(res_ex))', T6], ['excl.se', kept.seMu, 'res_ex$se', T6],
       ['excl.ci.lb', kept.ciLo, 'res_ex$ci.lb', T6], ['excl.ci.ub', kept.ciHi, 'res_ex$ci.ub', T6],
       ['excl.zval', kept.z, 'res_ex$zval', T6], ['excl.pval', kept.p, 'res_ex$pval', T6],
       ['excl.tau2', kept.tau2, 'res_ex$tau2', T6], ['excl.I2', kept.I2, 'res_ex$I2', T6], ['excl.H2', kept.H2, 'res_ex$H2', T6],
       ['excl.QE', kept.Q, 'res_ex$QE', T9], ['excl.QEp', kept.Qp, 'res_ex$QEp', T9], ['excl.k', kept.k, 'res_ex$k', 0]]
        .forEach(function (q) { add(q[0], q[1], q[2], q[3]); });
    }
    p('app <- list(');
    var entries = [];
    names.forEach(function (n, i) { entries.push('  ' + rstr(n) + ' = list(app = ' + num(app[i]) + ', r = quote(' + R[i] + '), tol = ' + tol[i] + ')'); });
    perApp.forEach(function (q) { entries.push('  ' + rstr(q[0]) + ' = list(app = ' + vec(q[1]) + ', r = quote(' + q[2] + '), tol = ' + q[3] + ')'); });
    p(entries.join(',\n'));
    p(')');
    p('# ---- Compare (normalized difference |app-R|/max(1,|R|); NA only matches NA) -------------');
    p('n <- 0; bad <- 0');
    p('for (q in names(app)) {');
    p('  a <- app[[q]]$app; r <- as.numeric(eval(app[[q]]$r)); t <- app[[q]]$tol');
    p('  if (length(a) != length(r)) { cat("FAIL", q, ": length app", length(a), "vs R", length(r), "\\n"); n <- n + max(1, length(a)); bad <- bad + max(1, length(a)); next }');
    p('  d <- ifelse(is.na(a) & is.na(r), 0, abs(a - r) / pmax(1, abs(r)))');
    p('  d[is.na(d)] <- Inf');
    p('  n <- n + length(d); f <- which(d > t); bad <- bad + length(f)');
    p('  for (i in head(f, 5)) cat(sprintf("FAIL %s[%d]: app %.10g, R %.10g, normalized difference %.3g > %g\\n", q, i, a[i], r[i], d[i], t))');
    p('}');
    p('cat(sprintf("metafor %s, %s\\n", packageVersion("metafor"), R.version.string))');
    p('if (bad == 0) {');
    p('  cat(sprintf("ALL %d/%d app values reproduced\\n", n, n))');
    p('} else {');
    p('  cat(sprintf("FAIL %d/%d app values differ beyond tolerance\\n", bad, n)); quit(status = 1)');
    p('}');
    return L.join('\n') + '\n';
  }
  function buildParity(obj) {
    if (!obj || obj.schema !== 'influence-parity-v1') throw new Error('Unsupported parity schema');
    if (!Array.isArray(obj.input) || !obj.input.length) throw new Error('Non-empty input required');
    obj.input.forEach(function (r) {
      if (!r || !Number.isFinite(r.yi) || !Number.isFinite(r.sei)) throw new Error('Non-finite input cannot be exported to R');
    });
    var o = obj.options;
    if (!o || !Array.isArray(o.panels) || !o.baujat) throw new Error('Invalid parity options');
    var keys = ['rstudent', 'dffits', 'cook', 'covr', 'tau2del', 'qedel', 'hat', 'weight', 'dfbetas'];
    if (o.panels.some(function (k) { return keys.indexOf(k) < 0; })) throw new Error('Unknown panel');
    if (!Number.isInteger(o.digits) || o.digits < 0 || o.digits > 12) throw new Error('Invalid digits');
    var b = o.baujat, symbols = { number: '"ids"', label: '"slab"', point: '19' };
    if (!Object.prototype.hasOwnProperty.call(symbols, b.symbol)) throw new Error('Invalid Baujat symbol');
    function bool(v) { return v ? 'TRUE' : 'FALSE'; }
    var L = [], p = function (s) { L.push(s); };
    p('# Influence parity batch 1');
    p('suppressMessages(library(metafor))');
    p('dat <- data.frame(study = ' + vec(obj.input, function (r) { return rstr(r.study); }) + ',');
    p('  yi = ' + vec(obj.input.map(function (r) { return r.yi; })) + ',');
    p('  sei = ' + vec(obj.input.map(function (r) { return r.sei; })) + ')');
    p('dat$vi <- dat$sei^2');
    p('# start_tau() only seeds the fs_hangs() simulation of the default metafor REML iterations below;');
    p('# the fit itself uses the same global REML selection as the app (reml_tau/refit).');
    p('start_tau <- function(y, v) {');
    p('  score <- function(t) {w <- 1/(v+t); mu <- sum(w*y)/sum(w); sum(w*w*(y-mu)^2) - sum(w) + sum(w*w)/sum(w)}');
    p('  if (score(0) <= 0) return(0)');
    p('  hi <- max(var(y), max(v), 1e-8); while (score(hi) > 0) hi <- hi*2');
    p('  uniroot(score, c(0, hi), tol = 1e-14, maxiter = 1000)$root');
    p('}');
    remlFitter(p);
    p('# metafor 5.2.1 rma.uni (REML, Fisher scoring) takes the step adj <- (Y\'PPY - tr(P))/tr(PP), resets only NA steps to 0, then');
    p('# halves while tau2 + adj < 0. When tr(PP) underflows to 0 (for example one sampling variance near 1e300) the step is -Inf and');
    p('# that loop never ends, so rma(), influence() and baujat() never return. The same iterations are repeated here first.');
    p('fs_hangs <- function(y, v, init) {');
    p('  k <- length(y); X <- cbind(rep(1, k)); Y <- as.matrix(scale(y, center = TRUE, scale = FALSE))');
    p('  tau2 <- init; threshold <- 1e-12*max(1, init); change <- threshold + 1; iter <- 0');
    p('  while (change > threshold) {');
    p('    iter <- iter + 1; old <- tau2; wi <- 1/(v + tau2); if (any(is.infinite(wi))) return(FALSE)');
    p('    W <- diag(wi, nrow = k); P <- W - W %*% X %*% tcrossprod(qr.solve(sqrt(W) %*% X, diag(k))) %*% crossprod(X, W); PP <- P %*% P');
    p('    adj <- c(crossprod(Y, PP) %*% Y - sum(diag(P)))/sum(diag(PP)); if (is.na(adj)) adj <- 0');
    p('    if (adj == -Inf) return(TRUE)');
    p('    while (tau2 + adj < 0) adj <- adj/2');
    p('    tau2 <- tau2 + adj; change <- abs(old - tau2); if (iter > 10000) return(FALSE)');
    p('  }');
    p('  FALSE');
    p('}');
    p('hang <- c(fs_hangs(dat$yi, dat$vi, start_tau(dat$yi, dat$vi)),');
    p('  sapply(seq_len(nrow(dat)), function(i) fs_hangs(dat$yi[-i], dat$vi[-i], start_tau(dat$yi[-i], dat$vi[-i]))))');
    p('if (any(hang)) stop(paste0("metafor cannot fit ", paste(c("the full data", paste("the data without", dat$study))[hang], collapse = "; "),');
    p('  ": its Fisher-scoring step is -Inf and rma() would never return (see the comment above). No R check of these values is possible with metafor\'s default REML algorithm."), call. = FALSE)');
    p('res <- fit(dat$yi, dat$vi, dat$study)');
    p('inf <- with_code(influence, res)');
    p('print(inf, digits = ' + o.digits + ', infonly = ' + bool(o.infonly) + ')');
    p('pdf("influence-parity-plots.pdf")');
    var panels = keys.slice(0, 8).map(function (k, i) { return o.panels.indexOf(k) >= 0 ? i + 1 : null; }).filter(function (v) { return v !== null; });
    if (o.panels.length) p('plot(inf, plotinf = ' + (panels.length ? vec(panels) : 'FALSE') + ', plotdfbs = ' + bool(o.panels.indexOf('dfbetas') >= 0) + ', logcov = ' + bool(o.logcov) + ', slab.style = ' + (o.label === 'name' ? 2 : 1) + ')');
    var args = ['baujat', 'res', 'symbol = ' + symbols[b.symbol]];
    ['xlim', 'ylim'].forEach(function (k) {
      if (b[k] !== null && b[k] !== undefined) {
        var v = b[k];
        if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite) || !(v[1] - v[0] > 1e-9 * Math.max(Math.abs(v[0]), Math.abs(v[1]))) || !Number.isFinite(v[1] - v[0])) throw new Error(k + ' limits invalid');
        args.push(k + ' = ' + vec(v));
      }
    });
    ['xlab', 'ylab'].forEach(function (k) { if (b[k]) args.push(k + ' = ' + rstr(b[k])); });
    args.push('grid = ' + bool(b.grid));
    p('with_code(' + args.join(', ') + ')');
    p('invisible(dev.off())');
    p('cat(sprintf("metafor %s, %s\\n", packageVersion("metafor"), R.version.string))');
    return L.join('\n') + '\n';
  }
  var api = { build: build, buildParity: buildParity, remlFitter: remlFitter };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmInfluenceR = api;
})(typeof window !== 'undefined' ? window : globalThis);
