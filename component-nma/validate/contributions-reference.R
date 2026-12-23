# Reference data for the component-contribution check (see contributions-build.mjs for the order of the steps).
# Usage: Rscript contributions-reference.R out.json nma|linde
# 1. Ordinary networks (every treatment is one component): netmeta::netcontrib(method = "shortestpath") is the reference.
# 2. Component networks: the fitted design, and what netcontrib() does when it is given the component model.
suppressMessages({ library(netmeta); library(jsonlite) })
a <- commandArgs(TRUE)  # out.json, part (nma | linde)
T0 <- proc.time()[3]; tick <- function(m) cat(sprintf("%6.1fs %s\n", proc.time()[3] - T0, m))
load1 <- function(n) { e <- new.env(); data(list = n, package = "netmeta", envir = e); get(n, envir = e) }
nets <- list(
  Senn2013 = function() { d <- load1("Senn2013"); netmeta(TE, seTE, treat1.long, treat2.long, studlab, data = d, sm = "MD") },
  Franchini2012 = function() { d <- load1("Franchini2012")
    p <- pairwise(list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = d, studlab = Study)
    netmeta(p) },
  Woods2010 = function() { d <- load1("Woods2010"); netmeta(pairwise(treatment, event = r, n = N, studlab = author, data = d, sm = "OR")) },
  parkinson = function() { d <- load1("parkinson")
    netmeta(pairwise(list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), data = d, studlab = Study)) },
  Stowe2010 = function() { d <- load1("Stowe2010")
    netmeta(pairwise(list(t1, t2, t3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), studlab = study, data = d, sm = "MD")) },
  Gurusamy2011 = function() { d <- load1("Gurusamy2011"); netmeta(pairwise(treatment, death, n, studlab = study, data = d, sm = "OR"), warn = FALSE) },
  smokingcessation = function() { d <- load1("smokingcessation")
    netmeta(pairwise(list(treat1, treat2, treat3), event = list(event1, event2, event3), n = list(n1, n2, n3), data = d, sm = "OR")) }
)
design <- function(TE, w, X, comps, studlab) list(X = unname(X), w = w, y = TE, comps = comps, studies = studlab)
out <- list(netmeta = as.character(packageVersion("netmeta")), r = R.version.string, nma = list(), cnma = list())
if (a[2] == "nma") for (n in names(nets)) {
  x <- tryCatch(suppressWarnings(nets[[n]]()), error = function(e) { cat(n, "skipped:", conditionMessage(e), "\n"); NULL })
  if (is.null(x)) next
  ref <- x$trts[1]; comps <- x$trts[-1]
  X <- sapply(comps, function(t) (x$treat1 == t) - (x$treat2 == t))
  t0 <- proc.time()[3]
  cc <- netcontrib(x, method = "shortestpath", common = TRUE, random = FALSE)$common
  cat(n, "contrasts", nrow(X), "treatments", length(x$trts), "netcontrib seconds", proc.time()[3] - t0, "\n")
  out$nma[[n]] <- list(ref = ref, design = design(x$TE, 1 / x$seTE.adj.common^2, X, comps, x$studlab), rows = rownames(cc), cols = colnames(cc), contrib = unname(cc), sep = x$sep.trts)
}
addc <- function(name, x, off) {
  r <- tryCatch({ netcontrib(x); "ran" }, error = function(e) conditionMessage(e))
  cat(name, "contrasts", nrow(x$X.matrix), "components", length(x$comps), "| netcontrib on the component model:", r, "\n")
  for (m in c("common", "random")) {
    se <- x[[paste0("seTE.adj.", m)]]
    out$cnma[[paste(name, m)]] <<- list(off = off, comps = x$comps, beta = unname(x[[paste0("Comp.", m)]]), netcontrib = r)
  }
}
if (a[2] == "linde") {
d <- load1("Linde2016"); tick("data")
n1 <- suppressWarnings(netmeta(lnOR, selnOR, treat1, treat2, id, data = d, reference.group = "placebo", sm = "OR")); tick("netmeta")
nc <- netcomb(n1, inactive = "placebo"); tick("netcomb")
addc("Linde2016", nc, "placebo")
f15 <- function(x) format(x, digits = 15, trim = TRUE)
out$text <- c("study | treat1 | treat2 | TE | seTE", paste(d$id, d$treat1, d$treat2, f15(d$lnOR), f15(d$selnOR), sep = " | "))
}
if (a[2] == "hf") {
  d <- read.csv(a[3])
  w <- pairwise(treat = d$treat, event = d$acm_r, n = d$acm_n, studlab = d$studyid, sm = "RR")
  h <- discomb(w$TE, w$seTE, w$treat1, w$treat2, w$studlab, inactive = "PCO", sm = "RR")
  addc("HeartFailure additive", h, "PCO")
  C <- cbind(h$C.matrix, int_MS = h$C.matrix[, "MRA"] * h$C.matrix[, "RASi"])
  addc("HeartFailure MRA*RASi", discomb(w$TE, w$seTE, w$treat1, w$treat2, w$studlab, C.matrix = C, inactive = "PCO", sm = "RR"), "PCO")
}
write_json(out, a[1], digits = NA, auto_unbox = TRUE)
