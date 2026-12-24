# Second native run. Rscript -e "HERE <- '<folder>'; source(file.path(HERE, 'run2.R'))" > out/run2.out 2>&1
suppressPackageStartupMessages({library(robumeta); library(clubSandwich)})
cat("== exported rve-meta R scripts with awkward predictor names ==\n")
for (f in sort(list.files(file.path(HERE, "exp"), full.names = TRUE))) { cat(basename(f), "\n"); tryCatch(source(f), error = function(e) cat("ERROR", conditionMessage(e), "\n")) }
cat("== small-units HIER reference (JSON written to rbug-robu-rve-hier-units.native.json) ==\n")
sink(file.path(HERE, "rbug-robu-rve-hier-units.native.json")); tryCatch(source(file.path(HERE, "rbug-robu-rve-hier-units.R")), error = function(e) cat("ERROR", conditionMessage(e), "\n")); sink()
cat("== row 1 simulation, homogeneous effects (tau = omega = 0), 1000 replicates ==\n")
Sys.setenv(NREP = "1000", SIMTAU = "0"); source(file.path(HERE, "sim_row1.R"))
cat("DONE run2.R\n")
