# page (JSON from dump-page.cjs) vs independent base-R: FP with f(0)=0 at the page's own powers, and Emax joint optimum
suppressMessages(library(jsonlite))
source("nma-dose-response-app/tests/mbnmadose-indep.R")
args <- commandArgs(TRUE); pg <- fromJSON(args[1], simplifyVector = FALSE)
for (ds in names(pg)) {
  d <- read.csv(text = pg[[ds]]$csv, stringsAsFactors = FALSE); shift <- agent_shift(d); ag <- names(shift)
  obs <- lapply(setNames(ag, ag), function(a) sort(unique(d$dose[d$treatment == a & d$dose > 0])))
  sp <- lapply(setNames(ag, ag), function(a) as.numeric(unlist(pg[[ds]]$fp$powers[[a]])))
  fo <- fe_fit(d, sp, shift, FALSE); mx <- 0
  for (a in ag) for (x in obs[[a]]) { r <- fp_contrast(fo, sp, shift, a, x, FALSE); p <- pg[[ds]]$fp$contrast[[a]][[as.character(x)]]; mx <- max(mx, abs(p - r)) }
  cat(sprintf("%s FP (f(0)=0, page powers): max|page-R| = %.3e\n", ds, mx))
  E <- fromJSON(sprintf("nma-dose-response-app/tests/fixtures/mbnmadose-%s-emax.json", ds), simplifyVector=FALSE)$emax$indep; ef <- list(sse=E$sse, emax=E$emax, ed50=E$ed50); w <- 1 / d$se^2
  par <- pg[[ds]]$emax$emaxPar
  sse_of <- function(em, ed) { f <- numeric(nrow(d)); for (a in ag) { on <- d$treatment == a; f[on] <- em[[a]] * d$dose[on] / (ed[[a]] + d$dose[on]) }
    r <- d$effect - f; mu <- tapply(w * r, d$study, sum) / tapply(w, d$study, sum); sum(w * (r - mu[as.character(d$study)])^2) }
  # page's emax,ed50 are re-profiled by the page (study offsets); evaluate its curve on R's objective
  pe <- sapply(ag, function(a) par[[a]]$emax); pd <- sapply(ag, function(a) par[[a]]$ed50)
  mxe <- 0
  for (a in ag) for (x in obs[[a]]) { p <- pg[[ds]]$emax$contrast[[a]][[as.character(x)]]; r <- ef$emax[[a]] * x / (ef$ed50[[a]] + x); mxe <- max(mxe, abs(p - r)) }
  cat(sprintf("%s Emax: page SSE %.6f, R optimum SSE %.6f, max|contrast diff| = %.3e\n   page emax/ed50: %s | R emax/ed50: %s\n", ds, sse_of(pe, pd), ef$sse, mxe,
    paste(sprintf("%s %.4g/%.4g", ag, pe, pd), collapse="; "), paste(sprintf("%s %.4g/%.4g", ag, unlist(ef$emax), unlist(ef$ed50)), collapse="; ")))
}
