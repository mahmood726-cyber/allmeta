# Reference values for the HTA expression language, computed by R itself (B7 K2).
# Rscript --vanilla tests/fixtures/b7_k2_expressions.R  ->  tests/fixtures/b7_k2_expressions.json
x <- 3; p <- 0.2
cases <- list(
  c("log(100)",          "log(100)"),
  c("log(8, 2)",         "log(8, 2)"),
  c("ln(10)",            "log(10)"),
  c("log10(1000)",       "log10(1000)"),
  c("-2^2",              "-2^2"),
  c("-x^2",              "-x^2"),
  c("2^-1",              "2^-1"),
  c("-2^-2",             "-2^-2"),
  c("(-2)^2",            "(-2)^2"),
  c("-2*3",              "-2*3"),
  c("2^3^2",             "2^3^2"),
  c("1 - -2^2",          "1 - -2^2"),
  c("exp(log(p))",       "exp(log(p))"),
  c("-log(1 - p)",       "-log(1 - p)"),
  c("log(1000, 10)",     "log(1000, 10)"),
  c("floor(log(1000, 10))", "floor(log(1000, 10))"),
  c("log(0.001, 10)",    "log(0.001, 10)"),
  c("log(1024, 2)",      "log(1024, 2)"),
  c("not x > 5",         "as.numeric(!x > 5)"),
  c("not x - 3",         "as.numeric(!x - 3)"),
  c("not x == 3 or p < 1", "as.numeric(!x == 3 | p < 1)")
)
out <- vapply(cases, function(cs) sprintf('{"expr": "%s", "r": "%s", "value": %.17g}', cs[1], cs[2], eval(parse(text = cs[2]))), "")
# Model-level case: a state cost written as an expression, evaluated by R with the model's parameter values.
c_alive <- 1000; dose <- 10; k <- 10
model_expr <- "c_alive + 100 * log(dose) - k^2"
model_val <- eval(parse(text = model_expr))
writeLines(c(sprintf('{"R": "%s", "context": {"x": 3, "p": 0.2},', R.version.string),
             sprintf(' "model_case": {"expr": "%s", "params": {"c_alive": 1000, "dose": 10, "k": 10}, "value": %.17g},', model_expr, model_val),
             ' "cases": [', paste(out, collapse = ",\n"), "]}"),
           "tests/fixtures/b7_k2_expressions.json")
