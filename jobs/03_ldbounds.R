source(file.path(Sys.getenv("TDBENCH_JOBS", "."), "common.R"))
if (!exists("LOCAL_SRC")) suppressPackageStartupMessages(library(ldbounds))
say("ldbounds %s ; %s", if (exists("LOCAL_SRC")) "2.0.2 sourced" else ver("ldbounds"), R.version.string)
# exact per-look target check: given ldBounds result, exact per-look crossing probability vs the spend it reports
chk <- function(label, t, ..., sides = 2, alpha = 0.05) {
  r <- tryCatch(withCallingHandlers(ldBounds(t, ..., sides = sides, alpha = alpha), warning = function(w) invokeRestart("muffleWarning")), error = function(e) e)
  if (inherits(r, "error")) { say("%-34s ERROR %s", label, conditionMessage(r)); return(invisible()) }
  b <- r$upper.bounds; a <- if (sides == 2) r$lower.bounds else rep(-Inf, length(t))
  e <- exact_gs(t, pmin(b, 40), pmax(a, -40)); tot <- sum(e$up) + sum(e$lo)
  target <- diff(c(0, r$exit.pr)); got <- e$up + e$lo
  # exact bounds for the same per-look spend (sequential root finding with the oracle)
  eb <- numeric(length(t)); for (k in seq_along(t)) { if (target[k] < 1e-300) { eb[k] <- Inf; next }
    f <- function(c) { bb <- c(eb[seq_len(k - 1)], c); aa <- if (sides == 2) -bb else rep(-Inf, k); x <- exact_gs(t[1:k], pmin(bb, 40), pmax(aa, -40)); (x$up[k] + x$lo[k]) / target[k] - 1 }
    eb[k] <- tryCatch(uniroot(f, c(0, 12), tol = 1e-10)$root, error = function(e) NA) }
  say("%-34s total exact alpha %.6f (nominal %.4f) | max |bound - exact bound| = %.5f at look %d | worst per-look spend ratio %.4f", label, tot, sum(r$alpha), max(abs(pmin(b, 8) - pmin(eb, 8)), na.rm = TRUE), which.max(abs(pmin(b, 8) - pmin(eb, 8))), { q <- got / target; q[which.max(abs(log(q[target > 1e-12])))] })
  invisible(list(r = r, eb = eb))
}
blk("standard designs", {
  chk("OBF K=4", 4); chk("OBF K=5", 5); chk("Pocock K=5", 5, iuse = 2); chk("OBF K=10", 10); chk("OBF K=20", 20); chk("Pocock K=20", 20, iuse = 2)
  chk("OBF one-sided K=5 a=.025", 5, sides = 1, alpha = .025); chk("HSD -4 K=5", 5, iuse = 4, phi = -4); chk("power 3 K=5", 5, iuse = 3, phi = 3)
  x <- chk("OBF t=.1,.2,.3,.5,1", c(.1, .2, .3, .5, 1)); print(rbind(ld = x$r$upper.bounds, exact = x$eb), digits = 6)
  x <- chk("OBF t=.2,.25,.3,.6,1", c(.2, .25, .3, .6, 1)); print(rbind(ld = x$r$upper.bounds, exact = x$eb), digits = 6)
  x <- chk("OBF a=.01 K=8", 8, alpha = .01); print(rbind(ld = x$r$upper.bounds, exact = x$eb), digits = 6)
})
blk("small increment after a large one (kernel narrower than the previous grid step)", {
  for (gap in c(.05, .01, .003, .001, .0005, .0003, .0001, .00003, .00001)) { chk(sprintf("Pocock .5,.5+%g,1", gap), c(.5, .5 + gap, 1), iuse = 2); chk(sprintf("OBF .5,.5+%g,1", gap), c(.5, .5 + gap, 1)); chk(sprintf("Pocock 1-sided .3,.6,.6+%g,1", gap), c(.3, .6, .6 + gap, 1), iuse = 2, sides = 1, alpha = .025) }
})
blk("tiny first look, late close look", { for (t1 in c(.01, .001, 1e-4)) { chk(sprintf("Pocock %g,.5,1", t1), c(t1, .5, 1), iuse = 2); chk(sprintf("Pocock .5,1-%g,1", t1), c(.5, 1 - t1, 1), iuse = 2) } })
blk("alpha range", { for (a in c(1e-6, 1e-4, .001, .2, .5)) { chk(sprintf("OBF a=%g", a), c(.3, .6, 1), alpha = a); chk(sprintf("Pocock a=%g", a), c(.3, .6, 1), iuse = 2, alpha = a) } })
blk("ldPower: exit probabilities and power vs exact", {
  b <- ldBounds(5); for (dr in c(0, 1, 2.8, 3.24, 5)) { p <- try1(ldPower(b$time, za = b$lower.bounds, zb = b$upper.bounds, drift = dr)); e <- exact_gs(b$time, pmin(b$upper.bounds, 40), pmax(b$lower.bounds, -40), theta = dr)
    say("drift %.2f ldPower power %.6f exact (upper+lower) %.6f upper only %.6f", dr, p$power, sum(e$up) + sum(e$lo), sum(e$up)) }
  p <- try1(ldPower(b$time, za = b$lower.bounds, zb = b$upper.bounds, pow = 0.9)); say("drift for power .9: %.6f ; exact power at that drift %.6f", p$drift, { e <- exact_gs(b$time, pmin(b$upper.bounds, 40), pmax(b$lower.bounds, -40), theta = p$drift); sum(e$up) + sum(e$lo) })
  b1 <- ldBounds(5, sides = 1, alpha = .025); p <- try1(ldPower(b1$time, zb = b1$upper.bounds, pow = 0.9)); say("one-sided: drift for power .9: %.6f ; exact power %.6f", p$drift, sum(exact_gs(b1$time, pmin(b1$upper.bounds, 40), theta = p$drift)$up))
  p <- try1(ldPower(b1$time, zb = b1$upper.bounds, drift = -3)); say("one-sided negative drift -3: power %.3g ; exact %.3g", p$power, sum(exact_gs(b1$time, pmin(b1$upper.bounds, 40), theta = -3)$up))
})
blk("condpower", {
  print(try1(condpower(z.crit = 1.96, z.val = 1, accr = 50, outcome.type = "bin", par.c = .3, par.t = .2, N = 200)))
  print(try1(condpower(z.crit = 1.96, z.val = 1, accr = 50, outcome.type = "bin", par.c = .2, par.t = .3, N = 200)))
  print(try1(condpower(z.crit = 1.96, z.val = 1, accr = 200, outcome.type = "bin", par.c = .3, par.t = .2, N = 200)))
  print(try1(condpower(z.crit = 1.96, z.val = 1, accr = 250, outcome.type = "bin", par.c = .3, par.t = .2, N = 200)))
  print(try1(condpower(z.crit = 1.96, z.val = 1, accr = 50, outcome.type = "surv", par.c = .1, par.t = .07, N = 200)))
  print(try1(condpower(z.crit = 1.96, z.val = 1, accr = 50, outcome.type = "surv", par.c = .1, N = 200)))
  print(try1(condpower(z.crit = 1.96, z.val = 1, accr = 50, outcome.type = "mean", par.c = 1, par.t = 0, N = 200, sigma = 2)))
  print(try1(condpower(z.crit = 1.96, z.val = 1, accr = 50, outcome.type = "mean", par.c = 0, par.t = 1, N = 200, sigma = 2)))
  print(try1(condpower(z.crit = 1.96, z.val = 1, accr = 49.6, outcome.type = "mean", par.c = 1, par.t = 0, N = 200, sigma = 2)))
})
cat("\nDONE\n")
