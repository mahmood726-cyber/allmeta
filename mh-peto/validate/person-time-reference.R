# Reference values for mh-peto/person-time.js (meta::metainc: Mantel-Haenszel, Cochran and inverse variance pooling
# of incidence rate ratios, rate differences and square-root rate differences from events and person-time).
# Needs meta (8.3-0), metafor (4.8-0), metadat. Prints one line per item; build the JSON with
#   Rscript person-time-reference.R > out.txt && node person-time-reference-build.mjs out.txt
# ALM_PART = "i/n" runs every n-th data set starting at i (to split the work over processes).
suppressMessages({ library(meta); library(metafor) })
num <- function(x) { x <- as.numeric(x); if (!length(x)) return("[]")
  s <- sprintf("%.17g", x); s[is.na(x)] <- "null"; s[is.infinite(x)] <- ifelse(x[is.infinite(x)] > 0, "\"Inf\"", "\"-Inf\"")
  paste0("[", paste(s, collapse = ","), "]") }
one <- function(x) { x <- as.numeric(x)[1]; if (is.na(x)) "null" else if (is.infinite(x)) (if (x > 0) "\"Inf\"" else "\"-Inf\"") else sprintf("%.17g", x) }
str <- function(x) paste0("\"", gsub("\"", "\\\\\"", x), "\"")
emit <- function(tag, ...) cat(tag, " {", paste(..., sep = ","), "}\n", sep = "")
kv <- function(k, v) paste0("\"", k, "\":", v)

sets <- list()
add <- function(id, e1, t1, e2, t2) sets[[length(sets) + 1]] <<- list(id = id, e1 = as.numeric(e1), t1 = as.numeric(t1), e2 = as.numeric(e2), t2 = as.numeric(t2))
data(smoking); add("smoking", smoking$d.smokers, smoking$py.smokers, smoking$d.nonsmokers, smoking$py.nonsmokers)
data(lungcancer); add("lungcancer", lungcancer$d.smokers, lungcancer$py.smokers, lungcancer$d.nonsmokers, lungcancer$py.nonsmokers)
h <- metadat::dat.hart1999; add("hart1999", h$x1i, h$t1i, h$x2i, h$t2i)
n <- metadat::dat.nielweise2008; add("nielweise2008", n$x1i, n$t1i, n$x2i, n$t2i)
set.seed(20261215)
for (k in c(1, 2, 2, 3, 3, 4, 5, 5, 6, 8, 8, 10, 12, 15, 20, 30, 40, 60)) for (rate in c(0.004, 0.05)) {
  t1 <- round(runif(k, 40, 900), sample(0:2, 1)); t2 <- round(runif(k, 40, 900), sample(0:2, 1))
  het <- sample(c(0, 0.3, 0.8), 1); irr <- exp(rnorm(k, log(sample(c(0.5, 1, 1.8), 1)), het))
  base <- rate * exp(rnorm(k, 0, 0.5))
  add(sprintf("sim_k%d_r%g_%d", k, rate, length(sets)), rpois(k, base * irr * t1), t1, rpois(k, base * t2), t2)
}
part <- strsplit(Sys.getenv("ALM_PART", "1/1"), "/")[[1]]; pi_ <- as.integer(part[1]); pn <- as.integer(part[2])
TAUS <- c("REML", "DL", "PM", "ML", "HE", "SJ", "HS", "EB")
COMBOS <- list(c("IRR", "MH"), c("IRR", "Cochran"), c("IRR", "Inverse"), c("IRD", "MH"), c("IRD", "Inverse"), c("IRSD", "Inverse"))
ctrl <- list(threshold = 1e-12, tol = 1e-12, maxiter = 10000)
emit("ALMVER", kv("meta", str(as.character(packageVersion("meta")))), kv("metafor", str(as.character(packageVersion("metafor")))), kv("R", str(R.version.string)), kv("sets", length(sets)))
for (si in seq_along(sets)) {
  if ((si - 1) %% pn != (pi_ - 1)) next
  s <- sets[[si]]
  dz <- s$e1 == 0 & s$e2 == 0
  variants <- list(list(drop = FALSE, keep = rep(TRUE, length(dz))))
  if (any(dz) && sum(!dz) >= 1) variants[[2]] <- list(drop = TRUE, keep = !dz)
  emit("ALMSET", kv("id", str(s$id)), kv("index", si), kv("e1", num(s$e1)), kv("t1", num(s$t1)), kv("e2", num(s$e2)), kv("t2", num(s$t2)))
  for (v in variants) {
    d <- data.frame(e1 = s$e1[v$keep], t1 = s$t1[v$keep], e2 = s$e2[v$keep], t2 = s$t2[v$keep])
    for (ms in c("IRR", "IRD")) for (cr in c(FALSE, TRUE)) {
      f <- try(suppressWarnings(rma.mh(x1i = e1, t1i = t1, x2i = e2, t2i = t2, data = d, measure = ms, correct = cr)), silent = TRUE)
      if (inherits(f, "try-error")) { emit("ALMMHF", kv("id", str(s$id)), kv("drop", tolower(v$drop)), kv("sm", str(ms)), kv("correct", tolower(cr)), kv("error", "true")); next }
      emit("ALMMHF", kv("id", str(s$id)), kv("drop", tolower(v$drop)), kv("sm", str(ms)), kv("correct", tolower(cr)), kv("beta", one(f$beta)), kv("se", one(f$se)),
        kv("lower", one(f$ci.lb)), kv("upper", one(f$ci.ub)), kv("MH", one(if (is.null(f$MH)) NA else f$MH)), kv("MHp", one(if (is.null(f$MHp)) NA else f$MHp)))
    }
    for (cb in COMBOS) for (tau in TAUS) {
      head <- paste(kv("id", str(s$id)), kv("drop", tolower(v$drop)), kv("sm", str(cb[1])), kv("method", str(cb[2])), kv("tau", str(tau)), sep = ",")
      r <- try(suppressWarnings(metainc(e1, t1, e2, t2, data = d, sm = cb[1], method = cb[2], method.tau = tau,
        method.random.ci = c("classic", "HK"), prediction = TRUE, control = if (tau == "DL") NULL else ctrl)), silent = TRUE)
      if (inherits(r, "try-error") || is.null(r)) { emit("ALMFIT", head, kv("error", str(if (is.null(r)) "NULL" else gsub("[\r\n]+", " ", conditionMessage(attr(r, "condition")))))); next }
      emit("ALMFIT", head, kv("k", one(r$k)), kv("kMH", one(r$k.MH)), kv("TE", num(r$TE)), kv("seTE", num(r$seTE)), kv("incr", num(r$incr.e)),
        kv("wc", num(r$w.common)), kv("wr", num(r$w.random)),
        kv("TEc", one(r$TE.common)), kv("seTEc", one(r$seTE.common)), kv("lowerc", one(r$lower.common)), kv("upperc", one(r$upper.common)),
        kv("zc", one(r$statistic.common)), kv("pc", one(r$pval.common)),
        kv("Q", one(r$Q)), kv("dfQ", one(r$df.Q)), kv("pQ", one(r$pval.Q)), kv("I2", one(r$I2)), kv("H", one(r$H)), kv("tau2", one(r$tau2)),
        kv("TEr", one(r$TE.random)), kv("seTEr", num(r$seTE.random)), kv("lowerr", num(r$lower.random)), kv("upperr", num(r$upper.random)),
        kv("statr", num(r$statistic.random)), kv("pr", num(r$pval.random)), kv("dfr", num(r$df.random)),
        kv("seTEp", num(r$seTE.predict)), kv("lowerp", num(r$lower.predict)), kv("upperp", num(r$upper.predict)), kv("dfp", num(r$df.predict)))
    }
  }
}
cat("ALMEND\n")
