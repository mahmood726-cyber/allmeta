# Replays the P28 (nma-meta-reg) gate from the public archive mahmood726-cyber/nma-meta-reg-reproducible (pinned commit in PIN.txt).
# usage: Rscript --vanilla replay.R <archive_dir> [--fresh-app]
# Prints the pre-registered default-optimiser-control count ("9301 of 9312") and the post-hoc amended count ("9312 of 9312").
suppressPackageStartupMessages(library(jsonlite))
args <- commandArgs(TRUE); arch <- normalizePath(args[1]); fresh <- "--fresh-app" %in% args
old <- setwd(arch); on.exit(setwd(old))
source("R/gate_io.R"); source("R/compare.R")
if (fresh) { dir.create("tmp-out", showWarnings = FALSE)
  if (system2("node", c("harness/run_page.cjs", "app/fixed", "data/corpus.json", "tmp-out/app-fixed.json")) != 0) stop("page run failed")
  app_path <- "tmp-out/app-fixed.json" } else app_path <- "results/app-fixed.json"
app <- read_gate_json(app_path)
count <- function(app, ref, cond) { ck <- compare(app, ref, cond); c(passed = sum(ck$pass), total = nrow(ck)) }
ref_d <- read_gate_json("results/reference-defaultcontrol.json"); cond_d <- read_gate_json("results/conditional-fixed-defaultcontrol.json")
ref_a <- read_gate_json("results/reference.json"); cond_a <- read_gate_json("results/conditional-fixed.json")
d <- count(app, ref_d, cond_d); a <- count(app, ref_a, cond_a)
cat(sprintf("PREREGISTERED (default optimiser control): %d of %d\n", d[1], d[2]))
cat(sprintf("AMENDED (post hoc, score-polished reference): %d of %d\n", a[1], a[2]))
# planted defects: each must change the preregistered count
recs <- app$records; ids <- names(recs)
id1 <- ids[vapply(recs, function(r) identical(r$class, "FIT"), TRUE)][1]
p1 <- app; p1$records[[id1]]$fit$QE <- p1$records[[id1]]$fit$QE * (1 + 1e-6); p1$records[[id1]]$QE <- p1$records[[id1]]$QE * (1 + 1e-6)
p2 <- app; p2$records[[ids[2]]] <- NULL
p3 <- app; p3$records[[id1]]$class <- "REFUSE"
for (nm in c("p1_QE_1e-6", "p2_config_removed", "p3_class_flipped")) {
  pc <- tryCatch(count(get(sub("_.*", "", nm), inherits = FALSE), ref_d, cond_d), error = function(e) c(NA, NA))
  cat(sprintf("PLANT %s: %s of %s%s\n", nm, pc[1], pc[2], if (is.na(pc[1]) || pc[1] != d[1] || pc[2] != d[2]) "  DETECTED" else "  NOT DETECTED"))
}
