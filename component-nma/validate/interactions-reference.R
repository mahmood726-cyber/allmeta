# component-nma: reference for the interaction CNMA panel (component-nma/cnma-interactions.js).
# netmeta 3.4-0: discomb(..., C.matrix = createC(C, comb.ia = "A+B")) and, for connected networks, netcomb(netmeta(...), C.matrix =).
# Run: Rscript interactions-reference.R > interactions-reference.json   (ALM_OUT=<file> writes there instead)
# Self-contained: netmeta's Linde2016 and Linde2015 data plus seeded simulated component networks (two-arm, multi-arm,
# disconnected). For every network: every single interaction of two components that occur together in a treatment
# (at most 4, in alphabetical order) and the first two together; settings S1 (level.ma 0.95, tau estimated) and
# S2 (level.ma 0.90, tau.preset 0.15). Networks where an interaction is not identifiable are recorded with R's NA pattern.
suppressMessages(library(netmeta))
num <- function(x) { x <- unname(x); if (length(x) == 0) return("[]"); s <- ifelse(is.na(x) | !is.finite(x), "null", formatC(x, digits = 17, format = "g")); if (length(x) == 1) s else paste0("[", paste(s, collapse = ","), "]") }
vec <- function(x) paste0("[", paste(ifelse(is.na(unname(x)) | !is.finite(unname(x)), "null", formatC(unname(x), digits = 17, format = "g")), collapse = ","), "]")
str1 <- function(x) paste0("\"", gsub("\"", "\\\\\"", x), "\"")
strs <- function(x) if (length(x) == 0) "[]" else paste0("[", paste(str1(x), collapse = ","), "]")
obj <- function(...) { a <- list(...); paste0("{", paste(paste0("\"", names(a), "\":", unlist(a)), collapse = ","), "}") }

nets <- list()
add <- function(id, d, inactive) nets[[id]] <<- list(id = id, d = d[order(d$studlab, d$treat1, d$treat2), ], inactive = inactive)
data(Linde2016)
L <- data.frame(studlab = as.character(Linde2016$id), treat1 = Linde2016$treat1, treat2 = Linde2016$treat2, TE = Linde2016$lnOR, seTE = Linde2016$selnOR, stringsAsFactors = FALSE)
L <- L[is.finite(L$TE) & is.finite(L$seTE), ]
add("Linde2016", L, "placebo")
add("Linde2016-face", L[L$studlab %in% c("16", "24", "49", "118"), ], "placebo")
# seeded simulated component networks
sim <- function(id, seed, comps, trts, nstud, multi = 0, tau = 0.1, inactive = "placebo", island = FALSE) {
  set.seed(seed)
  eff <- setNames(round(rnorm(length(comps), -0.3, 0.3), 2), comps)
  truth <- function(t) { cs <- setdiff(strsplit(t, "+", fixed = TRUE)[[1]], inactive); s <- sum(eff[cs]); if (length(cs) == 2) s <- s + 0.15; s }
  rows <- list()
  for (s in seq_len(nstud)) {
    k <- if (s <= multi) sample(3:4, 1) else 2
    arms <- if (s <= length(trts) - 1 && k == 2) c(trts[s], trts[s + 1]) else sample(trts, k)
    v <- runif(k, 0.01, 0.05); u <- rnorm(1, 0, tau)
    y <- sapply(arms, truth) + rnorm(k, 0, sqrt(v)) + ifelse(arms == arms[1], 0, u)
    for (i in 1:(k - 1)) for (j in (i + 1):k) rows[[length(rows) + 1]] <- data.frame(studlab = sprintf("S%02d", s), treat1 = arms[i], treat2 = arms[j], TE = round(y[i] - y[j], 4), seTE = round(sqrt(v[i] + v[j]), 4), stringsAsFactors = FALSE)
  }
  d <- do.call(rbind, rows)
  if (island) d <- rbind(d, data.frame(studlab = c("I1", "I2"), treat1 = c("x+y", "x+y"), treat2 = c("x", "y"), TE = c(-0.2, -0.31), seTE = c(0.2, 0.22), stringsAsFactors = FALSE),
                         data.frame(studlab = "I3", treat1 = "x", treat2 = "y", TE = -0.1, seTE = 0.19, stringsAsFactors = FALSE))
  add(id, d, inactive)
}
t1 <- c("placebo", "a", "b", "a+b", "c", "a+c", "b+c", "a+b+c")
sim("sim-abc-2arm", 11, c("a", "b", "c"), t1, 24)
sim("sim-abc-multi", 12, c("a", "b", "c"), t1, 22, multi = 6)
sim("sim-abc-homog", 13, c("a", "b", "c"), t1, 18, multi = 3, tau = 0)
t2 <- c("placebo", "a", "b", "c", "d", "a+b", "a+c", "a+d", "b+c", "c+d", "a+b+c", "a+c+d")
sim("sim-abcd-multi", 14, c("a", "b", "c", "d"), t2, 34, multi = 8, tau = 0.2)
sim("sim-abcd-2arm", 15, c("a", "b", "c", "d"), t2, 30, tau = 0.05)
sim("sim-island", 16, c("a", "b", "c"), t1, 20, multi = 4, island = TRUE)
t3 <- c("a", "b", "a+b", "c", "a+c", "b+c", "a+b+c")
sim("sim-noinactive", 17, c("a", "b", "c"), t3, 22, multi = 5, inactive = NULL)
sim("sim-small", 18, c("a", "b"), c("placebo", "a", "b", "a+b"), 9, multi = 2)
t4 <- c("placebo", "a", "b", "c", "d", "e", "a+b", "c+d", "a+e", "b+c+d", "a+b+e")
sim("sim-abcde", 19, c("a", "b", "c", "d", "e"), t4, 40, multi = 10, tau = 0.15)
sim("sim-abcde-2arm", 20, c("a", "b", "c", "d", "e"), t4, 28, tau = 0.3)

# the additive fit and the netmeta object of a network and setting are the same for all its interactions: fitted once
.memo <- new.env()
memo <- function(key, f) { if (is.null(.memo[[key]])) assign(key, f(), envir = .memo); .memo[[key]] }
one <- function(nt, ia, setting) {
  d <- nt$d
  level <- if (setting == "S1") 0.95 else 0.9
  tp <- if (setting == "S1") NULL else 0.15
  base <- memo(paste(nt$id, setting, "base"), function() suppressWarnings(discomb(d$TE, d$seTE, d$treat1, d$treat2, d$studlab, inactive = nt$inactive, level.ma = level, tau.preset = tp)))
  C <- base$C.matrix
  warn <- character(0)
  for (x in ia) C <- withCallingHandlers(createC(C, comb.ia = x), warning = function(w) { warn <<- c(warn, conditionMessage(w)); invokeRestart("muffleWarning") })
  added <- setdiff(colnames(C), colnames(base$C.matrix))
  r <- tryCatch(suppressWarnings(discomb(d$TE, d$seTE, d$treat1, d$treat2, d$studlab, C.matrix = C, level.ma = level, tau.preset = tp)), error = function(e) conditionMessage(e))
  head <- list(id = str1(nt$id), setting = str1(setting), level = num(level), tau_preset = if (is.null(tp)) "null" else num(tp),
               inactive = if (is.null(nt$inactive)) "null" else str1(nt$inactive), interactions = strs(ia), added = strs(added), createC_warnings = strs(warn))
  if (is.character(r)) return(do.call(obj, c(head, list(error = str1(r)))))
  nc_max <- "null"
  if (r$s == 1) {
    net <- memo(paste(nt$id, setting, "net"), function() suppressWarnings(netmeta(d$TE, d$seTE, d$treat1, d$treat2, d$studlab, level.ma = level, tau.preset = tp)))
    nc <- tryCatch(suppressWarnings(netcomb(net, C.matrix = C, tau.preset = tp)), error = function(e) NULL)
    if (!is.null(nc)) nc_max <- num(max(abs(c(nc$Comp.common - r$Comp.common, nc$seComp.common - r$seComp.common, nc$Comp.random - r$Comp.random, nc$seComp.random - r$seComp.random, nc$Q.additive - r$Q.additive)), na.rm = TRUE))
  }
  mod <- function(m) obj(
    components = obj(est = vec(r[[paste0("Comp.", m)]]), se = vec(r[[paste0("seComp.", m)]]), lower = vec(r[[paste0("lower.Comp.", m)]]), upper = vec(r[[paste0("upper.Comp.", m)]]), z = vec(r[[paste0("statistic.Comp.", m)]]), p = vec(r[[paste0("pval.Comp.", m)]])),
    combinations = obj(est = vec(r[[paste0("Comb.", m)]]), se = vec(r[[paste0("seComb.", m)]]), lower = vec(r[[paste0("lower.Comb.", m)]]), upper = vec(r[[paste0("upper.Comb.", m)]]), z = vec(r[[paste0("statistic.Comb.", m)]]), p = vec(r[[paste0("pval.Comb.", m)]])))
  do.call(obj, c(head, list(
    comps = strs(r$comps), trts = strs(r$trts), comps_unident = strs(if (is.null(r$comps.unident)) character(0) else r$comps.unident),
    common = mod("common"), random = mod("random"),
    Q_additive = num(r$Q.additive), df_Q_additive = num(r$df.Q.additive), pval_Q_additive = num(r$pval.Q.additive), tau = num(r$tau),
    I2 = num(r$I2), lower_I2 = num(r$lower.I2), upper_I2 = num(r$upper.I2),
    Q_standard = num(r$Q.standard), df_Q_standard = num(r$df.Q.standard), Q_diff = num(r$Q.diff), df_Q_diff = num(r$df.Q.diff), pval_Q_diff = num(r$pval.Q.diff),
    base_Q_additive = num(base$Q.additive), base_df_Q_additive = num(base$df.Q.additive),
    network = obj(k = num(r$k), m = num(r$m), n = num(r$n), d = num(r$d), c = num(r$c), s = num(r$s)), netcomb_maxdiff = nc_max)))
}
# ALM_PARTS=<dir>: every fit is kept in a file there and reused, so an interrupted run can be resumed.
cached <- function(key, f) { dir <- Sys.getenv("ALM_PARTS"); if (!nzchar(dir)) return(f()); fn <- file.path(dir, paste0(gsub("[^A-Za-z0-9_.+-]", "-", key), ".json")); if (file.exists(fn)) return(paste(readLines(fn), collapse = "")); r <- f(); writeLines(r, fn); r }
only <- strsplit(Sys.getenv("IA_ONLY"), ",", fixed = TRUE)[[1]]   # IA_ONLY=<id,id>: these networks only (to fill the cache in parallel)
if (length(only)) nets <- nets[only]
cases <- character(0)
for (nt in nets) {
  d <- nt$d
  tr <- unique(c(d$treat1, d$treat2))
  pairs <- character(0)
  for (t in tr) { cs <- sort(setdiff(trimws(strsplit(t, "+", fixed = TRUE)[[1]]), nt$inactive)); if (length(cs) >= 2) for (i in 1:(length(cs) - 1)) for (j in (i + 1):length(cs)) pairs <- c(pairs, paste(cs[i], cs[j], sep = "+")) }
  pairs <- head(sort(unique(pairs)), if (nt$id == "Linde2016") 2 else 4)   # the 93-study network: two interactions (run time)
  sets <- as.list(pairs); if (length(pairs) >= 2) sets[[length(sets) + 1]] <- pairs[1:2]
  for (ia in sets) for (s in c("S1", "S2")) cases <- c(cases, cached(paste(nt$id, paste(ia, collapse = "_"), s, sep = "__"), function() one(nt, ia, s)))
}
inp <- sapply(nets, function(nt) obj(id = str1(nt$id), studlab = strs(nt$d$studlab), treat1 = strs(nt$d$treat1), treat2 = strs(nt$d$treat2), TE = vec(nt$d$TE), seTE = vec(nt$d$seTE)))
out <- obj(provenance = obj(script = str1("component-nma/validate/interactions-reference.R"), R = str1(paste(R.version$major, R.version$minor, sep = ".")), netmeta = str1(as.character(packageVersion("netmeta"))), meta = str1(as.character(packageVersion("meta"))),
  call = str1("discomb(TE, seTE, treat1, treat2, studlab, C.matrix = createC(C, comb.ia =), level.ma, tau.preset); S1: level.ma 0.95; S2: level.ma 0.9, tau.preset 0.15")),
  networks = paste0("[", paste(inp, collapse = ","), "]"), cases = paste0("[", paste(cases, collapse = ","), "]"))
f <- Sys.getenv("ALM_OUT"); if (nzchar(f)) writeLines(out, f) else cat(out, "\n")
