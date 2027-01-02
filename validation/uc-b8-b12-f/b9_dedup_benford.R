# B9 Example 1 (dedup pairs, PRISMA arithmetic) and Benford screen. Page values: b9_pages_extract.json (page run, headless Chromium).
suppressMessages({library(jsonlite); library(Matrix)})
cat("R", as.character(getRversion()), "\n")
px <- fromJSON("b9_pages_extract.json", simplifyVector=FALSE)
d <- read.csv("../../benchmark/data/nagtegaal_2019.csv", stringsAsFactors=FALSE, encoding="UTF-8")
cat("records in file:", nrow(d), "\n")
# ---- 1. the pairs the page joined vs the labelled duplicate pairs (R set arithmetic) ----
pairs_of <- function(cl) do.call(rbind, lapply(cl, function(v) { v <- sort(as.integer(unlist(v))); t(combn(v, 2)) }))
pp <- pairs_of(px$multi); key <- function(m) paste(m[,1], m[,2], sep="/")
lab <- d[!is.na(d$duplicate_record_id) & d$duplicate_record_id != "", c("record_id","duplicate_record_id")]
lp <- cbind(pmin(lab$record_id, lab$duplicate_record_id), pmax(lab$record_id, lab$duplicate_record_id)); lp <- unique(lp)
cat("page pairs joined:", nrow(pp), "| labelled pairs in file:", nrow(lp), "\n")
cat("labelled pairs found by the page:", sum(key(lp) %in% key(pp)), "of", nrow(lp), " (recall", sprintf("%.3f", mean(key(lp) %in% key(pp))), ")\n")
cat("page pairs not labelled:", paste(setdiff(key(pp), key(lp)), collapse=", "), "\n")
cat("precision against labels alone:", sprintf("%.3f", mean(key(pp) %in% key(lp))), "(", sum(key(pp) %in% key(lp)), "/", nrow(pp), ")\n")
# ---- 2. independent R implementation (NOT a package): trigram-Jaccard on normalised titles, threshold 0.85 ----
norm <- function(s) { s <- tolower(iconv(s, "UTF-8", "ASCII//TRANSLIT")); s <- gsub("[^a-z0-9 ]", " ", s); trimws(gsub("\\s+", " ", s)) }
tg <- function(s) { s <- paste0("  ", s, "  "); n <- nchar(s); if (n < 3) return(character(0)); unique(substring(s, 1:(n-2), 3:n)) }
T <- lapply(norm(d$title), tg); vocab <- unique(unlist(T)); ix <- match
i <- rep(seq_along(T), lengths(T)); j <- match(unlist(T), vocab)
M <- sparseMatrix(i=i, j=j, x=1, dims=c(length(T), length(vocab)))
inter <- tcrossprod(M); sz <- rowSums(M)
J <- summary(inter); J <- J[J$i < J$j, ]; J$jac <- J$x / (sz[J$i] + sz[J$j] - J$x)
hit <- J[J$jac >= 0.85, ]; rp <- cbind(d$record_id[hit$i], d$record_id[hit$j]); rp <- cbind(pmin(rp[,1],rp[,2]), pmax(rp[,1],rp[,2]))
cat("independent R trigram-Jaccard >= 0.85 on titles only: pairs =", nrow(rp), "\n")
cat("  in common with the page's 15:", sum(key(rp) %in% key(pp)), "; R only:", paste(setdiff(key(rp), key(pp)), collapse=", "), "; page only:", paste(setdiff(key(pp), key(rp)), collapse=", "), "\n")
cat("  the 11 labelled pairs found by the independent R rule:", sum(key(lp) %in% key(rp)), "of 11\n")
# ---- 3. PRISMA arithmetic ----
cat("PRISMA arithmetic: 2019-17 =", 2019-17, "(2002); 2002-1619 =", 2002-1619, "(383); 383-283 =", 383-283, "(100); 1245+1832+442 =", 1245+1832+442, "(3519); +187 =", 1245+1832+442+187, "(3706)\n")
# ---- 4. Benford (first digit): chi-squared vs Benford probabilities, Nigrini MAD ----
bf <- function(txt) { x <- as.numeric(unlist(strsplit(gsub("[^0-9.]+", " ", txt), " "))); x <- x[!is.na(x) & x > 0]
  fd <- as.integer(substr(gsub("^0\\.0*|\\.", "", format(x, scientific=FALSE, trim=TRUE)), 1, 1)); fd <- as.integer(substr(sub("^0*\\.?0*", "", format(x, scientific=FALSE, trim=TRUE)), 1, 1))
  p <- log10(1 + 1/(1:9)); o <- tabulate(fd, 9); n <- sum(o); chi <- sum((o - n*p)^2/(n*p))
  c(N=n, MAD=mean(abs(o/n - p)), chisq=chi, p=pchisq(chi, 8, lower.tail=FALSE)) }
for (k in names(px$benford)) { r <- bf(px$benford[[k]]); cat(k, ": R N", r[["N"]], " MAD", sprintf("%.4f", r[["MAD"]]), " chisq", sprintf("%.2f", r[["chisq"]]), " p", signif(r[["p"]], 4), "\n   page:", gsub("\n", " ", px$benford_text[[k]]), "\n") }
