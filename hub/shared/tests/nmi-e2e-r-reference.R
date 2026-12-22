# nmi-e2e-r-reference.R -- R reference for the nmi PAGE (nmi/index.html), used by nmi-e2e.spec.mjs.
# The page takes one effect modifier and two subgroup points per study. For every case this script gives what the
# page must DISPLAY:
#   per study   slope, effect and SE at x*:
#                 independent covariance  -- metafor::rma(yi, sei, mods = ~ x, method = "FE") + predict(newmods = x*)
#                                            (two points: the saturated line), and the same written out in base R;
#                 min-norm covariance     -- the formula of the authors' NMI_interpolation (Harari 2023,
#                                            github.com/oharari/Network-Meta-Interpolation, NMI_Functions.R, commit
#                                            678f7c6): vech(C) = M2' (M2 M2')^-1 se^2 with M2 = [1, x^2, 2x], the
#                                            eigenvalue shift, se* = sqrt(z' C z). Written out here because the authors'
#                                            function calls combn(1:m, 2), which stops for one modifier (m = 1).
#   network     netmeta (common and DerSimonian-Laird random effects, CI at the chosen level, tau2, Q, df) on the
#               interpolated contrasts, for both covariances;
#   naive       netmeta on each study's two subgroups pooled by metafor::rma(method = "FE").
# Run (netmeta is slow under webR; RH_PART=1..4 splits the cases, RH_PART unset runs all):
#   Rscript nmi-e2e-r-reference.R > nmi-e2e-r-reference.json
suppressMessages({ library(metafor); library(netmeta) })
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(M, 1, arr), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")

net_json <- function(TE, se, t1, t2, lab, level) {
  # effect of t2 versus t1 per study; netmeta wants treat1 minus treat2. TE[i, j] = effect of i versus j.
  nm <- suppressWarnings(netmeta(TE, se, treat1 = t2, treat2 = t1, studlab = lab, common = TRUE, random = TRUE,
                                 method.tau = "DL", level.ma = level))
  paste0('{"trts":', strs(nm$trts), ',"TE_common":', mat(nm$TE.common), ',"lo_common":', mat(nm$lower.common),
         ',"hi_common":', mat(nm$upper.common), ',"TE_random":', mat(nm$TE.random), ',"lo_random":', mat(nm$lower.random),
         ',"hi_random":', mat(nm$upper.random), ',"tau2":', num(nm$tau^2), ',"Q":', num(nm$Q), ',"df":', num(nm$df.Q), "}")
}

one_case <- function(id, rows, xs, alpha) {
  K <- nrow(rows); sl <- te <- se_i <- se_m <- mfp <- mfs <- nte <- nse <- numeric(K)
  for (s in 1:K) {
    x <- c(rows$xa[s], rows$xb[s]); y <- c(rows$ea[s], rows$eb[s]); e <- c(rows$sa[s], rows$sb[s])
    # base R: line through the two points, sandwich variance
    xc <- x - mean(x); Z <- cbind(1, xc); A <- solve(crossprod(Z), t(Z)); b <- A %*% y; z <- c(1, xs - mean(x))
    sl[s] <- b[2]; te[s] <- sum(z * b); se_i[s] <- sqrt(c(t(z) %*% (A %*% diag(e^2) %*% t(A)) %*% z))
    f <- tryCatch(rma(y, sei = e, mods = ~ x, method = "FE"), error = function(e) NULL)
    if (!is.null(f)) { pr <- predict(f, newmods = xs); mfp[s] <- pr$pred; mfs[s] <- pr$se } else { mfp[s] <- NA; mfs[s] <- NA }
    # min-norm (authors' formula, raw modifier values)
    M2 <- cbind(1, x^2, 2 * x); sg <- c(t(M2) %*% solve(M2 %*% t(M2), e^2))
    C <- matrix(c(sg[1], sg[3], sg[3], sg[2]), 2, 2); lmin <- min(eigen(C)$values)
    if (lmin <= 0) diag(C) <- diag(C) - lmin + 1e-6
    zs <- c(1, xs); se_m[s] <- sqrt(c(t(zs) %*% C %*% zs))
    p <- rma(y, sei = e, method = "FE"); nte[s] <- p$beta[1]; nse[s] <- p$se
  }
  paste0('{"id":"', id, '","xstar":', num(xs), ',"alpha":', num(alpha),
    ',"rows":[', paste(sprintf('{"s":"%s","t1":"%s","t2":"%s","xa":%s,"ea":%s,"sa":%s,"xb":%s,"eb":%s,"sb":%s}',
       rows$s, rows$t1, rows$t2, num(rows$xa), num(rows$ea), num(rows$sa), num(rows$xb), num(rows$eb), num(rows$sb)), collapse = ","),
    '],"slope":', arr(sl), ',"te":', arr(te), ',"se_ind":', arr(se_i), ',"se_mn":', arr(se_m),
    ',"metafor_pred":', arr(mfp), ',"metafor_se":', arr(mfs),
    ',"nmi_ind":', net_json(te, se_i, rows$t1, rows$t2, rows$s, 1 - alpha),
    ',"nmi_mn":', net_json(te, se_m, rows$t1, rows$t2, rows$s, 1 - alpha),
    ',"naive":', net_json(nte, nse, rows$t1, rows$t2, rows$s, 1 - alpha), "}")
}

demo <- data.frame(s = paste0("TRIAL-", 1:4), t1 = "A", t2 = c("B", "B", "C", "C"), xa = 0,
                   ea = c(0.30, 0.42, 0.55, 0.48), sa = c(0.44, 0.46, 0.22, 0.24), xb = 1,
                   eb = c(1.30, 1.24, 2.05, 2.12), sb = c(0.22, 0.24, 0.44, 0.46), stringsAsFactors = FALSE)
nets <- list(
  list(c("A","B"), c("A","B"), c("A","C"), c("A","C"), c("B","C")),
  list(c("Placebo","Drug X"), c("Placebo","Drug Y"), c("Drug X","Drug Y"), c("Placebo","Drug Z"), c("Drug Z","Drug Y"), c("Placebo","Drug X")),
  list(c("A","B"), c("C","A"), c("B","C"), c("A","D"), c("D","C"), c("B","A"), c("B","D"), c("E","A"), c("E","D")),
  list(c("A","B"), c("A","B"), c("A","B"), c("A","C"), c("A","C"), c("A","C")))
set.seed(20261217)
cases <- list(list("demo", demo, 0.5, 0.05), list("demo-x0.2-90", demo, 0.2, 0.10), list("demo-x5-99", demo, 5, 0.01))
for (ci in 1:13) {
  net <- nets[[(ci - 1) %% 4 + 1]]; K <- length(net)
  scale <- c(1, 1, 1e-4, 1e3, 1)[(ci - 1) %% 5 + 1]
  shift <- c(0, 0, 40, 0)[(ci - 1) %% 4 + 1]; span <- if (shift > 0) 20 else 1
  het <- c(0, 0.4, 0.15)[(ci - 1) %% 3 + 1]
  d <- c(A = 0, B = 0.5, C = 0.9, D = -0.3, E = 0.2, Placebo = 0, `Drug X` = 0.4, `Drug Y` = 0.8, `Drug Z` = -0.2)
  r <- data.frame(s = paste0("S", 1:K), t1 = sapply(net, `[`, 1), t2 = sapply(net, `[`, 2), stringsAsFactors = FALSE)
  r$xa <- shift + signif(runif(K, 0, 0.3) * span, 3); r$xb <- shift + signif(runif(K, 0.6, 1) * span, 3)
  if (ci %% 2 == 1) { r$xa <- shift; r$xb <- shift + span }
  b1 <- rnorm(K, 0.7, 0.3) / span; base <- d[r$t2] - d[r$t1] + rnorm(K, 0, het)
  r$ea <- signif((base + b1 * (r$xa - shift) + rnorm(K, 0, 0.1)) * scale, 5)
  r$eb <- signif((base + b1 * (r$xb - shift) + rnorm(K, 0, 0.1)) * scale, 5)
  r$sa <- signif(runif(K, 0.1, 0.5) * scale, 4); r$sb <- signif(runif(K, 0.1, 0.5) * scale, 4)
  xs <- shift + signif(c(0.5, 0.37, 1.6, -0.4, 0.9)[(ci - 1) %% 5 + 1] * span, 3)
  cases[[length(cases) + 1]] <- list(paste0("E", ci), r, xs, c(0.05, 0.1, 0.01)[(ci - 1) %% 3 + 1])
}
part <- as.integer(Sys.getenv("RH_PART", "0"))
idx <- seq_along(cases); if (part > 0) idx <- idx[(idx - 1) %% 4 + 1 == part]
out <- vapply(idx, function(i) do.call(one_case, cases[[i]]), "")
if (part > 0) cat(paste(out, collapse = ",\n"), "\n") else
  cat(paste0('{"generator":"hub/shared/tests/nmi-e2e-r-reference.R","R":"', R.version.string, '","metafor":"',
    packageVersion("metafor"), '","netmeta":"', packageVersion("netmeta"), '","cases":[', paste(out, collapse = ","), "]}\n"))
