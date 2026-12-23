# Reference for the "Covariance matrix of dependent estimates" panel of the multilevel page (multilevel-ma/vcalc.js).
# Part 0: for every case, V <- metafor::vcalc(...) (blocks by cluster, full precision), its warnings, the smallest eigenvalue of
#   every block; Matrix::nearPD(corr = TRUE) on its own; clubSandwich::impute_covariance_matrix().
# Parts 1 to 3: for the cases marked fit, rma.mv(yi, V, random = ~ 1 | study/esid or ~ 1 | study) as shipped, the same
#   likelihood maximised exactly in base R, and clubSandwich CR2 at those exact variances (as in che-reference.R).
# Run: ALMVC_PART=0 Rscript vcalc-reference.R > p0.txt (and 1, 2, 3); node vcalc-reference-build.mjs p0.txt p1.txt p2.txt p3.txt
# CLUBSANDWICH_SRC = the package's R directory when it is not installed.
suppressMessages({ library(metafor); library(numDeriv) })
options(digits = 17, warn = 1)
src <- Sys.getenv("CLUBSANDWICH_SRC")
if (nzchar(src)) {
  bread <- function(x, ...) UseMethod("bread")
  for (f in c("clubSandwich.R", "utilities.R", "matrix-functions.R", "get_arrays.R", "CR-adjustments.R", "S3-methods.R", "coef_test.R", "conf_int.R", "Wald_test.R", "linear_contrast.R", "rma-mv.R", "rma-uni.R"))
    eval(parse(text = gsub("sandwich::", "", readLines(file.path(src, f)), fixed = TRUE)), envir = globalenv())
} else suppressMessages(library(clubSandwich))
J <- function(x) {
  f <- function(v) {
    if (is.null(v)) return("null")
    if (is.list(v)) return(paste0("{", paste0('"', names(v), '":', vapply(v, f, ""), collapse = ","), "}"))
    if (is.character(v)) { s <- paste0('"', gsub('"', "'", gsub("[\r\n]+", " ", v)), '"'); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    if (is.logical(v)) { s <- ifelse(is.na(v), "null", ifelse(v, "true", "false")); return(if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
    s <- ifelse(is.finite(v), formatC(v, digits = 17, format = "g"), ifelse(is.na(v), "null", ifelse(v > 0, '"Inf"', '"-Inf"')))
    if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]")
  }
  f(x)
}
out <- function(tag, x) cat(paste0(tag, " ", J(x), "\n"))

parts <- function(th, y, V, Z, reml) {
  k <- length(y); Sig <- V + th[1] * Z; diag(Sig) <- diag(Sig) + th[2]
  U <- chol(Sig); W <- chol2inv(U); one <- rep(1, k); a <- W %*% one; S <- sum(a); mu <- sum(a * y) / S
  P <- W - tcrossprod(a) / S; Py <- P %*% y
  ll <- -sum(log(diag(U))) - 0.5 * sum(y * Py) + if (reml) -0.5 * (k - 1) * log(2 * pi) + 0.5 * log(k) - 0.5 * log(S) else -0.5 * k * log(2 * pi)
  A <- if (reml) P else W
  g <- c(-0.5 * sum(A * Z) + 0.5 * sum(Py * (Z %*% Py)), -0.5 * sum(diag(A)) + 0.5 * sum(Py^2))
  list(ll = ll, g = g, mu = mu, S = S, Sig = Sig, W = W)
}
exact <- function(study, yi, vi, V0, che, reml) {
  cs <- 1 / sqrt(mean(vi)); y <- yi * cs; V <- V0 * cs^2; Z <- outer(study, study, "==") * 1
  free <- c(TRUE, che)
  f <- function(x) { th <- c(0, 0); th[free] <- x; -parts(th, y, V, Z, reml)$ll }
  gr <- function(x) { th <- c(0, 0); th[free] <- x; -parts(th, y, V, Z, reml)$g[free] }
  vy <- var(y); st <- list(c(0, 0), c(1, 1), c(vy, 0), c(0, vy), c(vy / 2, vy / 2), c(0.1, vy))
  best <- NULL
  for (s in st) { r <- tryCatch(nlminb(s[free], f, gr, lower = 0, control = list(rel.tol = 1e-15, x.tol = 1e-15, abs.tol = 0, iter.max = 2000, eval.max = 4000)), error = function(e) NULL)
    if (!is.null(r) && (is.null(best) || r$objective < best$objective)) best <- r }
  x <- best$par; x[x < 1e-10] <- 0
  for (it in 1:30) {                                     # Newton on the parameters that are not at the boundary
    g <- gr(x); inner <- x > 0 | g < 0                   # at 0 with -dll/dx < 0 the likelihood still rises: free it
    if (!any(inner) || max(abs(g[inner])) < 1e-12) break
    Hn <- jacobian(function(z) { xx <- x; xx[inner] <- z; gr(xx)[inner] }, x[inner], method.args = list(r = 6))
    stp <- tryCatch(solve(Hn, g[inner]), error = function(e) NULL); if (is.null(stp)) break
    xn <- x; xn[inner] <- x[inner] - stp; if (any(xn < 0)) { xn[xn < 0] <- 0 }
    if (!is.finite(f(xn)) || f(xn) > f(x) + 1e-10) break
    x <- xn
  }
  th <- c(0, 0); th[free] <- x; g <- parts(th, y, V, Z, reml)$g
  thO <- th / cs^2
  fin <- parts(thO, yi, V0, Z, reml)
  list(tau2 = thO[1], omega2 = thO[2], ll = fin$ll, mu = fin$mu, se = sqrt(1 / fin$S), gscaled = g, fin = fin)
}
symsqrtinv <- function(B) { e <- eigen(B, symmetric = TRUE); keep <- e$values > 1e-10 * max(e$values); e$vectors[, keep, drop = FALSE] %*% (t(e$vectors[, keep, drop = FALSE]) / sqrt(e$values[keep])) }
cr2 <- function(study, yi, fin) {                         # general CR2 and Satterthwaite formulas, full matrices
  k <- length(yi); Sig <- fin$Sig; W <- fin$W; one <- rep(1, k); M <- 1 / fin$S
  IH <- diag(k) - tcrossprod(one) %*% W * M
  ids <- unique(study); G <- matrix(0, k, length(ids))
  for (j in seq_along(ids)) { ix <- which(study == ids[j]); D <- chol(Sig[ix, ix, drop = FALSE])
    B <- D %*% (IH[ix, , drop = FALSE] %*% Sig %*% t(IH[ix, , drop = FALSE])) %*% t(D)
    A <- t(D) %*% symsqrtinv(B) %*% D
    G[, j] <- t(IH[ix, , drop = FALSE]) %*% (A %*% (W[ix, ix, drop = FALSE] %*% rep(M, length(ix)))) }
  Pm <- t(G) %*% Sig %*% G
  list(se = sqrt(sum((t(G) %*% yi)^2)), df = sum(diag(Pm))^2 / sum(Pm^2))
}
club <- function(res, study, level = 0.95) {
  ct <- tryCatch(as.data.frame(coef_test(res, vcov = "CR2", cluster = study)), error = function(e) conditionMessage(e))
  if (is.character(ct)) return(list(error = ct))
  ci <- as.data.frame(conf_int(res, vcov = "CR2", cluster = study, level = level))
  list(se = ct$SE, df = ct$df_Satt, t = ct$tstat, p = ct$p_Satt, lower = ci$CI_L, upper = ci$CI_U)
}

# ---- cases: data frame + vcalc arguments ----
cases <- list()
addc <- function(id, dat, args, fit = FALSE) cases[[length(cases) + 1]] <<- list(id = id, dat = dat, args = args, fit = fit)
d <- metadat::dat.assink2016; d$study <- as.character(d$study)
A <- data.frame(study = d$study, yi = d$yi, vi = d$vi, obs = d$esid, type = as.character(d$deltype), stringsAsFactors = FALSE)
addc("assink2016: obs, rho 0.6", A[c("study", "yi", "vi", "obs")], list(rho = 0.6), TRUE)
addc("assink2016: type + obs, rho 0.7 / 0.5", A, list(rho = c(0.7, 0.5)), TRUE)
addc("assink2016: type only, rho 0.5", A[c("study", "yi", "vi", "type")], list(rho = 0.5))
addc("assink2016: type + obs, rho 1 / 1 (singular)", A, list(rho = c(1, 1)))
addc("assink2016: type + obs, rho -0.5 / -0.5 (not valid)", A, list(rho = c(-0.5, -0.5)))
addc("assink2016: type + obs, rho -0.5 / -0.5, nearpd", A, list(rho = c(-0.5, -0.5), nearpd = TRUE), TRUE)
d <- metadat::dat.ishak2007
d <- reshape(d, direction = "long", idvar = "study", v.names = c("yi", "vi"), varying = list(c(2, 4, 6, 8), c(3, 5, 7, 9)))
d <- d[order(d$study, d$time), ]; d <- d[!is.na(d$yi), ]
I <- data.frame(study = as.character(d$study), yi = d$yi, vi = d$vi, time1 = d$time, stringsAsFactors = FALSE)
addc("ishak2007: time, phi 0.97", I, list(phi = 0.97), TRUE)
addc("ishak2007: time, phi 0.5", I, list(phi = 0.5), TRUE)
addc("ishak2007: time, phi -0.6", I, list(phi = -0.6))
addc("ishak2007: time, phi 1 (singular)", I, list(phi = 1))
addc("ishak2007: time, phi 0", I, list(phi = 0))
I2 <- I; I2$time1 <- c(3, 6, 12, 24)[I$time1] / 12
addc("ishak2007: time in years, phi 0.9", I2, list(phi = 0.9), TRUE)
d <- metadat::dat.kalaian1996
K <- data.frame(study = as.character(d$study), yi = d$yi, vi = d$vi, type = as.character(d$outcome), stringsAsFactors = FALSE)
addc("kalaian1996: type, rho 0.66", K, list(rho = 0.66), TRUE)
d <- metadat::dat.berkey1998
B <- data.frame(study = as.character(d$trial), yi = d$yi, vi = d$vi, type = as.character(d$outcome), stringsAsFactors = FALSE)
addc("berkey1998: type, rho 0.4", B, list(rho = 0.4), TRUE)
addc("berkey1998: type, rho -0.9", B, list(rho = -0.9), TRUE)
d <- metadat::dat.knapp2017
d$task.diff <- unlist(lapply(split(d, d$study), function(x) { task.int <- as.integer(factor(x$task)); diff.int <- as.integer(factor(x$difficulty)); diff.int[is.na(diff.int)] <- 1; paste0(task.int, ".", diff.int) }))
Rk <- matrix(0.4, nrow = 8, ncol = 8); Rk[5:8, 1:4] <- Rk[1:4, 5:8] <- 0.28; diag(Rk[1:4, 5:8]) <- 0.7; diag(Rk[5:8, 1:4]) <- 0.7; diag(Rk) <- 1
rownames(Rk) <- colnames(Rk) <- paste0(rep(1:2, each = 4), ".", 1:4)
Kn <- data.frame(study = as.character(d$study), yi = d$yi, vi = d$vi, obs = d$task.diff, grp1 = as.character(d$group1), grp2 = as.character(d$group2), w1 = d$n_sz, w2 = d$n_hc, stringsAsFactors = FALSE)
addc("knapp2017: shared groups, sizes, obs with a correlation table", Kn, list(rho = Rk), TRUE)
addc("knapp2017: shared groups and sizes only", Kn[c("study", "yi", "vi", "grp1", "grp2", "w1", "w2")], list(), TRUE)
addc("knapp2017: shared groups without sizes", Kn[c("study", "yi", "vi", "grp1", "grp2")], list())
addc("knapp2017: grp1 only", Kn[c("study", "yi", "vi", "grp1")], list())
addc("knapp2017: obs with scalar rho 0.4, groups, sizes", Kn, list(rho = 0.4))
# three-arm trials against a shared control, and a trial with every pairwise contrast (singular: C-A = (B-A) + (C-B))
set.seed(301)
M <- data.frame(study = c("T1", "T1", "T2", "T2", "T2", "T3", "T4", "T4", "T4", "T5"),
  grp1 = c("B", "C", "B", "C", "D", "B", "B", "C", "C", "B"), grp2 = c("A", "A", "A", "A", "A", "A", "A", "A", "B", "A"),
  w1 = c(40, 42, 25, 30, 28, 60, 50, 55, 55, 35), w2 = c(38, 38, 27, 27, 27, 61, 52, 52, 50, 33), stringsAsFactors = FALSE)
M$vi <- round(1 / M$w1 + 1 / M$w2, 5); M$yi <- round(rnorm(nrow(M), 0.3, 0.25), 3)
M <- M[c("study", "yi", "vi", "grp1", "grp2", "w1", "w2")]
addc("multi-arm: shared control, all pairwise in T4 (singular)", M, list())
addc("multi-arm: all pairwise in T4, rows of T4 reordered", M[c(1:6, 9, 7, 8, 10), ], list())
addc("multi-arm: all pairwise in T4, T4 reordered again", M[c(1:6, 8, 9, 7, 10), ], list())
addc("multi-arm: all pairwise in T4, nearpd", M, list(nearpd = TRUE))
addc("multi-arm: shared control only", M[-9, ], list(), TRUE)
# repeated measures of two arms: time1 / time2 with groups (change from baseline style contrasts)
set.seed(302)
Tm <- data.frame(study = rep(paste0("S", 1:6), c(3, 3, 2, 4, 1, 3)), stringsAsFactors = FALSE)
Tm$time1 <- unlist(lapply(c(3, 3, 2, 4, 1, 3), seq_len)); Tm$grp1 <- "trt"; Tm$grp2 <- "ctl"; Tm$time2 <- Tm$time1
Tm$w1 <- rep(c(30, 45, 22, 60, 38, 51), c(3, 3, 2, 4, 1, 3)); Tm$w2 <- rep(c(31, 44, 25, 58, 40, 49), c(3, 3, 2, 4, 1, 3))
Tm$vi <- round((1 / Tm$w1 + 1 / Tm$w2) * runif(nrow(Tm), 0.9, 1.1), 5); Tm$yi <- round(rnorm(nrow(Tm), -0.2, 0.2), 3)
Tm <- Tm[c("study", "yi", "vi", "grp1", "grp2", "time1", "time2", "w1", "w2")]
addc("two arms over time: time1 = time2, phi 0.8", Tm, list(phi = 0.8), TRUE)
Tc <- Tm; Tc$grp2 <- "trt"; Tc$time2 <- 0; Tc$w2 <- Tc$w1
addc("change from baseline in one group: time2 = 0, phi 0.8", Tc, list(phi = 0.8), TRUE)
addc("change from baseline in one group: phi 0.3", Tc, list(phi = 0.3))
Ts <- Tm; Ts$subgroup <- ifelse(Ts$time1 <= 2, "early", "late")
addc("two arms over time with subgroup (early / late)", Ts, list(phi = 0.8), TRUE)
Tx <- Tm; Tx$type <- ifelse(Tx$time1 %% 2 == 1, "pain", "function"); Tx$obs <- Tx$time1
addc("everything: type, obs, groups, times, sizes", Tx, list(rho = c(0.6, 0.3), phi = 0.7), TRUE)
# three outcomes with an inconsistent correlation table (not a valid correlation matrix)
set.seed(303)
P <- data.frame(study = rep(paste0("P", 1:5), each = 3), type = rep(c("a", "b", "c"), 5), stringsAsFactors = FALSE)
P$vi <- round(runif(15, 0.01, 0.06), 5); P$yi <- round(rnorm(15, 0.2, 0.3), 3); P <- P[c("study", "yi", "vi", "type")]
Rbad <- matrix(c(1, 0.9, 0.9, 0.9, 1, -0.9, 0.9, -0.9, 1), 3, dimnames = list(c("a", "b", "c"), c("a", "b", "c")))
Rok <- matrix(c(1, 0.6, 0.3, 0.6, 1, 0.5, 0.3, 0.5, 1), 3, dimnames = list(c("a", "b", "c"), c("a", "b", "c")))
addc("three outcomes: valid correlation table", P, list(rho = Rok), TRUE)
addc("three outcomes: inconsistent correlation table", P, list(rho = Rbad))
addc("three outcomes: inconsistent table, nearpd", P, list(rho = Rbad, nearpd = TRUE), TRUE)
Rb2 <- matrix(c(1, 0.8, -0.2, 0.8, 1, 0.7, -0.2, 0.7, 1), 3, dimnames = list(c("a", "b", "c"), c("a", "b", "c")))
addc("three outcomes: mildly inconsistent table", P, list(rho = Rb2))
addc("three outcomes: mildly inconsistent table, nearpd", P, list(rho = Rb2, nearpd = TRUE), TRUE)
# what R does without a message: a group compared with itself
Sf <- M[1:6, ]; Sf$grp2[2] <- "C"
addc("a contrast of a group with itself (row 2)", Sf, list())
Tn <- Tm; Tn$time1 <- Tn$time1 * 0.5; Tn$time2 <- Tn$time1
addc("negative phi with half time steps", Tn, list(phi = -0.5))

part <- as.integer(Sys.getenv("ALMVC_PART", "0"))       # 0 = matrices for every case; 1..3 = fits (every third case with fit = TRUE)
out("ALMVCINFO", list(part = part, R = R.version.string, metafor = as.character(packageVersion("metafor")), Matrix = as.character(packageVersion("Matrix")),
  clubSandwich = if (nzchar(src)) "0.7.1 (CRAN source)" else as.character(packageVersion("clubSandwich"))))
call.vcalc <- function(cs) { dat <- cs$dat; a <- list(quote(vi), cluster = quote(study), data = dat)
  for (f in c("subgroup", "type", "obs", "grp1", "grp2", "time1", "time2", "w1", "w2")) if (!is.null(dat[[f]])) a[[f]] <- as.name(f)
  do.call(vcalc, c(a, cs$args)) }
blocks <- function(M, cl) lapply(unique(cl), function(u) { ix <- which(cl == u); as.numeric(M[ix, ix, drop = FALSE]) })
rhoJ <- function(r) if (is.matrix(r)) list(names = rownames(r), matrix = as.numeric(r)) else r
if (part == 0) for (cs in cases) {
  dat <- cs$dat; w <- character(0)
  rec <- list(id = cs$id, fit = cs$fit, cols = names(dat))
  for (f in names(dat)) rec[[paste0("d.", f)]] <- dat[[f]]
  if (!is.null(cs$args$rho)) rec$rho <- rhoJ(cs$args$rho); if (!is.null(cs$args$phi)) rec$phi <- cs$args$phi; rec$nearpd <- isTRUE(cs$args$nearpd)
  V <- withCallingHandlers(tryCatch(call.vcalc(cs), error = function(e) conditionMessage(e)), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
  if (is.character(V)) rec$error <- V else {
    V <- unclass(V); cl <- if (is.null(dat$subgroup)) dat$study else paste0(dat$study, ".", dat$subgroup)
    rec$clusters <- unique(cl); rec$V <- blocks(V, cl); names(rec$V) <- NULL
    rec$offblock <- max(abs(V[outer(cl, cl, "!=")]), 0)
    rec$nan <- sum(is.na(V))
    rec$eigmin <- vapply(unique(cl), function(u) { ix <- which(cl == u); Rc <- cov2cor(V[ix, ix, drop = FALSE]); if (anyNA(Rc)) NA_real_ else min(eigen(Rc, symmetric = TRUE, only.values = TRUE)$values) }, 0)
    rec$Vlist <- NULL }
  rec$warnings <- if (length(w)) w else character(0)
  # R's list printer cannot nest unnamed lists: print the blocks as separate lines
  Vb <- rec$V; rec$V <- NULL; rec$nblocks <- length(Vb)
  out("ALMVCCASE", rec)
  for (i in seq_along(Vb)) out("ALMVCBLOCK", list(id = cs$id, i = i, v = Vb[[i]]))
}
if (part == 0) {
  # Matrix::nearPD(corr = TRUE) on its own
  mats <- list(Rbad, Rb2, matrix(c(1, -0.5, -0.5, -0.5, -0.5, 1, -0.5, -0.5, -0.5, -0.5, 1, -0.5, -0.5, -0.5, -0.5, 1), 4), matrix(c(1, 1, 0.2, 1, 1, 0.6, 0.2, 0.6, 1), 3),
    { set.seed(304); x <- matrix(runif(36, -1, 1), 6); x <- (x + t(x)) / 2; diag(x) <- 1; x }, { set.seed(305); x <- matrix(runif(64, -0.9, 0.9), 8); x <- (x + t(x)) / 2; diag(x) <- 1; x },
    { set.seed(306); x <- matrix(runif(100, 0.2, 1), 10); x <- (x + t(x)) / 2; diag(x) <- 1; x })
  for (i in seq_along(mats)) { np <- nearPD(mats[[i]], corr = TRUE); m <- as.matrix(np$mat); dimnames(m) <- NULL
    out("ALMVCNEARPD", list(i = i, n = nrow(m), x = as.numeric(unname(mats[[i]])), mat = as.numeric(m), iterations = np$iterations, converged = np$converged, normF = np$normF, eig = eigen(unname(mats[[i]]), symmetric = TRUE, only.values = TRUE)$values)) }
  # clubSandwich::impute_covariance_matrix
  imp <- function(id, dat, args) { a <- c(list(vi = dat$vi, cluster = dat$study, return_list = FALSE), args)
    if (!is.null(args$ar1)) a$ti <- dat$time1; if (isTRUE(args$sub)) { a$subgroup <- dat$subgroup }; a$sub <- NULL
    V <- tryCatch(suppressWarnings(do.call(impute_covariance_matrix, a)), error = function(e) conditionMessage(e))
    rec <- list(id = id, args = args[setdiff(names(args), "sub")], sub = isTRUE(args$sub), cols = names(dat)); for (f in names(dat)) rec[[paste0("d.", f)]] <- dat[[f]]
    if (is.character(V)) rec$error <- V else { Vb <- blocks(as.matrix(V), dat$study); rec$nblocks <- length(Vb); rec$clusters <- unique(dat$study) }
    out("ALMVCIMPUTE", rec); if (!is.character(V)) for (i in seq_along(Vb)) out("ALMVCIBLOCK", list(id = id, i = i, v = Vb[[i]])) }
  imp("assink: r 0.6", A[c("study", "yi", "vi")], list(r = 0.6)); imp("assink: r 0.6, smooth", A[c("study", "yi", "vi")], list(r = 0.6, smooth_vi = TRUE))
  imp("ishak: ar1 0.97", I, list(ar1 = 0.97)); imp("ishak: r 0.3 + ar1 0.8", I, list(r = 0.3, ar1 = 0.8)); imp("ishak years: r 0.5 + ar1 0.9, smooth", I2, list(r = 0.5, ar1 = 0.9, smooth_vi = TRUE))
  imp("time + subgroup: r 0.4 + ar1 0.7", Ts, list(r = 0.4, ar1 = 0.7, sub = TRUE)); imp("subgroup: r 0.7", Ts, list(r = 0.7, sub = TRUE)); imp("assink: r 0", A[c("study", "yi", "vi")], list(r = 0))
  imp("unsorted studies: r 0.5", A[c(seq(1, 100, 2), seq(2, 100, 2)), c("study", "yi", "vi")], list(r = 0.5))
}
if (part > 0) { fi <- 0
  for (cs in cases) { if (!cs$fit) next; fi <- fi + 1; if ((fi - 1) %% 3 + 1 != part) next
    dat <- cs$dat; dat$esid <- seq_len(nrow(dat)); study <- dat$study; yi <- dat$yi; vi <- dat$vi
    V <- suppressWarnings(call.vcalc(cs)); V <- unclass(V); V0 <- matrix(as.numeric(V), nrow(V))
    multi <- any(duplicated(study))
    for (che in c(TRUE, FALSE)) for (reml in c(TRUE, FALSE)) {
      if (che && !multi) next
      w <- character(0); rec <- list(id = cs$id, model = if (che) "CHE" else "CE", method = if (reml) "REML" else "ML")
      res <- withCallingHandlers(tryCatch(if (che) rma.mv(yi, V, random = ~ 1 | study/esid, data = dat, method = rec$method) else rma.mv(yi, V, random = ~ 1 | study, data = dat, method = rec$method),
        error = function(e) conditionMessage(e)), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
      if (is.character(res)) rec$shipped <- list(error = res) else {
        rec$shipped <- list(mu = as.numeric(res$beta), se = res$se, tau2 = res$sigma2[1], omega2 = if (che) res$sigma2[2] else 0, ll = as.numeric(logLik(res)), ci = c(res$ci.lb, res$ci.ub), p = res$pval, cr2 = club(res, study)) }
      if (length(w)) rec$warnings <- paste(unique(w), collapse = " | ")
      ex <- tryCatch(exact(study, yi, vi, V0, che, reml), error = function(e) conditionMessage(e))
      if (is.character(ex)) rec$exact <- list(error = ex) else {
        own <- cr2(study, yi, ex$fin)
        fixed <- tryCatch(if (che) rma.mv(yi, V, random = ~ 1 | study/esid, data = dat, method = rec$method, sigma2 = c(ex$tau2, ex$omega2)) else rma.mv(yi, V, random = ~ 1 | study, data = dat, method = rec$method, sigma2 = ex$tau2), error = function(e) conditionMessage(e))
        rec$exact <- list(mu = ex$mu, se = ex$se, tau2 = ex$tau2, omega2 = ex$omega2, ll = ex$ll, score = ex$gscaled, cr2se = own$se, cr2df = own$df,
          club = if (is.character(fixed)) list(error = fixed) else club(fixed, study), club90 = if (is.character(fixed)) list(error = fixed) else club(fixed, study, 0.9)) }
      out("ALMVCFIT", rec) } } }
cat("ALMVCDONE\n")
