## Reference for mapriors' Cochran Q p-value (prior-data conflict banner): R's pchisq(Q, df, lower.tail = FALSE).
## Usage: Rscript mapriors/tests/cochran_q_p.R > mapriors/tests/cochran_q_p.json
## Grid: df = k - 1 for k = 2..41 and selected larger df; Q from 0.01 x df to 6 x df, plus the banner thresholds
## (Q where R's p is 0.10 and 0.01, and just either side of them), so a wrong colour band would be caught.
grid <- list()
dfs <- c(1:40, 60, 99, 150, 399)
for (df in dfs) {
  qs <- c(df * c(0.01, 0.1, 0.5, 0.9, 1, 1.1, 1.5, 2, 3, 6),
          qchisq(c(0.10, 0.01), df, lower.tail = FALSE) * rep(c(1 - 1e-6, 1, 1 + 1e-6), each = 2))
  for (q in qs) grid[[length(grid) + 1]] <- list(Q = q, df = df, p = pchisq(q, df, lower.tail = FALSE), p_lower = pchisq(q, df))
}
## Tiny and huge Q (lower tail must keep tiny probabilities; review round 2: chi2CDF(1e-20, 2) gave 0)
for (c in list(c(.Machine$double.xmin * 2^-52, 1), c(1e-300, 2), c(1e-20, 2), c(1e-12, 1), c(1e-8, 5), c(1e3, 3), c(5e3, 399)))
  grid[[length(grid) + 1]] <- list(Q = c[1], df = c[2], p = pchisq(c[1], c[2], lower.tail = FALSE), p_lower = pchisq(c[1], c[2]))
cat(jsonlite::toJSON(list(R = R.version.string, cases = grid), auto_unbox = TRUE, digits = I(17)), "\n")
