# Synthetic arm counts only. Regenerate from the repository root with Rscript.
cases <- list()
local({
library(netmeta)
d <- data.frame(
  studlab = c("s4", "s4", "s4", "s3", "s3", "s2", "s2", "s1", "s1"),
  treat = c("T01 C", "T02 B", "T03 A", "T01 C", "T03 A", "T01 C", "T02 B", "T02 B", "T03 A"),
  event = c(3, 5, 1, 6, 2, 5, 3, 4, 0),
  n = c(100, 100, 100, 115, 90, 100, 120, 110, 100))
p <- pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR")
nb <- netmetabin(p, method = "MH", cc.pooled = FALSE)
print(nb, digits = 4)
nb$TE.common; nb$seTE.common   # log odds ratios (row against column) and standard errors
nb$Q.inconsistency; nb$df.Q.inconsistency; nb$pval.Q.inconsistency

cases[[length(cases) + 1]] <<- list(id="triangle-cc0", ccPooled=FALSE, arms=list(list("s4", "T01 C", 3, 100),list("s4", "T02 B", 5, 100),list("s4", "T03 A", 1, 100),list("s3", "T01 C", 6, 115),list("s3", "T03 A", 2, 90),list("s2", "T01 C", 5, 100),list("s2", "T02 B", 3, 120),list("s1", "T02 B", 4, 110),list("s1", "T03 A", 0, 100)), r=list(trts=rownames(nb$TE.common), TE=nb$TE.common, seTE=nb$seTE.common, Q=nb$Q.inconsistency, df=nb$df.Q.inconsistency))
})
local({
library(netmeta)
d <- data.frame(
  studlab = c("s4", "s4", "s4", "s3", "s3", "s2", "s2", "s1", "s1"),
  treat = c("T01 C", "T02 B", "T03 A", "T01 C", "T03 A", "T01 C", "T02 B", "T02 B", "T03 A"),
  event = c(3, 5, 1, 6, 2, 5, 3, 4, 0),
  n = c(100, 100, 100, 115, 90, 100, 120, 110, 100))
p <- pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR")
nb <- netmetabin(p, method = "MH", cc.pooled = TRUE)
print(nb, digits = 4)
nb$TE.common; nb$seTE.common   # log odds ratios (row against column) and standard errors
nb$Q.inconsistency; nb$df.Q.inconsistency; nb$pval.Q.inconsistency

cases[[length(cases) + 1]] <<- list(id="triangle-cc1", ccPooled=TRUE, arms=list(list("s4", "T01 C", 3, 100),list("s4", "T02 B", 5, 100),list("s4", "T03 A", 1, 100),list("s3", "T01 C", 6, 115),list("s3", "T03 A", 2, 90),list("s2", "T01 C", 5, 100),list("s2", "T02 B", 3, 120),list("s1", "T02 B", 4, 110),list("s1", "T03 A", 0, 100)), r=list(trts=rownames(nb$TE.common), TE=nb$TE.common, seTE=nb$seTE.common, Q=nb$Q.inconsistency, df=nb$df.Q.inconsistency))
})
local({
library(netmeta)
d <- data.frame(
  studlab = c("t5", "t5", "t4", "t4", "t3", "t3", "t2", "t2", "t1", "t1"),
  treat = c("T01 C", "T03 A", "T02 B", "T03 A", "T01 C", "T03 A", "T01 C", "T02 B", "T02 B", "T03 A"),
  event = c(3, 1, 4, 2, 6, 3, 4, 0, 5, 1),
  n = c(95, 105, 100, 100, 115, 90, 100, 120, 110, 100))
p <- pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR")
nb <- netmetabin(p, method = "MH", cc.pooled = FALSE)
print(nb, digits = 4)
nb$TE.common; nb$seTE.common   # log odds ratios (row against column) and standard errors
nb$Q.inconsistency; nb$df.Q.inconsistency; nb$pval.Q.inconsistency

cases[[length(cases) + 1]] <<- list(id="replicated-cc0", ccPooled=FALSE, arms=list(list("t5", "T01 C", 3, 95),list("t5", "T03 A", 1, 105),list("t4", "T02 B", 4, 100),list("t4", "T03 A", 2, 100),list("t3", "T01 C", 6, 115),list("t3", "T03 A", 3, 90),list("t2", "T01 C", 4, 100),list("t2", "T02 B", 0, 120),list("t1", "T02 B", 5, 110),list("t1", "T03 A", 1, 100)), r=list(trts=rownames(nb$TE.common), TE=nb$TE.common, seTE=nb$seTE.common, Q=nb$Q.inconsistency, df=nb$df.Q.inconsistency))
})
local({
library(netmeta)
d <- data.frame(
  studlab = c("t5", "t5", "t4", "t4", "t3", "t3", "t2", "t2", "t1", "t1"),
  treat = c("T01 C", "T03 A", "T02 B", "T03 A", "T01 C", "T03 A", "T01 C", "T02 B", "T02 B", "T03 A"),
  event = c(3, 1, 4, 2, 6, 3, 4, 0, 5, 1),
  n = c(95, 105, 100, 100, 115, 90, 100, 120, 110, 100))
p <- pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR")
nb <- netmetabin(p, method = "MH", cc.pooled = TRUE)
print(nb, digits = 4)
nb$TE.common; nb$seTE.common   # log odds ratios (row against column) and standard errors
nb$Q.inconsistency; nb$df.Q.inconsistency; nb$pval.Q.inconsistency

cases[[length(cases) + 1]] <<- list(id="replicated-cc1", ccPooled=TRUE, arms=list(list("t5", "T01 C", 3, 95),list("t5", "T03 A", 1, 105),list("t4", "T02 B", 4, 100),list("t4", "T03 A", 2, 100),list("t3", "T01 C", 6, 115),list("t3", "T03 A", 3, 90),list("t2", "T01 C", 4, 100),list("t2", "T02 B", 0, 120),list("t1", "T02 B", 5, 110),list("t1", "T03 A", 1, 100)), r=list(trts=rownames(nb$TE.common), TE=nb$TE.common, seTE=nb$seTE.common, Q=nb$Q.inconsistency, df=nb$df.Q.inconsistency))
})
jsonlite::write_json(list(netmeta=as.character(packageVersion("netmeta")), cases=cases), "hub/shared/tests/unit/rbug-nm-comp-netmetabin-shuffled-r.json", digits=16, auto_unbox=TRUE, matrix="rowmajor")
