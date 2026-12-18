# Truthcert1 (TruthCert-PairwisePro): reference values for the pooling engine, from metafor and meta.
#
# Run:  Rscript truthcert1-r-validation.R > truthcert1-r-validation.json
# (written with R 4.5.1, metafor 4.8.0, meta 8.3.0; no other package; the JSON is written by hand).
# truthcert1-r-validation.test.mjs runs the page's engine on the same data and compares.
#
# Data: 15 sets of two-arm binary trials (BCG plus 14 simulated, three with zero cells), 8 of two-arm continuous
# trials in units from 0.01 to 1000, 5 of single proportions. Measures: OR, RR, RD; SMD, MD; PLO, PAS, PFT, PR.
# For every set and measure (81 in all):
#   effect sizes        escalc(); RD from meta::metabin(sm = "RD") (its variance for a study with a zero cell)
#   tau2                rma(method = DL, REML, PM, ML, HS, SJ, HE, EB)
#   random effects      rma(method = "REML"): estimate, SE, CI, p; test = "knha"; meta adhoc.hakn.ci = "se"
#   heterogeneity       Q, p, I2, H2; confint() (Q-profile) for tau2 and I2; prediction interval (t, k - 1 df)
#   small-study effects lm(yi ~ sei, weights = 1/vi) (Egger, PET), lm(yi ~ vi, ...) (PEESE), trimfill(L0, R0),
#                       meta::metabias(Peters)
#   sensitivity         leave1out(), influence() (rstudent, DFBETAS, Cook's distance, weights), baujat()
#   cumulative          cumul() for REML, DL and PM
#   meta-regression     rma(mods = ~ x, REML, knha and z); rma(mods = ~ x, method = "DL") (the page's own table)
#   subgroups           meta::metagen(subgroup = , tau.common = FALSE): estimates, Q.b.random, Q.b.common
#   pooled 2x2          rma.mh(OR), rma.peto()
suppressMessages({library(metafor); library(meta)})
num <- function(x) { x <- as.numeric(x); paste0("[", paste(ifelse(is.finite(x), sprintf("%.17g", x), "null"), collapse = ","), "]") }
one <- function(x) { x <- as.numeric(x)[1]; if (length(x) == 0 || !is.finite(x)) "null" else sprintf("%.17g", x) }
ctl <- list(threshold = 1e-12, tol = 1e-13, maxiter = 10000, stepadj = 0.5)
set.seed(20261215)
bcg <- data.frame(a = c(4,6,3,62,33,180,8,505,29,17,186,5,27), n1 = c(123,306,231,13598,5069,1541,2545,88391,7499,1716,50634,2498,16913),
                  c = c(11,29,11,248,47,372,10,499,45,65,141,3,29), n2 = c(139,303,220,12867,5808,1451,629,88391,7277,1665,27338,2341,17854))
bin <- list(BCG = bcg)
for (i in 1:14) {
  k <- sample(3:18, 1); n1 <- sample(20:600, k, TRUE); n2 <- pmax(10, round(n1 * runif(k, 0.6, 1.5)))
  p2 <- plogis(rnorm(k, qlogis(runif(1, 0.03, 0.5)), 0.4)); lor <- rnorm(k, rnorm(1, -0.3, 0.4), runif(1, 0, 0.6))
  p1 <- plogis(qlogis(p2) + lor)
  a <- rbinom(k, n1, p1); c <- rbinom(k, n2, p2)
  if (i %in% c(5, 11, 17)) { a[1] <- 0 }                 # single-zero studies
  if (i %in% c(11)) { c[2] <- 0; a[2] <- max(a[2], 1) }
  if (i %in% c(17)) { a[3] <- n1[3] }                    # all events in one arm
  bin[[paste0("bin", i)]] <- data.frame(a = a, n1 = n1, c = c, n2 = n2)
}
con <- list()
for (i in 1:8) {
  k <- sample(3:15, 1); n1 <- sample(4:150, k, TRUE); n2 <- sample(4:150, k, TRUE)
  sc <- 10^sample(-2:3, 1); d <- rnorm(k, rnorm(1, 0.3, 0.3), runif(1, 0, 0.5))
  s1 <- sc * runif(k, 0.6, 1.6); s2 <- sc * runif(k, 0.6, 1.6)
  con[[paste0("con", i)]] <- data.frame(m1 = signif(sc * 5 + d * sc + rnorm(k, 0, s1 / sqrt(n1)), 6), s1 = signif(s1, 5), n1 = n1,
                                        m2 = signif(sc * 5 + rnorm(k, 0, s2 / sqrt(n2)), 6), s2 = signif(s2, 5), n2 = n2)
}
prop <- list()
for (i in 1:5) { k <- sample(3:14, 1); n <- sample(8:400, k, TRUE); x <- rbinom(k, n, plogis(rnorm(k, qlogis(runif(1, .02, .7)), .5)))
  if (i == 3) x[1] <- 0; if (i == 6) x[2] <- n[2]; prop[[paste0("prop", i)]] <- data.frame(x = x, n = n) }

fits <- function(yi, vi, x) {
  k <- length(yi); o <- character(0); add <- function(nm, v) o <<- c(o, sprintf('"%s":%s', nm, v))
  add("yi", num(yi)); add("vi", num(vi)); add("x", num(x))
  # Iterative estimators and root searches in metafor stop at ABSOLUTE tolerances (and confint searches
  # tau^2 only up to a fixed bound), so everything is fitted on y / u, v / u^2 with u = sqrt(median(v))
  # and scaled back; every estimator here is scale-equivariant.
  u <- sqrt(median(vi)); y0 <- yi / u; v0 <- vi / u^2
  for (m in c("DL","REML","PM","ML","HS","SJ","HE","EB")) { r <- tryCatch(rma(y0, v0, method = m, control = ctl), error = function(e) NULL); add(paste0("tau2_", m), if (is.null(r)) "null" else one(u^2 * r$tau2)) }
  r <- tryCatch(rma(y0, v0, method = "REML", control = ctl), error = function(e) NULL)
  if (is.null(r)) return(paste0("{", paste(c(o, '"reml_failed":true'), collapse = ","), "}"))
  h <- rma(y0, v0, method = "REML", test = "knha", control = ctl)
  add("b", one(u * r$b)); add("se", one(u * r$se)); add("ci", num(u * c(r$ci.lb, r$ci.ub))); add("p", one(r$pval))
  add("hk_se", one(u * h$se)); add("hk_ci", num(u * c(h$ci.lb, h$ci.ub))); add("hk_p", one(h$pval))
  ha <- tryCatch(metagen(y0, sqrt(v0), method.tau = "REML", method.random.ci = "HK", adhoc.hakn.ci = "se", control = ctl), error = function(e) NULL)
  if (!is.null(ha)) { add("hk_adhoc_se", one(u * ha$seTE.hakn.adhoc.ci)); add("hk_adhoc_ci", num(u * c(ha$lower.random, ha$upper.random))); add("hk_adhoc_p", one(ha$pval.random)) }
  add("Q", one(r$QE)); add("Qp", one(r$QEp)); add("I2", one(r$I2)); add("H2", one(r$H2)); add("H2_Q", one(r$QE / (k - 1)))
  ci <- tryCatch(confint(r, control = list(tol = 1e-12, tau2.max = 1e6))$random, error = function(e) NULL)
  if (!is.null(ci)) { add("tau2_ci", num(u^2 * ci["tau^2", c("ci.lb", "ci.ub")])); add("I2_ci", num(ci["I^2(%)", c("ci.lb", "ci.ub")])) }
  add("pi_km1", num(u * (as.numeric(r$b) + c(-1, 1) * qt(0.975, k - 1) * sqrt(r$tau2 + r$se^2))))
  sei <- sqrt(vi); eg <- summary(lm(yi ~ sei, weights = 1 / vi))$coefficients
  add("egger", num(c(eg["sei", 1:4]))); add("egger_lim", num(eg["(Intercept)", 1:4]))
  pe <- summary(lm(yi ~ vi, weights = 1 / vi))$coefficients; add("peese_lim", num(pe["(Intercept)", 1:4]))
  for (est in c("L0", "R0")) { tf <- tryCatch(suppressWarnings(trimfill(r, estimator = est)), error = function(e) NULL)
    if (!is.null(tf) && tf$k0 > 0) { t2 <- tryCatch(rma(as.numeric(tf$yi), as.numeric(tf$vi), method = "REML", control = ctl), error = function(e) NULL)   # trimfill() refits at metafor's default tolerance; this is the same fit at the tight one
      if (!is.null(t2)) add(paste0("tfx_", est), num(c(u * t2$b, u * t2$se, u^2 * t2$tau2))) }
    if (!is.null(tf)) add(paste0("tf_", est), sprintf('{"k0":%d,"side":"%s","b":%s,"se":%s,"tau2":%s}', tf$k0, tf$side, one(u * tf$b), one(u * tf$se), one(u^2 * tf$tau2))) }
  l1 <- tryCatch(leave1out(r), error = function(e) NULL)
  if (!is.null(l1)) { add("loo_b", num(u * l1$estimate)); add("loo_se", num(u * l1$se)); add("loo_tau2", num(u^2 * l1$tau2)); add("loo_I2", num(l1$I2)) }
  for (m in c("REML", "DL", "PM")) { cu <- tryCatch(cumul(rma(y0, v0, method = m, control = ctl)), error = function(e) NULL)
    if (!is.null(cu)) { add(paste0("cum_", m, "_b"), num(u * cu$estimate)); add(paste0("cum_", m, "_se"), num(u * cu$se)); add(paste0("cum_", m, "_p"), num(cu$pval)); add(paste0("cum_", m, "_tau2"), num(u^2 * cu$tau2)) } }
  if (k >= 5) { mr <- tryCatch(rma(y0, v0, mods = ~ x, method = "REML", test = "knha", control = ctl), error = function(e) NULL)
    mz <- tryCatch(rma(y0, v0, mods = ~ x, method = "REML", control = ctl), error = function(e) NULL)
    if (!is.null(mr) && !is.null(mz)) add("mr", sprintf('{"b":%s,"se_t":%s,"p_t":%s,"ci_t":%s,"se_z":%s,"p_z":%s,"tau2":%s,"QE":%s,"QEp":%s,"R2":%s,"I2":%s}', num(u * mr$b), num(u * mr$se), num(mr$pval), num(u * c(mr$ci.lb[2], mr$ci.ub[2])), num(u * mz$se), num(mz$pval), one(u^2 * mr$tau2), one(mr$QE), one(mr$QEp), one(mr$R2), one(mr$I2))) }
  if (k >= 4) { xc <- x - mean(x); md <- tryCatch(rma(y0, v0, mods = ~ xc, method = "DL"), error = function(e) NULL)
    if (!is.null(md)) add("mr_dl", sprintf('{"b":%s,"se":%s,"z":%s,"p":%s,"tau2":%s,"R2":%s,"QE":%s}', num(u * md$b), num(u * md$se), num(md$zval), num(md$pval), one(u^2 * md$tau2), one(md$R2), one(md$QE))) }
  fe <- rma(y0, v0, method = "FE"); add("fe", num(u * c(fe$b, fe$se)))
  bj <- tryCatch({ pdf(NULL); z <- baujat(fe); dev.off(); z }, error = function(e) NULL)
  if (!is.null(bj)) { add("baujat_x", num(bj$x)); add("baujat_y", num(bj$y)) }
  bj <- tryCatch({ pdf(NULL); z <- baujat(r); dev.off(); z }, error = function(e) NULL)
  if (!is.null(bj)) { add("baujat_re_x", num(bj$x)); add("baujat_re_y", num(bj$y)) }
  rs <- tryCatch(rstudent(r), error = function(e) NULL); if (!is.null(rs)) add("rstudent", num(rs$z))
  infl <- tryCatch(influence(r), error = function(e) NULL); inf <- if (is.null(infl)) NULL else infl$inf
  if (!is.null(inf)) { add("inf_rstudent", num(inf$rstudent)); add("inf_dffits", num(inf$dffits)); add("inf_cook", num(inf$cook.d)); add("inf_covr", num(inf$cov.r)); add("inf_hat", num(inf$hat)); add("inf_weight", num(inf$weight)); add("inf_dfbs", num(infl$dfbs[[1]])) }
  if (k >= 4) { g <- if (k >= 7) c("a", "b", "c")[(seq_len(k) %% 3) + 1] else c("a", "b")[(seq_len(k) %% 2) + 1]
    sg <- tryCatch(metagen(y0, sqrt(v0), subgroup = g, method.tau = "REML", tau.common = FALSE, common = TRUE, random = TRUE, control = ctl), error = function(e) NULL)
    if (!is.null(sg)) add("sub", sprintf('{"g":[%s],"levels":[%s],"k":%s,"b":%s,"se":%s,"tau2":%s,"Qb_random":%s,"p_random":%s,"Qb_common":%s,"p_common":%s,"df":%d}',
      paste0('"', g, '"', collapse = ","), paste0('"', sg$subgroup.levels, '"', collapse = ","), num(sg$k.w), num(u * sg$TE.random.w), num(u * sg$seTE.random.w), num(u^2 * sg$tau2.w),
      one(sg$Q.b.random), one(sg$pval.Q.b.random), one(sg$Q.b.common), one(sg$pval.Q.b.common), sg$df.Q.b)) }
  paste0("{", paste(o, collapse = ","), "}")
}
cat(sprintf('{"R":"%s","metafor":"%s","meta":"%s","cases":[\n', R.version.string, packageVersion("metafor"), packageVersion("meta")))
first <- TRUE; emit <- function(x) { cat(if (first) "" else ",\n", x, sep = ""); first <<- FALSE }
sfits <- function(...) tryCatch(fits(...), error = function(e) sprintf('{"error":"%s"}', gsub('["\n]', " ", conditionMessage(e))))
for (nm in names(bin)) { d <- bin[[nm]]; d$b <- d$n1 - d$a; d$d <- d$n2 - d$c; x <- seq_len(nrow(d)) + round(10 * sin(seq_len(nrow(d))), 1)
  ms <- character(0)
  for (m in c("OR", "RR", "RD")) { es <- escalc(m, ai = a, bi = b, ci = c, di = d, data = d)
    if (m == "RD") { mb <- metabin(a, n1, c, n2, data = d, sm = "RD", method = "Inverse"); es$yi <- mb$TE; es$vi <- mb$seTE^2 }
    ok <- is.finite(es$yi) & is.finite(es$vi) & es$vi > 0
    ms <- c(ms, sprintf('"%s":%s', m, sfits(as.numeric(es$yi[ok]), as.numeric(es$vi[ok]), x[ok]))) }
  mh <- tryCatch(rma.mh(ai = a, bi = b, ci = c, di = d, data = d, measure = "OR", correct = FALSE, add = 0, to = "none"), error = function(e) NULL)
  pt <- tryCatch(rma.peto(ai = a, bi = b, ci = c, di = d, data = d, add = 0, to = "none"), error = function(e) NULL)
  ms <- c(ms, sprintf('"mh":%s,"peto":%s', if (is.null(mh)) "null" else num(c(mh$b, mh$se)), if (is.null(pt)) "null" else num(c(pt$b, pt$se))))
  mb <- suppressWarnings(metabin(a, n1, c, n2, data = d, sm = "OR", method = "Inverse"))
  for (tst in c("Peters", "Harbord")) { z <- tryCatch(suppressWarnings(metabias(mb, method.bias = tst, k.min = 3)), error = function(e) NULL)
    ms <- c(ms, sprintf('"%s":%s', tolower(tst), if (is.null(z)) "null" else num(c(z$estimate[1], z$estimate[2], z$statistic, z$p.value)))) }
  emit(sprintf('{"name":"%s","type":"binary","a":%s,"n1":%s,"c":%s,"n2":%s,%s}', nm, num(d$a), num(d$n1), num(d$c), num(d$n2), paste(ms, collapse = ",")))
}
for (nm in names(con)) { d <- con[[nm]]; x <- seq_len(nrow(d)) + round(10 * cos(seq_len(nrow(d))), 1); ms <- character(0)
  for (m in c("SMD", "MD")) { es <- escalc(m, m1i = m1, sd1i = s1, n1i = n1, m2i = m2, sd2i = s2, n2i = n2, data = d)
    ms <- c(ms, sprintf('"%s":%s', m, sfits(as.numeric(es$yi), as.numeric(es$vi), x))) }
  emit(sprintf('{"name":"%s","type":"continuous","m1":%s,"s1":%s,"n1":%s,"m2":%s,"s2":%s,"n2":%s,%s}', nm, num(d$m1), num(d$s1), num(d$n1), num(d$m2), num(d$s2), num(d$n2), paste(ms, collapse = ",")))
}
for (nm in names(prop)) { d <- prop[[nm]]; x <- seq_len(nrow(d)) + round(10 * sin(2 * seq_len(nrow(d))), 1); ms <- character(0)
  for (m in c("PLO", "PAS", "PFT", "PR")) { es <- escalc(m, xi = x, ni = n, data = d); ms <- c(ms, sprintf('"%s":%s', m, sfits(as.numeric(es$yi), as.numeric(es$vi), x))) }
  emit(sprintf('{"name":"%s","type":"proportion","x":%s,"n":%s,%s}', nm, num(d$x), num(d$n), paste(ms, collapse = ",")))
}
cat("\n]}\n")
