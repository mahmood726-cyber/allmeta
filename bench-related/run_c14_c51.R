# Runs checks C14..C51 of reproduce_critical.R one line at a time, so a missing
# package or an error in one check does not stop the rest.
args <- commandArgs(trailingOnly=TRUE)
src <- if (length(args)) args[1] else "reproduce_critical.R"
L <- readLines(src)
options(warn=-1, digits=5)
for (i in 5:11) NULL
eval(parse(text=L[4:11]), envir=globalenv())
cat("R:", R.version.string, "\n")
for (i in 39:length(L)) {
  ln <- L[i]; if (!nzchar(trimws(ln))) next
  ids <- regmatches(ln, gregexpr('show\\("C[0-9]+b?"', ln))[[1]]
  r <- tryCatch({ eval(parse(text=ln), envir=globalenv()); NULL },
                error=function(e) conditionMessage(e))
  if (!is.null(r)) cat(sprintf("ERROR line %d (%s): %s\n", i, paste(ids, collapse=","), r))
}
pk <- c("esc","metapower","effsize","metaLik","metatest","metavcov","metansue","mada","weightr","robumeta","clubSandwich","selectMeta","EValue","compute.es","altmeta","metafor","rma.exact","mvmeta")
for (p in pk) cat(p, tryCatch(as.character(packageVersion(p)), error=function(e) "NOT INSTALLED"), "\n")
