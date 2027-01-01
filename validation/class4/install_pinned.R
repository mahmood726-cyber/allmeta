# install "pkg=version" pins from the CRAN archive as SOURCE (RSPM serves archived versions as broken binaries)
pins <- strsplit(Sys.getenv("PIN"), " ")[[1]]
for (x in pins) {
  a <- strsplit(x, "=")[[1]]
  f <- file.path(tempdir(), sprintf("%s_%s.tar.gz", a[1], a[2]))
  download.file(sprintf("https://cran.r-project.org/src/contrib/Archive/%s/%s_%s.tar.gz", a[1], a[1], a[2]), f, mode = "wb")
  d <- file.path(tempdir(), paste0("src_", a[1])); dir.create(d); untar(f, exdir = d)
  desc <- read.dcf(file.path(d, a[1], "DESCRIPTION"), fields = c("Depends", "Imports", "LinkingTo"))
  deps <- unique(trimws(sub("\\(.*", "", unlist(strsplit(gsub("\n", " ", paste(desc, collapse = ",")), ",")))))
  deps <- setdiff(deps[nzchar(deps) & !is.na(deps) & deps != "NA"], c("R", rownames(installed.packages(priority = "base"))))
  install.packages(setdiff(deps, rownames(installed.packages())), Ncpus = 4)
  install.packages(f, repos = NULL, type = "source")
}
