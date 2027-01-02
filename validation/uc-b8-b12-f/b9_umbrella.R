# B9 Example 2: umbrella-overlap page (CCA, N, r, c, pairwise matrix, citation counts, band) vs ccaR::cca (GitHub thdiakon/ccaR 0.1.0,
# cca.R sourced from a throwaway download, read first; 1.3 KB) and base R. Page values: b9_umbrella_page.json = results JSON the page exports.
suppressMessages(library(jsonlite))
source("b9_ccaR_cca.R")
cat("R", as.character(getRversion()), "| ccaR::cca from GitHub thdiakon/ccaR R/cca.R (source file, not CRAN)\n")
pg <- fromJSON("b9_umbrella_page.json", simplifyVector=FALSE)
band <- function(p) if (p < 0.05) "Slight" else if (p < 0.10) "Moderate" else if (p < 0.15) "High" else "Very High"
ws <- "[[:space:]]+"
parse_input <- function(txt) {
  lines <- trimws(strsplit(txt, "\r?\n")[[1]]); lines <- lines[nzchar(lines) & substr(lines,1,1) != "#"]
  lab <- sub(":.*$", "", lines); rest <- sub("^[^:]*:", "", lines)
  delim <- if (any(grepl("[,;]", rest))) "[,;]" else ws
  lapply(rest, function(s) unique(trimws(strsplit(trimws(s), delim)[[1]][nzchar(trimws(strsplit(trimws(s), delim)[[1]]))])))
}
rows <- list(); allok <- TRUE
for (nm in names(pg)) {
  P <- pg[[nm]]$result$result; rev <- parse_input(pg[[nm]]$input); ids <- unique(unlist(rev))
  m <- sapply(rev, function(s) as.integer(ids %in% s)); if (is.null(dim(m))) m <- matrix(m, ncol=length(rev))
  cm <- data.frame(studies=ids, m, check.names=FALSE); colnames(cm)[-1] <- sprintf("R%02d", seq_len(ncol(m)))
  res <- cca(cm); sh <- crossprod(m); fr <- rowSums(m)
  pm <- do.call(rbind, lapply(P$matrix, unlist)); pf <- unlist(P$frequency)[ids]
  ok <- all(c(P$nTotal==res$N, P$nUnique==res$r, P$nReviews==res$c, P$groove==band(res$CCA_Proportion),
              P$sharedCount==sum(fr>1), all(pm==sh), all(pf==fr)))
  allok <- allok && ok
  rows[[nm]] <- data.frame(case=nm, c=res$c, r=res$r, N=res$N, cca_page=P$cca, cca_ccaR=res$CCA_Proportion,
                           absdiff=abs(P$cca-res$CCA_Proportion), band_page=P$groove, band_R=band(res$CCA_Proportion), all_fields_equal=ok)
}
R <- do.call(rbind, rows); rownames(R) <- NULL
print(R[c(1:3, 49:nrow(R)),], digits=17, row.names=FALSE)
cat("\ncases compared:", nrow(R), "\n")
cat("max |CCA page - ccaR|:", format(max(R$absdiff), digits=3), "\n")
cat("cases where N, r, c, band, shared count, pairwise matrix and per-study counts ALL equal:", sum(R$all_fields_equal), "of", nrow(R), "\n")
cat("page example (4 reviews):", format(R$cca_page[R$case=="page_example"], digits=17), "vs ccaR", format(R$cca_ccaR[R$case=="page_example"], digits=17), "\n")
cat("space-separated ids:", format(R$cca_page[R$case=="space_sep"], digits=17), "vs ccaR", format(R$cca_ccaR[R$case=="space_sep"], digits=17), "\n")
write.csv(R, "b9_umbrella_all_cases.csv", row.names=FALSE)
