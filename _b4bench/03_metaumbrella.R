lib <- Sys.getenv("R_LIBS_USER_BENCH", "F:/claude-temp/b4bench/lib"); .libPaths(c(lib, .libPaths()))
suppressMessages(library(metaumbrella))
cat("metaumbrella", as.character(packageVersion("metaumbrella")), " meta", as.character(packageVersion("meta")), " metaConvert", as.character(packageVersion("metaConvert")), "\n")
chk <- function(id, expr) { cat("\n==== ", id, " ====\n", sep = ""); r <- tryCatch(withCallingHandlers(expr, warning = function(w) {cat("WARNING:", conditionMessage(w), "\n"); invokeRestart("muffleWarning")}), error = function(e) cat("ERROR:", conditionMessage(e), "\n")); invisible(r) }
mk <- function(author, year, value, se, n_cases, n_controls, factor = "F1", measure = "SMD", meta_review = "R1", multiple_es = NA, r = NA)
  data.frame(meta_review, factor, author, year, measure, value, se, n_cases, n_controls, multiple_es, r, stringsAsFactors = FALSE)

base3 <- function(rB) rbind(
  mk("A", 2001, .40, .20, 50, 50, multiple_es = "outcomes", r = 0.1), mk("A", 2001, .50, .20, 50, 50, multiple_es = "outcomes", r = 0.1),
  mk("B", 2002, .30, .15, 45, 45, multiple_es = "outcomes", r = rB),  mk("B", 2002, .45, .15, 45, 45, multiple_es = "outcomes", r = rB),
  mk("C", 2003, .20, .10, 110, 110), mk("D", 2004, .35, .12, 80, 80))
chk("U1 study-specific r ignored + U2 n_sample summed", {
  for (rB in c(0.1, 0.9)) { u <- umbrella(base3(rB), mult.level = TRUE, verbose = FALSE); x <- u[[1]]$x
    cat("study B r =", rB, "\n"); print(x[, intersect(c("author","year","value","se","n_sample","n_cases","n_controls","r","multiple_es"), names(x))]) 
    cat(" hand SE of the mean of B's two outcomes with r =", rB, ":", sqrt((0.15^2 + 0.15^2 + 2*rB*0.15*0.15)/4), "\n") }
  # first study's r changed instead
  d <- base3(0.9); d$r[d$author == "A"] <- 0.9; u <- umbrella(d, mult.level = TRUE, verbose = FALSE); cat("A and B both r = 0.9:\n"); print(u[[1]]$x[, c("author","se","n_sample")])
})
chk("U2 n_sample with unequal group sizes", {
  d <- rbind(mk("A", 2001, .40, .22, 30, 60, multiple_es = "outcomes"), mk("A", 2001, .50, .22, 30, 60, multiple_es = "outcomes"),
             mk("B", 2002, .30, .14, 100, 120, multiple_es = "outcomes"), mk("B", 2002, .45, .14, 100, 120, multiple_es = "outcomes"),
             mk("C", 2003, .20, .10, 110, 111))
  u <- umbrella(d, mult.level = TRUE, verbose = FALSE); print(u[[1]]$x[, c("author","value","se","n_sample","n_cases","n_controls")]); cat("largest:\n"); print(u[[1]]$largest); print(u[[1]]$n)
})
chk("U3 single-study factor p-value depends on an unrelated factor", {
  one <- mk("Z", 2010, .30, .22, 40, 45, factor = "Single")
  for (n1 in c(4, 12, 300)) { other <- rbind(mk("A", 2001, .40, .5, n1/2 + 1, n1/2 + 1, factor = "Aaa"), mk("B", 2002, .30, .15, 45, 45, factor = "Aaa"))
    u <- umbrella(rbind(other, one), verbose = FALSE)
    cat("first row of dataset has n =", n1 + 2, "-> single-study factor p:", format(u[["Single"]]$ma_results$p.value, digits = 6), " z:", u[["Single"]]$ma_results$z, "\n") }
  u <- umbrella(one, verbose = FALSE); cat("single study alone: p:", format(u[["Single"]]$ma_results$p.value, digits = 6), " ; hand 2*pt(-|z|, 83):", 2*pt(-abs(.30/.22), 83), "\n")
})
chk("U4 true_effect = pooled", { u <- umbrella(df.SMD, true_effect = "pooled", verbose = FALSE); print(u[[1]]$esb) })
chk("U4 true_effect = largest (comparison)", { u <- umbrella(df.SMD, true_effect = "largest", verbose = FALSE); print(u[[1]]$esb$p.value) })
chk("U5 hksj: z vs p, prediction interval", {
  d <- subset(df.SMD, factor == unique(df.SMD$factor)[1])
  uh <- umbrella(d, method.var = "hksj", verbose = FALSE); ud <- umbrella(d, method.var = "DL", verbose = FALSE)
  cat("k =", uh[[1]]$n$studies, "\nhksj:\n"); print(uh[[1]]$ma_results); cat("DL:\n"); print(ud[[1]]$ma_results)
  z <- uh[[1]]$ma_results$z; cat("p implied by the reported z (normal):", 2*pnorm(-abs(z)), " ; reported p:", uh[[1]]$ma_results$p.value, "\n")
  for (f in unique(df.SMD$factor)) { d <- subset(df.SMD, factor == f); a <- umbrella(d, method.var = "hksj", verbose = FALSE)[[1]]$ma_results; b <- umbrella(d, method.var = "DL", verbose = FALSE)[[1]]$ma_results
    cat(sprintf("%-14s hksj z %.4f p %.3g CI %.4f %.4f PI %.4f %.4f | DL z %.4f p %.3g CI %.4f %.4f PI %.4f %.4f\n", f, a$z, a$p.value, a$ci_lo, a$ci_up, a$pi_lo, a$pi_up, b$z, b$p.value, b$ci_lo, b$ci_up, b$pi_lo, b$pi_up)) }
})
chk("U6 HR mixed with OR/RR", {
  d <- rbind(data.frame(meta_review = "R", factor = "Mix", author = c("A","B","C"), year = 2001:2003, measure = c("HR","OR","RR"), value = c(1.8, 1.5, 1.3), ci_lo = c(1.2, 1.1, 1.0), ci_up = c(2.7, 2.05, 1.69), n_cases = c(100, 120, 90), n_controls = c(200, 150, 210), n_exp = c(150,130,140), n_nexp = c(150,140,160), time = c(1000, NA, NA)))
  u <- umbrella(d, verbose = TRUE); print(u[[1]]$ma_results); print(u[[1]]$measure); print(u[[1]]$x[, intersect(c("author","measure","value","se"), names(u[[1]]$x))])
})
cat("\nDONE metaumbrella\n")
