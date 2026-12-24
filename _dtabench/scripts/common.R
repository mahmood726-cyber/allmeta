## common helpers for the DTA audit bench (pc2)
.libPaths(c("F:/claude-temp/dtabench/rlib", .libPaths()))
suppressPackageStartupMessages({library(mada); library(metafor)})
options(warn = 1, width = 140, digits = 7)
BENCH <- "F:/claude-temp/dtabench/repo/_dtabench"
SRC   <- "F:/claude-temp/dtabench/src"
NCORES <- as.integer(Sys.getenv("NUMBER_OF_PROCESSORS", "4"))
REG <- NULL
rec <- function(id, package, type, claim_short, status, package_value, reference_value, how_reference_derived, note = "") {
  f <- function(x) paste(format(x, digits = 6, trim = TRUE), collapse = " ")
  REG <<- rbind(REG, data.frame(id = id, package = package, type = type, claim_short = claim_short,
        status = status, package_value = f(package_value), reference_value = f(reference_value),
        how_reference_derived = how_reference_derived, note = note, stringsAsFactors = FALSE))
  cat(sprintf("\n>>> [%s] %s : %s | pkg=%s | ref=%s\n", id, status, claim_short, f(package_value), f(reference_value)))
}
save_reg <- function(pkg) write.csv(REG, file.path(BENCH, "results", paste0("register_repro_", pkg, ".csv")), row.names = FALSE)
try_ <- function(expr) tryCatch(expr, error = function(e) structure(conditionMessage(e), class = "err"))
is_err <- function(x) inherits(x, "err")
logit <- function(p) log(p / (1 - p)); expit <- function(x) 1 / (1 + exp(-x))
## the six mada datasets
data(AuditC, Dementia, IAQ, SAQ, skin_tests, smoking, package = "mada")
MADA_DATA <- list(AuditC = AuditC, Dementia = Dementia, IAQ = IAQ, SAQ = SAQ, skin_tests = skin_tests, smoking = smoking)
`%+%` <- function(a, b) paste0(a, b)
