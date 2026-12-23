# B2 (C11 / #437): R reference for the two-outcome REML objective and fit at extreme scales.
# Run from the repository root:  Rscript multivariate-ma/tests/b2-extreme-scale-reference.R
# Writes multivariate-ma/tests/b2-extreme-scale-reference.json (a committed fixture).
#  * objective cases: base R solve()/determinant(logarithm=TRUE) on the actual scaled matrices
#    (same construction as draft PR #437's p18-r5-reference.R).
#  * berkey: mvmeta::mvmeta(method="reml") and metafor::rma.mv(struct="UN", REML) at scale 1;
#    mvmeta is also run DIRECTLY on each scaled data set (y*s, S*s^2) and its result recorded
#    with a status. Recorded finding: R itself is not scale-equivariant at extreme scales
#    (mvmeta errors or moves at some scales), so the tests use the scale-1 metafor fit carried
#    to each scale by exact equivariance (mu*s, G*s^2, logLik - 2(k-1)log s) and the base-R
#    objective at that point; the direct R fits are kept as a record only.
suppressPackageStartupMessages({ library(metafor); library(mvmeta) })
destination <- "multivariate-ma/tests/b2-extreme-scale-reference.json"
json <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    fields <- vapply(x, json, character(1))
    if (!is.null(names(x))) {
      fields <- paste0(encodeString(names(x), quote = '"'), ":", fields)
      return(paste0("{", paste(fields, collapse = ","), "}"))
    }
    return(paste0("[", paste(fields, collapse = ","), "]"))
  }
  if (length(x) != 1L) return(json(as.list(x)))
  if (is.character(x)) return(encodeString(x, quote = '"'))
  if (is.logical(x)) return(if (isTRUE(x)) "true" else "false")
  if (is.numeric(x) && is.finite(x)) return(trimws(formatC(x, digits = 17, format = "g", decimal.mark = ".")))
  if (is.numeric(x)) return("null")
  stop("unsupported reference value")
}
rows <- function(M) lapply(seq_len(nrow(M)), function(i) as.list(M[i, ]))
ld <- function(M) as.numeric(determinant(M, logarithm = TRUE)$modulus)
profile <- function(studies, G) {
  Vs <- lapply(studies, function(s) s$S + G); Ws <- lapply(Vs, solve)
  C <- solve(Reduce(`+`, Ws))
  mu <- as.vector(C %*% Reduce(`+`, Map(function(w, s) w %*% s$y, Ws, studies)))
  quad <- sum(unlist(Map(function(w, s) { r <- s$y - mu; as.numeric(t(r) %*% w %*% r) }, Ws, studies)))
  list(objective = (sum(vapply(Vs, ld, numeric(1))) + ld(Reduce(`+`, Ws)) + quad) / 2, mu = mu)
}
scales <- c(1, 1e-100, 1e100, 1e-200, 1e200)
cases <- list()
for (v in scales) for (shape in c("zero", "correlated")) {
  if (shape == "zero") {
    studies <- replicate(3, list(y = c(0, 0), S = diag(v, 2)), simplify = FALSE); G <- matrix(0, 2, 2)
  } else {
    ys <- list(c(-0.5, 1), c(0.75, -0.25), c(1, 0.5))
    studies <- lapply(1:3, function(i) list(y = sqrt(v) * ys[[i]],
      S = v * matrix(c(1 + i / 4, (-1)^i / 4, (-1)^i / 4, 2 + i / 3), 2, 2)))
    G <- v * matrix(c(0.4, -0.1, -0.1, 0.3), 2, 2)
  }
  cases[[length(cases) + 1L]] <- list(scale = v, shape = shape,
    studies = lapply(studies, function(s) list(y = s$y, S = rows(s$S))), G = rows(G), expected = profile(studies, G))
}
# Berkey 1998 (page example order: outcome 1 = PD, outcome 2 = AL).
pd <- c(.47, .20, .40, .26, .56); al <- c(-.32, -.60, -.12, -.31, -.39)
vp <- c(.0075, .0057, .0021, .0029, .0148); va <- c(.0077, .0008, .0014, .0015, .0304); cv <- c(.0030, .0009, .0007, .0009, .0072)
mvfit <- function(s) {
  Y <- cbind(pd, al) * s; S <- cbind(vp, cv, va) * s^2
  out <- tryCatch({
    f <- mvmeta(Y ~ 1, S = S, method = "reml", bscov = "unstr", control = list(reltol = 1e-14, maxiter = 5000))
    list(status = if (all(is.finite(c(coef(f), f$Psi, f$logLik)))) "ok" else "non-finite",
         mu = as.vector(coef(f)), muSE = sqrt(diag(vcov(f))), G = rows(f$Psi), logLik = as.numeric(f$logLik))
  }, error = function(e) list(status = "error", message = conditionMessage(e)))
  c(list(s = s), out)
}
V <- bldiag(lapply(1:5, function(i) matrix(c(vp[i], cv[i], cv[i], va[i]), 2, 2)))
dat <- data.frame(y = as.vector(rbind(pd, al)), study = rep(1:5, each = 2), outcome = factor(rep(c("PD", "AL"), 5), levels = c("PD", "AL")))
rm1 <- rma.mv(y, V, mods = ~ outcome - 1, random = ~ outcome | study, struct = "UN", method = "REML", data = dat)
sds <- c(1e-100, 1e-75, 1e-50, 1e-10, 1, 1e10, 1e50, 1e75, 1e100)
G1 <- unname(rm1$G)
# Base-R REML objective of the scaled data at the scale-1 metafor optimum carried to that scale (G1*s^2).
# Exact scale equivariance: the fitted G at scale s is G1*s^2 and its objective is this value.
atOptimum <- lapply(sds, function(s) {
  st <- lapply(1:5, function(i) list(y = c(pd[i], al[i]) * s, S = matrix(c(vp[i], cv[i], cv[i], va[i]), 2, 2) * s^2))
  list(s = s, objective = profile(st, G1 * s^2)$objective)
})
mafit <- function(s) {
  out <- tryCatch({
    f <- rma.mv(y * s, V * s^2, mods = ~ outcome - 1, random = ~ outcome | study, struct = "UN", method = "REML", data = dat)
    list(status = "ok", mu = as.vector(coef(f)), muSE = as.vector(f$se), G = rows(unname(f$G)), logLik = as.numeric(logLik(f)))
  }, error = function(e) list(status = "error", message = conditionMessage(e)))
  c(list(s = s), out)
}
reference <- list(provenance = list(R = R.version.string, metafor = as.character(packageVersion("metafor")),
    mvmeta = as.character(packageVersion("mvmeta")), script = "multivariate-ma/tests/b2-extreme-scale-reference.R"),
  cases = cases,
  berkey = list(metafor_scale1 = list(mu = as.vector(coef(rm1)), muSE = as.vector(rm1$se), G = rows(G1), logLik = as.numeric(logLik(rm1))),
    objective_at_scaled_optimum = atOptimum,
    metafor_direct = lapply(sds, mafit),
    mvmeta_direct = lapply(sds, mvfit)))
writeLines(json(reference), destination, useBytes = TRUE)
cat("wrote", destination, "\n")
