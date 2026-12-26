# multi-outcome-nma-multiarm-tau2.R -- what the multi-outcome-nma page's per-outcome tau2 is, and is not, when a
# trial has three or more arms. 24 seeded one-outcome networks (4 treatments, 10-14 trials, 0-8 three-arm trials,
# arm-level variances known). Per network it records
#   rows       the k-1 contrast rows per trial the page takes (each arm against the trial's first arm,
#              SE = sqrt(v_first + v_arm)); the page treats those rows as independent for tau2
#   tau2_indep netmeta::netmeta(method.tau = "DL") fed the SAME rows with every row its own studlab
#              (= netmeta without any multi-arm handling)
#   tau2_multi netmeta::netmeta(method.tau = "DL") fed all k(k-1)/2 pairwise contrasts of each trial with the same
#              studlab, i.e. netmeta's own multi-arm treatment (within-trial covariance from the shared arms)
# Rscript multi-outcome-nma-multiarm-tau2.R > multi-outcome-nma-multiarm-tau2.json   (netmeta 3.4-0, R 4.5.1)
suppressMessages(library(netmeta))
nm <- function(...) suppressWarnings(do.call(netmeta::netmeta, list(...)))
num <- function(x) ifelse(is.na(x), "null", sprintf("%.17g", x))
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")
set.seed(2312)
T <- LETTERS[1:4]; d <- c(0, 0.3, -0.2, 0.5); tau <- 0.35
out <- character(0)
for (ci in 1:24) {
  nS <- 10 + ci %% 5; frac <- if (ci <= 12) 0.35 else 0.6
  rows <- NULL; pair <- NULL
  for (i in 1:nS) {
    arms <- if (i <= 3) c(1, i + 1) else if (runif(1) < frac) sort(unique(c(1, sample(2:4, 2)))) else sort(c(1, sample(2:4, 1)))
    if (length(arms) == 2 && i > 3 && runif(1) < 0.5) arms <- sort(sample(1:4, 2))
    v <- 0.04 + 0.1 * runif(length(arms))
    y <- d[arms] + c(0, tau * rnorm(length(arms) - 1)) + sqrt(v) * rnorm(length(arms))
    lab <- paste0("S", i)
    for (j in 2:length(arms)) rows <- rbind(rows, data.frame(study = lab, tA = T[arms[1]], tB = T[arms[j]], y = y[j] - y[1], se = sqrt(v[1] + v[j])))
    for (a in 1:(length(arms) - 1)) for (b in (a + 1):length(arms))
      pair <- rbind(pair, data.frame(study = lab, tA = T[arms[a]], tB = T[arms[b]], y = y[b] - y[a], se = sqrt(v[a] + v[b])))
  }
  ti <- nm(TE = rows$y, seTE = rows$se, treat1 = rows$tB, treat2 = rows$tA, studlab = paste0("r", seq_len(nrow(rows))), method.tau = "DL")$tau2
  tm <- nm(TE = pair$y, seTE = pair$se, treat1 = pair$tB, treat2 = pair$tA, studlab = pair$study, method.tau = "DL")$tau2
  out <- c(out, paste0('{"id":"N', ci, '","nMulti":', sum(table(rows$study) > 1), ',"study":', strs(rows$study), ',"tA":', strs(rows$tA),
    ',"tB":', strs(rows$tB), ',"y":', arr(rows$y), ',"se":', arr(rows$se), ',"tau2_indep":', num(ti), ',"tau2_multi":', num(tm), '}'))
}
cat(paste0('{"netmeta":"', as.character(packageVersion("netmeta")), '","cases":[', paste(out, collapse = ",\n"), "]}"))
