# Compare actual imported page values with base R on made-up CSV data only.
# Usage: Rscript --vanilla mapriors/tests/csv_import.R <CSV_IMPORT_R_OUTPUT file>
actual <- read.csv(commandArgs(trailingOnly = TRUE)[1], stringsAsFactors = FALSE)
check <- function(name, type, expected) {
  got <- actual[actual$case == name, ]
  stopifnot(nrow(got) == nrow(expected), all(got$type == type), all(got$loaded == nrow(expected)))
  for (field in names(expected)) {
    if (field == "trial") stopifnot(identical(as.character(got[[field]]), as.character(expected[[field]])))
    else stopifnot(isTRUE(all.equal(got[[field]], expected[[field]], tolerance = 1e-12)))
  }
  cat(name, ":", nrow(got), "imported rows and all displayed input values match R\n")
}
d <- read.csv(text = "trial,mean,sd,n\n1,1.5,2,50\n2,0.8,1.9,40")
check("numeric_ids", "continuous", d)
d <- read.csv(text = "Study ID,Events (control),N total\n1,12,40\n2,9,35", check.names = FALSE)
names(d) <- c("trial", "events", "n")
check("word_headers", "binary", d)
d <- read.csv(text = "Study ID,Mean (control),Standard Error,N total\n1,1.5,0.2,100\n2,0.8,0.3,100", check.names = FALSE)
names(d) <- c("trial", "mean", "se", "n")
d$sd <- d$se * sqrt(d$n)
check("se_headers", "continuous", d[c("trial", "mean", "sd", "n")])
d <- read.csv(text = "Study mean,SD,events,N\n2.6,1.5,26,100\nNA,2,24,80", check.names = FALSE)
d <- d[!is.na(d[[1]]), ]
check("missing_mean", "continuous", data.frame(trial = "Study 1", mean = d[[1]], sd = d$SD, n = d$N))
cat(R.version.string, "\n")
