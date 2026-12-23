# [B4] multiplicative-nma R self-check (multiplicative-nma/rcheck.js): reference values at x1 for the
# network used by hub/shared/tests/unit/b4-mnma-rcheck-tol.test.mjs.
# Multiplying every effect and SE by s multiplies effects, SEs and CI bounds by s and tau^2 by s^2, leaves
# Q, phi, I^2 and Delta AIC unchanged, and shifts each AIC by 2 n log(s). So the reference at any scale is
# this x1 reference under that transformation.
#   base R : common-effect GLS on the contrast incidence design (closed form), multiplicative SE
#            sqrt(Q/df) * SE, t(df) intervals; Paule-Mandel tau^2 solving Q(tau^2) = n - p by uniroot on
#            log(tau^2) (relative tolerance); Gaussian log-likelihoods, each at its maximum:
#            v + ML tau^2 (optimize on log tau^2) and (Q/n) v.
#   checks : the common-effect Q, estimates and SEs agree with netmeta to 1e-12; the PM root is checked by
#            evaluating Q at it (netmeta has no network Paule-Mandel estimator).
# Run: Rscript --vanilla tests/fixtures/b4-mnma-rcheck-tol-reference.R
suppressPackageStartupMessages({ library(netmeta); library(jsonlite) })
d <- data.frame(
  trtA = c("A", "A", "B", "A", "A", "A", "B"),
  trtB = c("B", "C", "C", "B", "C", "B", "C"),
  yi   = c(0.50, 0.80, 0.40, 0.65, 0.70, 0.10, -0.20),
  sei  = c(0.20, 0.25, 0.30, 0.28, 0.22, 0.15, 0.20), stringsAsFactors = FALSE)
trts <- c("A", "B", "C"); n <- nrow(d); p <- length(trts) - 1
X <- matrix(0, n, p)
for (i in seq_len(n)) { a <- match(d$trtA[i], trts); b <- match(d$trtB[i], trts)
  if (a > 1) X[i, a - 1] <- -1; if (b > 1) X[i, b - 1] <- 1 }
y <- d$yi; v <- d$sei^2
gls <- function(t2) {
  W <- diag(1 / (v + t2)); C <- solve(t(X) %*% W %*% X); b <- drop(C %*% t(X) %*% W %*% y)
  r <- y - drop(X %*% b); list(b = b, C = C, r = r, Q = sum(r^2 / (v + t2)))
}
fe <- gls(0); df <- n - p; Q <- fe$Q; phi <- Q / df; tq <- qt(0.975, df)
est <- fe$b; seFE <- sqrt(diag(fe$C)); se <- seFE * sqrt(phi)
dfpm <- max(1, n - p)
stopifnot(Q > dfpm)
lt <- uniroot(function(u) gls(exp(u))$Q - dfpm, c(log(mean(v)) - 60, log(mean(v)) + 60),
  tol = 1e-15, maxiter = 10000)$root
tau2 <- exp(lt)
llAt <- function(t2) sum(dnorm(y, y - gls(t2)$r, sqrt(v + t2), log = TRUE))
gr <- log(mean(v)) + seq(-21, 7, by = 0.1); g <- gr[which.max(vapply(gr, function(u) llAt(exp(u)), 0))]
o <- optimize(function(u) llAt(exp(u)), g + c(-0.2, 0.2), maximum = TRUE, tol = 1e-10)
tau2ML <- if (llAt(0) >= o$objective) 0 else exp(o$maximum); llAdd <- max(llAt(0), o$objective)
llMult <- sum(dnorm(y, y - fe$r, sqrt((Q / n) * v), log = TRUE))
aicAdd <- -2 * llAdd + 2 * (p + 1); aicMult <- -2 * llMult + 2 * (p + 1)

# cross-checks
nm <- netmeta(TE = d$yi, seTE = d$sei, treat1 = d$trtB, treat2 = d$trtA, studlab = paste0("c", seq_len(n)),
  common = TRUE, random = FALSE, reference.group = "A", sm = "MD")
stopifnot(abs(nm$Q - Q) <= 1e-12 * Q,
  max(abs(nm$TE.common[c("B", "C"), "A"] - est)) <= 1e-12,
  max(abs(nm$seTE.common[c("B", "C"), "A"] - seFE)) <= 1e-12,
  abs(gls(tau2)$Q - dfpm) <= 1e-12 * dfpm)
eff <- lapply(seq_len(p), function(k) list(trt = trts[k + 1], estimate = est[k], seFE = seFE[k], se = se[k],
  ciLo = est[k] - tq * se[k], ciHi = est[k] + tq * se[k]))
out <- list(
  generated_by = "tests/fixtures/b4-mnma-rcheck-tol-reference.R",
  R = R.version.string, netmeta = as.character(packageVersion("netmeta")),
  rows = d, treatments = trts, n = n, p = p, df = df, Q = Q, phi = phi, I2 = max(0, (Q - df) / Q),
  effects = eff, tau2 = tau2, tau2ML = tau2ML, llAdd = llAdd, llMult = llMult, aicAdd = aicAdd, aicMult = aicMult,
  aicDiff = aicAdd - aicMult)
f <- sub("\\.R$", ".json", sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, pretty = TRUE), f)
cat("wrote", f, "\n")
