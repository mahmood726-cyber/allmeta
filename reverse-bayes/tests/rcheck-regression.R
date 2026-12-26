# Run from repository root. Generated scripts are inputs captured from the actual page harness.
for (kind in c("default", "absent", "overflow")) {
  script <- readLines(paste0("reverse-bayes/tests/rcheck-", kind, ".R"), warn=FALSE)
  output <- capture.output(eval(parse(text=script), envir=new.env()))
  cat(paste(output, collapse="\n"), "\n")
  stopifnot(any(grepl("^MATCH ",output)))
}
script <- readLines("reverse-bayes/tests/rcheck-default.R", warn=FALSE)
for (plant in c('page["z"] <- NaN; r["z"] <- NaN',
                'page["z"] <- NA; r["z"] <- NA',
                'page["tau_s"] <- NA; r["tau_s"] <- NA',
                'page["z"] <- Inf; r["z"] <- -Inf')) {
  changed <- sub("ok <- logical(0)", paste(plant,"ok <- logical(0)",sep="\n"),script,fixed=TRUE)
  output <- capture.output(eval(parse(text=changed), envir=new.env()))
  cat("PLANT: ",plant,"\n",paste(output,collapse="\n"),"\n",sep="")
  stopifnot(any(grepl("^MISMATCH ",output)))
}
cat("PASS: finite/default, absent prior, overflow and four invalid-comparison plants\n")
