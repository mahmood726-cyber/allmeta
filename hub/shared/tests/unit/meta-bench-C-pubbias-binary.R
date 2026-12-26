# R reference for meta-bench-C-pubbias-binary.test.mjs (register of faults in R package meta, rows 39-42).
# Run: RH_OUT=../fixtures/meta-bench-C-pubbias-binary.json Rscript meta-bench-C-pubbias-binary.R
# Made in webR (R 4.5.1, meta 8.3-0, metafor 4.8-0). No jsonlite needed.
#
# Every reference value comes from a route that does not pass through the code the register faults:
#   Harbord (OR)   lm(Z/sqrt(V) ~ sqrt(V)), Z = a - n1 m1/N, V = n1 n2 m1 m2 / (N^2 (N - 1))   (Harbord 2006), by hand
#   Harbord (RR)   lm(Z/sqrt(V) ~ sqrt(V)), Z = (a N - m1 n1)/m2, V = n1 n2 m1 / (N m2)         (Harbord 2009), by hand
#   Peters         lm(logOR ~ I(1/N), weights = 1/(1/m1 + 1/m2)), slope t test, by hand
#   Deeks          lm(logOR ~ I(1/sqrt(ESS)), weights = ESS), ESS = 4 n1 n2 / N, by hand
#   Egger          lm(TE/se ~ I(1/se)), intercept t test, by hand
#   Begg           metafor::ranktest;  Thompson-Sharp  metafor::regtest(model = "rma", method = "REML")
#   Schwarzer, Pustejovsky   meta::metabias on the data frame with the uninformative rows REMOVED (never exclude =)
#   Trim and fill  metafor::trimfill(rma(yi, vi, method = "REML")) and meta::trimfill(metagen(...)) on the same rows
# logOR and its SE: 0.5 added to every cell of a study with a zero cell (metabin's default), by hand.
# "meta_8_3_0_on_register_rows" records what meta 8.3-0 itself returns on the faulted routes of rows 39 and 40.
suppressMessages({library(meta); library(metafor)})
options(warn = -1)
js <- function(x) {
  if (is.null(x)) return('null')
  if (is.list(x)) { v <- vapply(x, js, ''); if (!is.null(names(x))) return(paste0('{', paste(paste0('"', names(x), '":', v), collapse = ','), '}')); return(paste0('[', paste(v, collapse = ','), ']')) }
  if (length(x) != 1) return(paste0('[', paste(vapply(as.list(x), js, ''), collapse = ','), ']'))
  if (is.na(x)) return('null')
  if (is.character(x)) return(paste0('"', x, '"'))
  if (is.logical(x)) return(if (x) 'true' else 'false')
  if (!is.finite(x)) return('null')
  sprintf('%.17g', x)
}
tr <- function(expr) tryCatch(expr, error = function(e) list(error = conditionMessage(e)))
lmt <- function(f, row) { s <- summary(f)$coef; list(statistic = unname(s[row, 3]), p = unname(s[row, 4]), df = f$df.residual) }
ref <- function(x) {  # x: informative rows only
  with(x, {
    N <- n1 + n2; m1 <- e1 + e2; m2 <- N - m1
    z <- e1 == 0 | e2 == 0 | e1 == n1 | e2 == n2
    a <- e1 + .5 * z; b <- n1 - e1 + .5 * z; c <- e2 + .5 * z; d <- n2 - e2 + .5 * z
    te <- log(a * d / (b * c)); se <- sqrt(1 / a + 1 / b + 1 / c + 1 / d)
    out <- list(k = nrow(x), te = te, se = se)
    Zo <- e1 - n1 * m1 / N; Vo <- n1 * n2 * m1 * m2 / (N^2 * (N - 1))
    out$harbordOR <- tr(lmt(lm(I(Zo / sqrt(Vo)) ~ sqrt(Vo)), 1))
    Zr <- (e1 * N - m1 * n1) / m2; Vr <- n1 * n2 * m1 / (N * m2)
    out$harbordRR <- tr(lmt(lm(I(Zr / sqrt(Vr)) ~ sqrt(Vr)), 1))
    out$peters <- tr(lmt(lm(te ~ I(1 / N), weights = 1 / (1 / m1 + 1 / m2)), 2))
    ess <- 4 * n1 * n2 / N
    out$deeks <- tr(lmt(lm(te ~ I(1 / sqrt(ess)), weights = ess), 2))
    out$egger <- tr(lmt(lm(I(te / se) ~ I(1 / se)), 1))
    out$begg <- tr({ r <- ranktest(te, sei = se); list(tau = unname(r$tau), p = r$pval) })
    out$thompson <- tr({ r <- regtest(rma(te, sei = se, method = "REML"), model = "rma", predictor = "sei"); list(statistic = unname(r$zval), p = r$pval) })
    m <- metabin(e1, n1, e2, n2, sm = "OR", method = "Inverse", method.tau = "DL")
    out$schwarzer <- tr({ r <- metabias(m, "Schwarzer", k.min = 3); list(statistic = unname(r$statistic), p = unname(r$pval)) })
    out$pustejovsky <- tr({ r <- metabias(m, "Pustejovsky", k.min = 3); list(statistic = unname(r$statistic), p = unname(r$pval)) })
    out$harbordOR_meta <- tr({ r <- metabias(m, "Harbord", k.min = 3); list(statistic = unname(r$statistic)) })
    out$harbordRR_meta <- tr({ r <- metabias(metabin(e1, n1, e2, n2, sm = "RR", method = "Inverse", method.tau = "DL"), "Harbord", k.min = 3); list(statistic = unname(r$statistic)) })
    out$trimfill_metafor <- tr({ t <- trimfill(rma(te, sei = se, method = "REML")); list(k0 = t$k0, side = t$side, est = unname(t$beta[1]), se = t$se, tau2 = t$tau2) })
    out$trimfill_meta <- tr({ t <- trimfill(metagen(te, se, method.tau = "REML")); list(k0 = t$k0, est = t$TE.random, se = t$seTE.random, k = t$k, n_labels = length(unique(t$studlab))) })
    out
  })
}
set.seed(20261224)
cases <- list()
add <- function(id, x, note = NULL) {
  drop <- (x$e1 + x$e2 == 0) | (x$e1 == x$n1 & x$e2 == x$n2)
  r <- list(id = id, rows = lapply(seq_len(nrow(x)), function(i) c(x$e1[i], x$n1[i], x$e2[i], x$n2[i])), dropped = which(drop) - 1, ref = ref(x[!drop, ]))
  if (!is.null(note)) r$note <- note
  cases[[length(cases) + 1]] <<- r
}
Dat <- data.frame(e1 = c(4, 0, 12, 7, 30, 5, 1, 9, 14), n1 = c(50, 40, 80, 60, 120, 33, 45, 70, 90), e2 = c(9, 3, 15, 15, 41, 0, 4, 11, 30), n2 = c(52, 41, 79, 66, 118, 35, 44, 72, 91))
add("register", Dat, "data frame of the register's reproduction script")
add("register-unequal", within(Dat, n1 <- n1 * 3), "row 39: first arm three times larger")
add("register-minus-5-9", Dat[-c(5, 9), ], "row 40: studies 5 and 9 removed")
for (i in 1:60) {
  k <- sample(6:14, 1); ratio <- sample(c(1, 2, 3, 5), 1); n2 <- sample(15:400, k, replace = TRUE); n1 <- pmax(5, round(n2 * ratio * runif(k, .7, 1.3)))
  p2 <- runif(1, .03, .5); or <- exp(rnorm(k, -.3, .5)); p1 <- p2 * or / (1 - p2 + p2 * or)
  x <- data.frame(e1 = rbinom(k, n1, p1), n1 = n1, e2 = rbinom(k, n2, p2), n2 = n2)
  # 0 to 3 uninformative rows (no events at all, or events in everyone) at random places
  for (j in seq_len(sample(0:3, 1))) {
    n <- sample(10:80, 2); u <- if (runif(1) < .7) data.frame(e1 = 0, n1 = n[1], e2 = 0, n2 = n[2]) else data.frame(e1 = n[1], n1 = n[1], e2 = n[2], n2 = n[2])
    pos <- sample(0:nrow(x), 1); x <- rbind(x[seq_len(pos), ], u, x[seq_len(nrow(x) - pos) + pos, ])
  }
  rownames(x) <- NULL
  if (sum(!((x$e1 + x$e2 == 0) | (x$e1 == x$n1 & x$e2 == x$n2))) >= 5) add(paste0("random-", i), x)
}
# meta 8.3-0 on the register rows themselves (the faults, for the record)
B <- function(..., d = Dat, sm = "OR") metabin(e1, n1, e2, n2, data = d, sm = sm, ...)
fault <- list(
  row39_meta_harbord_RR_unequal = unname(metabias(B(d = within(Dat, n1 <- n1 * 3), sm = "RR"), "Harbord", k.min = 3)$statistic),
  row40_meta_schwarzer_exclude_5_9 = unname(metabias(B(exclude = c(5, 9)), "Schwarzer", k.min = 3)$statistic),
  row40_meta_schwarzer_removed_5_9 = unname(metabias(B(d = Dat[-c(5, 9), ]), "Schwarzer", k.min = 3)$statistic))
json <- js(list(provenance = list(R = R.version.string, meta = as.character(packageVersion("meta")), metafor = as.character(packageVersion("metafor")), seed = 20261224),
            meta_8_3_0_on_register_rows = fault, cases = cases))
# In webR long lines on stdout are cut: set RH_OUT to a file path to write the JSON there instead.
if (nzchar(Sys.getenv("RH_OUT"))) writeLines(json, Sys.getenv("RH_OUT")) else cat(json, "\n")
