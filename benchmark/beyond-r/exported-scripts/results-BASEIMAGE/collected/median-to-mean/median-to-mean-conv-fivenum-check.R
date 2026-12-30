# median-to-mean: check the 'More methods (metafor conv.fivenum)' panel against metafor::conv.fivenum.
# Tolerance: |R - page| <= 1e-9 * max(1, |R|); NA must match NA.
suppressPackageStartupMessages(library(metafor))
study <- c("Trial A", "Trial B", "Trial C")
min <- c(1, NA, 19)
q1 <- c(3, 4.2, NA)
median <- c(5, 11.5, 46)
q3 <- c(9, 38, NA)
max <- c(41, NA, 79)
n <- c(84, 212, 57)
dist <- c("norm", "norm", "norm")   # input dist, as given to the page
res <- conv.fivenum(min = min, q1 = q1, median = median, q3 = q3, max = max, n = n, dist = dist,
  method = c("luo/wan/shi", "luo/wan/shi"), test = TRUE, transf = TRUE)
page <- list(mean = c(NA, NA, 46.4849532851818), sd = c(NA, NA, 13.081914835293798),
  tval = c(0.9067369362072268, 0.5680473372781066, 0.1), crit = c(0.32725934804160334, 0.18186924776601082, 0.2817866003668925))
undecided <- c(FALSE, FALSE, FALSE)   # page withheld mean/SD: R's qbeta() path decides the family
r <- list(mean = as.numeric(res$mean), sd = res$sd, tval = attr(res$mean, "tval"), crit = attr(res$mean, "crit"))
bad <- 0
same <- function(a, b, tol) (is.na(a) && is.na(b)) || (!is.na(a) && !is.na(b) && abs(a - b) <= tol * max(1, abs(a)))
fld <- function(e, k) if (is.null(e[[k]])) NA_real_ else as.numeric(e[[k]])
report <- function(what, a, b) { bad <<- bad + 1; cat(sprintf("DIFFERS %s: R %s page %s\n", what, format(a, digits = 17), format(b, digits = 17))) }
for (k in c("mean", "sd", "tval", "crit")) for (i in seq_along(study)) {
  if (k %in% c("mean", "sd") && undecided[i]) next
  tol <- if (k %in% c("tval", "crit")) 1e-9 else 1e-9
  if (!same(r[[k]][i], page[[k]][i], tol)) report(paste(study[i], k), r[[k]][i], page[[k]][i])
}
cat(if (bad == 0) sprintf("MATCH: %d studies agree with metafor %s conv.fivenum\n", length(study), packageVersion("metafor")) else sprintf("MISMATCH: %d values differ\n", bad))
