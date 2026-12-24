# Prelude: native R uses installed packages; webR (cloud) sources clubSandwich 0.7.1 code.
if (file.exists("/host/rh/load_cs.R")) { source("/host/rh/load_cs.R")
} else { suppressPackageStartupMessages({library(metafor); library(clubSandwich); library(robumeta); library(nlme)}); data(corrdat, package="robumeta"); data(hierdat, package="robumeta") }
options(width=220, digits=7)
sg <- function(x) format(signif(as.numeric(x),6))
