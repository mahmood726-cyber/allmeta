# bayesian-nma-league-r-validation.R -- R reference for the league table on bayesian-nma/index.html.
# The page's league table lists, for every ordered pair of treatments, the estimate of d_i - d_j with its 95% interval,
# computed exactly from the fitted estimates and their covariance: est = d_i - d_j, var = V_ii + V_jj - 2 V_ij,
# interval = est +- qnorm(0.975) * sqrt(var). Reference: netmeta::netmeta(random = TRUE, method.tau = "DL", every row its own
# two-arm study, as the page reads rows) and netmeta::netleague(); TE.random / lower.random / upper.random are the numbers
# netleague prints, and netleague(digits = 12, ...)$random gives the printed cells so the orientation (row vs column) is
# recorded from netmeta itself rather than assumed.
# Output: one JSON object on stdout.   Rscript bayesian-nma-league-r-validation.R > bayesian-nma-league-r-validation.json
suppressMessages(library(netmeta))
nmfit <- function(...) suppressWarnings(do.call(netmeta::netmeta, list(...)))
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")
set.seed(2718)
shapes <- list(
  star = function(nt) cbind(1, 2:nt),
  line = function(nt) cbind(1:(nt - 1), 2:nt),
  loop = function(nt) cbind(1:nt, c(2:nt, 1)),
  full = function(nt) t(combn(nt, 2)))
cases <- character(0)
for (ci in 1:12) {
  nt <- c(3, 4, 5, 6)[(ci - 1) %% 4 + 1]
  sh <- names(shapes)[(ci + 1) %% 4 + 1]
  pairs <- shapes[[sh]](nt)
  reps <- sample(1:3, nrow(pairs), replace = TRUE)
  pr <- pairs[rep(seq_len(nrow(pairs)), reps), , drop = FALSE]
  flip <- runif(nrow(pr)) < 0.4; pr[flip, ] <- pr[flip, 2:1]
  sc <- c(1, 1e-3, 1, 1e3)[(ci - 1) %% 4 + 1]
  het <- c(0, 0.15, 0.5)[(ci - 1) %% 3 + 1]
  trts <- if (ci %% 5 == 0) c("Placebo", "Drug X", "drug-y", "Zeta 10mg", "B2", "alpha")[1:nt] else LETTERS[1:nt]
  d <- c(0, rnorm(nt - 1, 0, 0.5))
  se <- runif(nrow(pr), 0.08, 0.4)
  te <- d[pr[, 1]] - d[pr[, 2]] + rnorm(nrow(pr), 0, sqrt(se^2 + het^2))
  te <- round(te, 4) * sc; se <- round(se, 4) * sc
  t1 <- trts[pr[, 1]]; t2 <- trts[pr[, 2]]
  ref <- trts[(ci - 1) %% nt + 1]
  nm <- nmfit(TE = te, seTE = se, treat1 = t1, treat2 = t2, studlab = paste0("s", seq_along(te)),
              common = FALSE, random = TRUE, method.tau = "DL", reference.group = ref)
  tr <- nm$trts
  nl <- netleague(nm, digits = 12, bracket = "(", separator = " to ", common = FALSE, random = TRUE)
  cells <- as.vector(t(as.matrix(nl$random)))
  cells <- gsub('"', "'", cells)
  # the page's model written out in base R (independent of netmeta): weighted least squares, generalised DL tau2, then
  # d_i - d_j with variance V_ii + V_jj - 2 V_ij and qnorm(0.975)
  nonref <- setdiff(tr, ref); X <- matrix(0, length(te), nt - 1)
  for (i in seq_along(te)) { a <- match(t1[i], nonref); b <- match(t2[i], nonref); if (!is.na(a)) X[i, a] <- 1; if (!is.na(b)) X[i, b] <- -1 }
  W <- diag(1 / se^2, length(te)); XtWXi <- solve(t(X) %*% W %*% X, tol = 1e-30)
  P <- W - W %*% X %*% XtWXi %*% t(X) %*% W; Q <- c(t(te) %*% P %*% te); df <- length(te) - (nt - 1)
  tau2b <- if (df > 0) max(0, (Q - df) / sum(diag(P))) else 0
  Wr <- diag(1 / (se^2 + tau2b), length(te)); cv <- solve(t(X) %*% Wr %*% X, tol = 1e-30); beta <- c(cv %*% t(X) %*% Wr %*% te)
  dd <- setNames(c(0, beta), c(ref, nonref))[tr]
  V <- matrix(0, nt, nt, dimnames = list(c(ref, nonref), c(ref, nonref))); V[-1, -1] <- cv; V <- V[tr, tr]
  TEb <- outer(dd, dd, "-"); SEb <- sqrt(pmax(outer(diag(V), diag(V), "+") - 2 * V, 0)); zq <- qnorm(0.975)
  cases <- c(cases, paste0('{"id":"L', ci, '","shape":"', sh, '","scale":', num(sc), ',"ref":"', ref, '","t1":', strs(t1),
    ',"t2":', strs(t2), ',"te":', arr(te), ',"se":', arr(se), ',"trts":', strs(tr),
    ',"tau2":', num(nm$tau2),
    ',"TE":', arr(as.vector(t(nm$TE.random))), ',"lower":', arr(as.vector(t(nm$lower.random))),
    ',"upper":', arr(as.vector(t(nm$upper.random))), ',"base":{"tau2":', num(tau2b), ',"TE":', arr(as.vector(t(TEb))), ',"lower":', arr(as.vector(t(TEb - zq * SEb))), ',"upper":', arr(as.vector(t(TEb + zq * SEb))), '},"netleague":', strs(cells), "}"))
}
cat(paste0('{"generator":"hub/shared/tests/unit/bayesian-nma-league-r-validation.R","R":"', R.version.string, '","netmeta":"',
  as.character(packageVersion("netmeta")), '","z":', num(qnorm(0.975)), ',"cases":[', paste(cases, collapse = ",\n"), "]}\n"))
