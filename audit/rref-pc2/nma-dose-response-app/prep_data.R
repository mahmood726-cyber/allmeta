## Builds the 8 comparison datasets (page CSV format: study,treatment,dose,effect,se) from MBNMAdose's built-in data.
## Continuous sets (alog_pcfb, gout, osteopain) are used as given (arm mean y, se).
## Binary sets (triptans, ssri, psoriasis75/90/100) are converted to ARM-LEVEL EMPIRICAL LOGITS because the page takes arm-level
## effect/se only: logit((r+0.5)/(n-r+0.5)), se = sqrt(1/(r+0.5)+1/(n-r+0.5)) (0.5 is always added: empirical logit).
## The same transformed numbers go to MBNMAdose (normal likelihood), so the comparison is on identical inputs;
## triptans doses are multiplied by 4 (smallest dose 0.25 -> 1): the page's log-linear curve is log(dose + shift) with shift = half the agent's
## smallest positive dose, and MBNMAdose can only reproduce it as log(x'+1) with x' = dose + shift - 1 >= 0, which needs shift >= 1/3.
## it is NOT a comparison with MBNMAdose's binomial/logit likelihood.
suppressMessages({ library(MBNMAdose); library(jsonlite) })
out <- "audit/rref-pc2/nma-dose-response-app/data"; dir.create(out, showWarnings = FALSE, recursive = TRUE)
fin <- function(d, name, dose.mult = 1) {
  d <- d[!is.na(d$dose), ]; d$dose <- d$dose * dose.mult; d$agent <- as.character(d$agent); d$agent[d$dose == 0] <- "Placebo"
  d$agent <- gsub("[^A-Za-z0-9_]+", "_", d$agent)
  keep <- names(which(table(d$studyID) >= 2)); d <- d[d$studyID %in% keep, ]
  d <- d[!duplicated(d[, c("studyID", "agent", "dose")]), ]   # one row per study x agent x dose
  keep <- names(which(table(d$studyID) >= 2)); d <- d[d$studyID %in% keep, ]
  w <- data.frame(study = paste0("S", d$studyID), treatment = d$agent, dose = d$dose, effect = d$effect, se = d$se)
  write.csv(w, file.path(out, paste0(name, ".csv")), row.names = FALSE, quote = FALSE)
  cat(sprintf("%-14s rows=%d studies=%d agents=%d\n", name, nrow(w), length(unique(w$study)), length(setdiff(unique(w$treatment), "Placebo")))) }
cont <- list(alog_pcfb = alog_pcfb, gout = gout, osteopain = osteopain)
for (n in names(cont)) { d <- as.data.frame(cont[[n]]); d$effect <- d$y; if (n == "alog_pcfb") { d$agent <- "alogliptin" }; fin(d, n) }
bin <- list(triptans = triptans, ssri = ssri, psoriasis75 = psoriasis75, psoriasis90 = psoriasis90, psoriasis100 = psoriasis100)
for (n in names(bin)) { d <- as.data.frame(bin[[n]])
  a <- 0.5   # empirical logit
  d$effect <- log((d$r + a) / (d$n - d$r + a)); d$se <- sqrt(1 / (d$r + a) + 1 / (d$n - d$r + a)); fin(d, n, if (n == "triptans") 4 else 1) }
