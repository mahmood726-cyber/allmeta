# Reference values for correlation-ma's moderator panel (mod-core.js) from metafor rma().
# Rscript p17-mod-reference.R > p17-mod-reference.json   (needs metafor, metadat, psychmeta for its datasets)
# The committed JSON was produced in webR 0.5.5 (R 4.5.1) with metafor 4.8-0 and metadat 1.4-0 from the
# repository's pinned webR packages; the psychmeta 2.7.0 datasets were loaded from its CRAN source data/.
# yi = atanh(r), vi = 1/(n - 3). Numeric moderator: mods = ~ x. Text moderator: mods = ~ factor(g, levels = L),
# L in byte order (sort(method = "radix")), plus a separate rma() within each subgroup of k >= 2.
suppressPackageStartupMessages({ library(metafor); library(metadat) })
for (d in c("data_r_gonzalezmule_2014", "data_r_meas_multi", "data_r_mcleod_2007"))
  if (!exists(d)) data(list = d, package = "psychmeta", envir = environment())
j <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else sprintf("%.17g", x)
js <- function(s) paste0("\"", gsub("\"", "\\\\\"", s), "\"")
arr <- function(v, f = j) paste0("[", paste(vapply(v, f, ""), collapse = ","), "]")
ctrl <- list(threshold = 1e-12, maxiter = 10000, stepadj = 0.5, tol = .Machine$double.eps^0.75)
cases <- list()
add <- function(id, r, n, g) { ok <- !is.na(r) & !is.na(n) & !is.na(g) & n > 3 & abs(r) < 1; cases[[length(cases) + 1]] <<- list(id = id, r = r[ok], n = n[ok], g = g[ok]) }
m <- dat.molloy2014
for (v in c("meanage", "quality", "controls", "design", "a_measure", "c_measure")) add(paste("dat.molloy2014", v), m$ri, m$ni, m[[v]])
gm <- data_r_gonzalezmule_2014
for (v in c("Rating source", "Published", "Type", "Complexity")) add(paste("data_r_gonzalezmule_2014", v), gm$rxyi, gm$n, gm[[v]])
mm <- data_r_meas_multi; for (p in unique(paste(mm$x_name, mm$y_name))) { s <- mm[paste(mm$x_name, mm$y_name) == p, ]; add(paste("data_r_meas_multi", p, "moderator"), s$rxyi, s$n, as.character(s$moderator)) }
ml <- data_r_mcleod_2007; for (v in c("Age", "Parent", "Dx")) add(paste("data_r_mcleod_2007", v), ml$r, ml$N, ml[[v]])
set.seed(20261216)
for (i in 1:16) {
  k <- sample(c(6, 9, 14, 25, 40), 1); n <- sample(15:500, k, replace = TRUE)
  if (i %% 2) { x <- round(runif(k, 0, 10), 1); mu <- 0.1 + 0.03 * x * runif(1, -1, 1); g <- x }
  else { lv <- c("lab", "online", "field")[1:sample(2:3, 1)]; g <- sample(lv, k, replace = TRUE); if (i %% 4 == 0) g[1] <- "single"; mu <- c(lab = 0.2, online = 0.35, field = 0.1, single = 0.3)[g] }
  r <- round(pmax(-0.9, pmin(0.9, tanh(atanh(mu) + rnorm(k, 0, runif(1, 0, 0.15)) + rnorm(k, 0, 1 / sqrt(n - 3))))), 3)
  add(paste0("synthetic-", i), r, n, g)
}
out <- character()
for (cs in cases) {
  num <- is.numeric(cs$g)
  yi <- atanh(cs$r); vi <- 1 / (cs$n - 3)
  if (num) { if (length(unique(cs$g)) < 2) next; X <- cs$g; L <- NULL }
  else { g <- trimws(as.character(cs$g)); L <- sort(unique(g), method = "radix"); if (length(L) < 2) next; X <- factor(g, levels = L) }
  if (length(yi) <= (if (num) 2 else length(L))) next
  fits <- character()
  for (meth in c("REML", "PM", "DL", "FE")) for (tst in if (meth == "FE") "z" else c("z", "knha", "adhoc")) {
    f <- tryCatch(rma(yi, vi, mods = ~ X, method = meth, test = tst, control = ctrl), error = function(e) NULL)
    if (is.null(f)) next
    s <- paste0("{\"method\":", js(meth), ",\"test\":", js(tst), ",\"b\":", arr(as.numeric(f$b)), ",\"se\":", arr(f$se), ",\"ci_lb\":", arr(f$ci.lb), ",\"ci_ub\":", arr(f$ci.ub), ",\"pval\":", arr(f$pval),
      ",\"QM\":", j(f$QM), ",\"QMp\":", j(f$QMp), ",\"QE\":", j(f$QE), ",\"QEp\":", j(f$QEp), ",\"tau2\":", j(f$tau2),
      ",\"I2\":", if (meth == "FE") "null" else j(f$I2), ",\"R2\":", if (meth == "FE" || is.null(f$R2)) "null" else j(f$R2))
    if (!num) {
      sg <- character()
      for (lv in L) { w <- which(X == lv); if (length(w) < 2) { sg <- c(sg, paste0("{\"level\":", js(lv), ",\"k\":1}")); next }
        h <- rma(yi[w], vi[w], method = meth, test = tst, control = ctrl)
        sg <- c(sg, paste0("{\"level\":", js(lv), ",\"k\":", length(w), ",\"b\":", j(as.numeric(h$b)), ",\"se\":", j(h$se), ",\"ci_lb\":", j(h$ci.lb), ",\"ci_ub\":", j(h$ci.ub), ",\"tau2\":", j(h$tau2), "}")) }
      s <- paste0(s, ",\"subgroups\":[", paste(sg, collapse = ","), "]")
    }
    fits <- c(fits, paste0(s, "}"))
  }
  out <- c(out, paste0("{\"id\":", js(cs$id), ",\"r\":", arr(cs$r), ",\"n\":", arr(cs$n), ",\"g\":", if (num) arr(cs$g) else arr(trimws(as.character(cs$g)), js),
    if (!num) paste0(",\"levels\":", arr(L, js)) else "", ",\"fits\":[", paste(fits, collapse = ",\n"), "]}"))
}
cat("{\"metafor\":", js(as.character(packageVersion("metafor"))), ",\"R\":", js(R.version.string), ",\"cases\":[\n", paste(out, collapse = ",\n"), "\n]}\n", sep = "")
