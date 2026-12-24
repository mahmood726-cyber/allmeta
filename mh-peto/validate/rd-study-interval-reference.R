# Per-study risk differences for every corpus table with a zero cell: the reference for the mh-peto per-study RD rows.
# meta::metabin(sm = "RD") keeps the risk difference of the counts as entered and takes its standard error from the
# counts with 0.5 added to every cell of a table that has a zero (incr = 0.5, method.incr = "only0"). The same SE comes
# from metafor::escalc("RD", add = 1/2, to = "only0", drop00 = FALSE), checked below.
# Input: CSV made from validate/corpus/corpus.json (id, j, source_row, ai, bi, ci, di), path in RH_ROWS.
# Run in webR (R 4.5.1, meta 8.3-0, metafor 4.8-0) or native R; prints one JSON document.
suppressMessages({library(meta); library(metafor)})
d <- read.csv(Sys.getenv("RH_ROWS"), stringsAsFactors = FALSE)
m <- metabin(d$ai, d$ai + d$bi, d$ci, d$ci + d$di, sm = "RD", method = "Inverse", incr = 0.5, method.incr = "only0",
             common = FALSE, random = FALSE, warn = FALSE)
stopifnot(length(m$TE) == nrow(d), all(is.finite(m$TE)), all(is.finite(m$seTE)), all(m$seTE > 0))
e <- escalc("RD", ai = d$ai, bi = d$bi, ci = d$ci, di = d$di, add = 1/2, to = "only0", drop00 = FALSE)
stopifnot(max(abs(sqrt(e$vi) - m$seTE)) < 1e-14)
stopifnot(max(abs(m$TE - (d$ai / (d$ai + d$bi) - d$ci / (d$ci + d$di)))) < 1e-15)
f <- function(x) sprintf("%.17g", x)
rows <- sprintf('{"id":"%s|RD","j":%d,"est":%s,"se":%s,"lo":%s,"hi":%s}', d$id, d$j, f(m$TE), f(m$seTE), f(m$lower), f(m$upper))
cat(sprintf('{"provenance":{"R":"%s","meta":"%s","metafor":"%s","call":"metabin(sm=RD, method=Inverse, incr=0.5, method.incr=only0); SE cross-checked with escalc(RD, add=1/2, to=only0, drop00=FALSE)","rows":%d},"studies":[\n%s\n]}\n',
            paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("meta")), as.character(packageVersion("metafor")), nrow(d), paste(rows, collapse = ",\n")))
