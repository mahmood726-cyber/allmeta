# Rscript packages.R - compares your installed packages with those this benchmark was developed against. Installs nothing.
want <- c(metafor="5.2-1", netmeta="3.6-1", meta="8.5-0", survival="3.8-6", mvmeta="1.0.3", metasens="1.5-3", RoBMA="5.0.0", lme4="2.0-1", RBesT="1.12-2",
  mixmeta="1.2.2", IPDfromKM="0.1.10", EValue="4.1.4", smaa="0.3-4", rpact="5.0.0", robumeta="2.1", ReplicationSuccess="1.3.3", puniform="0.2.8", poth="0.3-0",
  mvtnorm="1.4-1", metaBLUE="1.0.0", Matrix="1.7-5", mada="0.5.12", gsl="2.1-9", gsDesign="4.0.0", fragility="2.0", estmeansd="1.0.1", clubSandwich="0.7.0",
  brms="2.24.1", bayesmeta="3.5", jsonlite="2.0.0", dosresmeta="2.2.0", ggplot2="4.0.3", survRM2="1.0-5", weightr="2.0.2",
  # used by some scripts, NOT installed on the machine this was developed on, so there is no version to match:
  PublicationBias=NA, pimeta=NA, MuMIn=NA, metapower=NA, metamisc=NA, gmeta=NA, glmmTMB=NA, coxme=NA, aod=NA, Surrogate=NA)
have <- installed.packages()[, "Version"]
mine <- unname(have[names(want)])
d <- data.frame(package = names(want), developed_against = ifelse(is.na(want), "not installed", want), here = ifelse(is.na(mine), "MISSING", mine), row.names = NULL)
print(d, right = FALSE)
cat(R.version.string, "\n")
miss <- d$package[d$here == "MISSING"]
if (length(miss)) cat("To install the missing ones:\n  install.packages(c(", paste0('"', miss, '"', collapse = ", "), "))\n", sep = "")
