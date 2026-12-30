# nmi-authors-example-r-validation.R -- shared/nmi.js against the AUTHORS' OWN code on the AUTHORS' OWN example data.
# github.com/oharari/Network-Meta-Interpolation, "Code and Data": NMI_Functions.R and the simulated examples
# Example_AgD_NMI.csv + Example_IPD.csv (two effect modifiers; 6 aggregate studies + 1 IPD study) and
# Example_AgD_NMI_3D.csv + Example_IPD_3D.csv (three modifiers), the data NMI_Script.R runs. The files carry no licence
# and are not copied here: point NMI_DIR at a local copy of that folder. The fixture holds the numbers the pages
# receive (study rows and the reference's imputed contrasts), not the files.
# Each example is run at the target the authors' script uses and at 19 more targets per example (seeded, 13 and 14 of them uniform in [-0.1, 1.1] so some lie outside the range of the data).
#   NMI_DIR=/path/to/"Code and Data" Rscript nmi-authors-example-r-validation.R > nmi-authors-example-r-validation.json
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

suppressMessages(library(dplyr))
dir <- Sys.getenv("NMI_DIR", "/nmi")
ex <- parse(file.path(dir, "NMI_Functions.R"))
want <- c("GLMLOGIT", "BLUP_impute", "sigma_hat_vec_to_mat", "NMI_interpolation")
for (e in ex) if (is.call(e) && as.character(e[[1]]) %in% c("=", "<-") && as.character(e[[2]]) %in% want) eval(e, globalenv())
stopifnot(all(sapply(want, exists)))
assign("outcome_col", "Y", envir = globalenv())
cases <- character(0)
set.seed(20261223)
extra2 <- NULL; extra3 <- NULL
T2 <- c(list(c(.675, .475), c(.5, .5), c(.2, .8), c(.9, .1), c(.3, .3), c(1.2, .5), c(.05, .95)), lapply(1:13, function(i) round(runif(2, -.1, 1.1), 3)))
T3 <- c(list(c(.675, .475, .4), c(.5, .5, .5), c(.2, .7, .1), c(.9, .3, .6), c(.1, .1, .9), c(1.1, .5, .5)), lapply(1:14, function(i) round(runif(3, -.1, 1.1), 3)))
cfgs <- list(
  list(id = "E2", ipd = "Example_IPD.csv", agd = "Example_AgD_NMI.csv", ems = c("x1", "x2"),
       targets = T2),
  list(id = "E3", ipd = "Example_IPD_3D.csv", agd = "Example_AgD_NMI_3D.csv", ems = c("x1", "x2", "x3"),
       targets = T3))
for (cf in cfgs) {
  IPD <- read.csv(file.path(dir, cf$ipd)); AgD <- read.csv(file.path(dir, cf$agd)); ems <- cf$ems; p <- length(ems)
  K <- length(unique(AgD$Study)); ns <- rep(600, K)
  for (ti in seq_along(cf$targets)) {
    x_vect <- cf$targets[[ti]]
    obj <- NMI_interpolation(IPD, AgD, x_vect, ems, ems, "Study", ns, c("Trt1", "Trt2"), "TE", "se", "Tr")
    imp <- obj$Imputed; fin <- obj$Final; rho <- cor(IPD[, ems])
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
    cases <- c(cases, paste0('{"id":"', cf$id, '_', ti, '","p":', p, ',"x_target":', arr(x_vect), ',"rho":', mat(rho),
      ',"studies":[', paste(studs, collapse = ","), '],"nma":',
      nma_json(fin$TE, fin$se, as.character(fin$Trt1), as.character(fin$Trt2), paste0("s", fin$Study), ti %% 2 == 1), "}"))
  }
}
cat(paste0('{"generator":"hub/shared/tests/unit/nmi-authors-example-r-validation.R","R":"', R.version.string, '","metafor":"',
  packageVersion("metafor"), '","netmeta":"', packageVersion("netmeta"),
  '","reference_source":"github.com/oharari/Network-Meta-Interpolation, Code and Data (NMI_Functions.R, Example_*.csv)","cases":[',
  paste(cases, collapse = ","), "]}\n"))
