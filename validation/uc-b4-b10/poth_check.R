# B4 ranking page: CRAN poth package vs the page engine (shared/poth.js; values in poth_page.json)
suppressMessages(library(jsonlite)); library(poth)
cat(R.version.string, "| poth", as.character(packageVersion("poth")), "\n")
pg <- fromJSON("poth_page.json")
full <- c(D=0.8375827418402236, C=0.7103282091703302, B=0.4042018619401319, A=0.047887187049314245)
pct  <- c(D=83.8, C=71.0, B=40.4, A=4.8)/100
res <- data.frame(input=c("full-precision P-scores (netmeta)","percent as typed (83.8,71.0,40.4,4.8)"),
  page=c(pg$full, pg$pct), R=c(poth::poth(full)$poth, poth::poth(pct)$poth))
res$absdiff <- abs(res$page-res$R); res$ok <- res$absdiff <= 1e-9
print(res, digits=16, row.names=FALSE); cat(sprintf("AGREE %d/%d (tolerance 1e-9)\n", sum(res$ok), nrow(res)))
