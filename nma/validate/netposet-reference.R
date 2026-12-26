# Partial order of treatments over several outcomes: R reference for nma/netposet-panel.js.
#
#   Rscript netposet-reference.R > out.txt ; node netposet-reference-build.mjs out.txt
#
# For each ranking matrix (treatments in rows, outcomes in columns, P-scores or SUCRA values): netmeta::netposet()
# (M = "is at least as good on every outcome", M0 = M with the paths through a third treatment removed, O = number of
# treatments each one is at least as good as / is beaten by), and prcomp(P, scale = TRUE), which plot.netposet(type =
# "biplot") draws for more than two outcomes. Cases: the two matrices of the netposet help page (Ribassin-Majed et al.
# 2017), P-scores of five outcomes of Linde2015 computed with netmeta as in the help page, and constructed matrices
# (random, rounded so that ties occur, identical rows, missing values, chains, values at 0 and 1, wrong input).
suppressMessages(library(netmeta))
num <- function(x) if (is.null(x) || length(x) == 0 || is.na(x)) "null" else sprintf("%.17g", x)
J <- function(x) { if (is.null(x)) return("null")
  if (is.matrix(x)) return(paste0("[", paste(apply(x, 1, function(r) paste0("[", paste(vapply(r, num, ""), collapse = ","), "]")), collapse = ","), "]"))
  if (is.list(x)) return(paste0("{", paste(vapply(names(x), function(n) paste0('"', n, '":', J(x[[n]])), ""), collapse = ","), "}"))
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', gsub("[\r\n]+", " ", x)), '"'); return(if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]")) }
  if (is.logical(x)) return(if (length(x) == 1) (if (is.na(x)) "null" else if (x) "true" else "false") else paste0("[", paste(ifelse(x, "true", "false"), collapse = ","), "]"))
  if (length(x) == 1) num(x) else paste0("[", paste(vapply(x, num, ""), collapse = ","), "]") }
out <- function(tag, x) cat(tag, " ", J(x), "\n", sep = "")
out("ALMNPINFO", list(R = R.version.string, netmeta = as.character(packageVersion("netmeta"))))

one <- function(id, P, note = "") {
  rec <- list(id = id, note = note, n = nrow(P), o = ncol(P), P = unname(as.matrix(P)), treatments = as.character(rownames(P)), outcomes = as.character(colnames(P)))
  w <- character(0)
  r <- tryCatch(withCallingHandlers(netposet(P), warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") }), error = function(e) e)
  if (inherits(r, "error")) rec$error <- conditionMessage(r) else {
    rec$M <- unname(r$M.common); rec$M0 <- unname(r$M0.common); rec$inferior <- unname(r$O.common[1, ]); rec$superior <- unname(r$O.common[2, ])
    rec$printed <- paste(capture.output(print(r)), collapse = "|")
    rec$plot <- tryCatch({ pdf(NULL); on.exit(dev.off()); plot(r); if (ncol(P) > 2) plot(r, "biplot"); "ok" }, error = function(e) conditionMessage(e))
  }
  if (length(w)) rec$warnings <- w
  pc <- tryCatch(prcomp(P, scale = TRUE), error = function(e) e)
  if (inherits(pc, "error")) rec$pc.error <- conditionMessage(pc) else { rec$pc.x <- unname(pc$x); rec$pc.sdev <- pc$sdev; rec$pc.rotation <- unname(pc$rotation); rec$pc.center <- unname(pc$center); rec$pc.scale <- unname(pc$scale) }
  out("ALMNPCASE", rec)
}
named <- function(P) { rownames(P) <- LETTERS[seq_len(nrow(P))]; colnames(P) <- paste0("O", seq_len(ncol(P))); P }

# 1. the ranking matrix of the help page
ps <- data.frame(OS = c(15, 33, 63, 70, 96, 28, 45) / 100, PFS = c(4, 46, 79, 52, 94, 36, 39) / 100, LC = c(9, 27, 47, 37, 82, 58, 90) / 100, DC = c(16, 76, 95, 48, 72, 32, 10) / 100)
rownames(ps) <- c("RT", "IC-RT", "IC-CRT", "CRT", "CRT-AC", "RT-AC", "IC-RT-AC")
one("help: Ribassin-Majed 2017, four outcomes", ps); one("help: Ribassin-Majed 2017, OS and PFS", ps[, 1:2]); one("help: Ribassin-Majed 2017, OS, PFS, LC", ps[, 1:3])

# 2. Linde2015, five outcomes, as on the help page (P-scores from netmeta)
trts <- c("TCA", "SSRI", "SNRI", "NRI", "Low-dose SARI", "NaSSa", "rMAO-A", "Hypericum", "Placebo")
fit <- function(e, sv, data = Linde2015) { pw <- eval(substitute(pairwise(treat = list(treatment1, treatment2, treatment3), event = E, n = list(n1, n2, n3), studlab = id, data = data, sm = "OR"), list(E = e)))
  netmeta(pw, common = FALSE, seq = trts, ref = "Placebo", small.values = sv) }
nm <- list(fit(quote(list(resp1, resp2, resp3)), "undesirable"), fit(quote(list(remi1, remi2, remi3)), "undesirable"), fit(quote(list(loss1, loss2, loss3)), "desirable"),
  fit(quote(list(loss.ae1, loss.ae2, loss.ae3)), "desirable", subset(Linde2015, id != 55)), fit(quote(list(ae1, ae2, ae3)), "desirable"))
oc <- c("Early response", "Early remission", "Lost to follow-up", "Lost to follow-up due to AEs", "Adverse events (AEs)")
po <- netposet(nm[[1]], nm[[2]], nm[[3]], nm[[4]], nm[[5]], outcomes = oc)
one("Linde2015, five outcomes, random effects P-scores", po$P.random); one("Linde2015, five outcomes, common effect P-scores", po$P.common)
one("Linde2015, early response and remission", po$P.random[, 1:2]); one("Linde2015, response and adverse events", po$P.random[, c(1, 5)])
# the matrix route gives what the netmeta route gives
out("ALMNPSAME", list(same = isTRUE(all.equal(unname(netposet(po$P.random)$M0.common), unname(po$M0.random))) && isTRUE(all.equal(unname(netposet(po$P.common)$M0.common), unname(po$M0.common)))))

# 3. constructed matrices
set.seed(20261216)
for (n in c(2, 3, 4, 5, 6, 8, 10, 12)) for (o in 2:5) for (digits in c(2, 1)) {
  P <- named(matrix(round(runif(n * o), digits), n, o)); one(sprintf("random n=%d o=%d rounded to %d", n, o, digits), P) }
for (n in c(4, 7)) for (o in c(2, 4)) {   # positively related outcomes: long chains
  b <- runif(n); P <- named(matrix(pmin(1, pmax(0, round(b + matrix(rnorm(n * o, 0, 0.08), n, o), 2))), n, o)); one(sprintf("related outcomes n=%d o=%d", n, o), P) }
ch <- named(cbind(seq(0.1, 0.9, length.out = 6), seq(0.2, 0.8, length.out = 6), seq(0, 1, length.out = 6))); one("chain: same order on every outcome", ch)
one("antichain: opposite order on two outcomes", named(cbind(c(0.1, 0.3, 0.5, 0.7, 0.9), c(0.9, 0.7, 0.5, 0.3, 0.1))))
one("all values equal", named(matrix(0.5, 4, 3)))
P <- named(cbind(c(0.9, 0.9, 0.5, 0.2), c(0.8, 0.8, 0.4, 0.3))); one("two identical treatments at the top", P, "A and B have the same values on every outcome")
P <- named(cbind(c(0.9, 0.5, 0.5, 0.2), c(0.8, 0.4, 0.4, 0.3))); one("two identical treatments in the middle", P)
P <- named(cbind(c(0.9, 0.5, 0.5, 0.5, 0.2), c(0.8, 0.4, 0.4, 0.4, 0.3), c(0.7, 0.6, 0.6, 0.6, 0.1))); one("three identical treatments in the middle", P)
P <- named(cbind(c(0.9, 0.9, 0.5, 0.2, 0.2), c(0.8, 0.8, 0.4, 0.3, 0.3))); one("identical pairs at the top and at the bottom", P)
P <- named(cbind(c(0.9, 0.7, 0.7, 0.2), c(0.8, 0.6, 0.5, 0.3))); one("tie on one outcome only", P)
P <- named(cbind(c(0.1 + 0.2, 0.3, 0.1), c(0.6, 0.6, 0.2))); one("0.1 + 0.2 against 0.3: equal as decimals, unequal as doubles", P)
P <- named(cbind(c(0.9, NA, 0.5, 0.2), c(0.8, 0.6, 0.4, 0.3))); one("one missing value", P)
P <- named(cbind(c(0.9, NA, 0.5, 0.2), c(0.8, NA, 0.4, 0.3), c(0.7, NA, 0.6, 0.1))); one("a treatment missing on every outcome", P)
one("values at 0 and 1", named(cbind(c(1, 0, 0.5, 1), c(1, 0, 0.5, 0), c(1, 0, 0.5, 0.5))))
one("two treatments", named(cbind(c(0.7, 0.3), c(0.6, 0.4)))); one("two treatments, conflicting", named(cbind(c(0.7, 0.3), c(0.4, 0.6))))
one("one treatment", named(matrix(c(0.5, 0.5), 1, 2))); one("one outcome", named(matrix(c(0.2, 0.5, 0.8), 3, 1)))
one("a value above 1", named(cbind(c(0.2, 1.5, 0.8), c(0.2, 0.5, 0.8)))); one("a negative value", named(cbind(c(0.2, -0.1, 0.8), c(0.2, 0.5, 0.8))))
one("percentages instead of proportions", named(cbind(c(15, 33, 63), c(4, 46, 79))))
one("an outcome with the same value for all", named(cbind(c(0.2, 0.5, 0.8), c(0.5, 0.5, 0.5), c(0.3, 0.9, 0.1))))
P <- cbind(c(0.2, 0.5, 0.8), c(0.6, 0.5, 0.1)); one("no names", P)
cat("ALMNPDONE\n")
