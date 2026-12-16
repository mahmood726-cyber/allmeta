# Reference values for the "Sensitivity analysis for publication bias" panel (pubbias-tests/sensitivity.js).
#
# Runs the R package PublicationBias 2.4.0 (pubbias_meta, fit_meta_worst, pubbias_svalue) from its CRAN source, with
# robumeta 2.1 (robu) and metabias 0.1.1 (robu_ci) also from source, on metafor/metadat data and on simulated data.
# Three sets of numbers are printed for each case:
#   S  the package as shipped;
#   T  the same code with metafor's REML iteration run to convergence (control = list(threshold = 1e-12, maxiter = 10000)),
#      so that the weights 1/(vi + tau2) do not carry metafor's default stopping error;
#   X  S-values found independently here: robumeta::robu called directly (tau2 as in T), the root of
#      "corrected value - q" located on a 121-point log grid of [1, max] and refined with uniroot(tol = 1e-13).
#      pubbias_svalue itself minimises |corrected - q| with optimize() (tolerance 1.2e-4) and returns the minimiser
#      whether or not it is a root; the residual at its answer is printed as well.
#
# Usage (sources cloned from https://github.com/cran/<pkg>):
#   ALM_CRAN=/path/to/cran Rscript sensitivity-reference.R > sensitivity-reference.out
#   node sensitivity-reference-build.mjs sensitivity-reference.out      # writes sensitivity-reference.json
# ALM_PART="i/n" runs every n-th data set only (the outputs can be concatenated).

suppressMessages({ library(metafor); library(dplyr); library(tibble); library(glue); library(rlang) })
src <- Sys.getenv("ALM_CRAN", "/hu/cran")
part <- as.integer(strsplit(Sys.getenv("ALM_PART", "0/1"), "/")[[1]])
TIGHT <- "control = list(threshold = 1e-12, maxiter = 10000)"

load_pkg <- function(tight) {
  e <- new.env(parent = globalenv())
  sys.source(file.path(src, "robumeta/R/robu.R"), envir = e)
  for (f in c("metabias/R/utils.R", "metabias/R/metabias-class.R", "PublicationBias/R/meta.R", "PublicationBias/R/worst.R", "PublicationBias/R/svalue.R")) {
    txt <- readLines(file.path(src, f))
    txt <- gsub("robumeta::|metabias::", "", txt)
    if (tight) {
      n0 <- sum(grepl("rma.uni(yi = yi, vi = vi)", txt, fixed = TRUE)) + sum(grepl("rma.uni(yi = dat$yi, vi = dat$vi)", txt, fixed = TRUE))
      txt <- gsub("rma.uni(yi = yi, vi = vi)", paste0("rma.uni(yi = yi, vi = vi, ", TIGHT, ")"), txt, fixed = TRUE)
      txt <- gsub("rma.uni(yi = dat$yi, vi = dat$vi)", paste0("rma.uni(yi = dat$yi, vi = dat$vi, ", TIGHT, ")"), txt, fixed = TRUE)
      if (grepl("meta.R|worst.R", f) && n0 != 1) stop("tau2 call not found in ", f)
    }
    eval(parse(text = txt), envir = e)
  }
  e
}
S <- load_pkg(FALSE); T <- load_pkg(TRUE)

num <- function(x) if (length(x) != 1 || is.null(x)) "null" else if (is.character(x)) paste0('"', gsub('"', "'", x), '"') else if (is.na(x)) "null" else if (is.infinite(x)) paste0('"', x, '"') else sprintf("%.17g", x)
vec <- function(x) paste0("[", paste(vapply(x, num, ""), collapse = ","), "]")
emit <- function(tag, ...) {
  a <- list(...)
  cat(tag, " {", paste0('"', names(a), '":', vapply(a, function(v) if (length(v) == 1 && !is.list(v)) num(v) else vec(v), ""), collapse = ","), "}\n", sep = "")
}
clean <- function(m) gsub("[\r\n\"]+", " ", conditionMessage(m))

# ---- data sets ---------------------------------------------------------------------------------------------------
sets <- list()
add <- function(id, yi, vi, cluster = NULL) sets[[length(sets) + 1]] <<- list(id = id, yi = as.numeric(yi), vi = as.numeric(vi), cluster = cluster)
d <- escalc(measure = "RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = metadat::dat.bcg); add("bcg", d$yi, d$vi)
d <- metadat::dat.konstantopoulos2011; add("konstantopoulos2011", d$yi, d$vi, d$district)
d <- metadat::dat.assink2016; add("assink2016", d$yi, d$vi, d$study)
d <- metadat::dat.hackshaw1998; add("hackshaw1998", d$yi, d$vi)
d <- metadat::dat.raudenbush1985; add("raudenbush1985", d$yi, d$vi)
d <- escalc(measure = "ZCOR", ri = ri, ni = ni, data = metadat::dat.molloy2014); add("molloy2014", d$yi, d$vi)
d <- metadat::dat.berkey1998; add("berkey1998", d$yi, d$vi, d$trial)
d <- escalc(measure = "OR", ai = ai, n1i = n1i, ci = ci, n2i = n2i, data = metadat::dat.yusuf1985[metadat::dat.yusuf1985$table == "6", ]); d <- d[!is.na(d$yi), ]; add("yusuf1985", d$yi, d$vi)
sim <- function(seed, k, mu, tau, clustered, ratio = 3, scale = 1) {
  set.seed(seed)
  out <- NULL; cl <- 0
  while (is.null(out) || nrow(out) < k) {
    cl <- cl + 1
    m <- if (clustered) sample(1:4, 1) else 1
    u <- rnorm(1, mu, tau)
    se <- runif(m, 0.05, 0.4)
    y <- rnorm(m, u, 0.1 * clustered) + rnorm(m, 0, se)
    keep <- (y / se > qnorm(0.975)) | (runif(m) < 1 / ratio)
    if (any(keep)) out <- rbind(out, data.frame(yi = y[keep], vi = se[keep]^2, cluster = cl))
  }
  out <- out[seq_len(k), ]
  list(yi = out$yi * scale, vi = out$vi * scale^2, cluster = if (clustered) out$cluster else NULL)
}
simspec <- list(c(101, 6, 0.3, 0.1, 0), c(102, 10, 0.2, 0.2, 0), c(103, 15, 0.1, 0.3, 0), c(104, 25, 0.4, 0.1, 0), c(105, 40, 0.15, 0.2, 0), c(106, 80, 0.2, 0.25, 0),
                c(107, 8, 0.3, 0.1, 1), c(108, 14, 0.2, 0.2, 1), c(109, 22, 0.1, 0.3, 1), c(110, 35, 0.4, 0.1, 1), c(111, 60, 0.15, 0.2, 1), c(112, 12, -0.3, 0.2, 1),
                c(113, 18, -0.2, 0.1, 0), c(114, 30, 0, 0.2, 1), c(115, 9, 0.5, 0, 0), c(116, 20, 0.05, 0.05, 1))
for (s in simspec) { z <- sim(s[1], s[2], s[3], s[4], s[5] == 1); add(paste0("sim", s[1]), z$yi, z$vi, z$cluster) }
# special shapes
z <- sim(120, 12, 0.3, 0.1, FALSE, scale = 1e-5); add("tiny_scale", z$yi, z$vi)                  # variances ~1e-12: robumeta's 1e-10 eigenvalue cut-off
z <- sim(121, 10, 0.5, 0.05, FALSE); p <- 2 * pnorm(-abs(z$yi) / sqrt(z$vi)); na <- which(!(p < 0.05 & z$yi > 0))
keep <- c(which(p < 0.05 & z$yi > 0), if (length(na)) na[1] else integer(0)); add("one_nonaffirmative", z$yi[keep], z$vi[keep])
z <- sim(122, 16, 0.25, 0.1, TRUE); p <- 2 * pnorm(-abs(z$yi) / sqrt(z$vi)); aff <- p < 0.05 & z$yi > 0
add("nonaffirmative_one_cluster", z$yi, z$vi, ifelse(aff, z$cluster, 999))
z <- sim(123, 12, 0.3, 0.1, TRUE); add("all_one_cluster", z$yi, z$vi, rep(1, 12))
z <- sim(124, 20, 0.6, 0.02, FALSE, ratio = 1e9); add("all_affirmative", z$yi[1:6], z$vi[1:6])
add("none_affirmative", c(0.05, -0.02, 0.1, 0.03), c(0.04, 0.05, 0.06, 0.03))

# ---- independent S-values ----------------------------------------------------------------------------------------
fast <- function(yf, vi, cluster, eta, affirm, t2, model, small, level, k) {
  if (model == "fixed") {
    w <- ifelse(affirm, 1, eta) / vi
    est <- sum(w * yf) / sum(w); se <- sqrt(sum(ifelse(affirm, 1, eta^2) / vi)) / sum(w)
    crit <- if (small) qt(1 - (1 - level) / 2, k - 1) else qnorm(1 - (1 - level) / 2)
    return(c(est = est, lo = est - crit * se))
  }
  dd <- data.frame(yf = yf, vv = vi, cl = cluster, ww = ifelse(affirm, 1, eta) / (vi + t2))
  rt <- S$robu(yf ~ 1, studynum = cl, data = dd, userweights = ww, var.eff.size = vv, small = small)$reg_table
  c(est = rt$b.r, lo = rt$b.r - qt(1 - (1 - level) / 2, rt$dfs) * rt$SE)
}
first_root <- function(g, max, n = 121) {
  eta <- exp(log(max) * (0:(n - 1)) / (n - 1)); eta[n] <- max
  g0 <- g(1)
  if (!is.finite(g0)) return("nan")
  if (g0 < 0) return("contains")
  if (g0 == 0) return(1)
  prev <- 1
  for (i in 2:n) {
    gv <- g(eta[i])
    if (!is.finite(gv)) return("nan")
    if (gv <= 0) return(uniroot(g, c(prev, eta[i]), tol = 1e-13)$root)
    prev <- eta[i]
  }
  "none"
}

# ---- cases -------------------------------------------------------------------------------------------------------
call_meta <- function(E, st, cl, eta, tails, model, favor, alpha, level, small) {
  w <- character(0)
  r <- tryCatch(withCallingHandlers(
    E$pubbias_meta(yi = st$yi, vi = st$vi, cluster = cl, selection_ratio = eta, selection_tails = tails, model_type = model,
                   favor_positive = favor, alpha_select = alpha, ci_level = level, small = small, return_worst_meta = TRUE),
    warning = function(m) { w <<- c(w, clean(m)); invokeRestart("muffleWarning") }), error = function(m) clean(m))
  list(r = r, w = w)
}
meta_case <- function(key, st, cl, clname, eta, tails, model, favor, alpha, level, small) {
  for (v in c("S", "T")) {
    E <- if (v == "S") S else T
    o <- call_meta(E, st, cl, eta, tails, model, favor, alpha, level, small)
    base <- list("ALMMETA", set = st$id, cl = clname, v = v, eta = eta, tails = tails, model = model, favor = favor, alpha = alpha, level = level, small = small)
    if (is.character(o$r)) { do.call(emit, c(base, list(error = o$r))); next }
    s <- as.data.frame(o$r$stats); pb <- s[s$model == "pubbias", ]; wc <- s[s$model == "worst_case", ]
    rb <- o$r$fits$robust
    do.call(emit, c(base, list(est = pb$estimate, se = pb$se, lo = pb$ci_lower, hi = pb$ci_upper, p = pb$p_value,
      df = if (is.null(rb)) NA else rb$reg_table$dfs, kaff = o$r$values$k_affirmative, knon = o$r$values$k_nonaffirmative,
      w_est = wc$estimate, w_se = wc$se, w_lo = wc$ci_lower, w_hi = wc$ci_upper, w_p = wc$p_value,
      tau2 = if (model == "robust") (if (v == "S") rma.uni(st$yi, st$vi)$tau2 else rma.uni(st$yi, st$vi, control = list(threshold = 1e-12, maxiter = 10000))$tau2) else NA,
      warn = paste(o$w, collapse = " | "))))
  }
}
sval_case <- function(st, cl, clname, q, model, favor, alpha, level, small, max = 200) {
  base <- list("ALMSVAL", set = st$id, cl = clname, q = q, model = model, favor = favor, alpha = alpha, level = level, small = small, max = max)
  msg <- character(0)
  r <- tryCatch(withCallingHandlers(
    S$pubbias_svalue(yi = st$yi, vi = st$vi, cluster = cl, q = q, model_type = model, favor_positive = favor, alpha_select = alpha,
                     ci_level = level, small = small, selection_ratio_max = max),
    warning = function(m) { msg <<- c(msg, clean(m)); invokeRestart("muffleWarning") },
    message = function(m) invokeRestart("muffleMessage")), error = function(m) clean(m))
  sg <- if (favor) 1 else -1; yf <- sg * st$yi; qf <- sg * q; k <- length(yf)
  affirm <- (2 * (1 - pnorm(abs(yf) / sqrt(st$vi))) < alpha) & (yf > 0)
  x <- list(x_est = NA, x_ci = NA, s_res_est = NA, s_res_ci = NA)
  if (any(affirm) && !all(affirm)) {
    t2S <- if (model == "robust") rma.uni(st$yi, st$vi)$tau2 else 0
    t2T <- if (model == "robust") rma.uni(st$yi, st$vi, control = list(threshold = 1e-12, maxiter = 10000))$tau2 else 0
    f <- function(eta, t2, what) unname(fast(yf, st$vi, cl, eta, affirm, t2, model, small, level, k)[what]) - qf
    xmax <- if (model == "fixed") 1e6 else max
    x$x_est <- tryCatch({ a <- f(1, t2T, "est"); b <- f(xmax, t2T, "est"); if (a == 0) 1 else if (a * b < 0) uniroot(function(e) f(e, t2T, "est"), c(1, xmax), tol = 1e-13)$root else "none" }, error = function(m) paste("error", clean(m)))
    x$x_ci <- tryCatch(first_root(function(e) f(e, t2T, "lo"), xmax, if (model == "fixed") 1201 else 121), error = function(m) paste("error", clean(m)))
    if (!is.character(r)) {
      se <- r$stats$sval_est; sc <- r$stats$sval_ci
      if (is.numeric(se)) x$s_res_est <- f(se, t2S, "est")
      if (is.numeric(sc)) x$s_res_ci <- f(sc, t2S, "lo")
    }
  }
  if (is.character(r)) do.call(emit, c(base, list(error = r), x))
  else do.call(emit, c(base, list(s_est = as.character(format(r$stats$sval_est, digits = 17)), s_ci = as.character(format(r$stats$sval_ci, digits = 17)),
                                  s_est_num = is.numeric(r$stats$sval_est), s_ci_num = is.numeric(r$stats$sval_ci), warn = paste(msg, collapse = " | ")), x))
}

for (i in seq_along(sets)) {
  if ((i - 1) %% part[2] != part[1]) next
  st <- sets[[i]]; k <- length(st$yi)
  emit("ALMDATA", id = st$id, k = k, yi = st$yi, vi = st$vi, cluster = if (is.null(st$cluster)) NA else as.character(st$cluster))
  fe <- sum(st$yi / st$vi) / sum(1 / st$vi)
  natural <- fe > 0
  clvars <- list(none = seq_len(k)); if (!is.null(st$cluster)) clvars$cluster <- st$cluster
  for (clname in names(clvars)) {
    cl <- clvars[[clname]]
    models <- if (clname == "none") c("fixed", "robust") else "robust"
    for (model in models) for (small in c(TRUE, FALSE)) {
      for (level in c(0.95, 0.9)) for (eta in c(1, 1.5, 4, 20, 150)) {
        if (level == 0.9 && !(eta %in% c(4, 150))) next
        meta_case(NULL, st, cl, clname, eta, 1, model, natural, 0.05, level, small)
      }
      meta_case(NULL, st, cl, clname, 4, 2, model, natural, 0.05, 0.95, small)
      meta_case(NULL, st, cl, clname, 4, 1, model, natural, 0.1, 0.95, small)
      if (small) meta_case(NULL, st, cl, clname, 4, 1, model, !natural, 0.05, 0.95, small)
      m1 <- call_meta(S, st, cl, 1, 1, model, natural, 0.05, 0.95, small)
      est0 <- if (is.character(m1$r)) fe else m1$r$stats$estimate[1]
      for (q in c(0, 0.5 * est0, 0.9 * est0)) sval_case(st, cl, clname, q, model, natural, 0.05, 0.95, small)
      if (small) {
        sval_case(st, cl, clname, 0, model, natural, 0.05, 0.9, small)
        sval_case(st, cl, clname, 0, model, natural, 0.1, 0.95, small)
        sval_case(st, cl, clname, 0, model, !natural, 0.05, 0.95, small)
        sval_case(st, cl, clname, 0.5 * est0, model, natural, 0.05, 0.95, small, max = 20)
        sval_case(st, cl, clname, 1.5 * est0, model, natural, 0.05, 0.95, small)
      }
    }
  }
}
cat("ALMVERSIONS {\"R\":\"", R.version.string, "\",\"metafor\":\"", as.character(packageVersion("metafor")), "\",\"PublicationBias\":\"",
    read.dcf(file.path(src, "PublicationBias/DESCRIPTION"))[1, "Version"], "\",\"robumeta\":\"", read.dcf(file.path(src, "robumeta/DESCRIPTION"))[1, "Version"],
    "\",\"metabias\":\"", read.dcf(file.path(src, "metabias/DESCRIPTION"))[1, "Version"], "\"}\n", sep = "")
cat("ALMEND\n")
