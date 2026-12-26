# Reference values for the Mathur-VanderWeele sensitivity analysis of the HTA page
# (shared/pubbias-sensitivity.js, HTA/src/engine/frontierMeta.js AdvancedPublicationBias.mathurVanderWeele).
#   PublicationBias 2.4.0 pubbias_meta() / pubbias_svalue(), robumeta 2.1 robu(), metafor rma.uni(), EValue 4.1.4 evalues.RR().
#   Rscript mathur-vanderweele-reference.R > mv.out ; node mathur-vanderweele-reference-build.mjs mv.out
# MV_SRC: folder holding the package sources PublicationBias/, metabias/, robumeta/, EValue/ (their R/ files are sourced),
#         or empty to use the installed packages.  RV_SET: comma-separated data set names to run (default all).  RV_PART: "meta", "sval", "ev", "probe" (default all).
src <- Sys.getenv("MV_SRC")
suppressMessages({ library(metafor); library(dplyr); library(glue); library(tibble) })
if (src == "") { suppressMessages({ library(PublicationBias); library(robumeta); library(EValue) }); robu_ci <- metabias::robu_ci
} else {
  .data <- rlang::.data
  for (f in c("metabias/R/metabias-class.R", "metabias/R/utils.R", "robumeta/R/robu.R", "EValue/R/utils.R", "PublicationBias/R/worst.R", "PublicationBias/R/meta.R", "PublicationBias/R/svalue.R", "EValue/R/EValue.R")) {
    e <- parse(file.path(src, f)); for (x in e) eval(x, globalenv())
  }
  # the sources call metabias::, robumeta:: and metafor:: with the namespace: give the first two a home
  metabias <- list2env(list(metabias = metabias, robu_ci = robu_ci)); robumeta <- list2env(list(robu = robu))
  `::` <- function(pkg, name) { p <- as.character(substitute(pkg)); n <- as.character(substitute(name))
    if (p %in% c("metabias", "robumeta")) get(n, envir = get(p, envir = globalenv())) else getExportedValue(p, n) }
}
want <- strsplit(Sys.getenv("RV_SET"), ",")[[1]]; part <- strsplit(Sys.getenv("RV_PART"), ",")[[1]]
on <- function(p) length(part) == 0 || p %in% part
num <- function(x) paste(vapply(as.numeric(x), function(v) if (is.na(v)) "null" else if (is.infinite(v)) (if (v > 0) "\"Inf\"" else "\"-Inf\"") else sprintf("%.17g", v), ""), collapse = ",")
str1 <- function(x) paste0("\"", gsub("[\r\n]+", " ", gsub("\"", "'", gsub("\\\\", "/", x))), "\"")
strs <- function(x) paste(vapply(as.character(x), str1, ""), collapse = ",")
tf <- function(x) tolower(as.character(isTRUE(x)))
quiet <- function(expr) suppressMessages(suppressWarnings(expr))
errmsg <- function(r) conditionMessage(attr(r, "condition"))

sets <- list()
add <- function(name, yi, vi, cluster = NULL, note = "") { ok <- !is.na(yi) & !is.na(vi); sets[[name]] <<- list(name = name, yi = as.numeric(yi[ok]), vi = as.numeric(vi[ok]), cluster = if (is.null(cluster)) NULL else as.character(cluster[ok]), note = note) }
d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("bcg", d$yi, d$vi, note = "BCG vaccine, log risk ratio (metadat dat.bcg)")
add("raudenbush1985", dat.raudenbush1985$yi, dat.raudenbush1985$vi, note = "Teacher expectancy, SMD (metadat dat.raudenbush1985)")
add("bangertdrowns2004", dat.bangertdrowns2004$yi, dat.bangertdrowns2004$vi, note = "Writing to learn, SMD (metadat dat.bangertdrowns2004)")
add("hackshaw1998", dat.hackshaw1998$yi, dat.hackshaw1998$vi, note = "Passive smoking and lung cancer, log odds ratio (metadat dat.hackshaw1998)")
d <- escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = dat.egger2001); add("egger2001", d$yi, d$vi, note = "Magnesium in myocardial infarction, log odds ratio (metadat dat.egger2001)")
add("konstantopoulos2011", dat.konstantopoulos2011$yi, dat.konstantopoulos2011$vi, dat.konstantopoulos2011$district, note = "School calendars, SMD, schools in districts (metadat dat.konstantopoulos2011)")
add("assink2016", dat.assink2016$yi, dat.assink2016$vi, dat.assink2016$study, note = "Juvenile delinquency, SMD, effects in studies (metadat dat.assink2016)")
set.seed(20261217)
gen <- function(k, mu, tau, lo, hi) { se <- runif(k, lo, hi); list(yi = round(rnorm(k, mu, sqrt(tau^2 + se^2)), 4), vi = round(se, 4)^2) }
g <- gen(6, 0.45, 0.1, 0.08, 0.25); add("syn6", g$yi, g$vi, note = "synthetic, 6 studies")
g <- gen(12, 0.3, 0.2, 0.05, 0.4); add("syn12", g$yi, g$vi, note = "synthetic, 12 studies")
g <- gen(40, 0.15, 0.15, 0.05, 0.5); add("syn40", g$yi, g$vi, note = "synthetic, 40 studies")
g <- gen(14, -0.35, 0.2, 0.08, 0.35); add("synneg", g$yi, g$vi, note = "synthetic, 14 studies, negative effects")
g <- gen(18, 0.3, 0.15, 0.08, 0.4); add("synclus", g$yi, g$vi, rep(paste0("c", 1:7), c(1, 2, 3, 4, 3, 2, 3)), note = "synthetic, 18 effects in 7 clusters")
g <- gen(5, 0.5, 0, 0.1, 0.3); g$yi[5] <- 0.02; add("syn5", g$yi, g$vi, note = "synthetic, 5 studies, one nonaffirmative")
add("small-units", sets$syn12$yi * 1e-6, sets$syn12$vi * 1e-12, note = "syn12 with effects and standard errors multiplied by 1e-6")
add("large-units", sets$syn12$yi * 1e4, sets$syn12$vi * 1e8, note = "syn12 with effects and standard errors multiplied by 1e4")
if (length(want)) sets <- sets[names(sets) %in% want]

statj <- function(s) sprintf("{\"estimate\":%s,\"se\":%s,\"ciLower\":%s,\"ciUpper\":%s,\"pValue\":%s}", num(s$estimate), num(s$se), num(s$ci_lower), num(s$ci_upper), num(s$p_value))
combos <- list(c(0.05, 0.95, 1), c(0.10, 0.95, 1), c(0.05, 0.90, 1), c(0.05, 0.95, 2))
etas <- c(1, 1.3, 2, 4, 10, 50, 200)

for (s in sets) {
  cl <- if (is.null(s$cluster)) seq_along(s$yi) else s$cluster
  cat(sprintf("SET {\"name\":%s,\"note\":%s,\"yi\":[%s],\"vi\":[%s],\"cluster\":%s,\"tau2\":%s}\n", str1(s$name), str1(s$note), num(s$yi), num(s$vi),
              if (is.null(s$cluster)) "null" else paste0("[", strs(s$cluster), "]"), num(tryCatch(quiet(rma.uni(yi = s$yi, vi = s$vi))$tau2, error = function(e) NA))))
  if (on("meta")) for (fav in c(TRUE, FALSE)) for (model in c("fixed", "robust")) for (small in c(TRUE, FALSE)) for (cb in combos) for (eta in etas) {
    worst <- eta == 4
    r <- try(quiet(pubbias_meta(yi = s$yi, vi = s$vi, cluster = cl, selection_ratio = eta, selection_tails = cb[3], model_type = model, favor_positive = fav,
                                alpha_select = cb[1], ci_level = cb[2], small = small, return_worst_meta = worst)), silent = TRUE)
    head <- sprintf("\"set\":%s,\"fav\":%s,\"model\":\"%s\",\"small\":%s,\"alpha\":%s,\"level\":%s,\"tails\":%d,\"eta\":%s", str1(s$name), tf(fav), model, tf(small), num(cb[1]), num(cb[2]), cb[3], num(eta))
    if (inherits(r, "try-error")) { cat(sprintf("META {%s,\"error\":%s}\n", head, str1(errmsg(r)))); next }
    st <- r$stats; df <- if (model == "robust") r$fits$robust$reg_table$dfs else NA
    w <- if (worst && nrow(st) > 1) statj(st[2, ]) else "null"
    wdf <- if (worst && model == "robust" && !is.null(r$fits$meta_worst)) r$fits$meta_worst$reg_table$dfs else NA
    cat(sprintf("META {%s,\"stats\":%s,\"df\":%s,\"kA\":%d,\"kN\":%d,\"worst\":%s,\"worstDf\":%s}\n", head, statj(st[1, ]), num(df), r$values$k_affirmative, r$values$k_nonaffirmative, w, num(wdf)))
  }
  if (on("sval")) for (fav in c(TRUE, FALSE)) for (model in c("fixed", "robust")) for (small in (if (s$name %in% c("bcg", "syn12", "synclus")) c(TRUE, FALSE) else TRUE)) for (cb in combos[1:3]) {
    m0 <- try(quiet(pubbias_meta(yi = s$yi, vi = s$vi, cluster = cl, selection_ratio = 1, model_type = model, favor_positive = fav, alpha_select = cb[1], ci_level = cb[2], small = small)), silent = TRUE)
    est0 <- if (inherits(m0, "try-error")) NA else m0$stats$estimate
    for (qf in c(0, 0.5)) {
      q <- if (is.na(est0)) 0 else signif(qf * est0, 3)
      head <- sprintf("\"set\":%s,\"fav\":%s,\"model\":\"%s\",\"small\":%s,\"alpha\":%s,\"level\":%s,\"q\":%s", str1(s$name), tf(fav), model, tf(small), num(cb[1]), num(cb[2]), num(q))
      r <- try(quiet(pubbias_svalue(yi = s$yi, vi = s$vi, cluster = cl, q = q, model_type = model, favor_positive = fav, alpha_select = cb[1], ci_level = cb[2], small = small)), silent = TRUE)
      if (inherits(r, "try-error")) { cat(sprintf("SVAL {%s,\"error\":%s}\n", head, str1(errmsg(r)))); next }
      one <- function(v) if (is.numeric(v)) num(v) else str1(v)
      # exact roots with the package's own pubbias_meta (data in the favoured direction, the user's alpha), for the robust model
      ex <- c(NA, NA); exOld <- c(NA, NA)
      if (model == "robust") {
        yf <- if (fav) s$yi else -s$yi; qq <- if (fav) q else -q
        for (al in 1:2) {
          a <- if (al == 1) cb[1] else 0.05
          if (al == 2 && cb[1] == 0.05) { exOld <- ex; next }
          f <- function(e, p) quiet(pubbias_meta(yi = yf, vi = s$vi, cluster = cl, selection_ratio = e, model_type = "robust", favor_positive = TRUE, alpha_select = a, ci_level = cb[2], small = small))$stats[[p]] - qq
          got <- vapply(c("estimate", "ci_lower"), function(p) { u <- try(uniroot(f, c(1, 200), p = p, tol = 1e-13), silent = TRUE); if (inherits(u, "try-error")) NA_real_ else u$root }, 0)
          if (al == 1) ex <- got else exOld <- got
        }
      }
      cat(sprintf("SVAL {%s,\"svalEst\":%s,\"svalCi\":%s,\"k\":%s,\"rootEst\":%s,\"rootCi\":%s,\"rootEst05\":%s,\"rootCi05\":%s}\n", head, one(r$stats$sval_est), one(r$stats$sval_ci), num(r$values$k), num(ex[1]), num(ex[2]), num(exOld[1]), num(exOld[2])))
    }
  }
}

if (on("ev")) {   # E-values of a (corrected) pooled log risk ratio and its interval: EValue::evalues.RR
  set.seed(20261218)
  for (i in 1:120) {
    est <- round(rnorm(1, 0, 0.6), 3); h <- round(runif(1, 0.02, 0.9), 3); lo <- est - h; hi <- est + h * runif(1, 0.8, 1.3)
    thr <- if (i %% 4 == 0) round(rnorm(1, 0, 0.2), 2) else 0
    r <- try(quiet(evalues.RR(est = exp(est), lo = exp(lo), hi = exp(hi), true = exp(thr))), silent = TRUE)
    if (inherits(r, "try-error")) { cat(sprintf("EV {\"est\":%s,\"lo\":%s,\"hi\":%s,\"thr\":%s,\"error\":%s}\n", num(est), num(lo), num(hi), num(thr), str1(errmsg(r)))); next }
    cat(sprintf("EV {\"est\":%s,\"lo\":%s,\"hi\":%s,\"thr\":%s,\"point\":%s,\"ciLo\":%s,\"ciHi\":%s}\n", num(est), num(lo), num(hi), num(thr), num(r[2, 1]), num(r[2, 2]), num(r[2, 3])))
  }
}
cat("DONE\n")
