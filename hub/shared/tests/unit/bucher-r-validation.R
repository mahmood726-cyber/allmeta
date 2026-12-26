# bucher-r-validation.R -- broad R reference for bucher/contrast-engine.js (Bucher adjusted indirect comparison,
# J Clin Epidemiol 1997;50:683-91). Adds 200 seeded cases to the 7 hand-made ones of bucher/tests/fixtures.
#
# Reference, every case: metafor::rma(method = "FE") pools of the A-versus-C and B-versus-C trials (rows entered in
#   either direction), indirect A versus B = difference, SE = sqrt(sum of squared SEs), z-interval at 90/95/99%, two-sided p.
# Reference, every 10th case: netmeta(common = TRUE) on the A-C and B-C trials only: TE.common[A, B] and its SE
#   (with no direct A-B evidence the network estimate IS the Bucher estimate).
# Output: one JSON object on stdout.
suppressMessages({ library(metafor); library(netmeta) })
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")
set.seed(1997)
cases <- character(0)
for (ci in 1:200) {
  A <- "A"; B <- "B"; C <- "C"
  if (ci %% 7 == 0) { A <- "Drug A 10 mg"; B <- "drug-b"; C <- "Placebo" }
  nac <- sample(1:6, 1); nbc <- sample(1:6, 1); nab <- if (ci %% 4 == 0) sample(1:3, 1) else 0
  sc <- c(1, 1, 1e-5, 1e6, 1)[(ci - 1) %% 5 + 1]
  mk <- function(n, x, y, mu) { fl <- runif(n) < 0.5; se <- round(runif(n, 0.05, 0.6), 4); te <- round(rnorm(n, mu, se), 4)
    data.frame(t1 = ifelse(fl, y, x), t2 = ifelse(fl, x, y), TE = ifelse(fl, -te, te) * sc, se = se * sc, stringsAsFactors = FALSE) }
  d <- rbind(mk(nac, A, C, rnorm(1, -0.4, 0.4)), mk(nbc, B, C, rnorm(1, -0.2, 0.4)), if (nab) mk(nab, A, B, 0.1))
  d <- d[sample(nrow(d)), ]; d$study <- paste0("s", seq_len(nrow(d)))
  link <- function(T) { s <- (d$t1 == T & d$t2 == C) | (d$t1 == C & d$t2 == T); y <- ifelse(d$t1[s] == T, d$TE[s], -d$TE[s])
    f <- rma(y, sei = d$se[s], method = "FE"); c(mu = c(f$beta), se = f$se, n = sum(s)) }
  ac <- link(A); bc <- link(B); mu <- ac[["mu"]] - bc[["mu"]]; se <- sqrt(ac[["se"]]^2 + bc[["se"]]^2)
  ci_of <- function(l) mu + c(-1, 1) * qnorm(1 - (1 - l) / 2) * se
  nmj <- "null"
  if (ci %% 10 == 1) {
    s <- d$t1 == C | d$t2 == C
    nm <- suppressWarnings(netmeta(TE, se, t1, t2, studlab = study, data = d[s, ], common = TRUE, random = FALSE))
    nmj <- paste0('{"mu":', num(nm$TE.common[A, B]), ',"se":', num(nm$seTE.common[A, B]), "}")
  }
  cases <- c(cases, paste0('{"id":"U', ci, '","scale":', num(sc), ',"A":"', A, '","B":"', B, '","C":"', C, '","study":', strs(d$study), ',"t1":', strs(d$t1),
    ',"t2":', strs(d$t2), ',"TE":', arr(d$TE), ',"se":', arr(d$se), ',"AC":', arr(ac), ',"BC":', arr(bc), ',"mu":', num(mu), ',"se_ind":', num(se),
    ',"ci90":', arr(ci_of(.90)), ',"ci95":', arr(ci_of(.95)), ',"ci99":', arr(ci_of(.99)), ',"p":', num(2 * pnorm(-abs(mu / se))), ',"nAB":', nab, ',"netmeta":', nmj, "}"))
}
cat(paste0('{"generator":"hub/shared/tests/unit/bucher-r-validation.R","R":"', R.version.string, '","metafor":"', packageVersion("metafor"),
  '","netmeta":"', packageVersion("netmeta"), '","cases":[', paste(cases, collapse = ","), "]}\n"))
