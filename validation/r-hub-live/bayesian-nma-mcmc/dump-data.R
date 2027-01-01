# gemtc's public example network (Hasselblad 1998 smoking cessation: 24 studies, 4 treatments, binomial) -> JSON for the page side.
suppressPackageStartupMessages({library(gemtc); library(jsonlite)})
d <- gemtc::smoking$data.ab
write_json(list(ab = d), file.path(Sys.getenv("FRESH"), "smoking.json"), auto_unbox = TRUE, digits = NA)
