# Reference for multiplicative-nma/multiarm.js, from netmeta and base R.
#   Rscript multiarm-reference.R <out.json>
# - netmeta: common-effect estimates, standard errors, Q, df and DerSimonian-Laird tau2;
# - lm() on the whitened data (y and X multiplied by the inverse Cholesky factor of V): its standard errors are the
#   multiplicative-model ones, sqrt(Q / df) times the common-effect ones, without the limit phi >= 1;
# - Delta AIC of the paper from determinants and inverses of the full covariance matrices;
# - the page's Delta AIC, additive minus multiplicative, with both variance parameters at maximum likelihood (tau2 >= 0).
# Not used: Dong2013 (a study with unusable contrasts, refused by netmeta) and Franchini2012 (the same data as parkinson).
suppressMessages({ library(netmeta); library(jsonlite) })
out <- list(); add <- function(id, d) out[[id]] <<- d
con <- function(p) data.frame(study = as.character(p$studlab), a = as.character(p$treat1), b = as.character(p$treat2), y = p$TE, se = p$seTE)
data(Senn2013); add("Senn2013", con(Senn2013))
data(Linde2015); add("Linde2015", con(suppressWarnings(pairwise(list(treatment1, treatment2, treatment3), event = list(resp1, resp2, resp3), n = list(n1, n2, n3), studlab = id, data = Linde2015, sm = "OR"))))
data(Linde2016); add("Linde2016", with(Linde2016, data.frame(study = as.character(id), a = treat1, b = treat2, y = lnOR, se = selnOR)))
data(smokingcessation); add("smokingcessation", con(suppressWarnings(pairwise(list(treat1, treat2, treat3), event = list(event1, event2, event3), n = list(n1, n2, n3), data = smokingcessation, sm = "OR"))))
data(parkinson); add("parkinson", con(pairwise(list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = parkinson, studlab = Study)))
data(dietaryfat); add("dietaryfat", con(pairwise(list(treat1, treat2, treat3), event = list(d1, d2, d3), time = list(years1, years2, years3), studlab = ID, data = dietaryfat)))
data(Gurusamy2011); add("Gurusamy2011", con(suppressWarnings(pairwise(treatment, death, n, studlab = study, data = Gurusamy2011, sm = "OR"))))
data(Baker2009); add("Baker2009", con(suppressWarnings(pairwise(treatment, exac, total, studlab = paste(study, year), data = Baker2009, sm = "OR"))))
data(Woods2010); add("Woods2010", con(suppressWarnings(pairwise(treatment, r, N, studlab = author, data = Woods2010, sm = "OR"))))
data(Stowe2010); add("Stowe2010", con(pairwise(list(t1, t2, t3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = Stowe2010, studlab = study)))

cases <- list()
for (id in names(out)) {
  d <- out[[id]]; d <- d[is.finite(d$y) & is.finite(d$se) & d$se > 0, ]
  r <- tryCatch({
    m <- suppressWarnings(netmeta(y, se, a, b, study, data = d, common = TRUE, random = TRUE, method.tau = "DL"))
    d <- data.frame(study = m$studlab, a = m$treat1, b = m$treat2, y = m$TE, se = m$seTE); tr <- m$trts; ref <- tr[1]
    # one block per study, contrasts against its first arm
    Y <- c(); X <- NULL; V <- D <- matrix(0, 0, 0)
    grow <- function(A, B) { n <- nrow(A); k <- nrow(B); M <- matrix(0, n + k, n + k); if (n) M[1:n, 1:n] <- A; M[n + 1:k, n + 1:k] <- B; M }
    for (s in unique(d$study)) {
      z <- d[d$study == s, ]; arms <- unique(c(z$a, z$b)); k <- length(arms)
      g <- function(p, q, col) { i <- which(z$a == p & z$b == q); if (length(i)) return(z[[col]][i]); i <- which(z$a == q & z$b == p); if (col == "y") -z$y[i] else z$se[i] }
      o <- arms[-1]; v0 <- sapply(o, function(t) g(arms[1], t, "se")^2)
      B <- outer(seq_along(o), seq_along(o), Vectorize(function(i, j) if (i == j) v0[i] else (v0[i] + v0[j] - g(o[i], o[j], "se")^2) / 2))
      V <- grow(V, B); D <- grow(D, (diag(length(o)) + 1) / 2)
      Y <- c(Y, sapply(o, function(t) -g(arms[1], t, "y")))
      X <- rbind(X, t(sapply(o, function(t) (tr == t) - (tr == arms[1]))))
    }
    X <- X[, -1, drop = FALSE]; colnames(X) <- tr[-1]
    W <- solve(t(chol(V))); f <- summary(lm(I(W %*% Y) ~ 0 + I(W %*% X)))$coefficients
    m2 <- function(S) { Si <- solve(S); b <- solve(t(X) %*% Si %*% X, t(X) %*% Si %*% Y); r <- Y - X %*% b; as.numeric(determinant(S)$modulus + t(r) %*% Si %*% r) }
    phi <- max(1, m$Q / m$df.Q)
    g0 <- c(0, mean(diag(V)) * max(1, phi) * 2^seq(-30, 10)); h <- sapply(g0, function(t) m2(V + t * D)); i <- which.min(h)
    ml <- min(h, optimize(function(t) m2(V + t * D), g0[c(max(1, i - 1), min(length(g0), i + 1))], tol = 1e-10 * g0[min(length(g0), i + 1)])$objective)
    cases[[length(cases) + 1]] <- list(id = id, reference = ref, studies = m$k, multiarm = sum(m$narms > 2),
      rows = unname(lapply(seq_len(nrow(d)), function(i) list(d$study[i], d$a[i], d$b[i], -d$y[i], d$se[i]))),
      Q = m$Q, df = m$df.Q, tau2 = m$tau2, dAIC = m2(phi * V) - m2(V + m$tau2 * D), dAICml = ml - m2(m$Q / length(Y) * V),
      effects = lapply(seq_along(tr[-1]), function(i) list(tr[i + 1], m$TE.common[tr[i + 1], ref], m$seTE.common[tr[i + 1], ref], f[i, 2])))
    cat(id, "k", m$k, "multi-arm", sum(m$narms > 2), "Q", m$Q, "df", m$df.Q, "tau2", m$tau2, "dAIC", cases[[length(cases)]]$dAIC, "\n")
  }, error = function(e) cat(id, "not used:", conditionMessage(e), "\n"))
}
write(toJSON(list(versions = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta"))), cases = cases), auto_unbox = TRUE, digits = 15), commandArgs(TRUE)[1])
