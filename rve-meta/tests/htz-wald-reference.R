# Independent base-R reference for the multi-coefficient robust Wald tests in
# shared/rve-wald.js (HTZ, naive F, chi-square) after a robumeta CORR fit.
#
# Run (cloud webR or any R >= 4.0 with metafor/metadat):
#   cd rve-meta/tests && Rscript htz-wald-reference.R
# Writes fixtures/htz-wald/<case>.csv (the data) and
# fixtures/htz-wald/reference.json (the expected results).
#
# Nothing here calls robumeta or clubSandwich (neither is available in the
# cloud webR). htz-wald-pc2-clubSandwich.R checks the same fixtures against
# robumeta::robu() + clubSandwich::Wald_test().
#
# Model (robumeta 2.1, modelweights = "CORR", small = TRUE):
#   w_ij = 1 / (k_j (vbar_j + tau2)), tau2 = HTJ CORR moment estimator.
#   CR2 (Tipton 2015): A_j = (I - w_j X_j M X_j')^(-1/2), M = (X'WX)^(-1),
#   V^R = M [sum_j X_j' W_j A_j e_j e_j' A_j W_j X_j] M.
# HTZ (Tipton & Pustejovsky 2015, J Educ Behav Stat 40(6):604-634; as in
# clubSandwich::Wald_test(test = "HTZ")): for H0: C beta = 0 (C is q x p),
#   Q     = (C b)' (C V^R C')^(-1) (C b)
#   G_j   = C M X_j' W_j A_j (I - H)_[j, ] (q x k),  H = X M X' W
#   Phi   = W^(-1)   (working model implied by the inverse-variance weights)
#   Omega = sum_j G_j Phi G_j'           (= E[C V^R C'] under the working model)
#   B_jh  = Omega^(-1/2) G_j Phi G_h' Omega^(-1/2)
#   Var(d_st) = sum_{j,h} B_jh[s,s] B_jh[t,t] + B_jh[s,t] B_jh[t,s],
#     d_st the (s,t) element of Omega^(-1/2) C V^R C' Omega^(-1/2)
#   eta   = q (q + 1) / sum_{s,t} Var(d_st)     (total-variance matching)
#   F     = (eta - q + 1) / (eta q) * Q  ~  F(q, eta - q + 1)
# Naive F: Q / q ~ F(q, m - 1) (clubSandwich "Naive-F"); Naive Fp: Q / q ~ F(q, m - p) ("Naive-Fp").
# Chi-square: Q ~ chi2(q).
suppressPackageStartupMessages(library(metafor))  # for metadat datasets

robu_corr <- function(cluster, yi, vi, X, rho = 0.8) {
  cl <- as.character(cluster)
  o <- order(factor(cl, levels = unique(cl[order(cluster)])))
  cl <- cl[o]; yi <- yi[o]; vi <- vi[o]; X <- X[o, , drop = FALSE]
  ids <- unique(cl); m <- length(ids); p <- ncol(X); k <- length(yi)
  kj <- as.numeric(ave(vi, cl, FUN = length)); vbar <- ave(vi, cl, FUN = mean)
  fitW <- function(w) {
    M <- solve(crossprod(X, w * X)); b <- M %*% crossprod(X, w * yi)
    list(M = M, b = drop(b), e = drop(yi - X %*% b))
  }
  w0 <- 1 / (kj * vbar); f0 <- fitW(w0)
  Qe <- sum(w0 * f0$e^2)
  S1 <- S2 <- S3 <- matrix(0, p, p)
  for (id in ids) {
    r <- which(cl == id); Xj <- X[r, , drop = FALSE]; wj <- w0[r[1]]; nj <- length(r)
    sx <- colSums(Xj)
    S1 <- S1 + wj^2 * tcrossprod(sx)
    S2 <- S2 + (wj / nj) * crossprod(Xj)
    S3 <- S3 + (wj / nj) * (tcrossprod(sx) - crossprod(Xj))
  }
  denom <- sum(w0) - sum(diag(f0$M %*% S1))
  tau2 <- max(0, (Qe - m + sum(diag(f0$M %*% S2))) / denom + rho * sum(diag(f0$M %*% S3)) / denom)
  w <- 1 / (kj * (vbar + tau2)); f <- fitW(w)
  M <- f$M; H <- X %*% M %*% t(w * X); ImH <- diag(k) - H
  A <- list(); meat <- matrix(0, p, p)
  for (id in ids) {
    r <- which(cl == id); Xj <- X[r, , drop = FALSE]; wj <- w[r[1]]
    ev <- eigen(diag(length(r)) - wj * Xj %*% M %*% t(Xj), symmetric = TRUE)
    d <- ifelse(ev$values < 1e-10, 0, 1 / sqrt(pmax(ev$values, 1e-300)))
    Aj <- ev$vectors %*% (d * t(ev$vectors)); A[[id]] <- Aj
    u <- wj * t(Xj) %*% Aj %*% f$e[r]
    meat <- meat + tcrossprod(u)
  }
  V <- M %*% meat %*% M
  list(cl = cl, ids = ids, m = m, p = p, k = k, X = X, w = w, M = M, ImH = ImH,
       A = A, b = f$b, V = V, tau2 = tau2)
}

# Per-coefficient Satterthwaite df: the q = 1 case of eta below.
wald_tests <- function(fit, C) {
  C <- matrix(C, ncol = fit$p); q <- nrow(C)
  Cb <- C %*% fit$b; CVC <- C %*% fit$V %*% t(C)
  Q <- drop(t(Cb) %*% solve(CVC, Cb))
  L <- lapply(fit$ids, function(id) {
    r <- which(fit$cl == id); wj <- fit$w[r[1]]
    G <- C %*% fit$M %*% t(wj * fit$X[r, , drop = FALSE]) %*% fit$A[[id]] %*% fit$ImH[r, , drop = FALSE]
    G %*% diag(1 / sqrt(fit$w))          # G_j Phi^(1/2)
  })
  Omega <- Reduce(`+`, lapply(L, tcrossprod))
  eo <- eigen(Omega, symmetric = TRUE)
  On <- eo$vectors %*% (1 / sqrt(eo$values) * t(eo$vectors))
  Tm <- lapply(L, function(l) On %*% l)
  tot <- 0
  for (j in seq_along(Tm)) for (h in seq_along(Tm)) {
    B <- Tm[[j]] %*% t(Tm[[h]])
    tot <- tot + sum(diag(B))^2 + sum(B * t(B))
  }
  eta <- q * (q + 1) / tot
  df2 <- eta - q + 1
  Fh <- df2 / (eta * q) * Q
  dfn <- fit$m - 1; dfp <- fit$m - fit$p
  list(q = q, Q = Q, eta = eta, F_HTZ = Fh, df2_HTZ = df2,
       p_HTZ = if (df2 > 0) pf(Fh, q, df2, lower.tail = FALSE) else NA,
       F_naive = Q / q, df2_naive = dfn, p_naive = pf(Q / q, q, dfn, lower.tail = FALSE),
       df2_naivep = dfp, p_naivep = pf(Q / q, q, dfp, lower.tail = FALSE),
       p_chisq = pchisq(Q, q, lower.tail = FALSE), Omega = Omega)
}

## ---- datasets ------------------------------------------------------------
cases <- list()
add_case <- function(name, cluster, yi, vi, preds, rho, tests, note) {
  X <- cbind(intercept = 1, as.matrix(preds))
  dat <- data.frame(cluster = cluster, yi = yi, vi = vi, preds, check.names = FALSE)
  # 17 significant digits so the CSV round-trips the exact doubles used here
  for (nm in names(dat)) if (is.numeric(dat[[nm]])) dat[[nm]] <- trimws(formatC(dat[[nm]], digits = 17, format = "g"))
  write.csv(dat, file.path("fixtures/htz-wald", paste0(name, ".csv")), row.names = FALSE, quote = FALSE)
  fit <- robu_corr(cluster, yi, vi, X, rho)
  res <- lapply(tests, function(C) c(list(C = matrix(C, ncol = ncol(X))), wald_tests(fit, C)))
  # one-coefficient checks: eta must equal the Satterthwaite df
  satt <- sapply(seq_len(ncol(X)), function(j) { C <- numeric(ncol(X)); C[j] <- 1; wald_tests(fit, C)$eta })
  cases[[name]] <<- list(name = name, note = note, rho = rho, names = colnames(X), fit = fit,
                         satt = satt, tests = res)
}
zero <- function(p, idx) { C <- matrix(0, length(idx), p); C[cbind(seq_along(idx), idx)] <- 1; C }

# 1. robumeta corrdat (the app's example; robumeta::corrdat, 39 studies, 172 effects)
#    (columns read by position: cluster, yi, vi, males, college, binge)
cd <- read.csv("fixtures/htz-wald/corrdat.csv")
names(cd) <- c("cluster", "yi", "vi", "males", "college", "binge")
add_case("corrdat", cd$cluster, cd$yi, cd$vi, cd[, c("males", "college", "binge")], 0.8,
  list(zero(4, 2:4), zero(4, 3:4), zero(4, 2)), "robumeta corrdat, CORR rho = 0.8")

# 2. metadat dat.assink2016 (17 studies, 100 effects); deltype dummies vs general
a <- dat.assink2016
pa <- data.frame(year = a$year, pubstatus = a$pubstatus,
                 overt = as.numeric(a$deltype == "overt"), covert = as.numeric(a$deltype == "covert"))
add_case("assink2016", a$study, a$yi, a$vi, pa, 0.8,
  list(zero(5, 4:5), zero(5, 2:5), zero(5, 2), rbind(c(0, 0, 0, 1, -1))),
  "metadat dat.assink2016, cluster = study; overt/covert dummies (ref general)")

# 3. metadat dat.konstantopoulos2011 (11 districts, 56 schools), rho = 0.5
kd <- dat.konstantopoulos2011
yc <- kd$year - 1980
add_case("konstantopoulos2011", kd$district, kd$yi, kd$vi, data.frame(year_c = yc, year_c2 = yc^2 / 10), 0.5,
  list(zero(3, 2:3), zero(3, 1:3), zero(3, 3)),
  "metadat dat.konstantopoulos2011, cluster = district, rho = 0.5; year centred at 1980, year^2/10")

# 4. robumeta-style simulation: 14 clusters, 1-6 effects each, cluster- and
#    effect-level moderators, correlated effects within cluster
set.seed(20151)
mS <- 14; ks <- sample(1:6, mS, replace = TRUE)
cl <- rep(seq_len(mS), ks); nS <- length(cl)
x1 <- rep(round(rnorm(mS), 3), ks)                 # cluster-level continuous
x2 <- round(runif(nS, -1, 1), 3)                   # effect-level continuous
x3 <- rep(rbinom(mS, 1, 0.5), ks)                  # cluster-level binary
vS <- round(rep(runif(mS, 0.02, 0.15), ks) * runif(nS, 0.8, 1.2), 5)
uS <- rep(rnorm(mS, 0, 0.2), ks)
yS <- round(0.2 + 0.15 * x1 + 0.1 * x2 + uS + rnorm(nS, 0, sqrt(vS)) * 0.8 + rnorm(nS, 0, 0.1), 5)
add_case("sim14", paste0("c", sprintf("%02d", cl)), yS, vS, data.frame(x1 = x1, x2 = x2, x3 = x3), 0.8,
  list(zero(4, 2:4), zero(4, c(2, 4)), zero(4, 1:2), rbind(c(0, 1, -1, 0), c(0, 0, 1, -1))),
  "robumeta-style simulated data (set.seed(20151)), 14 clusters")

# 5. the app's "small example" (5 studies): HTZ denominator df below 1
sm <- read.csv(text = "study1, 0.45, 0.04, 1, 6\nstudy1, 0.38, 0.05, 1, 6\nstudy1, 0.55, 0.06, 1, 6\nstudy2, 0.22, 0.03, 1, 12\nstudy2, 0.31, 0.04, 1, 12\nstudy3, 0.18, 0.02, 0, 18\nstudy3, 0.25, 0.03, 0, 18\nstudy3, 0.30, 0.04, 0, 18\nstudy4, 0.60, 0.05, 1, 4\nstudy4, 0.55, 0.06, 1, 4\nstudy5, 0.12, 0.02, 0, 24\nstudy5, 0.20, 0.03, 0, 24\nstudy5, 0.16, 0.025, 0, 24",
               header = FALSE, strip.white = TRUE, col.names = c("cluster", "yi", "vi", "intervention", "dose_weeks"))
add_case("small5", sm$cluster, sm$yi, sm$vi, sm[, c("intervention", "dose_weeks")], 0.8,
  list(zero(3, 2:3), zero(3, 1:3)), "rve-meta small example, 5 studies (HTZ df2 < 1)")

## ---- JSON (jsonlite is not available in webR) --------------------------
num <- function(x) ifelse(is.na(x), "null", formatC(x, digits = 17, format = "g"))
vec <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(M, 1, vec), collapse = ","), "]")
str <- function(s) paste0('"', s, '"')
out <- c()
for (cs in cases) {
  f <- cs$fit
  tj <- sapply(cs$tests, function(t) paste0("{",
    '"C":', mat(t$C), ',"q":', t$q, ',"Q":', num(t$Q), ',"eta":', num(t$eta),
    ',"F_HTZ":', num(t$F_HTZ), ',"df2_HTZ":', num(t$df2_HTZ), ',"p_HTZ":', num(t$p_HTZ),
    ',"F_naive":', num(t$F_naive), ',"df2_naive":', num(t$df2_naive), ',"p_naive":', num(t$p_naive),
    ',"df2_naivep":', num(t$df2_naivep), ',"p_naivep":', num(t$p_naivep),
    ',"p_chisq":', num(t$p_chisq), "}"))
  out <- c(out, paste0("{",
    '"name":', str(cs$name), ',"note":', str(cs$note), ',"csv":', str(paste0(cs$name, ".csv")),
    ',"rho":', num(cs$rho), ',"names":[', paste(str(cs$names), collapse = ","), "]",
    ',"m":', f$m, ',"k":', f$k, ',"tau2":', num(f$tau2),
    ',"beta":', vec(f$b), ',"se":', vec(sqrt(diag(f$V))), ',"df_satt":', vec(cs$satt),
    ',"tests":[', paste(tj, collapse = ","), "]}"))
}
writeLines(c("{", paste0('"generator":"rve-meta/tests/htz-wald-reference.R (independent base R, ', R.version.string, ')",'),
             '"cases":[', paste(out, collapse = ",\n"), "]}"), "fixtures/htz-wald/reference.json")
for (cs in cases) {
  cat("\n==", cs$name, " m =", cs$fit$m, " k =", cs$fit$k, " tau2 =", cs$fit$tau2, "\n")
  for (t in cs$tests) cat(sprintf("  q=%d Q=%.6f eta=%.6f F_HTZ=%.6f df=(%d, %.4f) p=%.6g | naive F=%.4f p=%.6g | chisq p=%.6g\n",
    t$q, t$Q, t$eta, t$F_HTZ, t$q, t$df2_HTZ, t$p_HTZ, t$F_naive, t$p_naive, t$p_chisq))
}
