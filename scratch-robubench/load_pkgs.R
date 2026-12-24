# Loads robumeta 2.1 and clubSandwich: installed packages when present (native R),
# else the CRAN source files (webR in the cloud container).
native <- requireNamespace("robumeta", quietly=TRUE) && requireNamespace("clubSandwich", quietly=TRUE)
if (native) {
  suppressPackageStartupMessages({library(robumeta); library(clubSandwich); library(metafor)})
  data(corrdat); data(hierdat); data(hedgesdat); data(oswald2013.ex1)
} else {
  suppressPackageStartupMessages(library(metafor))
  for (f in list.files("/host/cran/robumeta/R", full.names=TRUE)) source(f)
  for (f in list.files("/host/cran/robumeta/data", full.names=TRUE)) load(f)
  bread <- function(x, ...) UseMethod("bread")
  cs <- new.env(); 
  for (f in list.files("/host/cran/clubsandwich/R", full.names=TRUE)) { tx <- gsub("sandwich::bread", "bread", readLines(f), fixed=TRUE); try(eval(parse(text=tx), envir=globalenv()), silent=TRUE) }
}
cat("R:", R.version.string, "| platform:", R.version$platform, "| native pkgs:", native, "\n")
if (native) cat("robumeta", as.character(packageVersion("robumeta")), "clubSandwich", as.character(packageVersion("clubSandwich")), "metafor", as.character(packageVersion("metafor")), "\n")
