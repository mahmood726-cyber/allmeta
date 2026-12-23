# Reference values for proportion-ma/single-arm.js: pooling of single incidence rates (meta::metarate, inverse
# variance: IR, IRLN, IRS, IRFT) and of single means (meta::metamean: MRAW, MLN). Needs meta (8.3-0), metafor, metadat.
#   Rscript single-arm-reference.R > out.txt && node single-arm-reference-build.mjs out.txt
# ALM_PART = "i/n" runs every n-th data set starting at i.
suppressMessages({ library(meta); library(metafor) })
num <- function(x) { x <- as.numeric(x); if (!length(x)) return("[]")
  s <- sprintf("%.17g", x); s[is.na(x)] <- "null"; s[is.infinite(x)] <- ifelse(x[is.infinite(x)] > 0, "\"Inf\"", "\"-Inf\"")
  paste0("[", paste(s, collapse = ","), "]") }
one <- function(x) { x <- as.numeric(x)[1]; if (is.na(x)) "null" else if (is.infinite(x)) (if (x > 0) "\"Inf\"" else "\"-Inf\"") else sprintf("%.17g", x) }
str <- function(x) paste0("\"", gsub("\"", "\\\\\"", x), "\"")
emit <- function(tag, ...) cat(tag, " {", paste(..., sep = ","), "}\n", sep = "")
kv <- function(k, v) paste0("\"", k, "\":", v)

sets <- list()
addr <- function(id, ev, ti) sets[[length(sets) + 1]] <<- list(type = "rate", id = id, a = as.numeric(ev), b = as.numeric(ti))
addm <- function(id, n, m, s) sets[[length(sets) + 1]] <<- list(type = "mean", id = id, a = as.numeric(n), b = as.numeric(m), c = as.numeric(s))
data(smoking); addr("smoking_smokers", smoking$d.smokers, smoking$py.smokers); addr("smoking_nonsmokers", smoking$d.nonsmokers, smoking$py.nonsmokers)
h <- metadat::dat.hart1999; addr("hart1999_warfarin", h$x1i, h$t1i); addr("hart1999_control", h$x2i, h$t2i)
nw <- metadat::dat.nielweise2008; addr("nielweise2008_arm1", nw$x1i, nw$t1i); addr("nielweise2008_arm2", nw$x2i, nw$t2i)
nm <- metadat::dat.normand1999; addm("normand1999_specialist", nm$n1i, nm$m1i, nm$sd1i); addm("normand1999_routine", nm$n2i, nm$m2i, nm$sd2i)
data(Fleiss1993cont); addm("Fleiss1993cont_psyc", Fleiss1993cont$n.psyc, Fleiss1993cont$mean.psyc, Fleiss1993cont$sd.psyc); addm("Fleiss1993cont_cont", Fleiss1993cont$n.cont, Fleiss1993cont$mean.cont, Fleiss1993cont$sd.cont)
set.seed(20261216)
for (k in c(1, 2, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 45, 60)) for (rate in c(0.003, 0.08)) {
  ti <- round(runif(k, 20, 1500), sample(0:2, 1)); lam <- rate * exp(rnorm(k, 0, sample(c(0, 0.4, 1), 1)))
  addr(sprintf("simrate_k%d_r%g_%d", k, rate, length(sets)), rpois(k, lam * ti), ti)
}
for (k in c(1, 2, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 45, 60)) for (mu in c(3.2, 140)) {
  n <- sample(2:400, k, replace = TRUE); het <- sample(c(0, 0.05, 0.3), 1)
  m <- signif(mu * exp(rnorm(k, 0, het)), 5); s <- signif(mu * runif(k, 0.05, 0.6), 4)
  addm(sprintf("simmean_k%d_m%g_%d", k, mu, length(sets)), n, m, s)
}
part <- strsplit(Sys.getenv("ALM_PART", "1/1"), "/")[[1]]; pi_ <- as.integer(part[1]); pn <- as.integer(part[2])
TAUS <- c("REML", "DL", "PM", "ML", "HE", "SJ", "HS", "EB")
ctrl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
emit("ALMVER", kv("meta", str(as.character(packageVersion("meta")))), kv("metafor", str(as.character(packageVersion("metafor")))), kv("R", str(R.version.string)), kv("sets", length(sets)))
for (si in seq_along(sets)) {
  if ((si - 1) %% pn != (pi_ - 1)) next
  s <- sets[[si]]
  if (s$type == "rate") emit("ALMSET", kv("id", str(s$id)), kv("index", si), kv("type", str("rate")), kv("events", num(s$a)), kv("time", num(s$b)))
  else emit("ALMSET", kv("id", str(s$id)), kv("index", si), kv("type", str("mean")), kv("n", num(s$a)), kv("mean", num(s$b)), kv("sd", num(s$c)))
  sms <- if (s$type == "rate") c("IR", "IRLN", "IRS", "IRFT") else c("MRAW", "MLN")
  for (sm in sms) {
    # study intervals of the other method.ci
    alt <- try(suppressWarnings(if (s$type == "rate") metarate(s$a, s$b, sm = sm, method.ci = "Poisson", method.tau = "DL") else metamean(s$a, s$b, s$c, sm = sm, method.ci = "z", method.tau = "DL")), silent = TRUE)
    if (!inherits(alt, "try-error")) emit("ALMALT", kv("id", str(s$id)), kv("sm", str(sm)), kv("ci", str(alt$method.ci)), kv("lower", num(alt$lower)), kv("upper", num(alt$upper)))
    for (tau in TAUS) {
      head <- paste(kv("id", str(s$id)), kv("sm", str(sm)), kv("tau", str(tau)), sep = ",")
      cl <- if (tau == "DL") NULL else ctrl
      r <- try(suppressWarnings(if (s$type == "rate") metarate(s$a, s$b, sm = sm, method.ci = "NAsm", method.tau = tau, method.random.ci = c("classic", "HK"), prediction = TRUE, control = cl)
        else metamean(s$a, s$b, s$c, sm = sm, method.ci = "t", method.tau = tau, method.random.ci = c("classic", "HK"), prediction = TRUE, control = cl)), silent = TRUE)
      if (inherits(r, "try-error") || is.null(r)) { emit("ALMFIT", head, kv("error", str(gsub("[\r\n]+", " ", conditionMessage(attr(r, "condition")))))); next }
      hm <- if (s$type == "rate") 1 / mean(1 / s$b) else NA
      bt <- function(x) if (s$type == "rate") meta:::backtransf(x, sm, time = hm) else meta:::backtransf(x, sm)
      emit("ALMFIT", head, kv("ci", str(r$method.ci)), kv("k", one(r$k)), kv("TE", num(r$TE)), kv("seTE", num(r$seTE)), kv("lower", num(r$lower)), kv("upper", num(r$upper)),
        kv("incr", num(if (is.null(r$incr.event)) NA else r$incr.event)), kv("wc", num(r$w.common)), kv("wr", num(r$w.random)), kv("hm", one(hm)),
        kv("TEc", one(r$TE.common)), kv("seTEc", one(r$seTE.common)), kv("lowerc", one(r$lower.common)), kv("upperc", one(r$upper.common)),
        kv("Q", one(r$Q)), kv("dfQ", one(r$df.Q)), kv("pQ", one(r$pval.Q)), kv("I2", one(r$I2)), kv("H", one(r$H)), kv("tau2", one(r$tau2)),
        kv("TEr", one(r$TE.random)), kv("seTEr", num(r$seTE.random)), kv("lowerr", num(r$lower.random)), kv("upperr", num(r$upper.random)),
        kv("lowerp", num(r$lower.predict)), kv("upperp", num(r$upper.predict)),
        kv("bt", num(c(bt(r$TE.common), bt(r$lower.common), bt(r$upper.common), bt(r$TE.random), bt(r$lower.random[1]), bt(r$upper.random[1]), bt(r$lower.predict[1]), bt(r$upper.predict[1])))))
    }
  }
}
cat("ALMEND\n")
