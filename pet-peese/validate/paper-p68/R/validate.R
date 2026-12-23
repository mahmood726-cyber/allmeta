# P68 validation driver. From the archive root:
#   Rscript --vanilla R/validate.R --summarise   no browser: inputs re-generated and hash-checked, R reference recomputed and
#                                                compared with the committed one, committed page captures re-scored, gate,
#                                                frozen paper values re-checked
#   Rscript --vanilla R/validate.R --all         everything from nothing: inputs, R reference, the page in Chrome (needs node,
#                                                PLAYWRIGHT_CORE and Chrome), the 7 planted defects, scoring, gate
# Exit status 0 only on GATE PASS.
args <- commandArgs(trailingOnly = TRUE)
self <- sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))
root <- normalizePath(file.path(dirname(self), ".."))
setwd(root)
suppressPackageStartupMessages(library(jsonlite))
rs <- file.path(R.home("bin"), "Rscript")
okc <- 0L; bad <- 0L
say <- function(ok, ...) { if (ok) okc <<- okc + 1L else bad <<- bad + 1L; cat(if (ok) "[ok]" else "[FAIL]", ..., "\n") }
run <- function(cmd, a) { out <- suppressWarnings(system2(cmd, a, stdout = TRUE, stderr = TRUE)); st <- attr(out, "status"); list(out = out, ok = is.null(st) || st == 0) }
full <- "--all" %in% args
cat("P68 validate.R |", R.version.string, "| metafor", as.character(packageVersion("metafor")), "| mode", if (full) "--all" else "--summarise", "\n")

# 0. the page and its shared files equal the allmeta blobs (needs git)
r <- run("node", c("tests/check_app_blobs.cjs")); cat(r$out, sep = "\n"); say(r$ok, "app/ equals allmeta 8eaf160a blobs (pet-peese, shared, hub)")

# 1. inputs
if (full || !file.exists("inputs/configs.csv")) { r <- run(rs, c("--vanilla", "R/gen_inputs.R")); cat(r$out, sep = "\n") }
r <- run(rs, c("--vanilla", "R/gen_inputs.R", "--check")); cat(r$out, sep = "\n"); say(r$ok, "inputs regenerate with identical sha256 (expected/inputs_manifest.csv)")

# 2. R reference
if (full) {
  r <- run(rs, c("--vanilla", "R/reference.R")); cat(tail(r$out, 1), sep = "\n"); say(r$ok, "R reference computed; regtest self-check passed")
} else {
  tmp <- tempfile(fileext = ".json")
  r <- run(rs, c("--vanilla", "R/reference.R", "inputs", tmp)); cat(tail(r$out, 1), sep = "\n"); say(r$ok, "R reference recomputed; regtest self-check passed")
  a <- fromJSON(tmp, simplifyVector = FALSE)$configs; b <- fromJSON("results/reference.json", simplifyVector = FALSE)$configs
  say(identical(a, b), "recomputed R reference identical to results/reference.json (", length(a), "configurations )")
}

# 3. page runs (only with --all)
if (full) {
  if (!nzchar(Sys.getenv("PLAYWRIGHT_CORE"))) stop("set PLAYWRIGHT_CORE to a playwright-core folder")
  r <- run("node", c("harness/run_page.cjs")); cat(r$out, sep = "\n"); say(r$ok, "page run (unmutated)")
  for (m in paste0("M", 1:7)) { r <- run("node", c("harness/run_page.cjs", "--mutant", m)); cat(r$out, sep = "\n"); say(r$ok, "page run", m) }
}

# 4. scoring and gate
score <- function(pf) { r <- run(rs, c("--vanilla", "R/score.R", pf, "results/reference.json")); if (!r$ok) { cat(r$out, sep = "\n"); return(NULL) }
  g <- regmatches(r$out, regexec("^BLOCK ([ABCD]): ([0-9]+) of ([0-9]+) pass", r$out)); g <- Filter(length, g)
  setNames(lapply(g, function(x) as.integer(x[3:4])), vapply(g, `[`, "", 2)) }
s0 <- score("results/page.json")
say(!is.null(s0), "unmutated page scored")
for (b in c("A", "B", "C", "D")) cat(sprintf("  BLOCK %s: %d of %d pass\n", b, s0[[b]][1], s0[[b]][2]))
say(identical(s0$A, c(5026L, 5026L)), "block A (primary): all 5,026 checks pass")
say(s0$B[2] == 972L && s0$C[2] == 810L && s0$D[2] == 8L, "blocks B, C, D have the pre-registered sizes (972, 810, 8)")
pdef <- fromJSON("expected/planted_defects.json")
det <- c()
base <- read.csv("results/page_checks.csv", colClasses = c(pass = "logical"))
for (i in seq_len(nrow(pdef))) {
  m <- pdef$id[i]; s <- score(sprintf("results/page_%s.json", m)); blk <- pdef$block[i]
  # PREREG 7: detected = a check of the named block fails on the mutant and passes on the unmutated page (H2b)
  mc <- read.csv(sprintf("results/page_%s_checks.csv", m), colClasses = c(pass = "logical"))
  key <- function(d) paste(d$id, d$item, sep = "|")
  b0 <- base[base$block == blk, ]; m0 <- mc[mc$block == blk, ]
  newfail <- sum(key(m0)[m0$pass %in% FALSE] %in% key(b0)[b0$pass %in% TRUE])
  hit <- !is.null(s) && newfail > 0
  det[m] <- hit
  cat(sprintf("  %s: %d block-%s checks fail that pass on the unmutated page\n", m, newfail, blk))
  say(hit, sprintf("planted %s (%s) detected by block %s: %d of %d pass", m, pdef$what[i], blk, s[[blk]][1], s[[blk]][2]))
}
cnts <- list(A = s0$A, B = s0$B, C = s0$C, D = s0$D)
writeLines(toJSON(cnts, auto_unbox = FALSE), "results/counts_latest.json")
if (file.exists("expected/counts.json")) {
  ex <- fromJSON("expected/counts.json", simplifyVector = FALSE)
  same <- all(vapply(names(cnts), function(b) identical(as.integer(unlist(ex[[b]])), cnts[[b]]), TRUE))
  say(same, "counts equal the frozen expected/counts.json")
}
if (file.exists("expected/paper_values.json")) {
  pv <- fromJSON("expected/paper_values.json", simplifyVector = FALSE)
  src <- system2(rs, c("--vanilla", "R/paper_values.R"), stdout = TRUE, stderr = TRUE)
  now <- fromJSON(paste(src, collapse = "\n"), simplifyVector = FALSE)
  for (k in names(pv)) say(identical(pv[[k]], now[[k]]), "paper value", k, "=", format(unlist(pv[[k]])))
}
cat(sprintf("%d [ok], %d FAIL\n", okc, bad))
cat(if (bad == 0) "GATE PASS\n" else "GATE FAIL\n")
quit(status = if (bad == 0) 0 else 1)
