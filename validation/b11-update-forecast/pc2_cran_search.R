db <- tryCatch(tools::CRAN_package_db(), error = function(e) e)
if (inherits(db, "error")) { print(conditionMessage(db)) } else {
  cat(nrow(db), "pkgs\n"); db <- db[!duplicated(db$Package), ]
  txt <- paste(db$Package, db$Title, db$Description)
  pat <- "conditional power|predictive power|predictive probability|assurance|updated meta-analys|future trial|future stud|new trial|new stud|sample size.*meta-analys|power.*meta-analys|meta-analys.*power|living (systematic|meta)|sequential meta|trial sequential|optimal information size"
  r <- db[grepl(pat, txt, ignore.case = TRUE), c("Package", "Title")]
  print(r, row.names = FALSE, right = FALSE); saveRDS(db[, c("Package", "Title", "Description")], "cran_db.rds")
  cat("\n--- packages mentioning meta-analysis in Title:\n")
  m <- db[grepl("meta-analy|meta analy|metaanaly", db$Title, ignore.case = TRUE), c("Package","Title")]; cat(nrow(m), "\n")
  print(m[grepl("power|sample size|predict|sequential|future|update|living|trial", paste(m$Package, m$Title), ignore.case = TRUE), ], row.names = FALSE, right = FALSE)
}
