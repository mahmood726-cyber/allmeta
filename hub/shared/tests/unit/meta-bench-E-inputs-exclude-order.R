# Reference for meta-bench-E-inputs-exclude-order.test.mjs (register rows 38, 70, 71, 72, 106 of the audit of R package meta).
# Run in webR: meta 8.3-0, metafor 4.8-0, R 4.5.1. Prints one JSON line.
# The correct values are made WITHOUT subset=/exclude=/sortvar=: the data frame is cut and ordered by hand first.
suppressMessages(library(meta)); options(warn = -1)
set.seed(1); K <- 9
Dat <- data.frame(study = paste0("S", 1:K), g = rep(c("a", "b", "c"), each = 3), x = round(rnorm(K), 2),
  y = c(.3, -.2, .5, .1, .45, -.4, .8, .22, .05), se = c(.2, .3, .15, .25, .1, .35, .28, .2, .18))
f <- function(v) paste0("[", paste(ifelse(is.na(v), "null", formatC(v, digits = 17, format = "g")), collapse = ","), "]")
s <- function(v) paste0("[", paste0("\"", v, "\"", collapse = ","), "]")
cum <- function(d) { te <- se <- t2 <- numeric(0)
  for (j in seq_len(nrow(d))) { m <- metagen(y, se, data = d[1:j, ], method.tau = "DL"); te[j] <- m$TE.random; se[j] <- m$seTE.random; t2[j] <- m$tau2 }
  list(lab = d$study, te = te, se = se, tau2 = t2) }
one <- function(excl, desc = FALSE) { d <- Dat[setdiff(1:K, excl), ]; d <- d[order(d$x, decreasing = desc), ]; r <- cum(d)
  paste0("{\"exclude\":", f(excl), ",\"desc\":", tolower(desc), ",\"labels\":", s(r$lab), ",\"te\":", f(r$te), ",\"se\":", f(r$se), ",\"tau2\":", f(r$tau2), "}") }
grp <- function(excl) { d <- Dat[setdiff(1:K, excl), ]; gs <- sort(unique(d$g))
  r <- lapply(gs, function(g) metagen(y, se, data = d[d$g == g, ], method.tau = "DL")); o <- metagen(y, se, data = d, method.tau = "DL")
  paste0("{\"exclude\":", f(excl), ",\"groups\":", s(gs), ",\"k\":", f(sapply(r, function(m) m$k)), ",\"te\":", f(sapply(r, function(m) m$TE.random)),
    ",\"se\":", f(sapply(r, function(m) m$seTE.random)), ",\"overall_te\":", f(o$TE.random), ",\"overall_se\":", f(o$seTE.random), "}") }
# what meta itself does with the same requests (the register's checks)
a <- metagen(y, se, data = Dat, studlab = study, subset = c(9, 1, 4))
r38 <- sub("Adding (S.).*", "\\1", metacum(a, sortvar = x)$studlab); r38 <- r38[grepl("^S", r38)]
want38 <- Dat$study[c(9, 1, 4)][order(Dat$x[c(9, 1, 4)])]
msg <- function(e) tryCatch({ force(e); "no error" }, error = function(z) conditionMessage(z))
cat("JSON{\"meta\":\"", as.character(packageVersion("meta")), "\",\"x\":", f(Dat$x), ",\"y\":", f(Dat$y), ",\"se\":", f(Dat$se), ",\"study\":", s(Dat$study), ",\"g\":", s(Dat$g),
  ",\"cumulative\":[", paste(c(one(integer(0)), one(5), one(c(1, 9)), one(c(2, 3, 7), TRUE), one(c(1, 2, 3, 4))), collapse = ","), "]",
  ",\"subgroup\":[", paste(c(grp(integer(0)), grp(5), grp(c(1, 9)), grp(c(1, 2))), collapse = ","), "]",
  ",\"meta_row38_order\":", s(r38), ",\"meta_row38_correct\":", s(want38),
  ",\"meta_row70\":\"", msg(metagen(y, se, data = Dat, subset = c(TRUE, NA, rep(TRUE, 7)))), "\"",
  ",\"meta_row71\":\"", msg(metagen(y, se, data = Dat, exclude = c(TRUE, NA, rep(FALSE, 7)))), "\"",
  ",\"meta_row72\":\"", msg(metagen(y, se, data = Dat, exclude = 20)), "\"",
  ",\"meta_row106_k_subset\":", metagen(y, se, data = Dat, subset = c(TRUE, FALSE))$k, ",\"meta_row106_k_exclude\":", metagen(y, se, data = Dat, exclude = c(TRUE, FALSE))$k, "}\n", sep = "")
