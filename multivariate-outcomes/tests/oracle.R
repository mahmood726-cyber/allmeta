# multivariate-outcomes/tests/oracle.R
# R oracle for the multivariate-outcomes app (see ../VALIDATION_PROTOCOL.md).
# Usage: Rscript --vanilla oracle.R <out.json>
# Writes every input dataset (so the node tests use the same numbers) and the metafor / mvmeta / metamisc results.
suppressMessages({ library(metadat); library(metafor); library(mvmeta); library(jsonlite) })
args <- commandArgs(trailingOnly = TRUE)
out_path <- if (length(args) >= 1) args[1] else "oracle.json"
has_metamisc <- requireNamespace("metamisc", quietly = TRUE)

num <- function(x) { x <- as.numeric(x); x[!is.finite(x)] <- NA; x }

# ---- dataset builders: each returns list(name, outcomes, studies = list(list(label, y (NA = missing), S p x p))) ----
mk <- function(name, outcomes, labels, Y, Slist, note) {
  list(name = name, outcomes = outcomes, note = note,
       studies = lapply(seq_along(labels), function(i) list(label = labels[i], y = num(Y[i, ]), S = Slist[[i]])))
}

ds_hsls <- function() {
  data(hsls, package = "mvmeta", envir = environment())
  Y <- as.matrix(hsls[, c("b1", "b2", "b3")])
  S <- lapply(seq_len(nrow(hsls)), function(i) with(hsls[i, ], matrix(c(V11, V12, V13, V12, V22, V23, V13, V23, V33), 3, 3)))
  mk("mvmeta hsls", c("b1", "b2", "b3"), paste("race", hsls$race), Y, S, "full within-study covariance as supplied")
}
ds_craft <- function(sub = NULL) {
  dat <- dat.craft2003
  tmp <- rcalc(ri ~ var1 + var2 | study, ni = ni, data = dat)
  d <- tmp$dat; V <- tmp$V
  outs <- sort(unique(as.character(d$var1.var2)))
  if (!is.null(sub)) outs <- sub
  studies <- unique(d$study); p <- length(outs)
  Y <- matrix(NA, length(studies), p); S <- vector("list", length(studies))
  for (s in seq_along(studies)) {
    rows <- which(d$study == studies[s]); Ms <- matrix(NA, p, p)
    for (a in rows) {
      ja <- match(as.character(d$var1.var2[a]), outs); if (is.na(ja)) next
      Y[s, ja] <- d$yi[a]
      for (b in rows) { jb <- match(as.character(d$var1.var2[b]), outs); if (!is.na(jb)) Ms[ja, jb] <- V[a, b] }
    }
    # Amendment A1: drop the outcomes whose row of the rcalc V has a missing entry among the reported outcomes
    # (exactly the rows rma.mv omits with "rows with NAs omitted"), so app, metafor and mvmeta see the same data.
    o <- which(!is.na(Y[s, ]))
    bad <- o[apply(Ms[o, o, drop = FALSE], 1, function(r) any(is.na(r)))]
    if (length(bad)) { Y[s, bad] <- NA; Ms[bad, ] <- NA; Ms[, bad] <- NA }
    S[[s]] <- Ms
  }
  keep <- rowSums(!is.na(Y)) > 0
  mk(if (is.null(sub)) "metadat dat.craft2003 (6 correlations)" else "metadat dat.craft2003 (subscale-performance correlations)",
     outs, paste("study", studies[keep]), Y[keep, , drop = FALSE], S[keep], "within-study covariance from metafor::rcalc")
}
ds_ishak <- function(rho = NULL) {
  dat <- dat.ishak2007
  Y <- as.matrix(dat[, c("y1i", "y2i", "y3i", "y4i")]); Vv <- as.matrix(dat[, c("v1i", "v2i", "v3i", "v4i")])
  S <- lapply(seq_len(nrow(dat)), function(i) {
    M <- matrix(NA, 4, 4)
    for (a in 1:4) for (b in 1:4) if (!is.na(Y[i, a]) && !is.na(Y[i, b]))
      M[a, b] <- (if (a == b) 1 else if (is.null(rho)) 0.97^abs(a - b) else rho) * sqrt(Vv[i, a] * Vv[i, b])
    M })
  mk("metadat dat.ishak2007", c("3m", "6m", "12m", "12m+"), dat$study, Y, S,
     if (is.null(rho)) "AR(1) within-study correlation phi = 0.97 on time index 1..4" else paste("exchangeable within-study correlation", rho))
}
ds_berkey <- function() {
  dat <- dat.berkey1998
  tr <- unique(dat$trial)
  Y <- t(sapply(tr, function(t) dat$yi[dat$trial == t]))
  S <- lapply(tr, function(t) { d <- dat[dat$trial == t, ]; matrix(c(d$v1i[1], d$v2i[1], d$v1i[2], d$v2i[2]), 2, 2) })
  mk("metadat dat.berkey1998", c("PD", "AL"), paste(dat$author[dat$outcome == "PD"], dat$year[dat$outcome == "PD"]), Y, S, "as supplied")
}
ds_hsls_missing <- function() {
  d <- ds_hsls(); d$name <- "mvmeta hsls with documented deletions"
  d$note <- "b3 deleted for races 1 and 2; b1 deleted for race 5"
  del <- list(c(1, 3), c(2, 3), c(5, 1))
  for (z in del) { i <- z[1]; j <- z[2]; d$studies[[i]]$y[j] <- NA; d$studies[[i]]$S[j, ] <- NA; d$studies[[i]]$S[, j] <- NA }
  d
}

# ---- synthetic edge cases (controls with a designed property) ----
sim_edge <- function(id) {
  set.seed(switch(id, E1 = 211, E2 = 212, E3 = 213, E4 = 214))
  p <- 3; mu <- c(0.2, 0.5, -0.1)
  k <- switch(id, E1 = 12, E2 = 10, E3 = 8, E4 = 12)
  Sig <- switch(id,
    E1 = tcrossprod(c(0.3, 0.2, 0.25)),
    E2 = { M <- diag(c(0.09, 0.04, 0)); M[1, 2] <- M[2, 1] <- 0.5 * 0.3 * 0.2; M },
    E3 = matrix(c(0.09, 0.03, 0.02, 0.03, 0.04, 0.01, 0.02, 0.01, 0.0625), 3, 3),
    E4 = matrix(c(0.09, 0.03, 0.02, 0.03, 0.04, 0.01, 0.02, 0.01, 0.0625), 3, 3))
  ev <- eigen(Sig, symmetric = TRUE); Lr <- ev$vectors %*% diag(sqrt(pmax(ev$values, 0)))
  Y <- matrix(NA, k, p); S <- vector("list", k)
  for (i in 1:k) {
    v <- runif(p, 0.02, 0.08); R <- matrix(0.3, p, p); diag(R) <- 1
    Si <- R * sqrt(outer(v, v)); Li <- t(chol(Si))
    Y[i, ] <- mu + Lr %*% rnorm(p) + Li %*% rnorm(p); S[[i]] <- Si
  }
  if (id == "E3") for (i in 2:k) { Y[i, 3] <- NA }
  if (id == "E4") { for (i in 1:6) Y[i, 3] <- NA; for (i in 7:12) Y[i, 1] <- NA }
  for (i in 1:k) { m <- is.na(Y[i, ]); S[[i]][m, ] <- NA; S[[i]][, m] <- NA }
  mk(paste("synthetic", id), c("o1", "o2", "o3"), paste("s", 1:k), Y, S,
     switch(id, E1 = "true Sigma rank 1", E2 = "true tau_3 = 0", E3 = "outcome 3 reported by 1 study", E4 = "outcomes 1 and 3 never co-reported"))
}

# ---- fitting ----
long_of <- function(d) {
  rows <- list(); Vb <- list()
  for (i in seq_along(d$studies)) {
    s <- d$studies[[i]]; o <- which(!is.na(s$y)); if (!length(o)) next
    rows[[length(rows) + 1]] <- data.frame(study = i, outcome = factor(d$outcomes[o], levels = d$outcomes), yi = s$y[o])
    Vb[[length(Vb) + 1]] <- s$S[o, o, drop = FALSE]
  }
  list(dat = do.call(rbind, rows), V = as.matrix(Matrix::bdiag(Vb)))
}
k_per <- function(d) sapply(seq_along(d$outcomes), function(j) sum(sapply(d$studies, function(s) !is.na(s$y[j]))))

fit_metafor <- function(d, method) {
  L <- long_of(d); warn <- character(0)
  res <- withCallingHandlers(tryCatch(
    rma.mv(yi, L$V, mods = ~ 0 + outcome, random = ~ outcome | study, struct = "UN", method = method, data = L$dat),
    error = function(e) e), warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") })
  if (inherits(res, "error")) return(list(ok = FALSE, error = conditionMessage(res), warnings = warn))
  G <- res$G; p <- length(d$outcomes)
  kj <- k_per(d); mu <- num(coef(res)); se <- num(sqrt(diag(vcov(res))))
  tau2 <- num(diag(G)); tau <- sqrt(pmax(tau2, 0))
  Rm <- suppressWarnings(cov2cor(G))
  # derived (computed here in R from the metafor fit, not from the app)
  qtv <- ifelse(kj >= 2, qt(0.975, pmax(kj - 1, 1)), NA)
  pi_lb <- ifelse(kj >= 2, mu - qtv * sqrt(tau2 + se^2), NA); pi_ub <- ifelse(kj >= 2, mu + qtv * sqrt(tau2 + se^2), NA)
  bos <- sapply(1:p, function(j) {
    vj <- sapply(d$studies, function(s) if (is.na(s$y[j])) NA else s$S[j, j]); vj <- vj[!is.na(vj)]
    100 * (1 - se[j]^2 / (1 / sum(1 / (vj + tau2[j]))))
  })
  pr <- tryCatch(predict(res, newmods = diag(p)), error = function(e) NULL)
  # Amendment A2: the default predict() gives no PI for struct = "UN"; record the PI metafor gives when the
  # outcome level is named (tau2.levels), which is what a user can obtain from metafor.
  pr2 <- tryCatch(predict(res, newmods = diag(p), tau2.levels = d$outcomes), error = function(e) NULL)
  list(ok = TRUE, warnings = warn, mu = mu, se = se, ci_lb = num(res$ci.lb), ci_ub = num(res$ci.ub),
       tau = tau, tau2 = tau2, G = unname(G), rho = unname(Rm), logLik = as.numeric(logLik(res)),
       eigen_G = num(eigen(G, symmetric = TRUE, only.values = TRUE)$values), k_j = kj,
       pi_lb = num(pi_lb), pi_ub = num(pi_ub), bos = num(bos),
       predict_default_pi_lb = if (is.null(pr)) NULL else num(pr$pi.lb), predict_default_pi_ub = if (is.null(pr)) NULL else num(pr$pi.ub),
       predict_levels_pi_lb = if (is.null(pr2)) NULL else num(pr2$pi.lb), predict_levels_pi_ub = if (is.null(pr2)) NULL else num(pr2$pi.ub),
       converged = TRUE)
}
fit_mvmeta <- function(d, method) {
  p <- length(d$outcomes); k <- length(d$studies)
  Y <- t(sapply(d$studies, function(s) s$y)); if (p == 1) Y <- matrix(Y, ncol = 1)
  Sv <- t(sapply(d$studies, function(s) { M <- s$S; M[is.na(M)] <- 0; o <- is.na(s$y); diag(M)[o] <- 1; M[lower.tri(M, diag = TRUE)] }))
  warn <- character(0)
  res <- withCallingHandlers(tryCatch(mvmeta(Y, S = Sv, method = tolower(method)), error = function(e) e),
    warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") })
  if (inherits(res, "error")) return(list(ok = FALSE, error = conditionMessage(res), warnings = warn))
  Psi <- res$Psi
  list(ok = TRUE, warnings = warn, mu = num(coef(res)), se = num(sqrt(diag(vcov(res)))), tau = sqrt(pmax(num(diag(Psi)), 0)),
       G = unname(Psi), rho = unname(suppressWarnings(cov2cor(Psi))), logLik = as.numeric(logLik(res)),
       eigen_G = num(eigen(Psi, symmetric = TRUE, only.values = TRUE)$values),
       converged = isTRUE(res$converged), has_prediction_interval = FALSE)
}

enc <- function(d) {
  d$studies <- lapply(d$studies, function(s) list(label = s$label, y = s$y, S = unname(s$S))); d
}

datasets <- list(C1 = ds_hsls(), C2 = ds_craft(), C3 = ds_craft(c("acog.perf", "asom.perf", "conf.perf")),
                 C4 = ds_ishak(), C5 = ds_berkey(), C6 = ds_hsls_missing())
edges <- lapply(c(E1 = "E1", E2 = "E2", E3 = "E3", E4 = "E4"), sim_edge)

out <- list(meta = list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
                        mvmeta = as.character(packageVersion("mvmeta")), metadat = as.character(packageVersion("metadat")),
                        metamisc = if (has_metamisc) as.character(packageVersion("metamisc")) else NA,
                        generated = format(Sys.time(), "%Y-%m-%d %H:%M:%S %Z"),
                        bos_functions_in_metafor_mvmeta = I(grep("borrow|strength|^bos", c(ls(asNamespace("metafor")), ls(asNamespace("mvmeta"))), ignore.case = TRUE, value = TRUE))),
            datasets = list(), edges = list(), sensitivity = list(), riley = list())
for (nm in names(datasets)) {
  d <- datasets[[nm]]; cat("fitting", nm, "\n")
  out$datasets[[nm]] <- c(enc(d), list(fits = list(
    REML = list(metafor = fit_metafor(d, "REML"), mvmeta = fit_mvmeta(d, "REML")),
    ML = list(metafor = fit_metafor(d, "ML"), mvmeta = fit_mvmeta(d, "ML")))))
}
for (nm in names(edges)) {
  d <- edges[[nm]]; cat("fitting", nm, "\n")
  out$edges[[nm]] <- c(enc(d), list(fits = list(REML = list(metafor = fit_metafor(d, "REML"), mvmeta = fit_mvmeta(d, "REML")))))
}
for (r in c(0, 0.3, 0.6, 0.9)) {
  d <- ds_ishak(rho = r); cat("sensitivity rho", r, "\n")
  out$sensitivity[[length(out$sensitivity) + 1]] <- list(rho = r, metafor = fit_metafor(d, "REML"))
}
if (has_metamisc) {
  for (nm in c("C5", "C1")) {
    d <- datasets[[nm]]
    X <- data.frame(Y1 = sapply(d$studies, function(s) s$y[1]), vars1 = sapply(d$studies, function(s) s$S[1, 1]),
                    Y2 = sapply(d$studies, function(s) s$y[2]), vars2 = sapply(d$studies, function(s) s$S[2, 2]))
    r <- tryCatch(metamisc::riley(X), error = function(e) e)
    out$riley[[nm]] <- if (inherits(r, "error")) list(ok = FALSE, error = conditionMessage(r)) else {
      cf <- coef(r); vc <- vcov(r)
      list(ok = TRUE, coef = as.list(cf), se_beta = num(sqrt(diag(vc))[1:2]), logLik = as.numeric(r$logLik),
           rho = num(2 * plogis(cf["rhoT"]) - 1), psi = num(cf[c("psi1", "psi2")]))
    }
  }
}
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, na = "null", null = "null", pretty = FALSE), out_path)
cat("wrote", out_path, "\n")
