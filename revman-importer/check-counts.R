# Independent count checks for the invented fixtures in outcome-pick.test.cjs.
# No statistical estimate or original study data is changed by this repair.
binary <- data.frame(events1 = rep(5, 3), n1 = rep(50, 3),
                     events2 = rep(10, 3), n2 = rep(52, 3))
continuous <- data.frame(mean1 = rep(4.9, 2), sd1 = rep(1.7, 2), n1 = rep(20, 2),
                         mean2 = rep(6.1, 2), sd2 = rep(2.3, 2), n2 = rep(22, 2))
valid_binary <- function(x) with(x, events1 >= 0 & events1 <= n1 & n1 > 0 &
                                   events2 >= 0 & events2 <= n2 & n2 > 0)
valid_continuous <- with(continuous, is.finite(mean1) & is.finite(mean2) &
                         sd1 > 0 & sd2 > 0 & n1 > 0 & n2 > 0)
mixed <- binary[1:2, ]
mixed$events1[2] <- 60
outcomes <- c(binary = nrow(binary), continuous = nrow(continuous),
              oe = 1L, iv = 1L, empty = 0L)
stopifnot(sum(valid_binary(binary)) == 3L, sum(valid_continuous) == 2L,
          sum(valid_binary(mixed)) == 1L, sum(!valid_binary(mixed)) == 1L,
          sum(valid_binary(mixed[2, ])) == 0L,
          length(outcomes[c("binary", "continuous")]) - 1L == 1L,
          length(outcomes[c("binary", "oe", "iv", "empty")]) - 1L == 3L,
          length(outcomes["binary"]) - 1L == 0L)
cat(R.version.string, "\n")
cat("PASS: selected rows 3/2; mixed valid/skipped rows 1/1; all-invalid rows 0; omitted outcomes 1/3/0.\n")
