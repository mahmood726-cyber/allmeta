## compare.R -- HTA page engine (page.json from run-page.cjs) vs dampack, BCEA and heemod over the pre-declared grids.
## Usage: Rscript compare.R <page.json> <result.json> [--plant]   (--plant shifts one page number per comparator by 1e-3 relative x1000 = control)
## Env B7_RLIB adds a library path.
args <- commandArgs(trailingOnly = TRUE)
if (nzchar(Sys.getenv("B7_RLIB"))) .libPaths(c(Sys.getenv("B7_RLIB"), .libPaths()))
suppressPackageStartupMessages({ library(jsonlite); library(dampack); library(BCEA); library(heemod) })
here <- dirname(sub("^--file=", "", grep("^--file=", commandArgs(FALSE), value = TRUE)[1]))
P <- fromJSON(file.path(here, "prereg.json"), simplifyVector = FALSE)
plant <- "--plant" %in% args
pg <- fromJSON(args[1], simplifyVector = FALSE)
mk <- function() list(n_total = 0L, n_match = 0L, mismatches = list())
acc <- list(dampack = mk(), BCEA = mk(), heemod = mk())
rec <- function(w, id, what, page, ref, tol, rel = FALSE, planted = FALSE, reason = NULL) {
  a <- acc[[w]]; a$n_total <- a$n_total + 1L
  num <- function(x) !is.null(x) && length(x) == 1 && is.numeric(x) && is.finite(x)
  ok <- FALSE; d <- NA_real_
  if (num(page) && num(ref)) { d <- abs(page - ref); sc <- if (rel) max(1, abs(ref)) else 1; ok <- d <= tol * sc }
  if (ok) a$n_match <- a$n_match + 1L else a$mismatches[[length(a$mismatches) + 1L]] <-
    list(id = id, quantity = what, page = if (num(page)) page else NULL, ref = if (num(ref)) ref else NULL,
         diff = if (is.na(d)) NULL else d, planted = planted, reason = reason)
  acc[[w]] <<- a
}
recs <- function(w, id, what, page, ref, planted = FALSE, reason = NULL) {   # string equality
  a <- acc[[w]]; a$n_total <- a$n_total + 1L; ok <- identical(as.character(page), as.character(ref))
  if (ok) a$n_match <- a$n_match + 1L else a$mismatches[[length(a$mismatches) + 1L]] <- list(id = id, quantity = what,
    page_str = as.character(page), ref_str = as.character(ref), planted = planted, reason = reason)
  acc[[w]] <<- a
}
nz <- function(x) if (is.null(x)) NA_real_ else as.numeric(x)
planted_done <- FALSE
## ---------------- dampack
for (cs in pg$dampack) {
  df <- do.call(rbind, lapply(cs$input, function(r) data.frame(s = r$strategy, c = r$cost, e = r$effect)))
  ref <- tryCatch(calculate_icers(cost = df$c, effect = df$e, strategies = df$s), error = function(e) e)
  rows <- if (is.null(cs$page)) list() else cs$page
  for (r in cs$input) {
    pr <- Filter(function(x) x$strategy == r$strategy, rows); pr <- if (length(pr)) pr[[1]] else NULL
    rr <- if (inherits(ref, "error")) NULL else ref[ref$Strategy == r$strategy, ]
    why <- if (!is.null(cs$error)) paste("page refused:", cs$error) else if (inherits(ref, "error")) conditionMessage(ref) else NULL
    pl <- plant && !planted_done
    recs("dampack", cs$id, paste0(r$strategy, ".status"), if (is.null(pr)) NA else pr$status, if (is.null(rr)) NA else rr$Status, reason = why)
    if (!is.null(pr) && identical(pr$status, "ND") || (!is.null(rr) && nrow(rr) == 1 && identical(as.character(rr$Status), "ND"))) {
      for (q in list(c("inc_cost", "Inc_Cost"), c("inc_effect", "Inc_Effect"), c("icer", "ICER"))) {
        pv <- if (is.null(pr)) NA_real_ else nz(pr[[q[1]]]); rv <- if (is.null(rr)) NA_real_ else nz(rr[[q[2]]])
        if (pl && q[1] == "icer" && is.finite(pv)) { pv <- pv * 1.001 + 1; pl2 <- TRUE; planted_done <- TRUE } else pl2 <- FALSE
        # the first row of the frontier has no incremental values (NA in both): count as agreement only if both absent
        if (is.na(pv) && is.na(rv) && is.null(why)) { a <- acc$dampack; a$n_total <- a$n_total + 1L; a$n_match <- a$n_match + 1L; acc$dampack <- a }
        else rec("dampack", cs$id, paste0(r$strategy, ".", q[1]), pv, rv, 1e-9, rel = TRUE, planted = pl2, reason = why)
      }
    }
  }
}
## ---------------- BCEA
firstb <- TRUE
for (cs in pg$bcea) {
  e <- do.call(rbind, lapply(cs$e, unlist)); cc <- do.call(rbind, lapply(cs$c, unlist)); k <- unlist(cs$wtp)
  b <- tryCatch(suppressWarnings(suppressMessages(bcea(e = e, c = cc, ref = 2, interventions = c("A", "B"), Kmax = max(k), wtp = k, plot = FALSE))), error = function(e) e)
  bad <- inherits(b, "error"); why <- if (!is.null(cs$error)) paste("page refused:", cs$error) else if (bad) conditionMessage(b)
  ix <- if (bad) NULL else match(k, b$k)
  for (j in seq_along(k)) {
    pl <- plant && firstb && j == 1; 
    pc <- nz(cs$page$ceac[[j]]); if (pl) pc <- pc + 1e-3
    rec("BCEA", cs$id, paste0("ceac@", k[j]), pc, if (bad || is.na(ix[j])) NULL else as.numeric(b$ceac[ix[j], 1]), P$bcea$tolerance_abs_probability, planted = pl, reason = why)
    rec("BCEA", cs$id, paste0("eib@", k[j]), nz(cs$page$eib[[j]]), if (bad || is.na(ix[j])) NULL else as.numeric(b$eib[ix[j], 1]), P$bcea$tolerance_rel_money, rel = TRUE, reason = why)
    rec("BCEA", cs$id, paste0("evpi@", k[j]), nz(cs$page$evpi[[j]]), if (bad || is.na(ix[j])) NULL else as.numeric(b$evi[ix[j]]), P$bcea$tolerance_rel_money, rel = TRUE, reason = why)
  }
  firstb <- FALSE
  rec("BCEA", cs$id, "ICER", nz(cs$page$icer), if (bad) NULL else as.numeric(b$ICER), P$bcea$tolerance_rel_money, rel = TRUE, reason = why)
}
## ---------------- heemod
HM <- unlist(P$heemod$half_cycle_methods)
firsth <- TRUE
for (m in pg$heemod) {
  why <- if (!is.null(m$error)) paste("page refused:", m$error)
  for (s in c("A", "B")) {
    res <- tryCatch({
      T <- m$strat[[s]]
      tm <- define_transition(state_names = c("well", "sick", "dead"), T$well[[1]], T$well[[2]], T$well[[3]], 0, T$sick[[2]], T$sick[[3]], 0, 0, 1)
      rr <- m$rate
      st <- list(well = define_state(cost = discount(m$cost[[s]]$well, rr), utility = discount(m$util[[s]]$well, rr)),
                 sick = define_state(cost = discount(m$cost[[s]]$sick, rr), utility = discount(m$util[[s]]$sick, rr)),
                 dead = define_state(cost = 0, utility = 0))
      strat <- define_strategy(transition = tm, well = st$well, sick = st$sick, dead = st$dead)
      r <- run_model(strat, cycles = m$cycles, cost = cost, effect = utility, method = HM[[m$method]], init = c(1, 0, 0), parameters = define_parameters())
      v <- get_values(r); list(cost = sum(v$value[v$value_names == "cost"]), qaly = sum(v$value[v$value_names == "utility"]))
    }, error = function(e) e)
    bad <- inherits(res, "error"); w2 <- if (bad) conditionMessage(res) else why
    pl <- plant && firsth && s == "A"
    pcost <- nz(m$page[[s]]$cost); if (pl) pcost <- pcost * 1.001 + 1
    rec("heemod", m$id, paste0(s, ".cost"), pcost, if (bad) NULL else res$cost, P$heemod$tolerance_rel, rel = TRUE, planted = pl, reason = w2)
    rec("heemod", m$id, paste0(s, ".qaly"), nz(m$page[[s]]$qaly), if (bad) NULL else res$qaly, P$heemod$tolerance_rel, rel = TRUE, reason = w2)
  }
  firsth <- FALSE
}
## by-method breakdown for heemod (the half-cycle convention is the likeliest source of any disagreement)
by_method <- lapply(names(HM), function(mt) {
  ids <- vapply(Filter(function(m) m$method == mt, pg$heemod), function(m) m$id, "")
  mm <- Filter(function(x) x$id %in% ids, acc$heemod$mismatches)
  list(method = mt, models = length(ids), checks = 4L * length(ids), mismatched_checks = length(mm)) })
vers <- sapply(c("dampack", "BCEA", "heemod"), function(p) as.character(packageVersion(p)))
out <- c(list(planted = plant, versions = c(list(R = R.version.string), as.list(vers))), acc, list(heemod_by_method = by_method))
write(toJSON(out, auto_unbox = TRUE, digits = 12, null = "null", pretty = TRUE), args[2])
for (w in names(acc)) cat(sprintf("%s: %d of %d\n", w, acc[[w]]$n_match, acc[[w]]$n_total))
for (b in by_method) cat(sprintf("  heemod %s: %d mismatched of %d checks\n", b$method, b$mismatched_checks, b$checks))
