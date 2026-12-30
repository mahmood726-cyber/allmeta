# rmst-ma/tests/fixtures/rmst_ipd_reference.R
# Independent base-R reference for rmst-ma/rmst-ipd.js (per-study RMST from IPD, survRM2::rmst2 method;
# KM with Greenwood; log-rank; Cox PH with Efron ties). survival and survRM2 are NOT used here (they are not
# available in the cloud webR); rmst_ipd_check_survival.R checks the same fixture with the real packages.
# Writes rmst_ipd_data.csv (the IPD) and rmst_ipd_reference.json. Run from this directory:
#   Rscript rmst_ipd_reference.R      (cloud: NODE_PATH=~/rh/stub node ~/rh/run.js rmst_ipd_reference.R)
suppressMessages(library(metafor))

## ---------------- datasets ----------------
mk <- function(study, arm, time, status) data.frame(study = study, arm = arm, time = time, status = status)
# AML (Miller 1997; survival::aml). arm 1 = Nonmaintained, arm 0 = Maintained.
aml <- rbind(
  mk("AML", 0, c(9,13,13,18,23,28,31,34,45,48,161), c(1,1,0,1,1,0,1,1,0,1,0)),
  mk("AML", 1, c(5,5,8,8,12,16,23,27,30,33,43,45),  c(1,1,1,1,1,0,1,1,1,1,1,1)))
set.seed(20261209)
sim <- function(study, n0, n1, rate0, hr, cens_rate, admin, round_to = 1) {
  arm <- rep(0:1, c(n0, n1))
  ev <- rexp(n0 + n1, rate0 * ifelse(arm == 1, hr, 1))
  ce <- pmin(rexp(n0 + n1, cens_rate), admin)
  t <- pmin(ev, ce); st <- as.integer(ev <= ce)
  t <- pmax(round_to, round(t / round_to) * round_to)        # rounding creates ties
  mk(study, arm, t, st)
}
# S2: integer times with many ties, administrative censoring exactly at tau = 24
s2 <- sim("SIM-ADMIN24", 60, 60, 0.06, 0.65, 0.01, 24)
# S3: heavy ties (times 1..6), events AND censorings at tau = 6
s3 <- sim("SIM-HEAVYTIES", 20, 20, 0.15, 0.7, 0.05, 6)
s3$status[s3$time == 6][1:2] <- 1L                          # make sure events also occur at tau
# S4: arm 1 ends with an event (KM reaches 0) before tau; arm 0 is followed further and ends censored
s4 <- rbind(mk("ENDS-AT-ZERO", 1, c(2,3,3,5,7,8), c(1,1,0,1,1,1)),
            mk("ENDS-AT-ZERO", 0, c(1,4,6,6,9,10,12,15), c(0,1,1,0,1,0,1,0)))
# S5: small study, tau not a data time, one censoring tied with an event
s5 <- rbind(mk("SMALL", 0, c(1.5,2.5,2.5,4,6.25), c(1,1,0,1,0)),
            mk("SMALL", 1, c(0.5,2.5,3,3,5,7), c(0,1,1,1,0,0)))
# P1..P4: four trials for pooling at a common tau = 12 (months, 0.5 rounding)
pool <- do.call(rbind, lapply(1:4, function(i)
  sim(paste0("POOL-", i), c(50, 70, 40, 90)[i], c(50, 65, 45, 85)[i], 0.08, c(0.7, 0.8, 0.6, 0.9)[i], 0.03, 12, 0.5)))
dat <- rbind(aml, s2, s3, s4, s5, pool)
write.csv(dat, "rmst_ipd_data.csv", row.names = FALSE, quote = FALSE)
cases <- list(list(study = "AML", tau = 45), list(study = "AML", tau = 30.5),
              list(study = "SIM-ADMIN24", tau = 24), list(study = "SIM-HEAVYTIES", tau = 6),
              list(study = "SIM-HEAVYTIES", tau = 3), list(study = "ENDS-AT-ZERO", tau = 12),
              list(study = "SMALL", tau = 6.25), list(study = "SMALL", tau = 5.5))
for (s in paste0("POOL-", 1:4)) cases[[length(cases) + 1]] <- list(study = s, tau = 12)

## ---------------- independent implementations ----------------
km_tab <- function(time, status) {                       # product limit + Greenwood sum, all distinct times
  ut <- sort(unique(time)); S <- 1; G <- 0; out <- NULL
  for (u in ut) {
    n <- sum(time >= u); d <- sum(time == u & status == 1)
    if (d > 0) { S <- S * (n - d) / n; G <- G + if (n > d) d / (n * (n - d)) else Inf }
    out <- rbind(out, c(time = u, n = n, d = d, surv = S, gw = G))
  }
  as.data.frame(out)
}
S_at <- function(tab, t) { i <- which(tab$time <= t); if (length(i)) tab$surv[max(i)] else 1 }
# integral of the right-continuous KM step function from a to b (a <= b)
int_S <- function(tab, a, b) {
  if (b <= a) return(0)
  br <- sort(unique(c(a, b, tab$time[tab$time > a & tab$time < b])))
  sum(sapply(seq_len(length(br) - 1), function(k) (br[k + 1] - br[k]) * S_at(tab, br[k])))
}
rmst_ref <- function(time, status, tau) {
  tab <- km_tab(time, status); est <- int_S(tab, 0, tau)
  ev <- tab[tab$time <= tau & tab$d > 0, , drop = FALSE]
  v <- 0
  for (j in seq_len(nrow(ev))) if (ev$n[j] > ev$d[j])
    v <- v + int_S(tab, ev$time[j], tau)^2 * ev$d[j] / (ev$n[j] * (ev$n[j] - ev$d[j]))
  st <- S_at(tab, tau); gw <- { i <- which(tab$time <= tau); if (length(i)) tab$gw[max(i)] else 0 }
  list(rmst = est, var = v, se = sqrt(v), surv = st, seSurv = st * sqrt(gw))
}
# Efron partial log-likelihood, subject-level, general x
efron_ll <- function(b, time, status, x) {
  r <- exp(b * x); ll <- 0
  for (u in sort(unique(time[status == 1]))) {
    D <- which(time == u & status == 1); R <- which(time >= u); d <- length(D)
    ll <- ll + sum(b * x[D]) - sum(log(sum(r[R]) - (0:(d - 1)) / d * sum(r[D])))
  }
  ll
}
efron_ui <- function(b, time, status, x) {                # analytic score and information
  r <- exp(b * x); U <- 0; I <- 0
  for (u in sort(unique(time[status == 1]))) {
    D <- which(time == u & status == 1); R <- which(time >= u); d <- length(D)
    U <- U + sum(x[D])
    for (l in 0:(d - 1)) {
      a0 <- sum(r[R]) - l / d * sum(r[D]); a1 <- sum(x[R] * r[R]) - l / d * sum(x[D] * r[D])
      a2 <- sum(x[R]^2 * r[R]) - l / d * sum(x[D]^2 * r[D])
      U <- U - a1 / a0; I <- I + a2 / a0 - (a1 / a0)^2
    }
  }
  c(U = U, I = I)
}
cox_ref <- function(time, status, x) {
  o <- optim(0, function(b) -efron_ll(b, time, status, x), method = "BFGS", control = list(reltol = 1e-14))
  b <- o$par
  for (k in 1:50) { ui <- efron_ui(b, time, status, x); st <- ui[["U"]] / ui[["I"]]; b <- b + st; if (abs(st) < 1e-14) break }
  ui <- efron_ui(b, time, status, x)
  list(coef = b, se = 1 / sqrt(ui[["I"]]), loglik0 = efron_ll(0, time, status, x), loglik = efron_ll(b, time, status, x),
       optim_coef = o$par)
}
logrank_ref <- function(time, status, x) {
  O <- 0; E <- 0; V <- 0
  for (u in sort(unique(time[status == 1]))) {
    n <- sum(time >= u); n1 <- sum(time >= u & x == 1); d <- sum(time == u & status == 1)
    O <- O + sum(time == u & status == 1 & x == 1); E <- E + d * n1 / n
    if (n > 1) V <- V + d * (n - d) * n1 * (n - n1) / (n^2 * (n - 1))
  }
  (O - E)^2 / V
}
tau_max <- function(d) {                                  # survRM2's rule on the largest allowed tau
  m <- sapply(0:1, function(a) max(d$time[d$arm == a]))
  endc <- sapply(0:1, function(a) min(d$status[d$arm == a & d$time == m[a + 1]]) == 0)
  if (any(endc)) min(m[endc]) else max(m)
}

## ---------------- fixture ----------------
f <- function(x) if (is.na(x)) "null" else if (is.infinite(x)) "null" else format(x, digits = 17)
z <- qnorm(0.975)
recs <- character(0); poolY <- numeric(0); poolV <- numeric(0)
for (cs in cases) {
  d <- dat[dat$study == cs$study, ]; tau <- cs$tau
  stopifnot(tau <= tau_max(d))
  r1 <- rmst_ref(d$time[d$arm == 1], d$status[d$arm == 1], tau)
  r0 <- rmst_ref(d$time[d$arm == 0], d$status[d$arm == 0], tau)
  diff <- r1$rmst - r0$rmst; sed <- sqrt(r1$var + r0$var)
  lr <- log(r1$rmst / r0$rmst); ser <- sqrt(r1$var / r1$rmst^2 + r0$var / r0$rmst^2)
  cx <- cox_ref(d$time, d$status, d$arm)
  stopifnot(abs(cx$optim_coef - cx$coef) < 1e-5)          # optim and Newton agree
  lrk <- logrank_ref(d$time, d$status, d$arm)
  if (grepl("^POOL-", cs$study)) { poolY <- c(poolY, diff); poolV <- c(poolV, sed^2) }
  recs <- c(recs, sprintf(paste0('{"study":"%s","tau":%s,"tauMax":%s,',
    '"arm1":{"rmst":%s,"se":%s,"survTau":%s,"seSurvTau":%s},"arm0":{"rmst":%s,"se":%s,"survTau":%s,"seSurvTau":%s},',
    '"diff":{"est":%s,"se":%s,"lo":%s,"hi":%s,"p":%s},"ratio":{"est":%s,"lo":%s,"hi":%s,"p":%s},',
    '"logrank":{"chisq":%s},"cox":{"coef":%s,"se":%s,"loglik0":%s,"loglik":%s}}'),
    cs$study, f(tau), f(tau_max(d)), f(r1$rmst), f(r1$se), f(r1$surv), f(r1$seSurv), f(r0$rmst), f(r0$se), f(r0$surv), f(r0$seSurv),
    f(diff), f(sed), f(diff - z * sed), f(diff + z * sed), f(2 * pnorm(-abs(diff / sed))),
    f(exp(lr)), f(exp(lr - z * ser)), f(exp(lr + z * ser)), f(2 * pnorm(-abs(lr / ser))),
    f(lrk), f(cx$coef), f(cx$se), f(cx$loglik0), f(cx$loglik)))
}
pm <- rma(yi = poolY, vi = poolV, method = "REML")
pooled <- sprintf('{"studies":["POOL-1","POOL-2","POOL-3","POOL-4"],"tau":12,"method":"REML","mu":%s,"se":%s,"ciLo":%s,"ciHi":%s,"tau2":%s,"I2":%s}',
  f(pm$beta[1]), f(pm$se), f(pm$ci.lb), f(pm$ci.ub), f(pm$tau2), f(pm$I2))
refuse <- sprintf('{"study":"ENDS-AT-ZERO","tau":15.5,"tauMax":%s}', f(tau_max(dat[dat$study == "ENDS-AT-ZERO", ])))
writeLines(c('{"_generator":"rmst-ma/tests/fixtures/rmst_ipd_reference.R (base R + metafor; no survival/survRM2)",',
  paste0('"R_version":"', R.version.string, '","metafor":"', as.character(packageVersion("metafor")), '",'),
  '"cases":[', paste(recs, collapse = ",\n"), '],', '"pooled":', pooled, ',', '"refuseTau":', refuse, '}'),
  "rmst_ipd_reference.json")
cat("wrote", length(recs), "cases\n")
