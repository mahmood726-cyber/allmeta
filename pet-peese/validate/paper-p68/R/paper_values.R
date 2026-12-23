# P68: every number the paper uses, computed from the committed results (prints JSON). Rscript --vanilla R/paper_values.R
suppressPackageStartupMessages(library(jsonlite))
self <- sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)); setwd(normalizePath(file.path(dirname(self), "..")))
ck <- read.csv("results/page_checks.csv", colClasses = c(pass = "logical"))
cfg <- read.csv("inputs/configs.csv", colClasses = "character")
R <- fromJSON("results/reference.json", simplifyVector = FALSE)
P <- fromJSON("results/page.json", simplifyVector = FALSE)
blk <- function(b) { s <- ck[ck$block == b & !is.na(ck$pass), ]; c(pass = sum(s$pass), n = nrow(s)) }
A <- ck[ck$block == "A", ]
fp <- A[!grepl("\\.disp\\.|decision", A$item) & A$id != "qt975", ]
isp <- grepl("\\.p$", fp$item)
pg <- as.numeric(fp$page); rf <- as.numeric(fp$ref)
est_rel <- max(abs(pg[!isp] - rf[!isp]) / pmax(1, abs(rf[!isp])))
p_abs <- max(abs(pg[isp] - rf[isp]))
qt <- A[A$id == "qt975", ]; qt_rel <- max(abs(as.numeric(qt$page) - as.numeric(qt$ref)) / abs(as.numeric(qt$ref)))
g <- cfg[cfg$kind == "grid", ]
sel <- vapply(g$id, function(i) R$configs[[i]]$select, "")
C <- ck[ck$block == "C", ]
mut <- lapply(paste0("M", 1:7), function(m) { s <- read.csv(sprintf("results/page_%s_checks.csv", m), colClasses = c(pass = "logical"))
  b <- if (m == "M7") "B" else "A"; x <- s[s$block == b, ]; c(sum(x$pass), nrow(x)) })
names(mut) <- paste0("M", 1:7)
D <- ck[ck$block == "D", ]
demo <- P$configs$W_demo
out <- list(
  configs_grid = nrow(g), configs_worked = sum(cfg$kind == "worked"), configs_scored = sum(cfg$kind %in% c("grid", "worked")),
  configs_boundary = sum(cfg$kind == "boundary"), k_min = min(as.integer(g$k)), k_max = max(as.integer(g$k)),
  blockA = unname(blk("A")), blockB = unname(blk("B")), blockC = unname(blk("C")), blockD = unname(blk("D")),
  blockC_fail_peese_far_end = sum(!C$pass & C$item == "peese.x_at_max"), blockC_fail_other = sum(!C$pass & C$item != "peese.x_at_max"),
  grid_select_PEESE = sum(sel == "PEESE"), grid_select_PET = sum(sel == "PET"),
  max_rel_diff_estimates = signif(est_rel, 2), max_abs_diff_p = signif(p_abs, 2), max_rel_diff_qt975 = signif(qt_rel, 2),
  mutants = lapply(mut, unname),
  boundary_met = D$id[D$pass %in% TRUE], boundary_not_met = D$id[D$pass %in% FALSE],
  demo_rows = lapply(demo$rows, unlist), demo_note = unlist(demo$notes)
)
cat(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE))
