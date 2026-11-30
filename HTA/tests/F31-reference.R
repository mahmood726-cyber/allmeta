args <- commandArgs(trailingOnly=TRUE)
# Load function definitions only: do not execute the exporter's filesystem loop.
for (expr in parse(args[[1]])) {
 if (is.call(expr) && identical(expr[[1]], as.name("<-")) && is.call(expr[[3]]) && identical(expr[[3]][[1]], as.name("function"))) eval(expr)
}
for (method in c("start", "end", "none", "trapezoidal")) {
 p <- list(settings=list(time_horizon=2,cycle_length=1,discount_rate_costs=0,discount_rate_qalys=0,half_cycle_correction=method),
   states=list(alive=list(initial_probability=1,cost=1,utility=1)),transitions=list(),parameters=list())
 r <- run_markov(p)
 cat(method, r$total_costs, r$total_qalys, "\n")
}
