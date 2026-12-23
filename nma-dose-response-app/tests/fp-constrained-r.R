# Independent base-R FP fit with f(0)=0 (no Placebo constant) at the powers listed in fixtures/fp-page-powers.json
suppressMessages(library(jsonlite)); source("nma-dose-response-app/tests/mbnmadose-indep.R"); source("nma-dose-response-app/tests/mbnmadose-datasets.R")
P <- fromJSON("nma-dose-response-app/tests/fixtures/fp-page-powers.json", simplifyVector = TRUE); out <- list()
for (ds in names(DATASETS)) {
  d <- read.csv(text = DATASETS[[ds]], stringsAsFactors = FALSE); shift <- agent_shift(d); ag <- names(shift)
  sp <- lapply(setNames(ag, ag), function(a) as.numeric(P[[ds]][[a]])); fo <- fe_fit(d, sp, shift, FALSE)
  obs <- lapply(setNames(ag, ag), function(a) sort(unique(d$dose[d$treatment == a & d$dose > 0])))
  out[[ds]] <- list(powers = sp, contrast = lapply(setNames(ag, ag), function(a) setNames(lapply(obs[[a]], function(x) fp_contrast(fo, sp, shift, a, x, FALSE)), obs[[a]])))
}
write_json(out, "nma-dose-response-app/tests/fixtures/fp-constrained-indep-r.json", auto_unbox = TRUE, digits = NA, pretty = TRUE)
