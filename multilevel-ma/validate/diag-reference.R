# Reference for the "Influence of single studies" panel of the multilevel page (che-engine.js, diagnostics()).
# For every data set and setting, each study is left out in turn:
# 1. shipped: metafor cooks.distance, dfbetas, rstudent, rstandard (all with cluster = study) and hatvalues on
#    rma.mv(yi, V, random = ~ 1 | study/esid) with V from vcalc (default control; the variances are re-estimated);
# 2. exact: the same quantities from their definitions with full matrices in base R, every fit (all data and each
#    leave-one-study-out fit) maximised with the analytic gradient as in che-reference.R.
# Prints one JSON object per line. Run: Rscript diag-reference.R > out.txt; node diag-reference-build.mjs out.txt
# ALMDIAG_PART = "i/n" runs every n-th data set.
suppressMessages({ library(metafor); library(numDeriv) })
options(digits = 17, warn = 1)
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


configs <- list(list(rho = 0, che = TRUE, reml = TRUE), list(rho = 0.6, che = TRUE, reml = TRUE), list(rho = 0.6, che = FALSE, reml = TRUE),
                list(rho = 0.6, che = TRUE, reml = FALSE), list(rho = 0, che = FALSE, reml = FALSE))
part <- Sys.getenv("ALMDIAG_PART")
names.run <- names(sets)
if (nzchar(part)) { pp <- as.integer(strsplit(part, "/")[[1]]); names.run <- names.run[(seq_along(names.run) - 1) %% pp[2] == pp[1] - 1] }
if (!nzchar(part) || pp[1] == 1) out("ALMDIAGINFO", list(R = R.version.string, metafor = as.character(packageVersion("metafor")), numDeriv = as.character(packageVersion("numDeriv"))))
for (n in names.run) out("ALMDIAGDATA", c(list(set = n), sets[[n]]))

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

quadform <- function(M, r) { U <- tryCatch(chol(M), error = function(e) NULL); if (is.null(U)) NA_real_ else sum(backsolve(U, r, transpose = TRUE)^2) }
for (n in names.run) {
  s <- sets[[n]]; study <- s$study; yi <- s$yi; vi <- s$vi; ids <- unique(study); k <- length(yi)
  esid <- ave(seq_along(study), study, FUN = seq_along); dat <- data.frame(study = study, esid = esid, yi = yi, vi = vi)
  if (!any(duplicated(study))) next
  for (cf in configs) {
    rho <- cf$rho; che <- cf$che; reml <- cf$reml; method <- if (reml) "REML" else "ML"
    rec <- list(set = n, rho = rho, model = if (che) "CHE" else "CE", method = method, ids = ids)
    # ---- exact ----
    Vf <- Vmat(study, vi, rho); Z <- outer(study, study, "==") * 1
    ex <- tryCatch(exact(study, yi, vi, rho, che, reml), error = function(e) conditionMessage(e))
    if (is.character(ex)) { rec$exact <- list(error = ex); out("ALMDIAGFIT", rec); next }
    Sig <- ex$fin$Sig; vb <- 1 / ex$fin$S; W <- ex$fin$W
    E <- list(mu = ex$mu, tau2 = ex$tau2, omega2 = ex$omega2, vb = vb, hat = as.numeric(tapply(vb * rowSums(W), factor(study, levels = ids), sum)))
    ve <- Sig - vb; e <- yi - ex$mu
    E$intX2 <- sapply(ids, function(id) { ix <- study == id; quadform(ve[ix, ix, drop = FALSE], e[ix]) })
    E$intZ <- e / sqrt(diag(ve))
    cols <- c("muDel", "seDel", "tau2Del", "omega2Del", "cook", "dfbetas", "X2")
    Dm <- matrix(NA_real_, length(ids), length(cols), dimnames = list(NULL, cols)); zdel <- rep(NA_real_, k); errs <- rep("", length(ids))
    for (j in seq_along(ids)) {
      ix <- study == ids[j]
      ok <- sum(!ix) >= 3 && length(unique(study[!ix])) >= 2 && (!che || any(duplicated(study[!ix])))
      if (!ok) { errs[j] <- "not estimable"; next }
      d <- tryCatch(exact(study[!ix], yi[!ix], vi[!ix], rho, che, reml), error = function(e) conditionMessage(e))
      if (is.character(d)) { errs[j] <- d; next }
      SigA <- Vf + d$tau2 * Z; diag(SigA) <- diag(SigA) + d$omega2
      vbAll <- 1 / sum(solve(SigA)); vbDel <- d$se^2
      r <- yi[ix] - d$mu; Vr <- SigA[ix, ix, drop = FALSE] + vbDel
      Dm[j, ] <- c(d$mu, d$se, d$tau2, d$omega2, (ex$mu - d$mu)^2 / vb, (ex$mu - d$mu) / sqrt(vbAll), quadform(Vr, r)); zdel[ix] <- r / sqrt(diag(Vr))
    }
    for (cn in cols) E[[cn]] <- Dm[, cn]
    E$zDel <- zdel; E$errors <- errs
    rec$exact <- E
    # ---- shipped ----
    w <- character(0)
    V <- vcalc(vi, cluster = study, obs = esid, data = dat, rho = rho)
    res <- tryCatch(suppressWarnings(if (che) rma.mv(yi, V, random = ~ 1 | study/esid, data = dat, method = method) else rma.mv(yi, V, random = ~ 1 | study, data = dat, method = method)), error = function(e) conditionMessage(e))
    if (is.character(res)) rec$shipped <- list(error = res) else {
      get <- function(expr) withCallingHandlers(tryCatch(expr, error = function(e) paste("ERROR", conditionMessage(e))), warning = function(m) { w <<- c(w, conditionMessage(m)); invokeRestart("muffleWarning") })
      byid <- function(v) if (is.character(v)) rep(NA_real_, length(ids)) else as.numeric(v[match(ids, names(v))])
      cd <- get(cooks.distance(res, cluster = study)); db <- get(dfbetas(res, cluster = study))
      rs <- get(rstudent(res, cluster = study)); ri <- get(rstandard(res, cluster = study))
      hv <- get(hatvalues(res))
      errtxt <- c(if (is.character(cd)) cd, if (is.character(db)) db, if (is.character(rs)) rs, if (is.character(ri)) ri)
      rec$shipped <- list(mu = as.numeric(res$beta), tau2 = res$sigma2[1], omega2 = if (che) res$sigma2[2] else 0,
        cook = byid(cd), dfbetas = if (is.character(db)) rep(NA_real_, length(ids)) else as.numeric(db[match(ids, rownames(db)), 1]),
        X2 = if (is.character(rs)) rep(NA_real_, length(ids)) else as.numeric(rs$cluster$X2[match(ids, rs$cluster$slab)]),
        zDel = if (is.character(rs)) rep(NA_real_, k) else as.numeric(rs$obs$z),
        intX2 = if (is.character(ri)) rep(NA_real_, length(ids)) else as.numeric(ri$cluster$X2[match(ids, ri$cluster$slab)]),
        intZ = if (is.character(ri)) rep(NA_real_, k) else as.numeric(ri$obs$z),
        hat = if (is.character(hv)) rep(NA_real_, length(ids)) else as.numeric(tapply(hv, factor(study, levels = ids), sum)))
      if (length(errtxt)) rec$shipped$errors <- paste(errtxt, collapse = " | ")
    }
    if (length(w)) rec$warnings <- paste(unique(w), collapse = " | ")
    out("ALMDIAGFIT", rec)
  }
}
cat("ALMDIAGDONE\n")
