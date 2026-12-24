# Reference for the corrected within-study covariance (register I001, I002), written out in base R.
# Nothing here calls dosresmeta's grl() or hamling(). dosresmeta is used only (a) for its datasets and
# (b) as a REML pooler with covariance = "user", where it is handed the matrices computed below.
# Run (webR or native R 4.5.1, dosresmeta 2.2.0); the ALMJSON line is unit/rbug-drm-covariance-ci-ir-reference.json.
suppressPackageStartupMessages(library(dosresmeta))
data(alcohol_cvd); data(alcohol_crc)
alcohol_crc$n <- alcohol_crc$peryears   # person-years; ids are labels, numbered here in order of appearance
alcohol_crc$id <- as.integer(factor(alcohol_crc$id, levels = unique(alcohol_crc$id)))

# Equations of each design (A cases, N total or person-time, reference row 0):
#   log RR:   cc  log(A/(N-A)) - log(A0/(N0-A0));   ir, ci  log(A/N) - log(A0/N0)
#   variance: cc  1/A + 1/(N-A) + 1/A0 + 1/(N0-A0);  ir  1/A + 1/A0;  ci  1/A - 1/N + 1/A0 - 1/N0
s_of <- function(A, N, type) switch(type, cc = 1/A + 1/(N - A), ir = 1/A, ci = 1/A - 1/N)
lrr  <- function(A, N, type) if (type == "cc") log(A/(N - A)) else log(A/N)

# Greenland-Longnecker: keep N and the total number of cases, find A with the reported log RRs (Newton).
gl_counts <- function(y, cases, n, ref, type) {
  nr <- setdiff(seq_along(y), ref); A <- cases
  for (it in 1:200) {
    A0 <- sum(cases) - sum(A[nr]); A[ref] <- A0
    e <- y[nr] - (lrr(A[nr], n[nr], type) - lrr(A0, n[ref], type))
    d <- function(a, nn) if (type == "cc") 1/a + 1/(nn - a) else 1/a     # d logit(a/nn)/da or d log(a/nn)/da
    H <- diag(d(A[nr], n[nr]), length(nr)) + d(A0, n[ref])
    step <- solve(H, e); A[nr] <- A[nr] + step
    if (max(abs(step)) < 1e-13 * max(A)) break
  }
  A[ref] <- sum(cases) - sum(A[nr]); cbind(A = A, N = n)
}
# Hamling: find (A0, N0) such that the counts implied by each reported log RR and variance keep the
# reference share p and the overall ratio z of the entered table.
ham_counts <- function(y, v, cases, n, ref, type) {
  nr <- setdiff(seq_along(y), ref)
  p0 <- if (type == "cc") (n[ref] - cases[ref]) / sum(n - cases) else n[ref] / sum(n)
  z0 <- if (type == "cc") sum(n - cases) / sum(cases) else sum(n) / sum(cases)
  ps <- function(par) {
    A0 <- par[1]; N0 <- par[2]; A <- N <- numeric(length(y)); A[ref] <- A0; N[ref] <- N0; ey <- exp(y[nr])
    if (type == "cc") { B0 <- N0 - A0; dd <- v[nr] - 1/A0 - 1/B0; A[nr] <- (1 + ey * A0/B0)/dd; N[nr] <- A[nr] + (1 + B0/(A0 * ey))/dd }
    if (type == "ir") { A[nr] <- 1/(v[nr] - 1/A0); N[nr] <- A[nr] * N0/(A0 * ey) }                       # v = 1/A + 1/A0
    if (type == "ci") { A[nr] <- (1 - ey * A0/N0)/(v[nr] - 1/A0 + 1/N0); N[nr] <- A[nr] * N0/(A0 * ey) }  # v = 1/A - 1/N + 1/A0 - 1/N0
    cbind(A = A, N = N)
  }
  g <- function(par) { P <- ps(par); A <- P[, 1]; N <- P[, 2]
    if (type == "cc") c((N[ref] - A[ref])/sum(N - A) - p0, sum(N - A)/sum(A) - z0) / c(p0, z0)
    else c(N[ref]/sum(N) - p0, sum(N)/sum(A) - z0) / c(p0, z0) }
  par <- c(cases[ref], n[ref])
  for (k in 1:6) par <- optim(par, function(p) sum(g(p)^2), control = list(reltol = 1e-15, maxit = 5000))$par
  for (it in 1:50) {                       # Newton polish on the two equations (numerical Jacobian)
    g0 <- g(par); J <- sapply(1:2, function(j) { h <- par[j] * 1e-7; q <- par; q[j] <- q[j] + h; (g(q) - g0)/h })
    step <- tryCatch(solve(J, g0), error = function(e) c(0, 0)); par <- par - step
    if (max(abs(step/par)) < 1e-14) break
  }
  stopifnot(max(abs(g(par))) < 1e-10)
  ps(par)
}
covar <- function(v, P, ref, type) {
  nr <- setdiff(seq_len(nrow(P)), ref); s0 <- s_of(P[ref, 1], P[ref, 2], type); si <- s0 + s_of(P[nr, 1], P[nr, 2], type)
  R <- s0 / sqrt(outer(si, si)); diag(R) <- 1; R * sqrt(outer(v[nr], v[nr]))
}
Slist_of <- function(d, covariance) lapply(split(d, d$id), function(x) {
  v <- ifelse(is.na(x$se), 0, x$se^2); ref <- which(v == 0); type <- as.character(x$type[1])
  P <- if (covariance == "gl") gl_counts(x$logrr, x$cases, x$n, ref, type) else ham_counts(x$logrr, v, x$cases, x$n, ref, type)
  covar(v, P, ref, type)
})
num <- function(x) paste0("[", paste(sprintf("%.17g", x), collapse = ","), "]")

# 1. Crude tables must come back exactly, and the covariance must be the closed form
A <- c(40, 60, 90); N <- c(100, 120, 150); crude <- list()
for (type in c("cc", "ir", "ci")) {
  y <- lrr(A, N, type) - lrr(A[1], N[1], type); v <- c(0, s_of(A[-1], N[-1], type) + s_of(A[1], N[1], type))
  for (cv in c("gl", "h")) { P <- if (cv == "gl") gl_counts(y, A, N, 1, type) else ham_counts(y, v, A, N, 1, type)
    cat(sprintf("crude %s %s: A = %s  off-diagonal covariance %.17g (closed form %.17g)\n", type, cv, paste(signif(P[, 1], 12), collapse = " "), covar(v, P, 1, type)[1, 2], s_of(A[1], N[1], type))) }
}

# 2. Pooled results with the corrected covariance
basis <- list(linear = function(x) cbind(x), quadratic = function(x) cbind(x, x^2))
out <- character()
for (dsn in c("alcohol_cvd", "alcohol_crc")) { d <- get(dsn)
  for (cv in c("gl", "h")) { SL <- Slist_of(d, cv); SL0 <- lapply(split(d, d$id), function(x) NULL)
    for (model in names(basis)) { bf <- basis[[model]]
      st <- lapply(split(d, d$id), function(x) { ref <- which(is.na(x$se)); list(X = sweep(bf(x$dose[-ref]), 2, bf(x$dose[ref]), "-"), y = x$logrr[-ref]) })
      # two-stage fixed effect, closed form
      bi <- Map(function(s, S) { W <- solve(S); V <- solve(t(s$X) %*% W %*% s$X); list(b = V %*% t(s$X) %*% W %*% s$y, V = V) }, st, SL)
      Wsum <- Reduce(`+`, lapply(bi, function(z) solve(z$V))); V2 <- solve(Wsum); b2 <- V2 %*% Reduce(`+`, lapply(bi, function(z) solve(z$V) %*% z$b))
      # one-stage fixed effect, closed form
      XtWX <- Reduce(`+`, Map(function(s, S) t(s$X) %*% solve(S) %*% s$X, st, SL)); V1 <- solve(XtWX)
      b1 <- V1 %*% Reduce(`+`, Map(function(s, S) t(s$X) %*% solve(S) %*% s$y, st, SL))
      # two-stage REML: dosresmeta as the pooler, given the matrices above
      f <- if (model == "linear") logrr ~ dose else logrr ~ dose + I(dose^2)
      fr <- dosresmeta(f, id = id, se = se, data = d, covariance = "user", Slist = SL, method = "reml")
      # and dosresmeta's own reconstruction, for the size of the difference
      fd <- dosresmeta(f, id = id, type = type, se = se, cases = cases, n = n, data = d, covariance = cv, method = "reml")
      out <- c(out, sprintf('{"dataset":"%s","covariance":"%s","model":"%s","fixed2":{"coef":%s,"vcov":%s},"fixed1":{"coef":%s,"vcov":%s},"reml2":{"coef":%s,"vcov":%s,"Psi":%s},"dosresmetaReml2":{"coef":%s,"vcov":%s}}',
        dsn, cv, model, num(b2), num(V2), num(b1), num(V1), num(coef(fr)), num(vcov(fr)), num(fr$Psi), num(coef(fd)), num(vcov(fd))))
      cat(sprintf("%s %s %s: REML slope/first coef corrected %.10g (SE %.6g) v dosresmeta %.10g (SE %.6g)\n", dsn, cv, model, coef(fr)[1], sqrt(vcov(fr)[1, 1]), coef(fd)[1], sqrt(vcov(fd)[1, 1])))
    }
    if (cv == "gl") out <- c(out, sprintf('{"dataset":"%s","S_gl_first_affected":%s}', dsn, num(SL[[length(SL)]])))
  }
}
rowsjson <- function(d) paste0("[", paste(sprintf('{"id":%d,"dose":%.17g,"cases":%.17g,"n":%.17g,"logrr":%.17g,"se":%s,"type":"%s"}', as.integer(d$id), d$dose, d$cases, d$n, d$logrr, ifelse(is.na(d$se), "null", sprintf("%.17g", d$se)), as.character(d$type)), collapse = ","), "]")
cat("ALMJSON:", sprintf('{"R":"%s","dosresmeta":"%s","mixmeta":"%s","data":{"alcohol_cvd":%s,"alcohol_crc":%s},"fits":[%s]}', R.version.string, packageVersion("dosresmeta"), packageVersion("mixmeta"), rowsjson(alcohol_cvd), rowsjson(alcohol_crc), paste(out, collapse = ",")), "\n", sep = "")
