if (!exists("HERE")) HERE <- Sys.getenv("ROBU_HERE", "/host/work"); source(file.path(HERE,"load_pkgs.R")); source(file.path(HERE,"patch.R"))
RW <- read.csv(file.path(HERE, "hier_rows.csv"), colClasses = c("character","character",rep("numeric",7))); RF <- read.csv(file.path(HERE, "hier_ref.csv"))
rel <- function(a, b) max(abs(a - b) / pmax(abs(b), 1e-300))
out <- NULL
for (nm in unique(RW$case)) {
  rw <- RW[RW$case == nm, ]; rf <- RF[RF$case == nm, ]; cs <- list(name = nm, b = rf$b, se = rf$se, df = rf$df)
  X <- as.matrix(rw[, 5:9]); X <- X[, colSums(is.na(X)) == 0, drop = FALSE]
  d <- data.frame(cl = rw$cluster, y = rw$yi, v = rw$vi)
  p <- ncol(X); if (p > 1) for (j in 2:p) d[[paste0("x", j-1)]] <- X[, j]
  fo <- if (p == 1) y ~ 1 else reformulate(paste0("x", seq_len(p-1)), response = "y")
  fit <- function(fun, s) { dd <- d; dd$y <- d$y*s; dd$v <- d$v*s^2
    tryCatch(suppressWarnings(fun(fo, data = dd, studynum = cl, var.eff.size = v, modelweights = "HIER", small = TRUE)), error = function(e) NULL) }
  o <- fit(robu, 1); f <- fit(robu_fix, 1)
  pin <- c(rel(o$reg_table$b.r, unlist(cs$b)), rel(o$reg_table$SE, unlist(cs$se)), rel(o$reg_table$dfs, unlist(cs$df)))
  fx <- c(rel(f$reg_table$SE, o$reg_table$SE), rel(f$reg_table$dfs, o$reg_table$dfs))
  # smallest eigenvalue of the inside matrices at scale 1 is of order min (v+tau2+omega2)^2 (1-h)
  tot <- d$v + as.numeric(o$mod_info$tau.sq) + as.numeric(o$mod_info$omega.sq)
  res <- c(pin_b = pin[1], pin_se = pin[2], pin_df = pin[3], fix_se = fx[1], fix_df = fx[2], min_totvar_sq = min(tot)^2)
  for (s in c(0.1, 0.01, 0.001, 100)) {
    os <- fit(robu, s); fs <- fit(robu_fix, s)
    res[paste0("orig_se_x", s)] <- if (is.null(os)) NA else rel(os$reg_table$SE/s, o$reg_table$SE)
    res[paste0("orig_df_x", s)] <- if (is.null(os)) NA else rel(os$reg_table$dfs, o$reg_table$dfs)
    res[paste0("fix_se_x", s)] <- if (is.null(fs)) NA else rel(fs$reg_table$SE/s, o$reg_table$SE)
    res[paste0("fix_df_x", s)] <- if (is.null(fs)) NA else rel(fs$reg_table$dfs, o$reg_table$dfs)
  }
  out <- rbind(out, data.frame(case = cs$name, t(res)))
}
options(width = 250); print(format(out, digits = 3))
cat("\nmax over cases:\n"); print(signif(sapply(out[-1], function(x) max(x, na.rm = TRUE)), 3)); cat("NA counts:\n"); print(sapply(out[-1], function(x) sum(is.na(x))))
write.csv(out, file.path(HERE, "hier_pins_result.csv"), row.names = FALSE)
