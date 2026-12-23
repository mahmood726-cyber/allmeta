# nmi-r-validation.R -- R reference for shared/nmi.js (network meta-interpolation, Harari et al. 2023,
# Res Synth Methods 14:211-233).
#
# Part A ("reference"): runs the AUTHORS' OWN code. There is no CRAN package; the published implementation is
#   NMI_Functions.R in github.com/oharari/Network-Meta-Interpolation ("Code and Data"). That file carries no
#   licence, so it is NOT copied here: point NMI_FUNCTIONS_R at a local copy and this script evaluates the authors'
#   BLUP_impute, GLMLOGIT, sigma_hat_vec_to_mat and NMI_interpolation unchanged, on seeded synthetic data
#   (2, 3 and 4 binary effect modifiers; AgD studies + one IPD study). The NMA step of the reference is a BUGS
#   model (not deterministic); the page's NMA step is checked against netmeta (common and DL random effects) run
#   on the reference's interpolated contrasts (base-R weighted least squares on every case, netmeta on a subset; see nma_json).
# Part B ("independent"): the page's default covariance ("independent", disjoint subgroups, one modifier):
#   OLS line through the subgroup effects with the sandwich variance (Z'Z)^-1 Z' diag(se^2) Z (Z'Z)^-1, written
#   out in base R (independent implementation), and for two subgroups also metafor::rma(yi, vi, mods = ~x,
#   method = "FE") predicted at x*; then netmeta on the interpolated contrasts.
#
# Output: one JSON object on stdout (hand-written; webR has no jsonlite).
#   NMI_FUNCTIONS_R=/path/NMI_Functions.R Rscript nmi-r-validation.R > nmi-r-validation.json
suppressMessages({ library(metafor); library(netmeta) })
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(M, 1, arr), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")

# NMA of the interpolated contrasts (every study has two arms): the consistency model by weighted least squares on
# the treatment design matrix X, written out in base R: beta = (X'WX)^-1 X'Wy, Q = y'Py with
# P = W - WX(X'WX)^-1X'W, generalised DerSimonian-Laird tau2 = max(0, (Q - df) / tr(P)) -- the estimator netmeta
# uses. netmeta itself is slow under webR (about 10 s a fit), so it is run on a subset of the cases and reported
# next to the base-R fit.
# NOT used: metafor::rma(yi, vi, mods = X, intercept = FALSE). metafor 4.8-0 mean-centres yi before it computes QE
# and the tau2 estimators (rma.uni: ymci <- scale(yi, center = TRUE, scale = FALSE)), which is only valid when the
# constant vector lies in the column space of X. A contrast-coded network design has no such column, and rma then
# returns a wrong QE and DL tau2 (case A2 of this fixture: QE 1.826 where the weighted residual sum of squares
# about rma's own coefficients is 27.735; netmeta and the page give 27.735).
wls <- function(y, v, X) {
  W <- diag(1 / v, length(y)); XtWXi <- solve(t(X) %*% W %*% X)
  beta <- XtWXi %*% t(X) %*% W %*% y
  list(beta = beta, vcov = XtWXi, W = W, XtWXi = XtWXi)
}
league <- function(f, tr) {
  d <- c(0, c(f$beta)); V <- rbind(0, cbind(0, f$vcov)); n <- length(tr)
  TE <- outer(d, d, "-"); SE <- sqrt(pmax(outer(diag(V), diag(V), "+") - 2 * V, 0)); diag(SE) <- 0
  list(TE = TE, SE = SE)                           # TE[i, j] = effect of treatment i versus treatment j
}
nma_json <- function(TE, se, t1, t2, studlab, with_netmeta) {
  tr <- sort(unique(c(t1, t2))); nb <- length(tr) - 1
  X <- matrix(0, length(TE), nb)
  for (i in seq_along(TE)) { a <- match(t1[i], tr); b <- match(t2[i], tr); if (a > 1) X[i, a - 1] <- -1; if (b > 1) X[i, b - 1] <- 1 }
  fe <- wls(TE, se^2, X); df <- length(TE) - nb
  P <- fe$W - fe$W %*% X %*% fe$XtWXi %*% t(X) %*% fe$W
  Q <- c(t(TE) %*% P %*% TE)
  tau2 <- if (df > 0) max(0, (Q - df) / sum(diag(P))) else 0
  re <- wls(TE, se^2 + tau2, X)
  lf <- league(fe, tr); lr <- league(re, tr)
  nmj <- "null"
  if (with_netmeta) {
    # effect of t2 versus t1 per study; netmeta wants treat1 minus treat2
    nm <- suppressWarnings(netmeta(TE, se, treat1 = t2, treat2 = t1, studlab = studlab, common = TRUE, random = TRUE,
                                   method.tau = "DL"))
    stopifnot(identical(nm$trts, tr))
    nmj <- paste0('{"TE_common":', mat(nm$TE.common), ',"se_common":', mat(nm$seTE.common),
           ',"TE_random":', mat(nm$TE.random), ',"se_random":', mat(nm$seTE.random), ',"tau2":', num(nm$tau^2), "}")
  }
  paste0('{"trts":', strs(tr), ',"TE_common":', mat(lf$TE), ',"se_common":', mat(lf$SE),
         ',"TE_random":', mat(lr$TE), ',"se_random":', mat(lr$SE),
         ',"tau2":', num(tau2), ',"Q":', num(Q), ',"df":', num(df), ',"netmeta":', nmj, "}")
}

# ---------------------------------------------------------------- Part A
src <- Sys.getenv("NMI_FUNCTIONS_R", "")
if (!(nzchar(src) && file.exists(src)) && Sys.getenv("ALLOW_PARTIAL_REFERENCE") != "1") stop("NMI_FUNCTIONS_R not supplied: the reference section would be null and would silently replace the pinned JSON. Supply it, or set ALLOW_PARTIAL_REFERENCE=1 to emit the partial output on purpose.", call. = FALSE)
partA <- "null"
if (nzchar(src) && file.exists(src)) {
  suppressMessages(library(dplyr))
  ex <- parse(src)
  want <- c("GLMLOGIT", "BLUP_impute", "sigma_hat_vec_to_mat", "NMI_interpolation")
  for (e in ex) if (is.call(e) && as.character(e[[1]]) %in% c("=", "<-") && as.character(e[[2]]) %in% want) eval(e, globalenv())
  stopifnot(all(sapply(want, exists)))
  assign("outcome_col", "Y", envir = globalenv())   # the authors' NMI_interpolation reads this global
  set.seed(20261215)
  nets <- list(
    list(c("A","B"), c("A","B"), c("A","C"), c("A","C"), c("A","D")),
    list(c("A","B"), c("A","C"), c("B","C"), c("A","D")),
    list(c("A","B"), c("A","B"), c("A","B"), c("A","C"), c("A","C"), c("B","C"), c("C","D")),
    list(c("A","B"), c("A","C"), c("A","D"), c("B","D"), c("C","D"), c("A","B")))
  ipd_pairs <- list(c("A","D"), c("C","D"), c("A","D"), c("B","C"))
  cases <- character(0); refused <- 0
  for (ci in 1:36) {
    p <- c(2, 3, 4)[(ci - 1) %% 3 + 1]
    net <- nets[[(ci - 1) %% 4 + 1]]; K <- length(net)
    ems <- paste0("x", 1:p)
    scale <- c(1, 1, 1e-3, 50)[(ci - 1) %% 4 + 1]      # effect scale (log OR-like, tiny, large)
    AgD <- NULL; ns <- numeric(K)
    for (s in 1:K) {
      n <- sample(150:900, 1); ns[s] <- n
      xbar <- round(runif(p, 0.12, 0.88), 3)
      # (a modifier mean of exactly 0 or 1 is not generated: the authors' BLUP_impute then divides by a zero SD
      #  and stops with 'infinite or missing values', so there is no reference value to compare with)
      b <- rnorm(p + 1, c(1, rep(0.6, p)), 0.5) * scale
      rows <- rbind(c(n, xbar, sum(b * c(1, xbar)) + rnorm(1, 0, 0.05 * scale), runif(1, 0.1, 0.25) * scale))
      for (j in 1:p) for (lev in c(1, 0)) {
        x <- rep(NA, p); x[j] <- lev
        xf <- xbar; xf[j] <- lev
        rows <- rbind(rows, c(NA, x, sum(b * c(1, xf)) + rnorm(1, 0, 0.08 * scale), runif(1, 0.15, 0.45) * scale))
      }
      d <- data.frame(Study = s, Trt1 = net[[s]][1], Trt2 = net[[s]][2], rows)
      names(d) <- c("Study", "Trt1", "Trt2", "n", ems, "TE", "se")
      AgD <- rbind(AgD, d)
    }
    # IPD study: correlated binary modifiers, binary outcome, two arms
    N <- sample(400:900, 1); lat <- rnorm(N)
    X <- sapply(1:p, function(j) as.integer(0.6 * lat + rnorm(N) > qnorm(runif(1, 0.3, 0.7))))
    pair <- ipd_pairs[[(ci - 1) %% 4 + 1]]
    Tr <- sample(rep(pair, length.out = N))
    lp <- -0.4 + (Tr == pair[2]) * (0.5 + X %*% rep(0.5, p)) + X %*% rep(0.2, p)
    IPD <- data.frame(X, Tr = Tr, Y = rbinom(N, 1, plogis(lp)), stringsAsFactors = FALSE); names(IPD)[1:p] <- ems
    x_vect <- round(runif(p, 0.05, 0.95), 3)
    if (ci %% 5 == 0) x_vect[1] <- 1.3                  # extrapolation
    obj <- tryCatch(NMI_interpolation(IPD, AgD, x_vect, ems, ems, "Study", ns, c("Trt1", "Trt2"), "TE", "se", "Tr"),
                    error = function(e) { message("case A", ci, ": reference stopped: ", conditionMessage(e)); NULL })
    if (is.null(obj)) { refused <- refused + 1; next }
    imp <- obj$Imputed; fin <- obj$Final
    rho <- cor(IPD[, ems])
    studs <- character(0)
    for (s in unique(imp$Study)) {
      d <- imp[imp$Study == s, ]
      Xm <- apply(as.matrix(d[, ems]), 2, as.numeric)
      M2 <- as.matrix(cbind(1, Xm^2, 2 * Xm, apply(combn(1:p, 2), 2, function(u) 2 * Xm[, u[1]] * Xm[, u[2]])))
      sig <- c(t(M2) %*% solve(M2 %*% t(M2), d$se^2))
      lmin <- min(eigen(sigma_hat_vec_to_mat(sig))$values)
      studs <- c(studs, paste0('{"study":', s, ',"ipd":', if (s > K) "true" else "false",
        ',"t1":"', d$Trt1[1], '","t2":"', d$Trt2[1], '","n":', num(if (s > K) nrow(IPD) else ns[s]),
        ',"X":', mat(Xm), ',"TE":', arr(d$TE), ',"se":', arr(d$se), ',"lambda_min":', num(lmin),
        ',"TE_star":', num(fin$TE[fin$Study == s]), ',"se_star":', num(fin$se[fin$Study == s]), "}"))
    }
    cases <- c(cases, paste0('{"id":"A', ci, '","p":', p, ',"x_target":', arr(x_vect), ',"rho":', mat(rho),
      ',"studies":[', paste(studs, collapse = ","), '],"nma":',
      nma_json(fin$TE, fin$se, as.character(fin$Trt1), as.character(fin$Trt2), paste0("s", fin$Study), ci %% 6 == 1), "}"))
  }
  message("Part A: ", length(cases), " cases; reference stopped on ", refused)
  partA <- paste0("[", paste(cases, collapse = ","), "]")
}

# ---------------------------------------------------------------- Part B
set.seed(987)
netsB <- list(
  list(c("A","B"), c("A","B"), c("A","C"), c("A","C")),
  list(c("A","B"), c("A","C"), c("B","C")),
  list(c("A","B"), c("A","C"), c("A","D"), c("B","C"), c("C","D"), c("A","B"), c("B","D")))
casesB <- character(0)
for (ci in 1:60) {
  net <- netsB[[(ci - 1) %% 3 + 1]]; K <- length(net)
  scale <- c(1, 1e-4, 1, 1e3)[(ci - 1) %% 4 + 1]
  shift <- c(0, 0, 40, 0, 1e4)[(ci - 1) %% 5 + 1]      # modifier measured far from 0 (e.g. age, year)
  xs <- shift + round(runif(1, -0.3, 1.4), 3) * (if (shift > 0) 10 else 1)
  studs <- character(0); TEs <- seS <- numeric(K)
  for (s in 1:K) {
    m <- if (ci %% 4 == 0) sample(2:5, 1) else 2       # number of disjoint subgroups
    x <- if (m == 2 && shift == 0) c(0, 1) else shift + sort(round(runif(m, 0, 1), 3)) * (if (shift > 0) 10 else 1)
    if (any(duplicated(x))) x <- x + seq_along(x) * 1e-3
    b <- rnorm(2, c(1, 0.7), 0.4) * scale
    TE <- b[1] + b[2] * (x - shift) + rnorm(m, 0, 0.1 * scale); se <- runif(m, 0.1, 0.5) * scale
    # modifier centred at its mean (same fitted line; keeps Z'Z well conditioned when x is measured far from 0),
    # so beta[1] is the effect at mean(x) and beta[2] the slope
    Z <- cbind(1, x - mean(x)); A <- solve(crossprod(Z), t(Z))          # (Z'Z)^-1 Z'
    beta <- A %*% TE; C <- A %*% diag(se^2, m) %*% t(A); z <- c(1, xs - mean(x))
    te_s <- sum(z * beta); se_s <- sqrt(c(t(z) %*% C %*% z))
    mf <- "null"
    if (m == 2) {                                                        # saturated: equals FE meta-regression
      # metafor stops with "Model matrix not of full rank" when the modifier is measured far from 0 (x near 1e4):
      # then there is no metafor value and the base-R sandwich above is the only reference
      f <- tryCatch(rma(TE, sei = se, mods = ~ x, method = "FE"), error = function(e) NULL)
      if (!is.null(f)) { pr <- predict(f, newmods = xs); mf <- paste0('{"pred":', num(pr$pred), ',"se":', num(pr$se), "}") }
    }
    TEs[s] <- te_s; seS[s] <- se_s
    studs <- c(studs, paste0('{"study":"s', s, '","t1":"', net[[s]][1], '","t2":"', net[[s]][2], '","x":', arr(x),
      ',"TE":', arr(TE), ',"se":', arr(se), ',"TE_star":', num(te_s), ',"se_star":', num(se_s),
      ',"beta":', arr(beta), ',"cov":', mat(C), ',"metafor":', mf, "}"))
  }
  t1 <- sapply(net, `[`, 1); t2 <- sapply(net, `[`, 2)
  casesB <- c(casesB, paste0('{"id":"B', ci, '","x_target":', num(xs), ',"studies":[', paste(studs, collapse = ","),
    '],"nma":', nma_json(TEs, seS, t1, t2, paste0("s", 1:K), ci %% 10 == 1), "}"))
}
cat(paste0('{"generator":"hub/shared/tests/unit/nmi-r-validation.R","R":"', R.version.string,
  '","metafor":"', packageVersion("metafor"), '","netmeta":"', packageVersion("netmeta"),
  '","reference_source":"github.com/oharari/Network-Meta-Interpolation, Code and Data/NMI_Functions.R (commit ',
  Sys.getenv("NMI_REF_COMMIT", "unknown"), ')","reference":', partA, ',"independent":[', paste(casesB, collapse = ","), "]}\n"))
