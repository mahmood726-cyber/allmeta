# Brute force with metafor: how many risk-of-bias ratings must cross the exclusion line before the restricted
# meta-analysis changes its conclusion, and how likely is a change if each rating crosses with probability d?
# Analyses and rules were fixed before running. Rscript gen_reference.R > reference.json
suppressPackageStartupMessages({library(metafor); library(metadat); library(jsonlite)})
# metafor stops at a tau2 change of 1e-5 by default, which moves a limit by up to 2e-4 here; tightened.
concl <- function(y, v, test) {
  m <- tryCatch(rma(y, v, method = "REML", test = if (test == "z") "z" else "adhoc", control = list(threshold = 1e-10, maxiter = 1000)),
    error = function(e) rma(y, v, method = "REML", test = if (test == "z") "z" else "adhoc", control = list(stepadj = .5, threshold = 1e-10, maxiter = 5000)))
  list(c = if (m$ci.lb > 0) 1 else if (m$ci.ub < 0) -1 else 0, mu = c(m$beta), lo = m$ci.lb, hi = m$ci.ub) }
one <- function(name, y, v, keep, test, d = .1, full = length(y) <= 10) {
  k <- length(y); base <- concl(y[keep], v[keep], test); frag <- NA; first <- NULL
  for (m in 1:min(k, 3)) { cb <- combn(k, m); hit <- apply(cb, 2, function(i) { q <- keep; q[i] <- !q[i]; sum(q) >= 2 && concl(y[q], v[q], test)$c != base$c })
    if (any(hit)) { frag <- m; first <- lapply(which(hit), function(j) as.list(cb[, j])); break } }
  p <- NA; pn <- NA
  if (full) { p <- 0; pn <- 0; for (b in 0:(2^k - 1)) { t <- bitwAnd(b, 2^(0:(k - 1))) > 0; q <- xor(keep, t); w <- d^sum(t) * (1 - d)^(k - sum(t))
    if (sum(q) < 2) pn <- pn + w else if (concl(y[q], v[q], test)$c != base$c) p <- p + w } }
  all <- concl(y, v, test)
  list(name = name, test = test, y = y, v = v, keep = keep, all = all, base = base, fragility = frag, sets = first, d = d, pChange = p, pNone = pn) }
D <- list(); add <- function(name, y, v, keep) { ok <- !is.na(y) & !is.na(v); if (sum(keep[ok]) >= 2 && any(!keep[ok])) D[[length(D) + 1]] <<- list(name, y[ok], v[ok], keep[ok]) }
es <- function(a, n1, c, n2) escalc("RR", ai = a, n1i = n1, ci = c, n2i = n2, add = .5, to = "only0", drop00 = TRUE)
x <- dat.chiarito2020
for (o in c("mi", "stroke", "death", "vdeath")) { e <- es(x[[paste0("p2y12.", o)]], x$p2y12.total, x[[paste0("aspirin.", o)]], x$aspirin.total)
  add(paste0("chiarito2020 ", o, ", low only"), c(e$yi), c(e$vi), x$rob.overall == "low risk") }
x <- dat.karner2014; R <- as.matrix(x[, grep("^rob", names(x))])
for (o in c("exa", "hospi", "deaths", "sae", "dropout")) { e <- es(x[[paste0("tiotropium.", o)]], x$tiotropium.total, x[[paste0("placebo.", o)]], x$placebo.total)
  add(paste0("karner2014 ", o, ", exclude any high"), c(e$yi), c(e$vi), rowSums(R == "high") == 0)
  add(paste0("karner2014 ", o, ", all low"), c(e$yi), c(e$vi), rowSums(R != "low") == 0) }
x <- dat.damico2009; e <- es(x$xt, x$nt, x$xc, x$nc)
add("damico2009, concealed only", c(e$yi), c(e$vi), x$conceal == 1); add("damico2009, blinded only", c(e$yi), c(e$vi), x$blind == 1)
x <- dat.bassler2004; e <- es(x$Ee, x$Ne, x$Ec, x$Nc); b <- as.character(x$blind); message(paste(b, collapse = " | "))
add("bassler2004, blinded only", c(e$yi), c(e$vi), grepl("^adequate", tolower(b)))
out <- unlist(lapply(D, function(a) lapply(c("z", "hk"), function(t) one(a[[1]], a[[2]], a[[3]], a[[4]], t))), recursive = FALSE)
cat(toJSON(list(R = R.version.string, metafor = as.character(packageVersion("metafor")), data = out), digits = 12, auto_unbox = TRUE, pretty = FALSE, na = "null"))
