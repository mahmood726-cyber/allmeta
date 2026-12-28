# Pass 3: ~10 open metadat data sets, random-effects estimators only,
# decomposition WITHIN each effect measure (so every outcome is on one scale).
suppressMessages({library(metafor); library(metadat)})
outdir <- "research/multiverse-interactions-pilot/results_pass4"
dir.create(outdir, showWarnings = FALSE, recursive = TRUE)
estimators <- c("DL", "REML", "PM"); cis <- c("z", "knha")
droprules <- c("none", "influence"); subsets <- c("all", "drop_smallest_quartile", "drop_largest_weight")
biasadj <- c("none", "trimfill"); zeros <- c("only0", "all")

sig_of <- function(d) {
  n <- names(d)
  if (all(c("ai","bi","ci","di") %in% n)) return(list(type="bin", d=d))
  if (all(c("tpos","tneg","cpos","cneg") %in% n)) return(list(type="bin", d=transform(d, ai=tpos, bi=tneg, ci=cpos, di=cneg)))
  if (all(c("ai","n1i","ci","n2i") %in% n)) return(list(type="bin", d=transform(d, bi=n1i-ai, di=n2i-ci)))
  if (all(c("n1i","m1i","sd1i","n2i","m2i","sd2i") %in% n)) return(list(type="cont", d=d))
  NULL
}
cands <- grep("^dat\\.", data(package = "metadat")$results[, "Item"], value = TRUE)
cands <- sub(" .*", "", cands)
sets <- list()
for (nm in cands) {
  d <- tryCatch(get(nm, envir = asNamespace("metadat")), error = function(e) NULL)
  if (!is.data.frame(d)) next
  s <- sig_of(d); if (is.null(s)) next
  d <- s$d
  if (s$type == "bin") d <- d[complete.cases(d[, c("ai","bi","ci","di")]), ]
  else d <- d[complete.cases(d[, c("n1i","m1i","sd1i","n2i","m2i","sd2i")]), ]
  if (nrow(d) < 8 || nrow(d) > 100) next
  if (nm == "dat.colditz1994") next
  sets[[nm]] <- list(type = s$type, d = d)
}
cat("Candidate data sets:", paste(names(sets), collapse = ", "), "\n")
sets <- head(sets, 30)

prep <- function(d, type, measure, zero) {
  if (type == "bin") {
    a <- if (zero == "only0") list(add=1/2, to="only0") else list(add=1/2, to="all")
    es <- do.call(escalc, c(list(measure=measure, ai=d$ai, bi=d$bi, ci=d$ci, di=d$di, data=d), a))
    es$n <- d$ai + d$bi + d$ci + d$di
  } else {
    es <- escalc(measure=measure, n1i=d$n1i, m1i=d$m1i, sd1i=d$sd1i, n2i=d$n2i, m2i=d$m2i, sd2i=d$sd2i, data=d)
    es$n <- d$n1i + d$n2i
  }
  es[is.finite(es$yi) & is.finite(es$vi) & es$vi > 0, ]
}
run_cell <- function(d, type, measure, zero, est, ci, drop, sub, bias) {
  suppressWarnings(tryCatch({
    es <- prep(d, type, measure, zero)
    if (drop == "influence") { b <- rma(yi, vi, data=es, method="REML"); es <- es[abs(rstudent(b)$z) <= 2, ] }
    if (sub == "drop_smallest_quartile") es <- es[es$n >= quantile(es$n, .25), ]
    if (sub == "drop_largest_weight") es <- es[-which.min(es$vi), ]
    if (nrow(es) < 4) return(c(est=NA, z=NA))
    m <- rma(yi, vi, data=es, method=est, test=ci)
    if (bias == "trimfill") m <- trimfill(m)
    c(est=as.numeric(m$beta), z=as.numeric(m$zval))
  }, error = function(e) c(est=NA, z=NA)))
}
decomp <- function(g, facs, y) {
  f <- as.formula(paste(y, "~", paste(facs, collapse="*")))
  a <- summary(aov(f, data=g))[[1]]; nm <- trimws(rownames(a)); ss <- a[["Sum Sq"]]
  k <- nm != "Residuals"; ss <- ss[k]; nm <- nm[k]; tot <- sum(ss)
  if (!is.finite(tot) || tot <= 1e-12) return(NULL)
  ord <- lengths(strsplit(nm, ":"))
  shap <- sapply(facs, function(f1) sum(ss[sapply(strsplit(nm, ":"), function(t) f1 %in% t)] / ord[sapply(strsplit(nm, ":"), function(t) f1 %in% t)])) / tot
  c(main=sum(ss[ord==1])/tot, two=sum(ss[ord==2])/tot, three=sum(ss[ord>=3])/tot, shap)
}
rows <- list()
for (nm in names(sets)) {
  s <- sets[[nm]]; measures <- if (s$type == "bin") c("RR","OR","RD") else c("SMD","SMDH","MD")
  zs <- if (s$type == "bin") zeros else "none"
  for (me in measures) {
    g <- expand.grid(zero=zs, est=estimators, ci=cis, drop=droprules, sub=subsets, bias=biasadj, stringsAsFactors=TRUE)
    r <- t(mapply(function(...) run_cell(s$d, s$type, me, ...), as.character(g$zero), as.character(g$est),
                  as.character(g$ci), as.character(g$drop), as.character(g$sub), as.character(g$bias)))
    g$est_v <- r[, "est"]; g$z <- r[, "z"]; g <- g[is.finite(g$z), ]
    g$concl <- ifelse(abs(g$z) > 1.96, sign(g$z), 0)
    facs <- c("zero","est","ci","drop","sub","bias"); facs <- facs[sapply(facs, function(f) nlevels(droplevels(g[[f]])) > 1)]
    g <- droplevels(g)
    de <- tryCatch(decomp(g, facs, "est_v"), error=function(e) NULL)
    dz <- tryCatch(decomp(g, facs, "z"), error=function(e) NULL)
    dc <- tryCatch(decomp(g, facs, "concl"), error=function(e) NULL)
    nflip <- sum(g$concl != g$concl[g$est=="REML" & g$ci=="z" & g$drop=="none" & g$sub=="all" & g$bias=="none"][1])
    how <- if (!is.null(dz)) sum(dz[intersect(c("zero","est","ci"), names(dz))]) else NA
    which_ <- if (!is.null(dz)) sum(dz[intersect(c("drop","sub","bias"), names(dz))]) else NA
    rows[[length(rows)+1]] <- data.frame(dataset=nm, k=nrow(s$d), measure=me, cells=nrow(g),
      est_inter = if (!is.null(de)) de["two"]+de["three"] else NA,
      z_inter = if (!is.null(dz)) dz["two"]+dz["three"] else NA,
      concl_inter = if (!is.null(dc)) dc["two"]+dc["three"] else NA,
      concl_flips = nflip, how = how, which = which_)
    cat(nm, me, "done\n")
  }
}
res <- do.call(rbind, rows); rownames(res) <- NULL
write.csv(res, file.path(outdir, "pass3_by_dataset_measure.csv"), row.names = FALSE)
agg <- aggregate(cbind(est_inter, z_inter, concl_inter, concl_flips, how, which) ~ dataset + k, res, mean, na.action = na.pass)
write.csv(agg, file.path(outdir, "pass3_by_dataset.csv"), row.names = FALSE)
print(res, digits = 2); print(agg, digits = 2)
cat("\nMedian within-measure interaction share of effect-estimate variance:", round(median(res$est_inter, na.rm=TRUE), 3), "\n")
cat("Median z interaction share:", round(median(res$z_inter, na.rm=TRUE), 3), " IQR", round(quantile(res$z_inter, c(.25,.75), na.rm=TRUE), 3), "\n")
cat("Median how share:", round(median(res$how, na.rm=TRUE), 3), " which share:", round(median(res$which, na.rm=TRUE), 3), "\n")
cat("Data set x measure with any conclusion flip:", sum(res$concl_flips > 0), "of", nrow(res), "\n")
