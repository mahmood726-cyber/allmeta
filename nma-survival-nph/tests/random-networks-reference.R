## random-networks-reference.R - R reference for nma-survival-nph/tests/random-networks.test.cjs
##
## The page's whole computation on random survival networks, from arm-level rows (events and person-time per study,
## treatment and follow-up interval) to the interval-specific log hazard ratios and their pool across intervals.
## 6 networks (3-6 treatments, 4-10 studies, 2-3 intervals, three-arm studies in every one, arms with zero events,
## a tenth of the arms with a 50-fold lower rate), each with the continuity correction added to every arm and only
## to study-intervals with a zero count.
##
## References (the comparators the page itself names):
##   contrasts       meta::pairwise(sm = "IRR", incr = 0.5, method.incr = "all" / "only0")
##   common effect and DerSimonian-Laird   netmeta::netmeta(method.tau = "DL")
##   REML and ML     metafor::rma.mv with the full multi-arm sampling covariance and compound-symmetric random
##                   effects (rho = 0.5), contrasts against each study's first arm. netmeta's own REML/ML treats
##                   the contrasts of a multi-arm study as independent and is not the model the page fits.
##                   Where the likelihood has a second, higher maximum at tau2 = 0 the reference is the fit there
##                   (tau2_optimizer keeps what rma.mv's optimiser returned).
##   pool across intervals   metafor::rma(method = "FE") of the interval estimates, per treatment
## Run (bundled WebR 4.5.1; netmeta is slow there, about 25 minutes):
##   node <webR runner> random-networks-reference.R > fixtures/random-networks-reference.json
suppressPackageStartupMessages({library(meta); library(netmeta); library(metafor)})
num <- function(x) ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.15g", x))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
sarr <- function(x) paste0("[", paste(sprintf("\"%s\"", x), collapse = ","), "]")
set.seed(4901)
out <- character(0)
for (i in 1:6) {
  nt <- sample(3:6, 1); trts <- LETTERS[1:nt]; ns <- sample(4:10, 1); nI <- sample(2:3, 1)
  base <- runif(nI, .02, .2); eff <- matrix(rnorm(nt * nI, 0, .4), nt, nI); eff[1, ] <- 0
  rows <- NULL
  for (s in 1:ns) {
    arms <- sample(trts, if (runif(1) < .25) 3 else 2); if (s <= nt - 1) arms <- unique(c(trts[s], trts[s + 1], arms))[1:max(2, length(arms))]
    het <- rnorm(1, 0, sample(c(0, .3), 1)); sz <- sample(c(30, 100, 400), 1)
    for (iv in 1:nI) for (a in arms) {
      pt <- round(sz * runif(1, 2, 8), 1); ev <- rpois(1, pt * base[iv] * exp(eff[match(a, trts), iv] + ifelse(a == arms[1], 0, het)) * sample(c(1, .02), 1, prob = c(.9, .1)))
      rows <- rbind(rows, data.frame(study = paste0("S", s), treatment = a, interval = iv, events = ev, ptime = pt))
    }
  }
  cfgs <- character(0)
  for (ccTo in c("all", "only0")) for (mt in c("DL", "REML", "ML")) {
    ivs <- character(0); ok <- TRUE; per <- list()
    for (iv in 1:nI) {
      d <- rows[rows$interval == iv, ]
      r <- tryCatch({
        pw <- pairwise(treat = treatment, event = events, time = ptime, studlab = study, data = d, sm = "IRR", incr = 0.5, method.incr = if (ccTo == "all") "all" else "only0", allstudies = TRUE)
        if (mt == "DL") {
          nm <- suppressWarnings(netmeta(pw, reference.group = "A", method.tau = "DL", common = TRUE, random = TRUE))
          tr <- setdiff(rownames(nm$TE.common), "A")
          res <- list(tr = tr, fe = nm$TE.common[tr, "A"], sefe = nm$seTE.common[tr, "A"], re = nm$TE.random[tr, "A"], sere = nm$seTE.random[tr, "A"], tau2 = nm$tau2, df = nm$df.Q, topt = nm$tau2)
        } else {
          tr <- setdiff(sort(unique(d$treatment)), "A"); yi <- c(); comp <- c(); sid <- c(); X <- NULL; Vb <- list()
          for (st in unique(d$study)) { b <- d[d$study == st, ]; b <- b[order(b$treatment), ]; m <- nrow(b)
            cc <- if (ccTo == "all" || any(b$events == 0)) 0.5 else 0
            lh <- log((b$events + cc) / b$ptime); v <- 1 / (b$events + cc)
            for (j in 2:m) { yi <- c(yi, lh[j] - lh[1]); comp <- c(comp, b$treatment[j]); sid <- c(sid, st)
              xr <- setNames(numeric(length(tr)), tr); if (b$treatment[j] %in% tr) xr[b$treatment[j]] <- 1; if (b$treatment[1] %in% tr) xr[b$treatment[1]] <- -1
              X <- rbind(X, xr) }
            V <- matrix(v[1], m - 1, m - 1); diag(V) <- v[1] + v[-1]; Vb[[length(Vb) + 1]] <- V }
          ## nlminb at a tight tolerance. Where it reports false convergence (flat likelihood), take its default fit and
          ## polish tau2 by a one-dimensional search of the profile log-likelihood (rma.mv with tau2 fixed) around it.
          dd <- data.frame(yi = yi, comp = comp, sid = sid); Vm <- bldiag(Vb)
          fitmv <- function(...) rma.mv(yi, Vm, mods = X, intercept = FALSE, random = ~ comp | sid, struct = "CS", rho = 0.5, method = mt, data = dd, ...)
          f <- tryCatch(fitmv(control = list(optimizer = "nlminb", rel.tol = 1e-12, iter.max = 2000, eval.max = 2000)), error = function(e) NULL)
          if (is.null(f)) { f0 <- fitmv(); t0 <- f0$tau2
            if (t0 < 1e-6) f <- fitmv(tau2 = 0) else {
              o <- optimize(function(t) as.numeric(logLik(fitmv(tau2 = t))), c(t0 * 0.999, t0 * 1.001), maximum = TRUE, tol = 1e-13)
              f <- fitmv(tau2 = o$maximum) } }
          ## The likelihood can have two maxima (one at tau2 = 0, one inside). rma.mv returns the one its optimiser reaches
          ## from its starting value; the estimate is the higher of the two, so compare with the fit at tau2 = 0.
          topt <- f$tau2; fz <- fitmv(tau2 = 0); if (as.numeric(logLik(fz)) > as.numeric(logLik(f)) + 1e-9) f <- fz
          res <- list(tr = tr, fe = rep(NA, length(tr)), sefe = rep(NA, length(tr)), re = as.numeric(coef(f)), sere = sqrt(diag(vcov(f))), tau2 = f$tau2, df = length(yi) - length(tr), topt = topt)
        }
        per[[iv]] <- res
        sprintf("{\"interval\":%d,\"ok\":true,\"treat\":%s,\"fe\":%s,\"se_fe\":%s,\"re\":%s,\"se_re\":%s,\"tau2\":%s,\"tau2_optimizer\":%s,\"df\":%s,\"n_multiarm\":%d}", iv, sarr(res$tr),
          arr(res$fe), arr(res$sefe), arr(res$re), arr(res$sere), num(res$tau2), num(res$topt), num(res$df), sum(table(d$study) > 2))
      }, error = function(e) sprintf("{\"interval\":%d,\"ok\":false,\"error\":\"%s\"}", iv, gsub("[\"\\\\\n]", " ", conditionMessage(e))))
      ivs <- c(ivs, r)
    }
    pl <- character(0)
    for (tname in trts[-1]) for (mdl in (if (mt == "DL") c("fe", "re") else "re")) {
      y <- unlist(lapply(per, function(p) if (!is.null(p) && tname %in% p$tr) p[[mdl]][match(tname, p$tr)])); se <- unlist(lapply(per, function(p) if (!is.null(p) && tname %in% p$tr) p[[if (mdl == "fe") "sefe" else "sere"]][match(tname, p$tr)]))
      if (length(y)) { f <- rma(yi = y, sei = se, method = "FE"); pl <- c(pl, sprintf("\"%s_%s\":[%s,%s]", tname, mdl, num(as.numeric(f$beta)), num(f$se))) }
    }
    cfgs <- c(cfgs, sprintf("{\"ccTo\":\"%s\",\"method\":\"%s\",\"intervals\":[%s],\"pooled\":{%s}}", ccTo, mt, paste(ivs, collapse = ","), paste(pl, collapse = ",")))
  }
  out <- c(out, sprintf("{\"id\":\"n%02d\",\"study\":%s,\"treatment\":%s,\"interval\":%s,\"events\":%s,\"ptime\":%s,\"fits\":[%s]}", i, sarr(rows$study), sarr(rows$treatment), arr(rows$interval), arr(rows$events), arr(rows$ptime), paste(cfgs, collapse = ",")))
}
cat(sprintf("{\"meta\":{\"R\":\"%s\",\"netmeta\":\"%s\",\"meta\":\"%s\",\"metafor\":\"%s\",\"seed\":4901},\"cases\":[\n%s]}\n", R.version.string, packageVersion("netmeta"), packageVersion("meta"), packageVersion("metafor"), paste(out, collapse = ",\n")))
