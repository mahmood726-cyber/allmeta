# competing-risks-ma oracle: per-study cmprsk/survival estimates and metafor pooling for the pre-registered corpus.
# Usage: Rscript oracle.R [out.json]   (default: fixtures/oracle.json next to this script when run from tests/)
# Writes the exact input data alongside the R results so the node tests need no R.
suppressMessages({ library(cmprsk); library(survival); library(metafor); library(jsonlite) })
args <- commandArgs(trailingOnly = TRUE)
out <- if (length(args) >= 1) args[1] else file.path("fixtures", "oracle.json")

num <- function(x) if (is.null(x) || length(x) == 0 || !is.finite(x)) NULL else unname(x)

cif_at <- function(time, status, arm, t) {
  ci <- cuminc(time, status, group = arm, cencode = 0)
  tp <- timepoints(ci, t)
  res <- list()
  for (a in c("0", "1")) {
    nm <- paste(a, "1")
    est <- if (nm %in% rownames(tp$est)) tp$est[nm, 1] else NA
    v <- if (nm %in% rownames(tp$var)) tp$var[nm, 1] else NA
    ia <- arm == as.integer(a)
    km <- NA
    if (t <= max(time[ia])) {
      sf <- survfit(Surv(time[ia], status[ia] == 1) ~ 1)
      km <- 1 - summary(sf, times = t)$surv
    }
    res[[a]] <- list(cif = num(est), var = num(v), km1 = num(km))
  }
  res
}

fit_cox <- function(time, status, arm) {
  w <- NULL
  f <- withCallingHandlers(tryCatch(coxph(Surv(time, status == 1) ~ arm), error = function(e) e),
                           warning = function(x) { w <<- conditionMessage(x); invokeRestart("muffleWarning") })
  if (inherits(f, "error")) return(list(error = conditionMessage(f)))
  list(coef = num(coef(f)[1]), se = num(sqrt(vcov(f)[1, 1])), warning = w)
}

fit_crr <- function(time, status, arm) {
  f <- tryCatch(crr(time, status, cov1 = cbind(arm = arm), failcode = 1, cencode = 0), error = function(e) e)
  if (inherits(f, "error")) return(list(error = conditionMessage(f)))
  r <- list(coef = num(f$coef[1]), se = num(sqrt(f$var[1, 1])), converged = f$converged)
  # Amendment A1: tight refit from the same start
  g <- tryCatch(crr(time, status, cov1 = cbind(arm = arm), failcode = 1, cencode = 0, gtol = 1e-12, maxiter = 100), error = function(e) e)
  if (!inherits(g, "error")) r$tight <- list(coef = num(g$coef[1]), se = num(sqrt(g$var[1, 1])), converged = g$converged,
    score = num(g$score[1]), at_root = isTRUE(abs(g$score[1]) < 1e-6))   # A2: use the score, not the flag
  r
}

pool <- function(yi, vi, labels) {
  k <- length(yi)
  r <- list(k = k, labels = labels, yi = yi, vi = vi)
  if (k < 1) return(r)
  fe <- rma(yi, vi, method = "FE")
  r$fe <- list(mu = num(fe$b[1]), se = num(fe$se))
  re <- tryCatch(rma(yi, vi, method = "REML"), error = function(e) e)
  if (inherits(re, "error")) { r$reml_error <- conditionMessage(re); return(r) }
  r$reml <- list(mu = num(re$b[1]), se = num(re$se), tau2 = num(re$tau2), ci_lb = num(re$ci.lb), ci_ub = num(re$ci.ub))
  if (k >= 2) {
    kn <- rma(yi, vi, method = "REML", test = "knha")
    r$knha <- list(mu = num(kn$b[1]), se = num(kn$se), ci_lb = num(kn$ci.lb), ci_ub = num(kn$ci.ub))
    q <- qt(0.975, k - 1); s <- sqrt(re$tau2 + re$se^2)
    r$pi_t <- list(lb = num(re$b[1] - q * s), ub = num(re$b[1] + q * s))
    p <- predict(re)
    r$pi_metafor_default <- list(lb = num(p$pi.lb), ub = num(p$pi.ub), ci_lb = num(p$ci.lb), ci_ub = num(p$ci.ub))
  }
  # Amendment A1: tight REML refit
  ctl <- list(threshold = 1e-12, maxiter = 1000)
  rt <- tryCatch(rma(yi, vi, method = "REML", control = ctl), error = function(e) e)
  if (!inherits(rt, "error")) {
    r$tight <- list(reml = list(mu = num(rt$b[1]), se = num(rt$se), tau2 = num(rt$tau2), ci_lb = num(rt$ci.lb), ci_ub = num(rt$ci.ub)))
    if (k >= 2) {
      kt <- rma(yi, vi, method = "REML", test = "knha", control = ctl)
      r$tight$knha <- list(mu = num(kt$b[1]), se = num(kt$se), ci_lb = num(kt$ci.lb), ci_ub = num(kt$ci.ub))
      q <- qt(0.975, k - 1); s <- sqrt(rt$tau2 + rt$se^2)
      r$tight$pi_t <- list(lb = num(rt$b[1] - q * s), ub = num(rt$b[1] + q * s))
    }
  }
  r
}

analyse_set <- function(id, studies, horizons, note) {
  per <- list()
  for (s in studies) {
    e <- list(label = s$label, n = length(s$time),
              n_cause1 = c(sum(s$status[s$arm == 0] == 1), sum(s$status[s$arm == 1] == 1)),
              cox = fit_cox(s$time, s$status, s$arm), crr = fit_crr(s$time, s$status, s$arm), horizons = list())
    for (t in horizons) e$horizons[[as.character(t)]] <- cif_at(s$time, s$status, s$arm, t)
    per[[length(per) + 1]] <- e
  }
  pooled <- list()
  # pre-registered inclusion rule (protocol section 4 / app rule)
  ok_hr <- function(e) all(e$n_cause1 > 0)
  for (est in c("loghr_cs", "loghr_sd", "loghr_sd_tight")) {
    yi <- c(); vi <- c(); lab <- c()
    for (e in per) {
      if (!ok_hr(e)) next
      f <- if (est == "loghr_cs") e$cox else if (est == "loghr_sd") e$crr else e$crr$tight
      if (!is.null(f$error) || is.null(f$coef) || is.null(f$se)) next
      if (est == "loghr_sd" && !isTRUE(f$converged)) next
      if (est == "loghr_sd_tight" && !isTRUE(f$at_root)) next
      yi <- c(yi, f$coef); vi <- c(vi, f$se^2); lab <- c(lab, e$label)
    }
    pooled[[est]] <- pool(yi, vi, lab)
  }
  for (t in horizons) {
    tt <- as.character(t)
    for (est in c("rd", "logrr")) {
      yi <- c(); vi <- c(); lab <- c()
      for (e in per) {
        h <- e$horizons[[tt]]
        if (is.null(h[["0"]]$cif) || is.null(h[["1"]]$cif)) next
        F0 <- h[["0"]]$cif; F1 <- h[["1"]]$cif; v0 <- h[["0"]]$var; v1 <- h[["1"]]$var
        if (est == "rd") { y <- F1 - F0; v <- v1 + v0; if (!(v > 0)) next }
        else { if (!(F0 > 0 && F1 > 0)) next; y <- log(F1 / F0); v <- v1 / F1^2 + v0 / F0^2; if (!(v > 0)) next }
        yi <- c(yi, y); vi <- c(vi, v); lab <- c(lab, e$label)
      }
      pooled[[paste0(est, "@", tt)]] <- pool(yi, vi, lab)
    }
  }
  list(id = id, note = note, horizons = horizons,
       studies = lapply(studies, function(s) list(label = s$label, time = s$time, status = s$status, arm = s$arm)),
       per_study = per, pooled = pooled)
}

sets <- list()

# C1: survival::mgus2, study = diagnosis-year band, arm = male, cause 1 = PCM progression, cause 2 = death
m <- survival::mgus2
etime <- ifelse(m$pstat == 0, m$futime, m$ptime)
estat <- ifelse(m$pstat == 0, 2 * m$death, 1)
band <- cut(m$dxyr, c(-Inf, 1974, 1979, 1984, 1989, Inf), labels = c("dx<=1974", "dx1975-79", "dx1980-84", "dx1985-89", "dx>=1990"))
mk <- function(idx, lab, tm, st, ar) list(label = lab, time = as.numeric(tm[idx]), status = as.integer(st[idx]), arm = as.integer(ar[idx]))
arm_m <- as.integer(m$sex == "M")
sets[[length(sets) + 1]] <- analyse_set("C1-mgus2", lapply(levels(band), function(b) mk(which(band == b), b, etime, estat, arm_m)),
  c(60, 120), "survival::mgus2; study = diagnosis-year band; arm = male; cause 1 = PCM, 2 = death without PCM; months")

# C2 / C2r: survival::pbc randomised 312, study = stage, arm = D-penicillamine
p <- survival::pbc[1:312, ]
p <- p[!is.na(p$stage), ]
arm_p <- as.integer(p$trt == 1)
st_death <- c(0L, 2L, 1L)[p$status + 1]   # death -> 1, transplant -> 2
st_tx <- as.integer(p$status)             # transplant -> 1, death -> 2
stages <- sort(unique(p$stage))
sets[[length(sets) + 1]] <- analyse_set("C2-pbc-death", lapply(stages, function(s) mk(which(p$stage == s), paste0("stage", s), p$time, st_death, arm_p)),
  c(1825, 3650), "survival::pbc (312 randomised, stage known); study = stage; arm = D-penicillamine; cause 1 = death, 2 = transplant; days")
sets[[length(sets) + 1]] <- analyse_set("C2r-pbc-transplant", lapply(stages, function(s) mk(which(p$stage == s), paste0("stage", s), p$time, st_tx, arm_p)),
  c(1825, 3650), "as C2 with causes swapped: cause 1 = transplant, 2 = death")

# Synthetic edge cases
set.seed(20261204)
gen <- function(n, l1, l2, b1, b2 = 0, cmax = 3, comp = TRUE, digits = 6) {
  arm <- rep(0:1, length.out = n)
  t1 <- rexp(n, l1 * exp(b1 * arm)); t2 <- if (comp) rexp(n, l2 * exp(b2 * arm)) else rep(Inf, n)
  cc <- runif(n, 0, cmax)
  tm <- pmin(t1, t2, cc); st <- ifelse(tm == t1, 1L, ifelse(tm == t2, 2L, 0L))
  list(time = round(tm, digits) + 10^-digits, status = st, arm = arm)
}
lab <- function(g, l) c(list(label = l), g)
s1 <- lapply(1:3, function(i) lab(gen(80, 0.6, 0, 0.4, comp = FALSE), paste0("S1-", i)))
sets[[length(sets) + 1]] <- analyse_set("S1-no-competing", s1, c(1), "no competing events: CIF equals 1-KM")
s2 <- lapply(1:3, function(i) { g <- gen(60, 0.5, 0.6, 0.3); g$status[g$status == 1] <- 2L; lab(g, paste0("S2-", i)) })
sets[[length(sets) + 1]] <- analyse_set("S2-all-competing", s2, c(1), "all events competing: every cause-1 estimand refused")
s3 <- lapply(1:4, function(i) { g <- gen(120, 0.7, 0.5, -0.3, cmax = 2); g$time <- pmax(0.25, round(g$time * 4) / 4); lab(g, paste0("S3-", i)) })
sets[[length(sets) + 1]] <- analyse_set("S3-ties", s3, c(1), "heavy ties: times rounded to 0.25")
s4 <- lapply(1:4, function(i) lab(gen(100, 0.6, 0.5, 0.3), paste0("S4-", i)))
s4[[4]]$status[s4[[4]]$arm == 1 & s4[[4]]$status == 1] <- 2L   # all cause-1 events in arm 0
sets[[length(sets) + 1]] <- analyse_set("S4-separation", s4, c(1), "study S4-4 has all cause-1 events in arm 0")
ks <- rep(c(2, 3, 5, 8), length.out = 30)
for (mi in 1:30) {
  b <- 0.3 + rnorm(1, 0, 0.3)
  st <- lapply(1:ks[mi], function(j) lab(gen(sample(40:200, 1), 0.5 * exp(rnorm(1, 0, 0.3)), 0.4, b + rnorm(1, 0, 0.25), 0.1), paste0("m", mi, "-s", j)))
  sets[[length(sets) + 1]] <- analyse_set(paste0("S5-", mi), st, c(1), "random synthetic meta-analysis")
}

# Beats-R evidence (protocol section 7)
beats <- list()
s4set <- sets[[which(sapply(sets, `[[`, "id") == "S4-separation")]]
e4 <- s4set$per_study[[4]]
yi <- sapply(s4set$per_study, function(e) e$crr$coef); vi <- sapply(s4set$per_study, function(e) e$crr$se^2)
with_r <- rma(yi, vi, method = "REML")
beats$B1 <- list(crr_separated = e4$crr, pooled_with_crr_number = list(mu = num(with_r$b[1]), se = num(with_r$se), tau2 = num(with_r$tau2), k = with_r$k))
h <- lapply(s4set$per_study, function(e) e$horizons[["1"]])
F0 <- sapply(h, function(x) x[["0"]]$cif); F1 <- sapply(h, function(x) x[["1"]]$cif)
v0 <- sapply(h, function(x) x[["0"]]$var); v1 <- sapply(h, function(x) x[["1"]]$var)
wmsg <- character(0)
naive <- withCallingHandlers(rma(log(F1 / F0), v1 / F1^2 + v0 / F0^2, method = "REML"),
                             warning = function(x) { wmsg <<- c(wmsg, conditionMessage(x)); invokeRestart("muffleWarning") })
beats$B3 <- list(yi = as.character(log(F1 / F0)), k_used = naive$k, k_input = length(F1), warnings = wmsg, mu = num(naive$b[1]))

res <- list(meta = list(R = R.version.string, cmprsk = as.character(packageVersion("cmprsk")),
                        survival = as.character(packageVersion("survival")), metafor = as.character(packageVersion("metafor")),
                        jsonlite = as.character(packageVersion("jsonlite")), seed = 20261204,
                        generated = format(Sys.time(), "%Y-%m-%d %H:%M:%S %Z")),
            sets = sets, beats = beats)
writeLines(toJSON(res, auto_unbox = TRUE, digits = NA, null = "null", na = "null", pretty = FALSE), out)
cat("wrote", out, "sets:", length(sets), "\n")
