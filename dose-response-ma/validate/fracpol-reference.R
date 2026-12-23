# R reference for the fractional polynomial panel of dose-response-ma (fracpol.js, shared/dose-response.js).
#
#   Rscript fracpol-reference.R            # all data sets -> fracpol-parts/<name>.json
#   FP_SET=3 Rscript fracpol-reference.R   # one data set (1..20), for running in parallel
#   FP_EXTRA=1 Rscript fracpol-reference.R # REML scale check and default shift/scale of 400 dose vectors -> fracpol-parts/_*.json
#   then: node fracpol-merge.mjs fracpol-parts fracpol-reference.json
#
# Needs dosresmeta 2.2.0 (with mixmeta) and numDeriv. For every data set and every power set
# (8 first-degree, 36 second-degree; powers -2,-1,-0.5,0,0.5,1,2,3) it stores
#   dr    : what dosresmeta returns (coefficients, vcov, Psi, logLik) for one-stage ml/reml/fixed and
#           two-stage reml/mm/fixed, Greenland-Longnecker covariance, default shift and scale of fracpol();
#   exact : for ml/reml the exact maximum of the same log-likelihood, found here independently of both
#           dosresmeta and the page: own log-likelihood and matrix-form gradient in the Cholesky
#           parameters of Psi, BFGS from six starting points, then Newton steps on the gradient equations;
#           grad = largest remaining |gradient| (orthonormal dose terms);
#   pred  : dosresmeta's predict() on five doses against the lowest dose (formula with explicit shift/scale).
# Extra blocks: Hamling covariance and shift = 1, scale = 1 (one-stage ml, dosresmeta only), and what predict() does
# with newdata when shift and scale are left at their defaults.
suppressMessages({ library(dosresmeta); library(numDeriv) })
POW <- c(-2, -1, -0.5, 0, 0.5, 1, 2, 3)
get_ds <- function(d) { e <- new.env(); data(list = d, package = "dosresmeta", envir = e); get(d, envir = e) }
spec <- list(
  alcohol_crc = c(dose = "dose", cases = "cases", n = "peryears", logrr = "logrr", se = "se"),
  alcohol_cvd = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  alcohol_esoph = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  alcohol_lc = c(dose = "dose", cases = "cases", n = "peryears", logrr = "logrr", se = "se"),
  bmi_rc = c(dose = "bmi", cases = "case", n = "n", logrr = "logor", se = "se_logor"),
  coffee_cancer = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  coffee_cvd = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  coffee_mort = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  coffee_mort_add = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  coffee_stroke = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  fish_ra = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  milk_mort = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  milk_ov = c(dose = "dose", cases = "case", n = "n", logrr = "logrr", se = "se"),
  oc_breast = c(dose = "duration", cases = "cases", n = "n", logrr = "logor", se = "se"),
  process_bc = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  red_bc = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se"),
  sim_os = c(dose = "dose", cases = "cases", n = "n", logrr = "logrr", se = "se")
)
# Three seeded simulated data sets: positive lowest dose (shift 0), small doses (scale < 1), large doses.
simds <- function(seed, k, dmax, dmin) {
  set.seed(seed); out <- NULL
  for (i in seq_len(k)) {
    L <- sample(3:5, 1); dose <- c(dmin * runif(1, 1, 1.5), sort(dmin + runif(L - 1, 0.1, 1) * dmax))
    type <- sample(c("cc", "ci", "ir"), 1); z <- (dose - dose[1]) / dmax
    lrr <- 0.9 * sqrt(z) - 0.5 * z + rnorm(1, 0, 0.15) * z
    n <- round(runif(L, 300, 3000)); p0 <- runif(1, 0.05, 0.2)
    cases <- pmax(5, round(n * pmin(0.8, p0 * exp(lrr)) * (if (type == "cc") 1 else 1)))
    if (type == "ir") n <- n * round(runif(1, 3, 9))
    se <- sqrt(1 / cases + 1 / cases[1]) * runif(L, 0.9, 1.2)
    y <- c(0, round(lrr[-1] + rnorm(L - 1, 0, se[-1] * 0.7), 4)); se <- c(NA, round(se[-1], 4))
    out <- rbind(out, data.frame(id = paste0("S", i), type = type, dose = signif(dose, 4), cases = cases, n = n, logrr = y, se = se, stringsAsFactors = FALSE))
  }
  out
}
SIM <- list(sim_pos = list(11, 9, 40, 2), sim_small = list(12, 8, 0.02, 0), sim_large = list(13, 10, 2500, 0))
NAMES <- c(names(spec), names(SIM))
load_ds <- function(dn) {
  if (dn %in% names(SIM)) { a <- SIM[[dn]]; d <- simds(a[[1]], a[[2]], a[[3]], a[[4]]) } else {
    x <- get_ds(dn); m <- spec[[dn]]
    d <- data.frame(id = as.character(x$id), type = as.character(x$type), dose = x[[m["dose"]]], cases = x[[m["cases"]]],
                    n = x[[m["n"]]], logrr = x[[m["logrr"]]], se = x[[m["se"]]], stringsAsFactors = FALSE)
    bad <- unique(d$id[is.na(d$cases) | is.na(d$n)]); d <- d[!d$id %in% bad, ]
  }
  d$id <- factor(d$id, levels = unique(d$id)); d
}

num <- function(x) ifelse(is.finite(x), sprintf("%.13g", x), "null")
vec <- function(x) paste0("[", paste(num(as.numeric(x)), collapse = ","), "]")
str <- function(s) paste0('"', gsub('["\\\\\n\r\t]', " ", s), '"')
obj <- function(...) { a <- list(...); a <- a[!vapply(a, is.null, NA)]; paste0("{", paste(paste0('"', names(a), '":', unlist(a)), collapse = ","), "}") }

# ---- basis (written out here, not taken from fracpol) ----
fpterm <- function(z, p) if (p == 0) log(z) else z^p
fpbasis <- function(x, p, sc) {
  z <- (x + sc[1]) / sc[2]
  if (length(p) == 1) return(cbind(fpterm(z, p)))
  cbind(fpterm(z, p[1]), if (p[1] == p[2]) fpterm(z, p[2]) * log(z) else fpterm(z, p[2]))
}
fp1 <- function(x, p, shift, scale) { z <- (x + shift) / scale; if (p == 0) log(z) else z^p }

# ---- exact optimum, independent of dosresmeta ----
# The search runs on orthonormal dose terms (X R^-1 with R'R = X'X / n over all non-reference rows): the
# optimum is the same and the parameters stay on one scale when the terms differ greatly in size (powers
# -2 and 3) or are nearly collinear (a repeated power). The likelihood can have several local maxima, so
# the climb starts from dosresmeta's Psi, from its diagonal and from c I, c = 1e-4, 0.01, 0.1, 1.
par2L <- function(par, q) { L <- matrix(0, q, q); L[lower.tri(L, diag = TRUE)] <- par; L }
mkll <- function(Xl, Zl, yl, Sl, reml, const) {
  q <- ncol(Zl[[1]])
  parts <- function(Psi) {
    W <- lapply(seq_along(Sl), function(i) solve(Sl[[i]] + Zl[[i]] %*% Psi %*% t(Zl[[i]])))
    XWX <- Reduce(`+`, lapply(seq_along(W), function(i) t(Xl[[i]]) %*% W[[i]] %*% Xl[[i]]))
    XWy <- Reduce(`+`, lapply(seq_along(W), function(i) t(Xl[[i]]) %*% W[[i]] %*% yl[[i]]))
    list(Psi = Psi, W = W, XWX = XWX, b = solve(XWX, XWy))
  }
  fnPsi <- function(Psi) {
    s <- parts(Psi); ll <- const
    for (i in seq_along(Sl)) { r <- yl[[i]] - Xl[[i]] %*% s$b
      ll <- ll + 0.5 * as.numeric(determinant(s$W[[i]], logarithm = TRUE)$modulus) - 0.5 * sum(r * (s$W[[i]] %*% r)) }
    if (reml) ll <- ll - 0.5 * as.numeric(determinant(s$XWX, logarithm = TRUE)$modulus)
    ll
  }
  fn <- function(par) fnPsi(tcrossprod(par2L(par, q)))
  gr <- function(par) {
    L <- par2L(par, q); s <- parts(tcrossprod(L)); M <- matrix(0, q, q); iX <- if (reml) solve(s$XWX) else NULL
    for (i in seq_along(Sl)) { r <- yl[[i]] - Xl[[i]] %*% s$b; ZW <- t(Zl[[i]]) %*% s$W[[i]]; a <- ZW %*% r
      M <- M + 0.5 * (a %*% t(a) - ZW %*% Zl[[i]])
      if (reml) { ZWX <- ZW %*% Xl[[i]]; M <- M + 0.5 * ZWX %*% iX %*% t(ZWX) } }
    (2 * M %*% L)[lower.tri(M, diag = TRUE)]
  }
  list(fn = fn, gr = gr, parts = parts, fnPsi = fnPsi)
}
# twostage = TRUE: yl are study coefficient vectors, Sl their covariances, X = Z = identity.
exactfit <- function(Xl, Zl, yl, Sl, reml, const, Psi0, R, twostage) {
  q <- ncol(Zl[[1]]); Ri <- solve(R)
  orig <- mkll(Xl, Zl, yl, Sl, reml, const)
  if (twostage) o <- mkll(Xl, Zl, lapply(yl, function(y) as.numeric(R %*% y)), lapply(Sl, function(S) R %*% S %*% t(R)), reml, const)
  else o <- mkll(lapply(Xl, function(X) X %*% Ri), lapply(Zl, function(Z) Z %*% Ri), yl, Sl, reml, const)
  P0 <- R %*% Psi0 %*% t(R); lt <- lower.tri(P0, diag = TRUE)
  e <- eigen((P0 + t(P0)) / 2, symmetric = TRUE); P <- e$vectors %*% diag(pmax(e$values, max(e$values, 1e-12) * 1e-8), q) %*% t(e$vectors)
  starts <- list(t(chol(P))[lt], diag(sqrt(pmax(diag(P0), 1e-6)), q)[lt])
  for (cc in c(1e-4, 0.01, 0.1, 1)) starts[[length(starts) + 1]] <- diag(sqrt(cc), q)[lt]
  best <- NULL
  safe <- function(p) { v <- try(o$fn(p), silent = TRUE); if (inherits(v, "try-error") || !is.finite(v)) -1e100 else v }
  climb <- function(par) {
    op <- optim(par, function(p) -safe(p), function(p) -o$gr(p), method = "BFGS", control = list(reltol = 1e-14, maxit = 500))
    par <- op$par
    for (it in 1:25) {
      g <- o$gr(par); if (max(abs(g)) < 1e-12) break
      J <- jacobian(o$gr, par); J <- (J + t(J)) / 2; ok <- FALSE; f0 <- o$fn(par)
      for (lam in c(0, 10^(-10:2) * max(abs(diag(J))))) {
        stp <- try(solve(J + diag(lam, length(par)), g), silent = TRUE); if (inherits(stp, "try-error")) next
        cand <- par - stp; fc <- safe(cand); gc <- try(o$gr(cand), silent = TRUE); if (inherits(gc, "try-error")) next
        if (fc >= f0 - 1e-12 * (abs(fc) + 1) && max(abs(gc)) < max(abs(g))) { par <- cand; ok <- TRUE; break }
      }
      if (!ok) break
    }
    list(par = par, ll = o$fn(par))
  }
  # a start from which the matrices become singular on the way is dropped; the other starts remain
  for (st in starts) { r <- try(climb(st), silent = TRUE); if (!inherits(r, "try-error") && is.finite(r$ll) && (is.null(best) || r$ll > best$ll + 1e-12)) best <- r }
  if (is.null(best)) stop("exact optimum: no start succeeded")
  Psi <- Ri %*% tcrossprod(par2L(best$par, q)) %*% t(Ri); Psi <- (Psi + t(Psi)) / 2; s <- orig$parts(Psi)
  list(coef = as.numeric(s$b), vcov = solve(s$XWX), Psi = Psi, logLik = orig$fnPsi(Psi), grad = max(abs(o$gr(best$par))))
}

GRID <- c(lapply(POW, function(p) p), Filter(Negate(is.null), unlist(lapply(POW, function(a) lapply(POW, function(b) if (a <= b) c(a, b))), recursive = FALSE)))
METH <- list(c("1stage", "ml"), c("1stage", "reml"), c("1stage", "fixed"), c("2stage", "reml"), c("2stage", "mm"), c("2stage", "fixed"))

fit_dr <- function(d, p, sc, proc, method, covariance = "gl") {
  shift <- sc[1]; scale <- sc[2]; p1 <- p[1]
  fml <- if (length(p) == 1) logrr ~ fp1(dose, p1, shift, scale) else logrr ~ fracpol(dose, p = p, shift = shift, scale = scale)
  environment(fml) <- environment()
  try(suppressWarnings(dosresmeta(fml, id = id, type = type, se = se, cases = cases, n = n, data = d, covariance = covariance, proc = proc, method = method)), silent = TRUE)
}
designs <- function(d, p, sc, Slist) {
  ids <- levels(d$id); Xl <- list(); yl <- list()
  for (i in seq_along(ids)) { di <- d[d$id == ids[i], ]; B <- fpbasis(di$dose, p, sc); ref <- which(is.na(di$se) | di$se == 0)[1]
    Xl[[i]] <- sweep(B, 2, B[ref, ])[-ref, , drop = FALSE]; yl[[i]] <- di$logrr[-ref] }
  list(Xl = Xl, yl = yl, Sl = Slist)
}
one <- function(d, p, sc, proc, method, covariance = "gl", Slist, grid = NULL, exact = TRUE) {
  f <- fit_dr(d, p, sc, proc, method, covariance)
  head <- list(p = vec(p), proc = str(proc), method = str(method))
  q <- length(p); failed <- inherits(f, "try-error")
  # When dosresmeta stops with an error, the independent exact fit is still made (start: Psi = 1e-4 I).
  if (failed && !(exact && method %in% c("ml", "reml"))) return(do.call(obj, c(head, list(ok = "false", error = str(substr(as.character(f), 1, 160))))))
  Psi0 <- if (failed) diag(1e-4, q) else f$Psi
  out <- if (failed) c(head, list(ok = "false", error = str(substr(as.character(f), 1, 160)))) else c(head, list(ok = "true", coef = vec(coef(f)), vcov = vec(vcov(f)), Psi = if (is.null(f$Psi)) NULL else vec(f$Psi),
                                      logLik = if (method == "mm") NULL else num(as.numeric(f$logLik))))
  if (exact && method %in% c("ml", "reml")) {
    ex <- try({
      D <- designs(d, p, sc, Slist); nall <- sum(sapply(D$yl, length)); reml <- method == "reml"
      Xall <- do.call(rbind, D$Xl); dsc <- chol(crossprod(Xall) / nrow(Xall))
      if (proc == "1stage") {
        ex <- exactfit(D$Xl, D$Xl, D$yl, D$Sl, reml, if (reml) -0.5 * (nall - q) * log(2 * pi) else -0.5 * nall * log(2 * pi), Psi0, dsc, FALSE)
      } else {
        bl <- list(); Vl <- list()
        for (i in seq_along(D$Xl)) { W <- solve(D$Sl[[i]]); V <- solve(t(D$Xl[[i]]) %*% W %*% D$Xl[[i]]); Vl[[i]] <- V; bl[[i]] <- as.numeric(V %*% t(D$Xl[[i]]) %*% W %*% D$yl[[i]]) }
        k <- length(bl); I <- lapply(seq_len(k), function(i) diag(q)); n2 <- k * q
        const <- if (reml) -0.5 * (n2 - q) * log(2 * pi) + 0.5 * as.numeric(determinant(k * diag(q), logarithm = TRUE)$modulus) else -0.5 * n2 * log(2 * pi)
        ex <- exactfit(I, I, bl, Vl, reml, const, Psi0, dsc, TRUE)
      }
      ex
    }, silent = TRUE)
    # (a study design that is singular for this power set stops the independent fit; it is recorded, not hidden)
    if (inherits(ex, "try-error")) out$exactError <- str(substr(as.character(ex), 1, 160)) else
      out$exact <- obj(coef = vec(ex$coef), vcov = vec(ex$vcov), Psi = vec(ex$Psi), logLik = num(ex$logLik), grad = num(ex$grad))
  }
  if (!failed && !is.null(grid)) {
    pr <- try(predict(f, data.frame(dose = grid), xref_pos = 1, se.incl = TRUE), silent = TRUE)
    if (!inherits(pr, "try-error")) out$pred <- obj(pred = vec(pr$pred), se = vec(pr$se))
  }
  do.call(obj, out)
}

run_ds <- function(dn) {
  d <- load_ds(dn)
  sc <- attr(fracpol(d$dose), "scaling")
  S <- fit_dr(d, c(1, 1), sc, "1stage", "fixed")$Slist
  grid <- as.numeric(c(min(d$dose), quantile(d$dose, c(.25, .5, .75)), max(d$dose)))
  fits <- character()
  for (p in GRID) for (m in METH) fits <- c(fits, one(d, p, sc, m[1], m[2], "gl", S, if (m[1] == "1stage") grid else NULL))
  # Hamling covariance, one-stage ml
  Sh <- try(fit_dr(d, c(1, 1), sc, "1stage", "fixed", "h")$Slist, silent = TRUE); ham <- character()
  if (!inherits(Sh, "try-error") && !is.null(Sh)) for (p in GRID) ham <- c(ham, one(d, p, sc, "1stage", "ml", "h", Sh, exact = FALSE))
  # shift = 1, scale = 1 (the setting of the fpgrid help page), one-stage ml
  s11 <- character(); if (min(d$dose) + 1 > 0) for (p in GRID) s11 <- c(s11, one(d, p, c(1, 1), "1stage", "ml", "gl", S, exact = FALSE))
  # predict() with newdata when shift and scale are left at the defaults
  fd <- suppressWarnings(dosresmeta(logrr ~ fracpol(dose, p = c(0.5, 1)), id = id, type = type, se = se, cases = cases, n = n, data = d, proc = "1stage", method = "ml"))
  pd <- try(predict(fd, data.frame(dose = grid), xref_pos = 1), silent = TRUE)
  fe <- fit_dr(d, c(0.5, 1), sc, "1stage", "ml"); pe <- predict(fe, data.frame(dose = grid), xref_pos = 1)
  px <- try(predict(fe, data.frame(dose = grid), xref = grid[1]), silent = TRUE)
  rows <- vapply(seq_len(nrow(d)), function(i) obj(id = str(as.character(d$id[i])), type = str(d$type[i]), dose = num(d$dose[i]),
    cases = num(d$cases[i]), n = num(d$n[i]), logrr = num(d$logrr[i]), se = num(d$se[i])), "")
  sprintf('{"dataset":"%s","shift":%s,"scale":%s,"grid":%s,"rows":[%s],\n"fits":[%s],\n"hamling":[%s],\n"shift1scale1":[%s],\n"predictDefault":%s}',
    dn, num(sc[1]), num(sc[2]), vec(grid), paste(rows, collapse = ","), paste(fits, collapse = ",\n"), paste(ham, collapse = ",\n"), paste(s11, collapse = ",\n"),
    obj(coefSame = tolower(as.character(isTRUE(all.equal(as.numeric(coef(fd)), as.numeric(coef(fe)), tolerance = 1e-12)))),
        newdataDefault = if (inherits(pd, "try-error")) str(substr(as.character(pd), 1, 120)) else vec(pd$pred), explicit = vec(pe$pred),
        xrefArgument = if (inherits(px, "try-error")) str(substr(as.character(px), 1, 120)) else vec(px$pred)))
}
dir.create("fracpol-parts", showWarnings = FALSE)
# FP_EXTRA=1: the same straight-line model with the dose divided by `scale` and by 10 * `scale`, for every
# data set: the ML log-likelihood is the same, the REML log-likelihood changes by log(10). This is why
# restricted likelihoods cannot rank power sets (the fpgrid help page ranks with the default method = "reml").
if (nzchar(Sys.getenv("FP_EXTRA", ""))) {
  rs <- character()
  for (dn in NAMES) {
    d <- load_ds(dn); if (nlevels(d$id) < 2) next
    sc <- attr(fracpol(d$dose), "scaling")
    ll <- sapply(list(c("ml", 1), c("ml", 10), c("reml", 1), c("reml", 10)), function(a) as.numeric(fit_dr(d, 1, c(sc[1], sc[2] * as.numeric(a[2])), "1stage", a[1])$logLik))
    rs <- c(rs, obj(dataset = str(dn), ml = vec(ll[1:2]), reml = vec(ll[3:4])))
  }
  writeLines(paste0("[", paste(rs, collapse = ","), "]"), file.path("fracpol-parts", "_reml_scale.json"), useBytes = TRUE)
  # default shift and scale of fracpol() for 400 seeded dose vectors (zeros, negative doses, ties, six orders of magnitude)
  set.seed(5); out <- character()
  for (i in 1:400) {
    n <- sample(3:12, 1); m <- 10^runif(1, -3, 4)
    x <- switch(sample(4, 1), c(0, round(runif(n, 0, m), sample(0:3, 1))), signif(runif(n, 0, m), 3), signif(c(-runif(1, 0, m), runif(n, 0, m)), 2), c(0, 0, signif(runif(n, 0.01, 1) * m, 2)))
    sc <- try(attr(fracpol(x), "scaling"), silent = TRUE); if (inherits(sc, "try-error")) sc <- c(NA, NA)
    out <- c(out, sprintf('{"x":[%s],"s":[%s]}', paste(sprintf("%.17g", x), collapse = ","), paste(ifelse(is.na(sc), "null", sprintf("%.17g", sc)), collapse = ",")))
  }
  writeLines(paste0("[", paste(out, collapse = ","), "]"), file.path("fracpol-parts", "_scaling.json"), useBytes = TRUE)
  cat("extra blocks written\n")
}
set <- Sys.getenv("FP_SET", ""); todo <- if (nzchar(Sys.getenv("FP_EXTRA", ""))) character() else if (nzchar(set)) NAMES[as.integer(strsplit(set, ",")[[1]])] else NAMES
for (dn in todo) {
  if (nlevels(load_ds(dn)$id) < 2) { cat(dn, "skipped: fewer than two studies with case and total counts\n"); next }
  js <- run_ds(dn)
  writeLines(sprintf('{"R":"%s","dosresmeta":"%s","mixmeta":"%s","data":%s}', getRversion(), packageVersion("dosresmeta"), packageVersion("mixmeta"), js),
             file.path("fracpol-parts", paste0(dn, ".json")), useBytes = TRUE)
  cat(dn, "done\n")
}
