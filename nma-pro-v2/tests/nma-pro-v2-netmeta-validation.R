# nma-pro-v2 vs netmeta: tau2, Q/df/I2, SE and CI of every contrast (the league table), prediction intervals,
# P-scores, SUCRA, node-splitting. Written 2026-12-23. Complements the per-module references
# (nmapro3..6_reference.R, secondary_reference.R, floor_reference.R); this one runs the whole network
# result on the same input for several estimators and several networks.
#   Rscript --no-environ nma-pro-v2-netmeta-validation.R nma-pro-v2-netmeta-validation.json   (run from nma-pro-v2/tests)
suppressPackageStartupMessages({library(netmeta); library(meta); library(jsonlite)})
a <- commandArgs(trailingOnly = TRUE)
out_file <- if (length(a)) a[1] else "nma-pro-v2-netmeta-validation.json"
L <- function(x) as.list(x)
senn <- read.csv("fixtures/nmapro3-senn2013-full.csv")
senn2 <- read.csv("fixtures/nmapro2-senn2013-2arm.csv")
smk <- read.csv("fixtures/nmapro3-smoking.csv")

# a seeded 6-treatment network of 18 two-arm studies (connected: a ring of A..F plus chords)
set.seed(20261223)
pairs <- rbind(c("A","B"),c("B","C"),c("C","D"),c("D","E"),c("E","F"),c("F","A"),c("A","C"),c("B","D"),c("C","E"),
               c("A","D"),c("B","E"),c("C","F"),c("A","B"),c("C","D"),c("E","F"),c("A","F"),c("B","C"),c("D","E"))
mu <- c(A = 0, B = -0.3, C = -0.5, D = 0.1, E = -0.8, F = 0.2)
sim <- data.frame(study = paste0("S", seq_len(nrow(pairs))), treat1 = pairs[,1], treat2 = pairs[,2], stringsAsFactors = FALSE)
sim$sei <- round(runif(nrow(sim), 0.12, 0.35), 3)
sim$yi <- round(mu[sim$treat1] - mu[sim$treat2] + rnorm(nrow(sim), 0, 0.18) + rnorm(nrow(sim), 0, sim$sei), 3)

one <- function(net, ref, label) {
  tr <- net$trts
  mat <- function(m) lapply(tr, function(i) setNames(lapply(tr, function(j) if (i == j) NULL else m[i, j]), tr)) |> setNames(tr)
  rk <- netrank(net, small.values = "desirable")
  rks <- netrank(net, small.values = "desirable", method = "SUCRA", nsim = 20000)
  o <- list(label = label, reference = ref, treatments = tr, tau2 = net$tau2, Q = net$Q, df = net$df.Q, pQ = net$pval.Q, I2 = net$I2,
            k = net$k, m = net$m,
            TE = mat(net$TE.random), seTE = mat(net$seTE.random), lower = mat(net$lower.random), upper = mat(net$upper.random),
            predLower = L(setNames(net$lower.predict[tr, ref], tr)), predUpper = L(setNames(net$upper.predict[tr, ref], tr)),
            pscore = L(rk$ranking.random), sucra = L(rks$ranking.random))
  o
}
nets <- list()
add <- function(key, net, ref, data_note) { nets[[key]] <<- one(net, ref, key); nets[[key]]$data <<- data_note }
for (m in c("DL", "REML", "ML")) {
  add(paste0("sim6_", m), netmeta(sim$yi, sim$sei, sim$treat1, sim$treat2, sim$study, sm = "MD", method.tau = m, reference.group = "A"), "A", "sim")
  add(paste0("senn2arm_", m), netmeta(senn2$yi, senn2$sei, senn2$treat1, senn2$treat2, senn2$study, sm = "MD", method.tau = m, reference.group = "plac"), "plac", "senn2")
}
add("senn_multiarm_DL", netmeta(senn$yi, senn$sei, senn$treat1, senn$treat2, senn$study, sm = "MD", method.tau = "DL", reference.group = "plac"), "plac", "senn")
ps <- pairwise(list(treat1, treat2), event = list(e1, e2), n = list(n1, n2), studlab = study, data = smk, sm = "OR")
add("smoking_OR_DL", netmeta(ps, method.tau = "DL", reference.group = "A"), "A", "smoking")

# node-splitting (back-calculation), DL, on the simulated and two-arm Senn networks
ns <- function(net) {
  s <- netsplit(net, method = "Back-calculation")
  d <- data.frame(comp = s$comparison, direct = s$direct.random$TE, seDirect = s$direct.random$seTE, indirect = s$indirect.random$TE,
                  seIndirect = s$indirect.random$seTE, diff = s$compare.random$TE, seDiff = s$compare.random$seTE, p = s$compare.random$p,
                  stringsAsFactors = FALSE)
  d
}
splits <- list(sim6_DL = ns(netmeta(sim$yi, sim$sei, sim$treat1, sim$treat2, sim$study, sm = "MD", method.tau = "DL", reference.group = "A")),
               senn2arm_DL = ns(netmeta(senn2$yi, senn2$sei, senn2$treat1, senn2$treat2, senn2$study, sm = "MD", method.tau = "DL", reference.group = "plac")))
res <- list(versions = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta")), meta = as.character(packageVersion("meta"))),
            inputs = list(sim = sim), nets = nets, splits = splits)
writeLines(toJSON(res, auto_unbox = TRUE, digits = I(15), na = "null", null = "null"), out_file)
cat("wrote", out_file, "\n")
