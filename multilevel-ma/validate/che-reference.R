# Reference for the "Correlated and hierarchical effects" panel of the multilevel page (multilevel-ma/che-engine.js).
# For every data set, assumed correlation rho, model (CHE: ~ 1 | study/esid; CE: ~ 1 | study) and method (REML, ML):
# 1. shipped: V <- vcalc(vi, cluster, obs, rho); rma.mv(yi, V, random = ...) with default control;
#    clubSandwich coef_test / conf_int (vcov = "CR2", Satterthwaite) and metafor robust() (its default sandwich);
# 2. exact: the same log-likelihood written out with full matrices in base R, maximised over the variances >= 0
#    (nlminb with the analytic gradient from several starts, on data rescaled to unit typical variance, then Newton
#    steps on that gradient), and at that maximum: the model-based SE, CR2 and Satterthwaite df from the general
#    formulas of Pustejovsky & Tipton (2018) with full matrices, and clubSandwich run on rma.mv with the variances
#    fixed at the exact values.
# Prints one JSON object per line, tagged. Run: Rscript che-reference.R > out.txt; node che-reference-build.mjs out.txt
# CLUBSANDWICH_SRC = the package's R directory when it is not installed. ALMCHE_PART = "i/n" runs every n-th data set.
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

# ---- data sets: study, yi, vi ----
sets <- list()
add <- function(name, study, yi, vi) { ok <- is.finite(yi) & is.finite(vi) & vi > 0; sets[[name]] <<- list(study = as.character(study[ok]), yi = as.numeric(yi[ok]), vi = as.numeric(vi[ok])) }
d <- metadat::dat.assink2016; add("assink2016", d$study, d$yi, d$vi)
d <- metadat::dat.konstantopoulos2011; add("konstantopoulos2011", d$district, d$yi, d$vi)
d <- metadat::dat.tannersmith2016; add("tannersmith2016", d$studyid, d$yi, d$vi)
d <- metadat::dat.knapp2017; add("knapp2017", d$study, d$yi, d$vi)
d <- metadat::dat.kalaian1996; add("kalaian1996", d$study, d$yi, d$vi)
d <- metadat::dat.berkey1998; add("berkey1998", d$trial, d$yi, d$vi)
d <- metadat::dat.bakdash2021; add("bakdash2021", d$SampleID, d$es.z, d$vi.z)
a <- sets$assink2016
add("assink.thousandths", a$study, a$yi / 1000, a$vi / 1e6)
add("assink.tenthousandths", a$study, a$yi / 1e4, a$vi / 1e8)
add("assink.thousands", a$study, a$yi * 1000, a$vi * 1e6)
add("assink.first6", a$study[a$study %in% unique(a$study)[1:6]], a$yi[a$study %in% unique(a$study)[1:6]], a$vi[a$study %in% unique(a$study)[1:6]])
add("assink.two.studies", a$study[a$study %in% unique(a$study)[c(1, 3)]], a$yi[a$study %in% unique(a$study)[c(1, 3)]], a$vi[a$study %in% unique(a$study)[c(1, 3)]])
k <- sets$konstantopoulos2011
add("konstantopoulos.unsorted", rev(k$study)[c(seq(1, 56, 2), seq(2, 56, 2))], rev(k$yi)[c(seq(1, 56, 2), seq(2, 56, 2))], rev(k$vi)[c(seq(1, 56, 2), seq(2, 56, 2))])
sim <- function(name, seed, m, nmax, tau, omega, rho, vlo = 0.01, vhi = 0.08, mu = 0.3) {
  set.seed(seed); n <- sample(1:nmax, m, replace = TRUE); if (all(n == 1)) n[1] <- 2
  study <- rep(seq_len(m), n); vi <- runif(sum(n), vlo, vhi); u <- rnorm(m, 0, tau)[study]; w <- rnorm(sum(n), 0, omega)
  e <- unlist(lapply(seq_len(m), function(i) { s <- sqrt(vi[study == i]); S <- rho * tcrossprod(s); diag(S) <- s^2; as.numeric(t(chol(S)) %*% rnorm(n[i])) }))
  add(name, study, round(mu + u + w + e, 4), round(vi, 5))
}
sim("sim1", 101, 8, 4, 0.2, 0.1, 0.6); sim("sim2", 102, 12, 5, 0.3, 0, 0.5); sim("sim3", 103, 20, 3, 0, 0.2, 0.7)
sim("sim4", 104, 30, 6, 0.15, 0.15, 0.4); sim("sim5", 105, 5, 8, 0.3, 0.2, 0.8); sim("sim6", 106, 40, 2, 0.1, 0.05, 0.6)
sim("sim7", 107, 10, 12, 0, 0, 0.6); sim("sim8", 108, 15, 4, 0.5, 0.3, 0.2, 0.001, 0.2); sim("sim9", 109, 6, 3, 0.05, 0.3, 0.9)
sim("sim10", 110, 25, 5, 0.25, 0.1, 0.6, 0.02, 0.03); sim("sim11", 111, 3, 5, 0.2, 0.1, 0.6); sim("sim12", 112, 60, 3, 0.2, 0.1, 0.6)
set.seed(113); n1 <- 30; s1 <- c(rep("big", n1), paste0("s", 1:9)); v1 <- runif(n1 + 9, 0.01, 0.06)
add("one.large.study", s1, round(0.4 + c(rnorm(1, 0, 0.2) + rnorm(n1, 0, 0.15), rnorm(9, 0, 0.25)) + rnorm(n1 + 9, 0, sqrt(v1)), 4), round(v1, 5))
set.seed(114); s2 <- c("a", "a", "a", paste0("s", 1:12)); v2 <- runif(15, 0.01, 0.06)
add("one.repeated.study", s2, round(0.2 + rnorm(15, 0, 0.3), 4), round(v2, 5))

rhos <- c(0, 0.3, 0.6, 0.8, 0.95)
part <- Sys.getenv("ALMCHE_PART")
names.run <- names(sets)
if (nzchar(part)) { pp <- as.integer(strsplit(part, "/")[[1]]); names.run <- names.run[(seq_along(names.run) - 1) %% pp[2] == pp[1] - 1] }
if (!nzchar(part) || pp[1] == 1) out("ALMCHEINFO", list(R = R.version.string, metafor = as.character(packageVersion("metafor")), clubSandwich = if (nzchar(src)) "0.7.1 (CRAN source)" else as.character(packageVersion("clubSandwich")), numDeriv = as.character(packageVersion("numDeriv"))))
for (n in names.run) out("ALMCHEDATA", c(list(set = n), sets[[n]]))

# ---- the log-likelihood with full matrices ----
Vmat <- function(study, vi, rho) { s <- sqrt(vi); V <- rho * tcrossprod(s) * outer(study, study, "=="); diag(V) <- vi; V }
parts <- function(th, y, V, Z, reml) {
  k <- length(y); Sig <- V + th[1] * Z; diag(Sig) <- diag(Sig) + th[2]
  U <- chol(Sig); W <- chol2inv(U); one <- rep(1, k); a <- W %*% one; S <- sum(a); mu <- sum(a * y) / S
  P <- W - tcrossprod(a) / S; Py <- P %*% y
  ll <- -sum(log(diag(U))) - 0.5 * sum(y * Py) + if (reml) -0.5 * (k - 1) * log(2 * pi) + 0.5 * log(k) - 0.5 * log(S) else -0.5 * k * log(2 * pi)
  A <- if (reml) P else W
  g <- c(-0.5 * sum(A * Z) + 0.5 * sum(Py * (Z %*% Py)), -0.5 * sum(diag(A)) + 0.5 * sum(Py^2))
  list(ll = ll, g = g, mu = mu, S = S, Sig = Sig, W = W)
}
exact <- function(study, yi, vi, rho, che, reml) {
  cs <- 1 / sqrt(mean(vi)); y <- yi * cs; V <- Vmat(study, vi, rho) * cs^2; Z <- outer(study, study, "==") * 1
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
  fin <- parts(thO, yi, Vmat(study, vi, rho), Z, reml)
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
big <- c("bakdash2021")
for (n in names.run) {
  s <- sets[[n]]; study <- s$study; yi <- s$yi; vi <- s$vi
  esid <- ave(seq_along(study), study, FUN = seq_along); dat <- data.frame(study = study, esid = esid, yi = yi, vi = vi)
  multi <- any(duplicated(study))
  for (rho in rhos) for (che in c(TRUE, FALSE)) for (reml in c(TRUE, FALSE)) {
    if (n %in% big && !(reml && rho %in% c(0, 0.6))) next
    if (che && !multi) next
    w <- character(0)
    rec <- list(set = n, rho = rho, model = if (che) "CHE" else "CE", method = if (reml) "REML" else "ML")
    V <- vcalc(vi, cluster = study, obs = esid, data = dat, rho = rho)
    res <- withCallingHandlers(tryCatch(if (che) rma.mv(yi, V, random = ~ 1 | study/esid, data = dat, method = rec$method) else rma.mv(yi, V, random = ~ 1 | study, data = dat, method = rec$method),
      error = function(e) conditionMessage(e)), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
    if (is.character(res)) rec$shipped <- list(error = res) else {
      rb <- tryCatch(robust(res, cluster = study), error = function(e) NULL)
      rec$shipped <- list(mu = as.numeric(res$beta), se = res$se, tau2 = res$sigma2[1], omega2 = if (che) res$sigma2[2] else 0, ll = as.numeric(logLik(res)), ci = c(res$ci.lb, res$ci.ub), p = res$pval,
        cr2 = club(res, study), cr1 = if (is.null(rb)) list(error = "robust failed") else list(se = rb$se, df = rb$dfs, t = as.numeric(rb$zval), p = rb$pval, lower = rb$ci.lb, upper = rb$ci.ub))
    }
    if (length(w)) rec$warnings <- paste(unique(w), collapse = " | ")
    ex <- tryCatch(exact(study, yi, vi, rho, che, reml), error = function(e) conditionMessage(e))
    if (is.character(ex)) rec$exact <- list(error = ex) else {
      own <- cr2(study, yi, ex$fin)
      fixed <- tryCatch(if (che) rma.mv(yi, V, random = ~ 1 | study/esid, data = dat, method = rec$method, sigma2 = c(ex$tau2, ex$omega2)) else rma.mv(yi, V, random = ~ 1 | study, data = dat, method = rec$method, sigma2 = ex$tau2), error = function(e) conditionMessage(e))
      rec$exact <- list(mu = ex$mu, se = ex$se, tau2 = ex$tau2, omega2 = ex$omega2, ll = ex$ll, score = ex$gscaled, cr2se = own$se, cr2df = own$df,
        club = if (is.character(fixed)) list(error = fixed) else club(fixed, study), club90 = if (is.character(fixed)) list(error = fixed) else club(fixed, study, 0.9),
        llFixed = if (is.character(fixed)) NA_real_ else as.numeric(logLik(fixed)))
    }
    out("ALMCHEFIT", rec)
  }
}
cat("ALMCHEDONE\n")
