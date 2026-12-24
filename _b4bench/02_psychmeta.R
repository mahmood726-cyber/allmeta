lib <- Sys.getenv("R_LIBS_USER_BENCH", "F:/claude-temp/b4bench/lib"); .libPaths(c(lib, .libPaths()))
suppressMessages(library(psychmeta))
cat("psychmeta", as.character(packageVersion("psychmeta")), "\n")
chk <- function(id, expr) { cat("\n==== ", id, " ====\n", sep = ""); r <- tryCatch(withCallingHandlers(expr, warning = function(w) {cat("WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")}), error = function(e) cat("ERROR:", conditionMessage(e), "\n")); invisible(r) }
simdelta <- function(nc, ne, delta, B = 400000, seed = 1) { set.seed(seed)
  # sufficient statistics: mean difference ~ N(delta, 1/nc + 1/ne), control SD from chi-square
  md <- rnorm(B, delta, sqrt(1/nc + 1/ne)); sc <- sqrt(rchisq(B, nc - 1) / (nc - 1)); var(md / sc) }
hedges <- function(nc, ne, delta) (nc + ne) / (nc * ne) + delta^2 / (2 * (nc - 1))   # large-sample (Hedges 1981 form for Glass's delta)
exactv <- function(nc, ne, delta) { m <- nc - 1; cm <- exp(lgamma(m/2) - log(sqrt(m/2)) - lgamma((m-1)/2)); nt <- nc*ne/(nc+ne)
  m/((m-2)*nt) * (1 + nt*delta^2) - delta^2 / cm^2 }                                   # exact variance of the uncorrected estimator (noncentral t)

chk("P1 var_error_delta, both group sizes", {
  for (cs in list(c(50,50,.5), c(20,80,.5), c(80,20,.5), c(10,200,.8), c(200,10,.8), c(30,30,0))) {
    nc <- cs[1]; ne <- cs[2]; dl <- cs[3]
    cat(sprintf("nc=%g ne=%g delta=%g | psychmeta correct_bias=FALSE %.5f, TRUE %.5f | large-sample %.5f | exact %.5f | simulation %.5f\n", nc, ne, dl,
      var_error_delta(dl, nc, ne, correct_bias = FALSE), var_error_delta(dl, nc, ne, correct_bias = TRUE), hedges(nc, ne, dl), exactv(nc, ne, dl), simdelta(nc, ne, dl)))
  }
})
chk("P1 var_error_delta, ne = NA (nc documented as total n, equal groups)", {
  for (cs in list(c(100,.5), c(60,.3), c(40,.8))) { n <- cs[1]; dl <- cs[2]
    cat(sprintf("total n=%g delta=%g | psychmeta FALSE %.5f, TRUE %.5f | large-sample (n/2 per group) %.5f | exact %.5f | simulation %.5f\n", n, dl,
      var_error_delta(dl, n, NA, correct_bias = FALSE), var_error_delta(dl, n, NA, correct_bias = TRUE), hedges(n/2, n/2, dl), exactv(n/2, n/2, dl), simdelta(n/2, n/2, dl)))
  }
  cat("nc = 50, ne = NA, delta 0.5:", var_error_delta(.5, 50, NA, correct_bias = FALSE), " ; nc = 50 and ne = 50:", var_error_delta(.5, 50, 50, correct_bias = FALSE), "\n")
})
chk("P1 mixed NA / non-NA in ne", {
  a <- var_error_delta(c(.5,.5,.5), nc = c(50,100,50), ne = c(50,NA,50), correct_bias = FALSE)
  cat("vector call :", format(a, digits = 6), "\n")
  cat("one by one  :", format(c(var_error_delta(.5,50,50,correct_bias=FALSE), var_error_delta(.5,100,NA,correct_bias=FALSE), var_error_delta(.5,50,50,correct_bias=FALSE)), digits = 6), "\n")
  b <- var_error_delta(c(.5,.5,.5), nc = c(100,50,30), ne = c(NA,50,90), correct_bias = FALSE)
  cat("vector call 2:", format(b, digits = 6), "\n")
  cat("one by one  2:", format(c(var_error_delta(.5,100,NA,correct_bias=FALSE), var_error_delta(.5,50,50,correct_bias=FALSE), var_error_delta(.5,30,90,correct_bias=FALSE)), digits = 6), "\n")
})
chk("P2 convert_es delta input, n_effective", {
  r1 <- convert_es(es = .5, input_es = "delta", output_es = "d", n1 = 50, n2 = 50); print(as.data.frame(r1$meta_input)); print(as.data.frame(r1$conf_int))
  r2 <- convert_es(es = .5, input_es = "d", output_es = "d", n1 = 50, n2 = 50); print(as.data.frame(r2$meta_input))
  r3 <- convert_es(es = .5, input_es = "delta", output_es = "r", n1 = 50, n2 = 50); print(as.data.frame(r3$meta_input))
})
chk("P3 var_error_spearman ignores correct_bias", {
  cat("TRUE :", format(var_error_spearman(r = .3, n = 30, correct_bias = TRUE), digits = 10), "\n")
  cat("FALSE:", format(var_error_spearman(r = .3, n = 30, correct_bias = FALSE), digits = 10), "\n")
  cat("1.06 * var_error_r TRUE :", format(1.06 * var_error_r(.3, 30, correct_bias = TRUE), digits = 10), "\n")
  cat("1.06 * var_error_r FALSE:", format(1.06 * var_error_r(.3, 30, correct_bias = FALSE), digits = 10), "\n")
})
chk("P4a AUC to r", { print(as.data.frame(convert_es(es = .64, input_es = "auc", output_es = "r", n1 = 50, n2 = 50)$meta_input)) })
chk("P4a AUC to r with sd1 sd2", { print(as.data.frame(convert_es(es = .64, input_es = "auc", output_es = "r", n1 = 50, n2 = 50, sd1 = 1, sd2 = 1)$meta_input)) })
chk("P4a AUC to d (for comparison)", { print(as.data.frame(convert_es(es = .64, input_es = "auc", output_es = "d", n1 = 50, n2 = 50)$meta_input)) })
chk("P4b delta to AUC", { print(as.data.frame(convert_es(es = .5, input_es = "delta", output_es = "auc", n1 = 50, n2 = 50)$meta_input)) })
chk("P4b d to AUC (for comparison)", { print(as.data.frame(convert_es(es = .5, input_es = "d", output_es = "auc", n1 = 50, n2 = 50)$meta_input)) })
chk("P5 g to d", {
  for (n in c(20, 10, 100)) { r <- convert_es(es = .5, input_es = "g", output_es = "d", n1 = n/2, n2 = n/2); df <- n - 2
    Jex <- exp(lgamma(df/2) - log(sqrt(df/2)) - lgamma((df-1)/2))
    cat(sprintf("n=%g | psychmeta d %.6f | g/(1-3/(4*df-1)) %.6f | g/J exact %.6f | g/(1-3/(4*(n-3))) %.6f\n", n, as.data.frame(r$meta_input)$d, .5/(1-3/(4*df-1)), .5/Jex, .5/(1-3/(4*(n-3)))))
    print(as.data.frame(r$meta_input)) }
  cat("var_error_g(g = .5, 10, 10):", var_error_g(.5, 10, 10), " ; var_error_g fed the already un-corrected d (what convert_es does):", var_error_g(.5/(1-3/(4*17)), 10, 10), "\n")
})
chk("P6 n2 length not checked", {
  r <- convert_es(es = c(.5,.5,.5,.5), input_es = "d", output_es = "r", n1 = c(50,50,50,50), n2 = c(50, 10)); print(as.data.frame(r$meta_input))
})
chk("P6 n1 length mismatch (is checked?)", {
  r <- convert_es(es = c(.5,.5,.5,.5), input_es = "d", output_es = "r", n1 = c(50,50,50,50), n2 = c(50,50,50,50), sd1 = c(1,1)); print(as.data.frame(r$meta_input))
})
chk("Clean check: bare-bones ma_r DL tau2 vs metafor", {
  set.seed(3); k <- 12; n <- sample(40:300, k); r <- tanh(rnorm(k, .3, .15))
  m <- suppressMessages(ma_r(rxyi = r, n = n, ma_method = "bb", wt_type = "DL", data = data.frame(r = r, n = n)))
  print(as.data.frame(get_metatab(m))[, 1:12])
})
cat("\nDONE psychmeta\n")
