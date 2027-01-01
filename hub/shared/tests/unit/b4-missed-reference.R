# Offline independent oracle. Run from the repository root with Rscript.
# No page code or existing JS outputs are read. All inputs are synthetic test data.
# Base-R normal theory / WLS closed forms; no gemtc or MCMC dependency.
stopifnot(getRversion() >= "4.6.0", requireNamespace("jsonlite", quietly = TRUE))
args <- commandArgs(trailingOnly = TRUE)
out <- if (length(args)) args[1] else "hub/shared/tests/unit/b4-missed-reference.json"

# Ranking: two identical independent observations per arm versus A.
ranking_rows <- data.frame(A = c("B", "B", "C", "C"), B = "A",
                          te = c(-0.8, -0.8, 0.3, 0.3), se = c(0.4, 0.4, 0.7, 0.7))
d <- c(A = 0, B = weighted.mean(ranking_rows$te[1:2], 1/ranking_rows$se[1:2]^2),
       C = weighted.mean(ranking_rows$te[3:4], 1/ranking_rows$se[3:4]^2))
v <- c(A = 0, B = 1/sum(1/ranking_rows$se[1:2]^2), C = 1/sum(1/ranking_rows$se[3:4]^2))
effects <- lapply(2:3, function(i) list(contrast = paste(names(d)[i], "vs A"),
  estimate = unname(d[i]), se = sqrt(unname(v[i])),
  lower = unname(d[i] - qnorm(.975)*sqrt(v[i])), upper = unname(d[i] + qnorm(.975)*sqrt(v[i]))))
scores <- sapply(1:3, function(i) mean(pnorm((d[-i]-d[i])/sqrt(v[-i]+v[i]))))
ranking <- list(rows = ranking_rows, reference = "A", reference_estimate = 0, reference_se = 0,
  effects = effects, order = names(d)[order(scores, decreasing = TRUE)],
  scores = lapply(order(scores, decreasing = TRUE), function(i)
    list(treatment = names(d)[i], sucra = scores[i], sucra_pct = round(100*scores[i], 1))))

# Independent WLS prediction in a redundant triangle, with unequal precisions.
global_rows <- data.frame(A = c("A", "A", "A", "B", "B"), B = c("B", "B", "C", "C", "C"),
                         te = c(-.3, -.6, -.2, .4, .1), se = c(.1, .2, .15, .25, .3))
X <- cbind(as.numeric(global_rows$A == "B")-as.numeric(global_rows$B == "B"),
           as.numeric(global_rows$A == "C")-as.numeric(global_rows$B == "C"))
fit <- lm.wfit(X, global_rows$te, 1/global_rows$se^2)
prediction <- as.vector(X %*% fit$coefficients)
keys <- paste(global_rows$A, "vs", global_rows$B)
predictions <- lapply(unique(keys), function(k) list(design = k, prediction = mean(prediction[keys == k])))
# A triangle with equal SE has between-design Q = closure^2 / (3*SE^2).
thresholds <- lapply(c(.049, .05, .052, .056), function(p) {
  closure <- sqrt(3*qchisq(p, 1, lower.tail = FALSE))
  list(target_p = p, rows = data.frame(A = c("A", "A", "B"), B = c("B", "C", "C"),
       te = c(0, 0, closure), se = c(1, 1, 1)), Q = closure^2/3,
       p = pchisq(closure^2/3, 1, lower.tail = FALSE), inconsistent = p < .05)
})

# Sample SD needs centring even when a modifier's location dwarfs its spread.
spread_values <- c(1e16, 1e16+2, 1e16+4)
range_values <- c(-.123456, .234567)
zero_trial <- 0; zero_target <- 0; zero_diff <- zero_trial-zero_target
positive_trial <- .5; positive_target <- 0; positive_diff <- positive_trial-positive_target
# jsonlite's 15-significant-digit numeric encoder collapses these distinct doubles.
# Preserve these INPUTS as decimal strings; consumers parse them back to numbers.
transitivity <- list(spread_values = sprintf("%.17g", spread_values), spread = sd(spread_values),
  range_values = range_values, range = diff(range(range_values)),
  short_range = signif(diff(range(range_values)), 4),
  not_screened = as.integer(min(range_values) <= 0 && diff(range(range_values)) > 0),
  zero_trial = zero_trial, zero_target = zero_target, zero_diff = zero_diff,
  zero_status = if (zero_diff == 0) "ok" else "na",
  positive_trial = positive_trial, positive_target = positive_target, positive_diff = positive_diff,
  positive_direction = if (positive_diff > 0) "over" else "under")

bucher_rows <- data.frame(study = paste0("synthetic-", 1:6),
  treat1 = c("A", "A", "B", "B", "B", "A"), treat2 = c("C", "C", "C", "C", "C", "B"),
  TE = c(.2, .3, .1, .15, .2, .1), seTE = c(.1, .2, .2, .3, .4, .2))
bucher <- list(rows = bucher_rows,
  contributingTrials = sum(bucher_rows$treat2 == "C"), excludedDirectAB = sum(bucher_rows$treat2 == "B"))
ref <- list(generator = "b4-missed-reference.R", R = R.version.string,
  method = "Independent base-R closed forms: qnorm, pnorm, lm.wfit, qchisq/pchisq, sd and counts",
  ranking = ranking, global = list(rows = global_rows, predictions = predictions, thresholds = thresholds),
  transitivity = transitivity, bucher = bucher)
jsonlite::write_json(ref, out, digits = NA, auto_unbox = TRUE, pretty = TRUE, dataframe = "rows")
cat("Wrote", out, "\n")
print(effects)
print(transitivity)
