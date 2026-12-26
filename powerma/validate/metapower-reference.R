# Reference for the "Power of a meta-analysis" panel of the power page (powerma/metapower.js).
# 1. shipped: metapower 0.2.2 mpower(), homogen_power(), subgroup_power(), mod_power() over a grid of inputs;
# 2. checks that do not use metapower: the Jackson-Turner distribution function by a different quadrature
#    (chi-square scale, finite pieces), the exact random-effects power of the homogeneity test, and seeded
#    simulations of both tests.
# Prints one JSON object per line. Run: Rscript metapower-reference.R > out.txt; node metapower-reference-build.mjs out.txt
# METAPOWER_SRC = the package's R directory when it is not installed. ALMMP_PART = "i/n" runs every n-th call.
options(digits = 17, warn = 1)
src <- Sys.getenv("METAPOWER_SRC")
if (nzchar(src)) {
  suppressMessages(library(dplyr)); .data <- rlang::.data
  for (f in list.files(src, full.names = TRUE)) if (!grepl("plot_|print\\.|summary\\.", basename(f))) source(f)
  ver <- "0.2.2 (CRAN source)"
} else { suppressMessages(library(metapower)); ver <- as.character(packageVersion("metapower")) }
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
part <- Sys.getenv("ALMMP_PART"); pp <- if (nzchar(part)) as.integer(strsplit(part, "/")[[1]]) else c(1L, 1L)
counter <- 0L
mine <- function() { counter <<- counter + 1L; (counter - 1L) %% pp[2] == pp[1] - 1L }
try1 <- function(expr) { w <- character(0); v <- withCallingHandlers(tryCatch(expr, error = function(e) structure(conditionMessage(e), class = "almerr")), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") }); list(v = v, w = w) }
if (pp[1] == 1) out("ALMMPINFO", list(R = R.version.string, metapower = ver))

# ---- mpower ----
tab <- list(c(10, 10, 5, 15), c(20, 30, 12, 38), c(6, 34, 3, 37), c(50, 50, 40, 60), c(15, 5, 5, 15), c(100, 150, 80, 170), c(3, 7, 2, 8), c(250, 250, 200, 300))
main.grid <- list()
for (es in c(0, 0.1, 0.25, 0.5, 0.8, 2)) for (n in c(10, 40, 200)) for (k in c(2, 5, 10, 20)) for (i2 in c(0, 0.25, 0.5, 0.75, 0.9)) for (tt in c("two-tailed", "one-tailed"))
  main.grid[[length(main.grid) + 1]] <- list(es_type = "d", effect_size = es, study_size = n, k = k, i2 = i2, test_type = tt, p = 0.05)
for (es in c(0, 0.05, 0.1, 0.3, 0.5, 0.9)) for (n in c(10, 50, 300)) for (k in c(2, 5, 10, 20)) for (i2 in c(0, 0.5, 0.9)) for (tt in c("two-tailed", "one-tailed"))
  main.grid[[length(main.grid) + 1]] <- list(es_type = "r", effect_size = es, study_size = n, k = k, i2 = i2, test_type = tt, p = 0.05)
for (t in tab) for (k in c(2, 5, 10, 20)) for (i2 in c(0, 0.5, 0.75)) for (tt in c("two-tailed", "one-tailed"))
  main.grid[[length(main.grid) + 1]] <- list(es_type = "or", con_table = t, study_size = sum(t), k = k, i2 = i2, test_type = tt, p = 0.05)
for (p in c(0.01, 0.1, 0.001)) for (k in c(3, 12)) for (i2 in c(0.3, 0.9999)) main.grid[[length(main.grid) + 1]] <- list(es_type = "d", effect_size = 0.3, study_size = 60, k = k, i2 = i2, test_type = "two-tailed", p = p)
for (g in main.grid) { if (!mine()) next
  a <- if (g$es_type == "or") try1(mpower(study_size = g$study_size, k = g$k, i2 = g$i2, es_type = "or", test_type = g$test_type, p = g$p, con_table = g$con_table))
       else try1(mpower(effect_size = g$effect_size, study_size = g$study_size, k = g$k, i2 = g$i2, es_type = g$es_type, test_type = g$test_type, p = g$p))
  g$fn <- "mpower"
  if (inherits(a$v, "almerr")) g$error <- as.character(a$v) else { g$fixed <- a$v$power$fixed_power; g$random <- a$v$power$random_power; g$variance <- as.numeric(a$v$variance); g$effect <- as.numeric(a$v$effect_size) }
  if (length(a$w)) g$warnings <- paste(unique(a$w), collapse = " | ")
  out("ALMMPCALL", g) }

# ---- homogen_power ----
hom.grid <- list()
for (es in c(0, 0.25, 0.8)) for (n in c(10, 40, 200, 1000)) for (k in c(2, 5, 10, 20, 50)) for (i2 in c(0, 0.25, 0.5, 0.75, 0.9)) hom.grid[[length(hom.grid) + 1]] <- list(es_type = "d", effect_size = es, study_size = n, k = k, i2 = i2, p = 0.05)
for (es in c(0.1, 0.5)) for (n in c(10, 50, 150, 203, 300, 1000)) for (k in c(2, 5, 10, 20, 50)) for (i2 in c(0, 0.25, 0.5, 0.75, 0.9)) hom.grid[[length(hom.grid) + 1]] <- list(es_type = "r", effect_size = es, study_size = n, k = k, i2 = i2, p = 0.05)
for (t in tab) for (k in c(2, 10, 50)) for (i2 in c(0, 0.5, 0.75)) hom.grid[[length(hom.grid) + 1]] <- list(es_type = "or", con_table = t, study_size = sum(t), k = k, i2 = i2, p = 0.05)
for (p in c(0.01, 0.1)) for (k in c(4, 15)) for (i2 in c(0.3, 0.8)) hom.grid[[length(hom.grid) + 1]] <- list(es_type = "d", effect_size = 0.3, study_size = 60, k = k, i2 = i2, p = p)
for (g in hom.grid) { if (!mine()) next
  a <- if (g$es_type == "or") try1(homogen_power(study_size = g$study_size, k = g$k, i2 = g$i2, es_type = "or", p = g$p, con_table = g$con_table))
       else try1(homogen_power(effect_size = g$effect_size, study_size = g$study_size, k = g$k, i2 = g$i2, es_type = g$es_type, p = g$p))
  g$fn <- "homogen_power"
  if (inherits(a$v, "almerr")) g$error <- as.character(a$v) else { h <- a$v$homogen_power; g$fixed <- as.numeric(h[1, 1:5]); g$random <- h$random_power; g$variance <- as.numeric(a$v$variance)
    # the exact value: Q = (1 + tau2 / v) chi-square(k - 1) when all within-study variances are equal
    g$exactRandom <- pchisq(qchisq(1 - g$p, g$k - 1) * (1 - g$i2), g$k - 1, lower.tail = FALSE) }
  if (length(a$w)) g$warnings <- paste(unique(a$w), collapse = " | ")
  out("ALMMPCALL", g) }

# ---- subgroup_power and mod_power ----
grp.grid <- list()
eff.d <- list(c(0.1, 0.5), c(0.2, 0.2), c(0, 0.3, 0.6), c(0.1, 0.2, 0.4, 0.8), c(0.5, 0.1), c(1.2, 0.2, 0.7))
eff.r <- list(c(0.1, 0.4), c(0.3, 0.3), c(0, 0.2, 0.5), c(0.1, 0.2, 0.3, 0.6), c(0.8, 0.2))
tabs <- list(list(g1 = c(10, 10, 5, 15), g2 = c(12, 8, 6, 14)), list(g1 = c(20, 30, 12, 38), g2 = c(25, 25, 25, 25), g3 = c(30, 20, 10, 40)), list(a = c(6, 34, 3, 37), b = c(10, 30, 9, 31)))
for (fn in c("subgroup_power", "mod_power")) {
  for (es in eff.d) for (n in c(24, 120, 480)) for (kk in c(1, 2, 5)) for (i2 in c(0, 0.5, 0.75)) grp.grid[[length(grp.grid) + 1]] <- list(fn = fn, es_type = "d", effect_sizes = es, n_groups = length(es), study_size = n, k = kk * 12, i2 = i2, p = 0.05)
  for (es in eff.r) for (n in c(24, 120, 480)) for (kk in c(1, 5)) for (i2 in c(0, 0.5, 0.9)) grp.grid[[length(grp.grid) + 1]] <- list(fn = fn, es_type = "r", effect_sizes = es, n_groups = length(es), study_size = n, k = kk * 12, i2 = i2, p = 0.05)
  for (t in tabs) for (kk in c(1, 4)) for (i2 in c(0, 0.5)) grp.grid[[length(grp.grid) + 1]] <- list(fn = fn, es_type = "or", con_table = t, n_groups = length(t), study_size = sum(t[[1]]) * length(t), k = kk * 6, i2 = i2, p = 0.05)
  for (p in c(0.01, 0.1)) grp.grid[[length(grp.grid) + 1]] <- list(fn = fn, es_type = "d", effect_sizes = c(0.1, 0.4, 0.3), n_groups = 3, study_size = 60, k = 9, i2 = 0.4, p = p)
  grp.grid[[length(grp.grid) + 1]] <- list(fn = fn, es_type = "d", effect_sizes = c(0.1, 0.4), n_groups = 2, study_size = 61, k = 9, i2 = 0.4, p = 0.05)     # odd sample size, odd k
  grp.grid[[length(grp.grid) + 1]] <- list(fn = fn, es_type = "r", effect_sizes = c(0.1, 0.4), n_groups = 2, study_size = 6, k = 10, i2 = 0.4, p = 0.05)      # 3 per group: variance 1/0
}
for (g in grp.grid) { if (!mine()) next
  f <- get(g$fn)
  a <- if (g$es_type == "or") try1(f(n_groups = g$n_groups, study_size = g$study_size, k = g$k, i2 = g$i2, es_type = "or", p = g$p, con_table = g$con_table))
       else try1(f(n_groups = g$n_groups, effect_sizes = g$effect_sizes, study_size = g$study_size, k = g$k, i2 = g$i2, es_type = g$es_type, p = g$p))
  if (g$es_type == "or") g$con_table <- as.numeric(unlist(g$con_table))          # flat: four counts per group, in group order
  if (inherits(a$v, "almerr")) g$error <- as.character(a$v) else { pw <- a$v[[1]]; g$fixed <- pw$fixed_power_b; g$random <- pw$random_power_b; g$variance <- as.numeric(a$v$variance); g$effects <- as.numeric(a$v$effect_sizes) }
  if (length(a$w)) g$warnings <- paste(unique(a$w), collapse = " | ")
  out("ALMMPCALL", g) }

# ---- Jackson-Turner distribution function: metapower's integrate() to Inf against a piecewise quadrature ----
cdf2 <- function(t, k, ncp, i2) { df <- k - 1; cc <- sqrt(1 - i2); a <- df * (1 - i2)
  g <- function(u) pnorm(t * sqrt(u / df) - ncp * cc) * dchisq(u, df)
  top <- max(a, df) + 45 * sqrt(2 * df) + 120; br <- unique(c(a, a + (top - a) * (seq(0, 1, length.out = 401)[-1])^2))
  s <- 0; for (i in seq_len(length(br) - 1)) s <- s + integrate(g, br[i], br[i + 1], rel.tol = 1e-13, abs.tol = 0, subdivisions = 200L)$value
  pgamma(df * (1 - i2) / 2, df / 2) * pnorm((t - ncp) * cc) + s }
for (k in c(2, 3, 5, 10, 30, 100, 300, 1000, 3000, 10000, 30000, 100000)) for (ncp in c(0, 0.5, 2, 3.5, 6, 12)) for (i2 in c(0, 0.3, 0.75, 0.99)) { if (!mine()) next
  t <- qnorm(0.975)
  a <- try1(CDF(t, k, ncp, i2)); b <- try1(CDF(-t, k, ncp, i2)); e1 <- try1(cdf2(t, k, ncp, i2)); e2 <- try1(cdf2(-t, k, ncp, i2))
  rec <- list(k = k, ncp = ncp, i2 = i2, t = t)
  if (inherits(a$v, "almerr") || inherits(b$v, "almerr")) rec$error <- paste(c(if (inherits(a$v, "almerr")) a$v, if (inherits(b$v, "almerr")) b$v), collapse = " | ") else { rec$upper <- a$v; rec$lower <- b$v }
  if (!inherits(e1$v, "almerr") && !inherits(e2$v, "almerr")) { rec$upper2 <- e1$v; rec$lower2 <- e2$v }
  out("ALMMPCDF", rec) }

# ---- seeded simulations: who is right ----
if (pp[1] == 1) {
  set.seed(20261216)
  for (cfg in list(c(10, 0.5), c(5, 0.75), c(20, 0.25), c(8, 0.9))) { k <- cfg[1]; i2 <- cfg[2]; v <- 0.1; tau2 <- i2 * v / (1 - i2); reps <- 400000
    y <- matrix(rnorm(k * reps, 0, sqrt(v + tau2)), reps, k); Q <- rowSums((y - rowMeans(y))^2) / v
    out("ALMMPSIM", list(test = "homogeneity", k = k, i2 = i2, reps = reps, simulated = mean(Q > qchisq(0.95, k - 1)))) }
  for (cfg in list(c(10, 0.5, 2.5), c(5, 0.75, 3), c(20, 0.25, 2), c(3, 0.5, 4))) { k <- cfg[1]; i2 <- cfg[2]; ncp <- cfg[3]; v <- 0.1; tau2 <- i2 * v / (1 - i2); reps <- 400000
    mu <- ncp * sqrt(v / k)
    y <- matrix(rnorm(k * reps, mu, sqrt(v + tau2)), reps, k); m <- rowMeans(y); Q <- rowSums((y - m)^2) / v
    t2 <- pmax(0, (Q - (k - 1)) / ((k - 1) / v)); z <- m / sqrt((v + t2) / k)                # DerSimonian-Laird with equal variances
    out("ALMMPSIM", list(test = "main", k = k, i2 = i2, ncp = ncp, reps = reps, simulated = mean(abs(z) > qnorm(0.975)))) }
}
cat("ALMMPDONE\n")
