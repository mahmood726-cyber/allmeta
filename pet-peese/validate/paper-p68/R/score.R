# P68 scorer (PREREG 5-6). Rscript --vanilla R/score.R [page.json] [reference.json] [checks.csv]
suppressPackageStartupMessages(library(jsonlite))
args <- commandArgs(trailingOnly = TRUE)
root <- normalizePath(file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))), ".."))
pf <- if (length(args) >= 1) args[1] else file.path(root, "results/page.json")
rf <- if (length(args) >= 2) args[2] else file.path(root, "results/reference.json")
cf <- if (length(args) >= 3) args[3] else sub("\\.json$", "_checks.csv", pf)
P <- fromJSON(pf, simplifyVector = FALSE); R <- fromJSON(rf, simplifyVector = FALSE)
cfg <- read.csv(file.path(root, "inputs/configs.csv"), colClasses = "character")

num <- function(x) if (is.null(x)) NA_real_ else if (is.character(x)) suppressWarnings(as.numeric(x)) else as.numeric(x)
rows <- list(); add <- function(id, block, item, page, ref, pass) rows[[length(rows) + 1]] <<- data.frame(
  id = id, block = block, item = item, page = as.character(page), ref = as.character(ref), pass = if (length(pass) == 1 && is.na(pass)) NA else isTRUE(pass))  # D6 descriptive stays NA
fmtv <- function(x) if (is.na(x)) "NA" else sprintf("%.17g", x)
est_ok <- function(p, r) is.finite(p) && is.finite(r) && abs(p - r) <= 1e-9 * max(1, abs(r))
p_ok <- function(p, r) is.finite(p) && is.finite(r) && (abs(p - r) <= 1e-8 || abs(p - r) <= 1e-6 * r)
disp_ok <- function(s, r, isp = FALSE) {
  if (identical(s, "—")) return(!is.finite(r))
  if (!is.finite(r)) return(FALSE)
  if (isp && identical(s, "<0.001")) return(r < 0.001 * (1 + 1e-9))
  v <- suppressWarnings(as.numeric(s)); is.finite(v) && abs(v - r) <= 0.0005 + 1e-12
}
ci_split <- function(s) { m <- regmatches(s, regexec("^\\[(.*), (.*)\\]$", s))[[1]]; if (length(m) == 3) m[2:3] else c(NA, NA) }
score_fp <- function(id, block, lab, pg, rf, fields) for (f in names(fields)) {
  pv <- num(pg[[f]]); rv <- num(rf[[fields[[f]]]])
  ok <- if (grepl("_p$|^p$", f) || f %in% c("pet_p", "peese_p", "p")) p_ok(pv, rv) else est_ok(pv, rv)
  add(id, block, paste0(lab, ".", f), fmtv(pv), fmtv(rv), ok)
}
score_row <- function(id, block, lab, cells, r) {
  if (is.null(cells) || length(cells) < 5) { for (it in c("est", "se", "lb", "ub", "p")) add(id, block, paste0(lab, ".disp.", it), "missing", "", FALSE); return() }
  ci <- ci_split(cells[[4]])
  vals <- list(est = c(cells[[2]], r$b), se = c(cells[[3]], r$se), lb = c(ci[1], r$lb), ub = c(ci[2], r$ub), p = c(cells[[5]], r$p))
  for (it in names(vals)) add(id, block, paste0(lab, ".disp.", it), vals[[it]][[1]], fmtv(num(vals[[it]][[2]])), disp_ok(vals[[it]][[1]], num(vals[[it]][[2]]), it == "p"))
}
findrow <- function(rows, prefix) { for (r in rows) if (startsWith(r[[1]], prefix)) return(r); NULL }
label_of <- function(notes) { n <- Filter(function(x) startsWith(x, "Conditional estimator:"), notes)
  if (!length(n)) return("missing"); s <- n[[1]]
  if (grepl("^Conditional estimator: PEESE", s)) "PEESE" else if (grepl("^Conditional estimator: PET", s)) "PET" else if (grepl("not available", s)) "not available" else s }
xpix <- function(e, xmin, xmax) 60 + (e - xmin) / (xmax - xmin) * 510

# block-A scorer, shared by the grid and the boundary cases (31 checks; H2: D2/D5 now use all 31)
scoreA <- function(id, blk, pg, rr) {
  before <- length(rows)
  score_fp(id, blk, "fe", pg$fe, rr$fe, list(mean = "b", se = "se", p = "p"))
  add(id, blk, "fe.ci_lb", fmtv(num(pg$fe$ci[[1]])), fmtv(num(rr$fe$lb)), est_ok(num(pg$fe$ci[[1]]), num(rr$fe$lb)))
  add(id, blk, "fe.ci_ub", fmtv(num(pg$fe$ci[[2]])), fmtv(num(rr$fe$ub)), est_ok(num(pg$fe$ci[[2]]), num(rr$fe$ub)))
  score_fp(id, blk, "pet", pg$pet, rr$pet, list(b0 = "b0", b1 = "b1", seB0 = "se0", seB1 = "se1"))
  add(id, blk, "pet.p", fmtv(num(pg$exp$pet_p)), fmtv(num(rr$pet$p)), p_ok(num(pg$exp$pet_p), num(rr$pet$p)))
  score_fp(id, blk, "peese", pg$peese, rr$peese, list(b0 = "b0", b1 = "b1", seB0 = "se0", seB1 = "se1"))
  add(id, blk, "peese.p", fmtv(num(pg$exp$peese_p)), fmtv(num(rr$peese$p)), p_ok(num(pg$exp$peese_p), num(rr$peese$p)))
  score_row(id, blk, "fe", findrow(pg$rows, "FE meta-analysis"), rr$fe)
  score_row(id, blk, "pet", findrow(pg$rows, "PET intercept"), list(b = rr$pet$b0, se = rr$pet$se0, lb = rr$pet$lb, ub = rr$pet$ub, p = rr$pet$p))
  score_row(id, blk, "peese", findrow(pg$rows, "PEESE intercept"), list(b = rr$peese$b0, se = rr$peese$se0, lb = rr$peese$lb, ub = rr$peese$ub, p = rr$peese$p))
  lab <- label_of(pg$notes); add(id, blk, "decision", lab, rr$select, identical(lab, rr$select))
  sub <- do.call(rbind, rows[(before + 1):length(rows)]); stopifnot(nrow(sub) == 31); all(sub$pass)
}
scored <- cfg$id[cfg$kind %in% c("grid", "worked")]
for (id in scored) {
  pg <- P$configs[[id]]; rr <- R$configs[[id]]
  scoreA(id, "A", pg, rr)
  # ---- block B ----
  tr <- findrow(pg$rows, "Trim-and-fill")
  k0p <- if (is.null(tr)) NA else suppressWarnings(as.integer(sub("^Trim-and-fill [(]k\u2080=([0-9]+),.*$", "\\1", tr[[1]])))  # H2b: was "\1" (octal 001) after a heredoc write
  if (!is.null(rr$tf$error)) {
    for (it in c("k0", "est", "se", "lb", "ub", "p")) add(id, "B", paste0("tf.", it), if (is.null(tr)) "missing" else paste(unlist(tr), collapse = "|"), paste("R error:", rr$tf$error), FALSE)
  } else {
    add(id, "B", "tf.k0", k0p, rr$tf$k0, isTRUE(k0p == rr$tf$k0))
    score_row(id, "B", "tf", tr, rr$tf)
  }
  # ---- block C ----
  filled <- if (!is.null(rr$tf$error) || length(unlist(rr$tf$filled_yi)) == 0) numeric(0) else num(unlist(rr$tf$filled_yi))  # H1
  allx <- c(num(unlist(rr$yi)), filled); xmin <- min(allx) - 0.1; xmax <- max(allx) + 0.1
  semax <- max(num(unlist(rr$se))) * 1.1
  ln <- function(col) Filter(function(l) identical(l$stroke, col), pg$lines)
  for (spec in list(list("pet", "var(--accent)", rr$pet, 1), list("peese", "var(--warn)", rr$peese, 2))) {
    L <- ln(spec[[2]]); b0 <- num(spec[[3]]$b0); b1 <- num(spec[[3]]$b1)
    e0 <- xpix(b0, xmin, xmax); e1 <- xpix(b0 + b1 * semax^spec[[4]], xmin, xmax)
    if (length(L) != 1) { add(id, "C", paste0(spec[[1]], ".x_at_0"), "not drawn", fmtv(e0), FALSE); add(id, "C", paste0(spec[[1]], ".x_at_max"), "not drawn", fmtv(e1), FALSE); next }
    x1 <- num(L[[1]]$x1); x2 <- num(L[[1]]$x2); y1 <- num(L[[1]]$y1); y2 <- num(L[[1]]$y2)
    # H2: the endpoint must also sit at SE = 0 (y 20) and SE = 1.1 max SE (y 260)
    add(id, "C", paste0(spec[[1]], ".x_at_0"), fmtv(x1), fmtv(e0), is.finite(x1) && abs(x1 - e0) <= 1e-6 && isTRUE(abs(y1 - 20) <= 1e-6))
    add(id, "C", paste0(spec[[1]], ".x_at_max"), fmtv(x2), fmtv(e1), is.finite(x2) && abs(x2 - e1) <= 1e-6 && isTRUE(abs(y2 - 260) <= 1e-6))
  }
  kr <- if (is.null(rr$tf$k0)) NA else rr$tf$k0
  add(id, "C", "imputed_circles", pg$imputed, kr, isTRUE(pg$imputed == kr))
}
for (df in c("1", "3", "8", "28")) add("qt975", "A", paste0("qt975.df", df), fmtv(num(P$qt975[[df]])), fmtv(num(R$qt975[[df]])), est_ok(num(P$qt975[[df]]), num(R$qt975[[df]])))

# ---- block D (boundary, PREREG 3.2; predicates made explicit in H2) ----
bd <- function(id, ok, what) add(id, "D", "expectation", what, "", ok)
pd <- P$configs
rowtxt <- function(pg) vapply(pg$rows, function(r) paste(unlist(r), collapse = " "), "")
refused <- function(pg) { fe <- findrow(pg$rows, "FE meta-analysis"); is.null(fe) || length(fe) < 5 }
extra_notes <- function(pg) Filter(function(n) !startsWith(n, "Conditional estimator:") && !grepl("very low power with k", n), unlist(pg$notes))
d1 <- pd$D1; bd("D1", length(d1$rows) == 1 && identical(d1$rows[[1]][[1]], "Need at least 3 studies."), paste(unlist(d1$rows), collapse = "|"))
bd("D2", isTRUE(pd$D2$exp$k == 5) && R$configs$D2$k == 5 && scoreA("D2", "Dsub", pd$D2, R$configs$D2), "k=5 kept; all 31 block-A checks on the 5 valid lines")
d3 <- pd$D3; r3 <- R$configs$D3
fe3 <- (function() { before <- length(rows)
  score_fp("D3", "Dsub", "fe", d3$fe, r3$fe, list(mean = "b", se = "se", p = "p"))
  add("D3", "Dsub", "fe.ci_lb", fmtv(num(d3$fe$ci[[1]])), fmtv(num(r3$fe$lb)), est_ok(num(d3$fe$ci[[1]]), num(r3$fe$lb)))
  add("D3", "Dsub", "fe.ci_ub", fmtv(num(d3$fe$ci[[2]])), fmtv(num(r3$fe$ub)), est_ok(num(d3$fe$ci[[2]]), num(r3$fe$ub)))
  score_row("D3", "Dsub", "fe", findrow(d3$rows, "FE meta-analysis"), r3$fe)
  all(do.call(rbind, rows[(before + 1):length(rows)])$pass) })()
rt3 <- rowtxt(d3)
bd("D3", isFALSE(d3$pet$identified) && isFALSE(d3$peese$identified) && isFALSE(r3$pet$identified) && isFALSE(r3$peese$identified) &&
  any(grepl("^PET intercept not identified", rt3)) && any(grepl("^PEESE intercept not identified", rt3)) &&
  label_of(d3$notes) == "not available" && any(grepl("^Trim-and-fill not computed", rt3)) && fe3,
  "PET/PEESE not identified (page and R), rows say so, label not available, TF not computed, FE row = R (10 checks)")
d4 <- pd$D4; r4 <- R$configs$D4
bd("D4", is.logical(d4$pet$identified) && is.logical(d4$peese$identified) && identical(d4$pet$identified, r4$pet$identified) && identical(d4$peese$identified, r4$peese$identified),
   paste("page PET/PEESE identified", d4$pet$identified, d4$peese$identified, "; R", r4$pet$identified, r4$peese$identified))
bd("D5", isTRUE(pd$D5$pet$identified) && isTRUE(pd$D5$peese$identified) && scoreA("D5", "Dsub", pd$D5, R$configs$D5), "identified; all 31 block-A checks")
add("D6", "D", "descriptive", paste(rowtxt(pd$D6), collapse = " || "), paste("R select", R$configs$D6$select), NA)
bd("D7", refused(pd$D7) || length(extra_notes(pd$D7)) > 0, paste0("k read ", pd$D7$exp$k, "; FE ", pd$D7$exp$fe_mu, "; other notes: ", length(extra_notes(pd$D7))))
bd("D8", refused(pd$D8) || length(extra_notes(pd$D8)) > 0 || grepl("p [<\u2265] 0[.]1[)]", paste(unlist(pd$D8$notes), collapse = " ")), paste(unlist(pd$D8$notes), collapse = " / "))
bd("D9", refused(pd$D9) || length(extra_notes(pd$D9)) > 0, paste(unlist(pd$D9$notes), collapse = " / "))

ck <- do.call(rbind, rows)
write.csv(ck, cf, row.names = FALSE)
cnt <- function(b) { s <- ck[ck$block == b & !is.na(ck$pass), ]; c(sum(s$pass), nrow(s)) }
for (b in c("A", "B", "C", "D")) { x <- cnt(b); cat(sprintf("BLOCK %s: %d of %d pass\n", b, x[1], x[2])) }
cat("CONFIGS scored", length(scored), "\n")
cat("META page", P$meta$page_sha256, "mutant", if (is.null(P$meta$mutant)) "none" else P$meta$mutant, "\n")
