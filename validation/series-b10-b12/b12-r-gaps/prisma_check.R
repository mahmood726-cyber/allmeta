suppressMessages({library(dplyr); library(stringr); library(scales)})
grViz_stub <- function(x, ...) x
for (f in c("PRISMA_default_or_csv.R","PRISMA_get.R","PRISMA_add_hyperlink.R","PRISMA_calc_filetype.R","PRISMA_format.R","PRISMA_data.R","PRISMA_flowdiagram.R")) eval(parse(text=gsub("DiagrammeR::grViz","grViz_stub",readLines(file.path("/pr",f)))), envir=globalenv())
PRISMA_insert_js_ <- function(plot, ...) plot
d <- read.csv("/pr/PRISMA.csv", stringsAsFactors=FALSE)
set <- function(k, v) d$n[d$data %in% k] <<- v
for (kv in list(c("database_results","2019"),c("register_results","19"),c("duplicates","10"),c("excluded_automatic","4"),c("excluded_other","3"),
  c("records_screened","2002"),c("records_excluded","1619"),c("dbr_sought_reports","383"),c("dbr_notretrieved_reports","0"),c("dbr_assessed","383"),
  c("dbr_excluded","Not eligible, 283"),c("website_results","5"),c("organisation_results","3"),c("citations_results","12"),
  c("other_sought_reports","8"),c("other_notretrieved_reports","1"),c("other_assessed","7"),c("other_excluded","Not eligible, 4"),
  c("new_studies","103"),c("new_reports","103"))) set(kv[1], kv[2])
g <- PRISMA_flowdiagram(PRISMA_data(d), interactive=FALSE, previous=FALSE, other=TRUE, detail_databases=FALSE, detail_registers=FALSE, side_boxes=TRUE)
txt <- paste(as.character(g), collapse="\n")
for (m in regmatches(txt, gregexpr("label = '[^']*'", txt))[[1]]) if (nchar(m) > 12) cat(gsub("\\s+", " ", sub("label = ", "", m)), "\n")
