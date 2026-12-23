# Reference values for nma/netheat-panel.js (net heat plot of Krahn, Binder and Koenig 2013, netmeta::netheat, and
# the design decomposition behind it, netmeta::decomp.design). Needs netmeta (3.4-0). Reads displays-input.csv.
#   Rscript netheat-reference.R > out.txt && node netheat-reference-build.mjs out.txt
# ALM_INPUT: path of displays-input.csv. ALM_PART "i/n": every n-th dataset.
suppressMessages({ library(netmeta); library(meta) })
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
s <- function(v) paste0("[", paste0('"', gsub('"', '\\\\"', gsub("\\\\", "\\\\\\\\", as.character(v))), '"', collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(as.matrix(M), 1, j), collapse = ","), "]")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("netmeta")), "\n")
input <- Sys.getenv("ALM_INPUT", "displays-input.csv")
all <- read.delim(input, stringsAsFactors = FALSE, quote = "", check.names = FALSE)
ids <- unique(all$dataset)
part <- Sys.getenv("ALM_PART", "all")
if (part != "all") { kn <- as.integer(strsplit(part, "/")[[1]]); ids <- ids[seq_along(ids) %% kn[2] == kn[1] %% kn[2]] }
ns <- asNamespace("netmeta")
# netheat() with its last statement replaced, so that it returns what it drew instead of NULL
nh <- netmeta::netheat
body(nh)[[length(body(nh))]] <- quote(return(list(diff = diff, t1 = t1, wi = wi, order = h1$order, merge = h1$merge, height = h1$height, Hp = Hp, tn = tn,
  designs = as.character(design$design), comparisons = as.character(design$comparison), Qinc = Q.inc.design, residuals = residuals)))
for (id in ids) {
  d <- all[all$dataset == id, ]
  # the page's estimate is t2 - t1; netmeta's TE is treat1 - treat2
  nm <- suppressWarnings(netmeta(TE = d$est, seTE = d$se, treat1 = d$t2, treat2 = d$t1, studlab = d$study, common = TRUE, random = TRUE, method.tau = "DL"))
  k <- ns$nma_krahn(nm)
  if (!is.null(k$design)) cat("ALMKRAHN", id, paste0('{"n":', k$n, ',"d":', k$d, ',"trts":', s(k$trts), ',"design":', s(k$design$design), ',"comparison":', s(k$design$comparison),
    ',"narms":', j(k$design$narms), ',"freq":', j(k$design$freq), ',"TE_dir":', j(k$design$TE.dir), ',"seTE_dir":', j(k$design$seTE.dir), ',"TE_net":', j(k$design$TE.net),
    ',"V":', mat(k$V), ',"Hrows":', s(rownames(k$H)), ',"H":', mat(k$H), '}'), "\n")
  tw <- try(ns$tau.within(nm), silent = TRUE)
  cat("ALMTAUW", id, paste0('{"tau_within":', if (inherits(tw, "try-error")) "null" else f(tw), '}'), "\n")
  dd <- try(suppressWarnings(decomp.design(nm)), silent = TRUE)
  if (!inherits(dd, "try-error") && !is.null(dd)) cat("ALMDECOMP", id, paste0('{"Q":', j(dd$Q.decomp$Q), ',"df":', j(dd$Q.decomp$df), ',"pval":', j(dd$Q.decomp$pval),
    ',"het_design":', s(dd$Q.het.design$design), ',"het_Q":', j(dd$Q.het.design$Q), ',"het_df":', j(dd$Q.het.design$df), ',"het_p":', j(dd$Q.het.design$pval),
    ',"detach_design":', s(dd$Q.inc.detach$design), ',"detach_Q":', j(dd$Q.inc.detach$Q), ',"detach_df":', j(dd$Q.inc.detach$df), ',"detach_p":', j(dd$Q.inc.detach$pval),
    ',"Q_inc_random":', f(dd$Q.inc.random$Q), ',"df_inc_random":', f(dd$Q.inc.random$df), ',"p_inc_random":', f(dd$Q.inc.random$pval), '}'), "\n")
  for (model in c("common", "random")) {
    w <- NULL
    pdf(NULL, width = 80, height = 80)  # netheat draws; large networks need a large page
    r <- withCallingHandlers(try(nh(nm, random = model == "random"), silent = TRUE), warning = function(e) { w <<- conditionMessage(e); invokeRestart("muffleWarning") })
    dev.off()
    if (inherits(r, "try-error")) { cat("ALMHEAT", id, model, paste0('{"error":', s(gsub("[\r\n]+", " ", conditionMessage(attr(r, "condition")))), '}'), "\n"); next }
    if (is.null(r)) { cat("ALMHEAT", id, model, paste0('{"none":', s(if (is.null(w)) "" else w), '}'), "\n"); next }
    cat("ALMHEAT", id, model, paste0('{"designs":', s(r$designs), ',"comparisons":', s(r$comparisons), ',"Qinc":', j(r$Qinc), ',"residuals":', mat(r$residuals), ',"diff":', mat(r$diff),
      ',"wi":', j(r$wi), ',"order":', j(r$order), ',"merge":', mat(r$merge), ',"height":', j(r$height), ',"t1":', mat(r$t1), ',"Hp":', mat(r$Hp), ',"tn":', mat(r$tn), '}'), "\n")
  }
}
cat("ALMEND\n")
