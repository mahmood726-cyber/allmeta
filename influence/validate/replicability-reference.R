# Reference for the replicability panel of the influence page (influence/replicability.js).
# metarep 1.2.1 metarep() on meta::metagen objects: r-values for every u, three alternatives, truncation thresholds 0.05,
# 0.5 and 1, the common-effect version, and u_max; beside the same quantities written from the definitions in base R
# (in logarithms, taking the n - u + 1 largest p-values). Prints one JSON object per line.
# Run: Rscript replicability-reference.R > out.txt; node replicability-reference-build.mjs out.txt
# METAREP_SRC = the package's R directory when metarep is not installed. ALMREP_PART = 1..3 runs a third of the sets.
options(digits = 17, warn = 1)
suppressMessages(library(meta)); suppressMessages(library(metafor))
src <- Sys.getenv("METAREP_SRC"); part <- Sys.getenv("ALMREP_PART")
if (nzchar(src)) { for (f in c("chkclass.R", "chklogical.R", "truncatedPearson.R", "metaRvalue.onesided.U.R", "find_umax.R", "metarep.R")) source(file.path(src, f)); ver <- "1.2.1 (CRAN source)" } else { suppressMessages(library(metarep)); ver <- as.character(packageVersion("metarep")) }
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) { s <- ifelse(is.na(v), "null", ifelse(v, "true", "false")); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.nan(v), '"NaN"', ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"'))))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))
out("ALMREPINFO", list(R = R.version.string, metarep = ver, meta = as.character(packageVersion("meta")), part = part))

# ---- the definitions, in logarithms ----
own.log <- function(z, u, side, t) {
  lp <- sort(pnorm(z, lower.tail = side == "less", log.p = TRUE)); n <- length(lp)
  if (u > 1 && u > sum(lp <= log(t))) return(0)
  sel <- if (u == 1) lp else lp[u:n]; L <- length(sel)
  if (L == 1) return(sel)
  if (t >= 1) return(pchisq(-2 * sum(sel), 2 * L, lower.tail = FALSE, log.p = TRUE))
  if (!any(sel <= log(t))) return(0)
  lw <- sum(sel[sel <= log(t)]); k <- 1:L
  terms <- dbinom(k, L, t, log = TRUE) + pgamma(pmax(k * log(t) - lw, 0), shape = k, lower.tail = FALSE, log.p = TRUE)
  m <- max(terms); min(0, m + log(sum(exp(terms - m))))
}
own.common <- function(te, se, u, side) { n <- length(te); m <- n - u + 1; w <- 1 / se^2
  zs <- combn(n, m, function(ix) sum(w[ix] * te[ix]) / sqrt(sum(w[ix])))
  if (side == "less") pnorm(max(zs)) else pnorm(min(zs), lower.tail = FALSE) }

# ---- data sets ----
sets <- list(); add <- function(name, te, se) sets[[name]] <<- list(te = as.numeric(te), se = as.numeric(se))
add("page.example", c(0.25, 0.18, 0.40, 0.30, 0.12, 0.85, 0.22, 0.32, 0.45, 0.28), c(0.08, 0.10, 0.15, 0.09, 0.07, 0.09, 0.08, 0.12, 0.17, 0.10))
d <- escalc("RR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = dat.bcg); add("bcg", d$yi, sqrt(d$vi))
d <- dat.hackshaw1998; add("hackshaw1998", d$yi, sqrt(d$vi))
d <- escalc("SMD", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, data = dat.normand1999); add("normand1999", d$yi, sqrt(d$vi))
set.seed(20261216)
for (i in 1:9) { n <- c(2, 3, 4, 5, 6, 7, 8, 10, 12)[i]; se <- round(runif(n, 0.05, 0.4), 3); add(paste0("sim", i), round(rnorm(n, sample(c(0, 0.2, -0.3), 1), sqrt(se^2 + 0.02)), 3), se) }
add("ties.two", c(0.2, 0.4, 0.1, 0.5), c(0.1, 0.2, 0.3, 0.2)); add("ties.three", c(-0.3, -0.6, -0.9, -0.1, -0.5, 0.2), c(0.1, 0.2, 0.3, 0.2, 0.25, 0.3))
add("ties.all", c(0.2, 0.4, 0.6, 0.8), c(0.1, 0.2, 0.3, 0.4)); add("mixed.directions", c(-0.5, 0.6, -0.4, 0.7, -0.1, 0.05), c(0.15, 0.2, 0.12, 0.25, 0.2, 0.2))
add("one.study.carries", c(0.02, -0.05, 0.9, 0.03, 0.01), c(0.1, 0.12, 0.1, 0.15, 0.2)); add("null", c(0.02, -0.05, 0.04, 0.03, -0.01, 0), c(0.1, 0.12, 0.1, 0.15, 0.2, 0.1))
add("strong.many", rep(c(1.2, 1.3, 1.1), 10) + (1:30) / 1000, rep(0.1, 30)); add("very.strong", c(2, 2.2, 1.9, 2.1, 0.1), c(0.1, 0.1, 0.1, 0.1, 0.1)); add("beyond.pnorm", c(4, 4.1, 3.95, 0.3), c(0.1, 0.1, 0.1, 0.2))
idx <- seq_along(sets); if (nzchar(part)) idx <- idx[(idx - 1) %% 3 == as.integer(part) - 1]

quiet <- function(expr) { w <- character(0); v <- withCallingHandlers(tryCatch(suppressMessages(expr), error = function(e) structure(list(error = conditionMessage(e)), class = "almerr")), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") }); list(v = v, w = w) }
for (n in names(sets)[idx]) { s <- sets[[n]]; k <- length(s$te); z <- s$te / s$se; out("ALMREPDATA", list(set = n, te = s$te, se = s$se))
  m <- metagen(s$te, s$se, studlab = paste0("S", 1:k))
  us <- if (k <= 13) 1:k else c(1, 2, 3, 5, 10, 15, k - 1, k)
  for (t in c(0.05, 0.5, 1)) for (alt in c("less", "greater", "two-sided")) {
    for (u in us) { q <- quiet(metarep(m, u = u, t = t, alternative = alt)); rec <- list(set = n, u = u, t = t, alternative = alt)
      if (inherits(q$v, "almerr")) rec$error <- q$v$error else { rec$r <- if (is.null(q$v$r.value)) NA_real_ else unname(q$v$r.value); rec$side <- unname(as.character(q$v$side)); rec$worst <- as.character(q$v$worst.case.studies); rec$method <- q$v$repl.method }
      if (length(q$w)) rec$warnings <- paste(unique(q$w), collapse = " | ")
      if (alt == "two-sided") { a <- own.log(z, u, "less", t); b <- own.log(z, u, "greater", t); rec$own <- min(1, 2 * exp(min(a, b))); rec$own.log.less <- a; rec$own.log.greater <- b } else { rec$own.log <- own.log(z, u, alt, t); rec$own <- exp(rec$own.log) }
      out("ALMREPCALL", rec) }
    for (conf in c(0.95, 0.9)) { q <- quiet(metarep(m, u = 1, t = t, alternative = alt, report.u.max = TRUE, confidence = conf)); rec <- list(set = n, t = t, alternative = alt, confidence = conf)
      if (inherits(q$v, "almerr")) rec$error <- q$v$error else { rec$uL <- if (is.null(q$v$u_L)) NA_real_ else unname(q$v$u_L); rec$uR <- if (is.null(q$v$u_R)) NA_real_ else unname(q$v$u_R) }
      a <- (1 - conf) / (1 + (alt == "two-sided")); um <- function(side) { u <- 0; for (uu in 1:k) { if (exp(own.log(z, uu, side, t)) <= a) u <- uu else break }; u }
      rec$own.uL <- if (alt != "greater") um("less") else NA_real_; rec$own.uR <- if (alt != "less") um("greater") else NA_real_
      out("ALMREPUMAX", rec) } }
  if (k <= 8) for (alt in c("less", "greater", "two-sided")) {
    for (u in 1:k) { q <- quiet(metarep(m, u = u, common.effect = TRUE, alternative = alt)); rec <- list(set = n, u = u, alternative = alt)
      if (inherits(q$v, "almerr")) rec$error <- q$v$error else { rec$r <- if (is.null(q$v$r.value)) NA_real_ else unname(q$v$r.value); rec$side <- unname(as.character(q$v$side)); rec$worst <- as.character(q$v$worst.case.studies) }
      if (alt == "two-sided") { a <- own.common(s$te, s$se, u, "less"); b <- own.common(s$te, s$se, u, "greater"); rec$own <- min(1, 2 * min(a, b)); rec$own.less <- a; rec$own.greater <- b } else rec$own <- own.common(s$te, s$se, u, alt)
      out("ALMREPCOMMON", rec) }
    q <- quiet(metarep(m, u = 1, common.effect = TRUE, alternative = alt, report.u.max = TRUE)); rec <- list(set = n, alternative = alt, confidence = 0.95)
    if (inherits(q$v, "almerr")) rec$error <- q$v$error else { rec$uL <- if (is.null(q$v$u_L)) NA_real_ else unname(q$v$u_L); rec$uR <- if (is.null(q$v$u_R)) NA_real_ else unname(q$v$u_R) }
    a <- 0.05 / (1 + (alt == "two-sided")); um <- function(side) { u <- 0; for (uu in 1:k) { if (own.common(s$te, s$se, uu, side) <= a) u <- uu else break }; u }
    rec$own.uL <- if (alt != "greater") um("less") else NA_real_; rec$own.uR <- if (alt != "less") um("greater") else NA_real_
    out("ALMREPCUMAX", rec) }
}
cat("ALMREPDONE\n")
