# Part 1 data: list every dated metadat dataset, build one row per study for the eligible ones, name the excluded.
#   Rscript benchmark/beyond-r/living-anytime/derive.R   (run from the repository root)
suppressMessages({library(metafor); library(metadat); library(jsonlite)})
here <- "benchmark/beyond-r/living-anytime/"
items <- data(package = "metadat")$results[, "Item"]
yearish <- function(x) { x <- as.character(x); ok <- !is.na(x); length(x) > 0 && mean(ok & grepl("^(19[0-9]{2}|20[0-2][0-9])([^0-9]|$)", x)) >= 0.8 }
cand <- list(); notdf <- c()
for (n in items) { d <- get(n); if (!is.data.frame(d)) { notdf <- c(notdf, n); next }
  cols <- names(d)[vapply(d, yearish, TRUE)]; if (length(cols)) cand[[n]] <- list(rows = nrow(d), dateColumns = cols) }

or <- function(d, a, n1, c, n2) escalc(measure = "OR", ai = d[[a]], n1i = d[[n1]], ci = d[[c]], n2i = d[[n2]])
smd <- function(d, m1, s1, n1, m2, s2, n2) escalc(measure = "SMD", m1i = d[[m1]], sd1i = d[[s1]], n1i = d[[n1]], m2i = d[[m2]], sd2i = d[[s2]], n2i = d[[n2]])
giv <- function(y, v) data.frame(yi = y, vi = v)
E <- list(
  dat.anand1999 = list("logratio", "study", "year", function(d) { x <- or(d, "ai", "n1i", "ci", "n2i"); x$yi[duplicated(paste(d$study, d$year))] <- NA; x }), # multi-arm trials share a control group: first comparison kept
  dat.bangertdrowns2004 = list("smd", "author", "year", function(d) giv(d$yi, d$vi)),
  dat.baskerville2012 = list("smd", "author", "year", function(d) giv(d$smd, d$se^2)),
  dat.bcg = list("logratio", "author", "year", function(d) escalc(measure = "OR", ai = tpos, bi = tneg, ci = cpos, di = cneg, data = d)),
  dat.chiarito2020 = list("logratio", "study", "year", function(d) or(d, "p2y12.mi", "p2y12.total", "aspirin.mi", "aspirin.total")),
  dat.collins1985a = list("logratio", "trial", "year", function(d) or(d, "b.xti", "nti", "b.xci", "nci")),
  dat.collins1985b = list("logratio", "author", "year", function(d) or(d, "pre.xti", "pre.nti", "pre.xci", "pre.nci")),
  dat.curtin2002 = list("smd", "author", "year", function(d) { g <- d$mean / (d$SE * sqrt(d$N)); giv(g, 1 / d$N + g^2 / (2 * d$N)) }),
  dat.damico2009 = list("logratio", "study", "year", function(d) or(d, "xt", "nt", "xc", "nc")),
  dat.dorn2007 = list("logratio", "study", "year", function(d) or(d, "x.a", "n.a", "x.p", "n.p")),
  dat.gibson2002 = list("smd", "author", "year", function(d) smd(d, "m1i", "sd1i", "n1i", "m2i", "sd2i", "n2i")),
  dat.greenland1992 = list("logratio", "author", "year", function(d) giv(10 * d$b, (10 * d$SE)^2)),
  dat.hackshaw1998 = list("logratio", "author", "year", function(d) giv(d$yi, d$vi)),
  dat.kalaian1996 = list("smd", "study", "year", function(d) giv(ifelse(d$outcome == "verbal", d$yi, NA), d$vi)),
  dat.karner2014 = list("logratio", "study", "year", function(d) or(d, "tiotropium.exa", "tiotropium.total", "placebo.exa", "placebo.total")),
  dat.laopaiboon2015 = list("logratio", "author", "year", function(d) or(d, "ai", "n1i", "ci", "n2i")),
  dat.lau1992 = list("logratio", "trial", "year", function(d) or(d, "ai", "n1i", "ci", "n2i")),
  dat.lee2004 = list("logratio", "study", "year", function(d) or(d, "ai", "n1i", "ci", "n2i")),
  dat.li2007 = list("logratio", "study", "year", function(d) or(d, "ai", "n1i", "ci", "n2i")),
  dat.linde2005 = list("logratio", "study", "year", function(d) or(d, "ai", "n1i", "ci", "n2i")),
  dat.molloy2014 = list("z", "authors", "year", function(d) escalc(measure = "ZCOR", ri = d$ri, ni = d$ni)),
  dat.moore1998 = list("logratio", "author", "year", function(d) or(d, "Ee", "Ne", "Ec", "Nc")),
  dat.nielweise2007 = list("logratio", "author", "year", function(d) or(d, "ai", "n1i", "ci", "n2i")),
  dat.nielweise2008 = list("logratio", "authors", "year", function(d) escalc(measure = "IRR", x1i = d$x1i, t1i = d$t1i, x2i = d$x2i, t2i = d$t2i)),
  dat.nissen2007 = list("logratio", "study", "start", function(d) or(d, "treat.infarction", "treat.total", "cont.infarction", "cont.total")),
  dat.poole2003 = list("smd", "author", "year", function(d) smd(d, "Me", "Se", "Ne", "Mc", "Sc", "Nc")),
  dat.raudenbush1985 = list("smd", "author", "year", function(d) giv(d$yi, d$vi)),
  dat.spooner2002 = list("smd", "author", "year", function(d) smd(d, "Me", "Se", "Ne", "Mc", "Sc", "Nc")))
X <- c(
  dat.anker2025 = "C: 6 studies", dat.bauer2002 = "C: 5 studies", dat.steurer2006 = "C: 4 studies", dat.hart1999 = "C: 6 studies",
  dat.berkey1998 = "C: 5 trials, two outcomes each", dat.berkey1998r = "C: 5 trials, two outcomes each",
  dat.assink2016 = "B: 100 estimates nested in 17 studies", dat.bakdash2021 = "B: 678 estimates nested in studies",
  dat.bornmann2007 = "B: 66 estimates nested in 21 studies", dat.bourassa1996 = "B: several overlapping samples per study",
  dat.crede2010 = "B: several samples per study", dat.knapp2017 = "B: several tasks and groups per study",
  dat.konstantopoulos2011 = "B: schools clustered in districts that share one year", dat.lehmann2018 = "B: several estimates per paper",
  dat.obrien2003 = "B: several dose groups per study", dat.demir2022 = "A: reliability coefficients, no null value; several per study",
  dat.baker2009 = "B: treatment network, arm-level", dat.hasselblad1998 = "B: treatment network, arm-level",
  dat.linde2015 = "B: treatment network", dat.linde2016 = "B: treatment network, arm-level",
  dat.crisafulli2020 = "A: single-arm prevalence", dat.feng2019 = "A: single-arm prevalence", dat.debruin2009 = "A: single-arm proportion",
  dat.kearon1998 = "A: diagnostic accuracy", dat.rivera2025 = "A: diagnostic accuracy",
  dat.roever2022 = "A: single-arm toxicity by dose", dat.ursino2021 = "A: single-arm toxicity by dose",
  dat.lloyd2010 = "A: change from baseline in single arms", dat.curtis1998 = "B: several species per paper",
  dat.colditz1994 = "D: the same 13 trials as dat.bcg", dat.egger2001 = "D: magnesium in heart attack, trials also in dat.li2007")
un <- setdiff(names(cand), c(names(E), names(X))); if (length(un)) stop("candidates without a decision: ", paste(un, collapse = ", "))
gone <- setdiff(names(E), names(cand)); if (length(gone)) stop("not a candidate: ", paste(gone, collapse = ", "))

out <- list(); excl <- as.list(X[names(X) %in% names(cand)])
for (n in names(E)) { e <- E[[n]]; d <- as.data.frame(get(n)); es <- e[[4]](d); date <- as.character(d[[e[[3]]]])
  r <- data.frame(label = trimws(as.character(d[[e[[2]]]])), date = date, yi = as.numeric(es$yi), vi = as.numeric(es$vi))
  r <- r[is.finite(r$yi) & is.finite(r$vi) & r$vi > 0 & !is.na(r$date) & grepl("^(19|20)[0-9]{2}", r$date), ]
  key <- ifelse(grepl("^[0-9]{4}-[0-9]{2}", r$date), substr(r$date, 1, 7), substr(r$date, 1, 4)); suffix <- sub("^[0-9]{4}(-[0-9]{2})?(-[0-9]{2})?", "", r$date)
  r <- r[order(key, suffix, method = "radix"), ]; r$date <- sort(key, method = "radix")
  if (nrow(r) < 8) { excl[[n]] <- paste0("C: ", nrow(r), " studies with a date and an estimable effect"); next }
  k <- nrow(r); f <- rma(yi, vi, data = r, method = "REML", control = list(maxiter = 10000, threshold = 1e-10))
  cu <- cumul(f); hk <- rma(yi, vi, data = r, method = "REML", test = "adhoc", control = list(maxiter = 10000, threshold = 1e-10))
  out[[n]] <- list(scale = e[[1]], k = k, dropped = nrow(d) - k, repeatedLabels = sum(duplicated(paste(r$label, r$date))), rows = r,
    metafor = list(cumulLo = cu$ci.lb, cumulHi = cu$ci.ub, tau2 = f$tau2, finalLo = hk$ci.lb, finalHi = hk$ci.ub)) }
if (any(!sapply(excl, nzchar))) stop("exclusion without a reason")
writeLines(toJSON(list(versions = list(R = as.character(getRversion()), metafor = as.character(packageVersion("metafor")), metadat = as.character(packageVersion("metadat"))),
  datasetsInMetadat = length(items), notDataFrames = notdf, candidates = cand, excluded = excl, eligible = out), auto_unbox = TRUE, digits = NA, pretty = 1), paste0(here, "datasets.json"))
cat("metadat items", length(items), " dated candidates", length(cand), " eligible", length(out), " excluded", length(excl), "\n")
cat(paste0(names(out), " k=", sapply(out, `[[`, "k"), " dropped=", sapply(out, `[[`, "dropped"), " dup=", sapply(out, `[[`, "repeatedLabels")), sep = "\n")
cat("\nExcluded:\n"); cat(paste(names(excl), unlist(excl), sep = " - "), sep = "\n")
