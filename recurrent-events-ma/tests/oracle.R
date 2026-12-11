# recurrent-events-ma R oracle.
# Usage: Rscript --vanilla oracle.R out.json
# Writes the corpus inputs (aggregated from open data sets) and the R reference values that
# tests/*.test.cjs compare against. See ../VALIDATION_PROTOCOL.md for checks and tolerances.
suppressPackageStartupMessages({
  library(metafor); library(metadat); library(survival); library(MASS); library(jsonlite)
})
args <- commandArgs(trailingOnly = TRUE)
out <- if (length(args)) args[1] else "oracle.json"
Z <- qnorm(0.975)

quiet <- function(expr) {
  warns <- character(0)
  val <- tryCatch(withCallingHandlers(expr, warning = function(w) {
    warns <<- c(warns, conditionMessage(w)); invokeRestart("muffleWarning") }),
    error = function(e) structure(list(msg = conditionMessage(e)), class = "oracle_error"))
  list(value = val, warnings = warns)
}

# ---------- two-stage ----------
cc <- function(eT, eC) { z <- (eT == 0 | eC == 0); list(eT = eT + 0.5 * z, eC = eC + 0.5 * z, cc = z) }

twoStage <- function(yi, vi) {
  r <- quiet(rma(yi, vi, method = "REML"))
  if (inherits(r$value, "oracle_error")) return(list(error = r$value$msg))
  f <- r$value; p <- predict(f); k <- f$k
  tpi <- if (k >= 2) as.numeric(f$beta) + c(-1, 1) * qt(0.975, k - 1) * sqrt(f$tau2 + f$se^2) else c(NA, NA)
  list(k = k, mu = as.numeric(f$beta), se = f$se, tau2 = f$tau2, ci_lb = f$ci.lb, ci_ub = f$ci.ub,
       QE = f$QE, I2 = f$I2, pi_default_lb = p$pi.lb, pi_default_ub = p$pi.ub,
       pi_t_lb = tpi[1], pi_t_ub = tpi[2], warnings = r$warnings)
}

# ---------- one-stage conditional Poisson-normal (CM.EL) exact reference ----------
studyLik <- function(x, m, off, mu, tau) {
  if (tau == 0) return(dbinom(x, m, plogis(mu + off), log = TRUE))
  lf <- function(z) dbinom(x, m, plogis(mu + tau * z + off), log = TRUE) + dnorm(z, log = TRUE)
  zz <- seq(-12, 12, length.out = 601); lv <- lf(zz); zm <- zz[which.max(lv)]; c0 <- max(lv)
  f <- function(z) exp(lf(z) - c0)
  a <- integrate(f, -14, zm, rel.tol = 1e-12, abs.tol = 0, subdivisions = 2000L)$value
  b <- integrate(f, zm, 14, rel.tol = 1e-12, abs.tol = 0, subdivisions = 2000L)$value
  log(a + b) + c0
}
loglik <- function(d, mu, tau) sum(mapply(studyLik, d$x, d$m, d$off, MoreArgs = list(mu = mu, tau = tau)))
profMu <- function(d, tau) {
  o <- optimize(function(mu) -loglik(d, mu, tau), c(-12, 12), tol = 1e-11)
  c(mu = o$minimum, ll = -o$objective)
}
exactCMEL <- function(eT, tT, eC, tC) {
  keep <- (eT + eC) > 0
  d <- list(x = eT[keep], m = (eT + eC)[keep], off = log(tT[keep] / tC[keep]))
  if (all(d$x == 0) || all(d$x == d$m)) return(list(error = "MLE infinite (separation)"))
  grid <- c(0, seq(0.01, 4, by = 0.01))
  pr <- t(sapply(grid, function(t) profMu(d, t)))
  j <- which.max(pr[, "ll"])
  if (j == 1) {
    lo <- 0; hi <- grid[2]
  } else { lo <- grid[max(1, j - 1)]; hi <- grid[min(length(grid), j + 1)] }
  o <- optimize(function(t) -profMu(d, t)["ll"], c(lo, hi), tol = 1e-9)
  tau <- o$minimum; best <- profMu(d, tau)
  if (pr[1, "ll"] >= best["ll"]) { tau <- 0; best <- pr[1, ] }
  list(mu = unname(best["mu"]), tau2 = tau^2, loglik = unname(best["ll"]), k = sum(keep),
       grid_tau_max = 4, grid_step = 0.01)
}
glmmFit <- function(model, eT, tT, eC, tC) {
  r <- quiet(rma.glmm(measure = "IRR", x1i = eT, t1i = tT, x2i = eC, t2i = tC, model = model))
  if (inherits(r$value, "oracle_error")) return(list(error = r$value$msg, warnings = r$warnings))
  f <- r$value
  list(beta = as.numeric(f$beta), se = f$se, tau2 = f$tau2, k = f$k, warnings = r$warnings)
}

# ---------- dataset builder ----------
analyse <- function(id, kind, source, licence, rows, notes = NULL) {
  eT <- rows$eT; eC <- rows$eC; tT <- rows$tT; tC <- rows$tC
  both0 <- eT == 0 & eC == 0
  es <- quiet(escalc(measure = "IRR", x1i = eT, t1i = tT, x2i = eC, t2i = tC, drop00 = TRUE))
  esv <- es$value
  res <- list(id = id, kind = kind, source = source, licence = licence, notes = notes,
              rows = rows, dropped00 = rows$label[both0],
              escalc = list(yi = as.numeric(esv$yi), vi = as.numeric(esv$vi)))
  ok <- !both0
  res$rma_poisson <- if (sum(ok) >= 2) twoStage(esv$yi[ok], esv$vi[ok]) else list(error = "k < 2")
  # NB variance: reported CI > phi > Poisson only
  has_phi <- !is.null(rows$phi) && any(!is.na(rows$phi))
  has_ci <- !is.null(rows$rr) && any(!is.na(rows$rr))
  if (has_phi || has_ci) {
    c2 <- cc(eT, eC)
    phi <- if (has_phi) rows$phi else rep(NA, length(eT))
    yi <- log(c2$eT / tT) - log(c2$eC / tC)
    vi <- 1 / c2$eT + 1 / c2$eC + ifelse(is.na(phi), 0, phi / rows$nT + phi / rows$nC)
    src <- ifelse(is.na(phi), "poisson", "phi")
    if (has_ci) {
      w <- !is.na(rows$rr)
      yi[w] <- log(rows$rr[w]); vi[w] <- ((log(rows$hi[w]) - log(rows$lo[w])) / (2 * Z))^2; src[w] <- "ci"
    }
    res$nb <- list(yi = yi, vi = vi, source = src)
    res$rma_nb <- if (sum(ok) >= 2) twoStage(yi[ok], vi[ok]) else list(error = "k < 2")
  }
  if (nrow(rows) >= 2) {
    res$exact_cmel <- exactCMEL(eT, tT, eC, tC)
    res$rma_glmm_cmel <- glmmFit("CM.EL", eT, tT, eC, tC)
    res$rma_glmm_umfs <- glmmFit("UM.FS", eT, tT, eC, tC)
  }
  res
}
mkrows <- function(label, eT, tT, nT, eC, tC, nC, phi = NULL, rr = NULL, lo = NULL, hi = NULL) {
  r <- data.frame(label = label, eT = eT, tT = tT, nT = nT, eC = eC, tC = tC, nC = nC)
  if (!is.null(phi)) r$phi <- phi
  if (!is.null(rr)) { r$rr <- rr; r$lo <- lo; r$hi <- hi }
  r
}

# ---------- IPD aggregation + IPD reference fits ----------
ipdCorpus <- function(id, source, licence, pt, stratumLabel, notes) {
  # pt: one row per patient: stratum, trt (1 treatment / 0 control), count, time (years > 0)
  fo <- if (length(unique(pt$stratum)) > 1) count ~ trt + factor(stratum) + offset(log(time)) else count ~ trt + offset(log(time))
  m <- glm.nb(fo, data = pt)
  theta <- m$theta; phi <- 1 / theta
  st <- sort(unique(pt$stratum)); rows <- NULL; ipd <- list(); excluded <- list()
  for (s in st) {
    d <- pt[pt$stratum == s, ]
    if (sum(d$trt == 1) == 0 || sum(d$trt == 0) == 0) {
      excluded[[length(excluded) + 1]] <- list(stratum = as.character(s), reason = "no patients in one arm"); next }
    a <- d[d$trt == 1, ]; b <- d[d$trt == 0, ]
    rows <- rbind(rows, data.frame(label = paste(stratumLabel, s), eT = sum(a$count), tT = sum(a$time), nT = nrow(a),
                                   eC = sum(b$count), tC = sum(b$time), nC = nrow(b), phi = phi))
    if (sum(a$count) > 0 && sum(b$count) > 0) {
      # Amendment A1: the reference fits use glm.control(epsilon = 1e-14); the default epsilon (1e-8 on the
      # deviance) left the Poisson SE up to 5e-5 (relative) from its closed form. Default-control values are kept.
      tight <- glm.control(epsilon = 1e-14, maxit = 200)
      fp <- glm(count ~ trt + offset(log(time)), family = poisson, data = d, control = tight)
      fn <- glm(count ~ trt + offset(log(time)), family = negative.binomial(theta), data = d, control = tight)
      fp0 <- glm(count ~ trt + offset(log(time)), family = poisson, data = d)
      fn0 <- glm(count ~ trt + offset(log(time)), family = negative.binomial(theta), data = d)
      sp <- summary(fp)$coefficients["trt", ]; sn <- summary(fn, dispersion = 1)$coefficients["trt", ]
      ipd[[length(ipd) + 1]] <- list(label = paste(stratumLabel, s), pois_logrr = unname(sp[1]),
        pois_se = unname(sp[2]), nb_logrr = unname(sn[1]), nb_se = unname(sn[2]),
        pois_se_default_control = unname(summary(fp0)$coefficients["trt", 2]),
        nb_se_default_control = unname(summary(fn0, dispersion = 1)$coefficients["trt", 2]))
    }
  }
  res <- analyse(id, "ipd", source, licence, rows, notes)
  res$ipd <- list(theta = theta, phi = phi, strata = ipd, excluded = excluded,
                  n_patients = nrow(pt), n_events = sum(pt$count))
  res
}

datasets <- list()
d <- dat.nielweise2008
datasets[[length(datasets) + 1]] <- analyse("C1_nielweise2008", "real", "metadat::dat.nielweise2008 (metadat 1.6.0)", "GPL (>= 2)",
  mkrows(paste(d$authors, d$year), d$x1i, d$t1i, NA, d$x2i, d$t2i, NA))
d <- dat.hart1999
datasets[[length(datasets) + 1]] <- analyse("C2_hart1999", "real", "metadat::dat.hart1999 (metadat 1.6.0)", "GPL (>= 2)",
  mkrows(d$study, d$x1i, d$t1i, d$n1i, d$x2i, d$t2i, d$n2i))

# C3 cgd: one row per patient
cg <- survival::cgd
pt <- do.call(rbind, lapply(split(cg, cg$id), function(z) data.frame(stratum = as.character(z$center[1]),
  trt = as.integer(z$treat[1] == "rIFN-g"), count = sum(z$status == 1), time = max(z$tstop) / 365.25)))
datasets[[length(datasets) + 1]] <- ipdCorpus("C3_cgd_by_center", "survival::cgd (survival 3.8.6)", "LGPL (>= 2)", pt, "Hospital",
  "Recurrent serious infections, gamma interferon (treatment) vs placebo; hospitals as studies; person-time in years.")

# C4 bladder1: thiotepa vs placebo, one study
b1 <- survival::bladder1; b1 <- b1[b1$treatment %in% c("placebo", "thiotepa"), ]
pt <- do.call(rbind, lapply(split(b1, b1$id), function(z) data.frame(stratum = "1",
  trt = as.integer(z$treatment[1] == "thiotepa"), count = sum(z$status == 1), time = max(z$stop) / 12)))
nzero <- sum(pt$time <= 0); pt <- pt[pt$time > 0, ]
datasets[[length(datasets) + 1]] <- ipdCorpus("C4_bladder1", "survival::bladder1 (survival 3.8.6)", "LGPL (>= 2)", pt, "Bladder",
  paste0("Recurrences, thiotepa (treatment) vs placebo; person-time in years (months/12); ", nzero, " patient(s) with zero follow-up excluded."))

# C5 readmission by Dukes stage
suppressPackageStartupMessages(library(frailtypack))
data(readmission, package = "frailtypack")
pt <- do.call(rbind, lapply(split(readmission, readmission$id), function(z) data.frame(stratum = as.character(z$dukes[1]),
  trt = as.integer(z$chemo[1] == "Treated"), count = sum(z$event), time = max(z$t.stop) / 365.25)))
datasets[[length(datasets) + 1]] <- ipdCorpus("C5_readmission_by_dukes", "frailtypack::readmission (frailtypack 3.8.2)", "GPL (>= 2)", pt, "Dukes",
  "Rehospitalisations, chemotherapy (treatment) vs none, strata = Dukes stage (observational; variance check only); person-time in years.")

# Synthetic
datasets[[length(datasets) + 1]] <- analyse("S1_single_zero", "synthetic", "synthetic", "n/a",
  mkrows(paste("S1", 1:5), c(0, 4, 7, 3, 10), c(120, 150, 200, 90, 300), c(60, 70, 100, 45, 150),
         c(3, 9, 12, 8, 15), c(118, 148, 205, 95, 290), c(60, 72, 98, 47, 148), phi = rep(0.8, 5)))
datasets[[length(datasets) + 1]] <- analyse("S2_double_zero", "synthetic", "synthetic", "n/a",
  mkrows(paste("S2", 1:4), c(0, 5, 8, 6), c(50, 100, 160, 120), c(25, 50, 80, 60),
         c(0, 9, 13, 11), c(52, 98, 158, 125), c(26, 49, 79, 62), phi = rep(0.5, 4)))
datasets[[length(datasets) + 1]] <- analyse("S3_extreme_overdispersion", "synthetic", "synthetic", "n/a",
  mkrows(paste("S3", 1:5), c(40, 55, 30, 80, 25), c(100, 120, 80, 200, 60), c(50, 60, 40, 100, 30),
         c(60, 70, 52, 100, 41), c(98, 122, 79, 205, 62), c(49, 61, 40, 102, 31), phi = rep(5, 5)))
datasets[[length(datasets) + 1]] <- analyse("S4_k2", "synthetic", "synthetic", "n/a",
  mkrows(paste("S4", 1:2), c(12, 30), c(100, 150), c(50, 75), c(20, 33), c(100, 150), c(50, 75), phi = c(1.2, 1.2)))
datasets[[length(datasets) + 1]] <- analyse("S5_homogeneous", "synthetic", "synthetic", "n/a",
  mkrows(paste("S5", 1:4), c(10, 20, 15, 12), c(100, 200, 150, 120), c(50, 100, 75, 60),
         c(20, 40, 30, 24), c(100, 200, 150, 120), c(50, 100, 75, 60), phi = rep(0.5, 4)))
datasets[[length(datasets) + 1]] <- analyse("S6_separation", "synthetic", "synthetic", "n/a",
  mkrows(paste("S6", 1:3), c(0, 0, 0), c(100, 100, 50), c(50, 50, 25), c(5, 6, 3), c(100, 100, 50), c(50, 50, 25), phi = rep(0.5, 3)))
datasets[[length(datasets) + 1]] <- analyse("S7_mixed_sources", "synthetic", "synthetic", "n/a",
  mkrows(paste("S7", 1:5), c(30, 45, 22, 60, 18), c(80, 110, 60, 150, 50), c(40, 55, 30, 75, 25),
         c(41, 52, 35, 72, 20), c(82, 108, 61, 149, 52), c(41, 54, 31, 74, 26),
         phi = c(NA, NA, 1.1, 0.9, NA), rr = c(0.70, 0.86, NA, NA, NA), lo = c(0.45, 0.60, NA, NA, NA), hi = c(1.09, 1.23, NA, NA, NA)))

# R behaviour on invalid inputs (S8): recorded, not compared numerically
s8 <- list(
  list(case = "person-time 0", r = quiet(escalc("IRR", x1i = 3, t1i = 0, x2i = 4, t2i = 100))),
  list(case = "negative count", r = quiet(escalc("IRR", x1i = -3, t1i = 10, x2i = 4, t2i = 100))),
  list(case = "non-integer count", r = quiet(escalc("IRR", x1i = 2.5, t1i = 10, x2i = 4, t2i = 100))))
s8 <- lapply(s8, function(z) list(case = z$case,
  r_error = if (inherits(z$r$value, "oracle_error")) z$r$value$msg else NULL,
  r_yi = if (!inherits(z$r$value, "oracle_error")) as.numeric(z$r$value$yi) else NULL,
  r_warnings = z$r$warnings))

ver <- function(p) as.character(packageVersion(p))
res <- list(meta = list(R = R.version.string, metafor = ver("metafor"), metadat = ver("metadat"), survival = ver("survival"),
                        MASS = ver("MASS"), frailtypack = ver("frailtypack"), lme4 = ver("lme4"), jsonlite = ver("jsonlite"),
                        generated = format(Sys.time(), "%Y-%m-%d %H:%M:%S %Z"), host = Sys.info()[["nodename"]]),
            datasets = datasets, s8 = s8)
writeLines(toJSON(res, auto_unbox = TRUE, digits = NA, na = "null", null = "null", dataframe = "rows", pretty = TRUE), out)
cat("wrote", out, "\n")
