## [B6] R is the oracle for the data-table cell rule. For every test cell this script writes
## mapriors/tests/strict_cells.json: the field, the raw text, R's as.numeric() of the cell, and whether R accepts the
## cell as that field under the rule below. tests/strict_cells.test.js reads that JSON and drives the page (typed table
## AND CSV import) with every cell, asserting the page's accept/refuse decision and accepted value equal R's.
## Usage: Rscript mapriors/tests/strict_cells.R      (writes strict_cells.json next to this script)
##
## The rule (decided here from the WRITTEN cell, never from a rounded double):
##  - the cell, with surrounding spaces removed (as.numeric removes them too), must WHOLLY be a decimal number:
##    optional sign, digits with an optional point (or a leading point), optional exponent. Nothing else.
##  - a count (events, n) is accepted only if the written decimal is EXACTLY a non-negative whole number -- decided from
##    its digits and exponent -- and that whole number is a safe integer (<= 2^53 - 1, JavaScript's
##    Number.MAX_SAFE_INTEGER). So "1.0" and "1e2" are whole (1 and 100, as as.numeric reads them: a count may be written
##    with a decimal point if every digit after it is 0); "23.7" and "1e-400" are not (as.numeric reads "1e-400" as 0,
##    which would wrongly look whole); "9007199254740993" is whole but not safe (as.numeric reads it as
##    9007199254740992). n must also be >= 1.
##    Wholeness is decided AFTER applying the exponent: the written value is (all digits) * 10^(exponent - digits after
##    the point), so "1.2e1" is the whole number 12 (accepted) while "120e-2" is 1.2 (refused).
##  - a non-count (mean, sd) is accepted if as.numeric gives a finite value, except that a written NON-ZERO value that
##    reads as 0 (underflow, "1e-400") is refused, and one that reads as Inf ("1e400", "1e309") is refused. sd > 0.
args <- commandArgs(trailingOnly = FALSE)
here <- dirname(normalizePath(sub("^--file=", "", args[grep("^--file=", args)][1])))
GRAMMAR <- "^([+-]?)([0-9]*)(\\.([0-9]*))?([eE]([+-]?[0-9]+))?$"
MAX_SAFE <- 9007199254740991

decide <- function(field, raw) {
  v <- suppressWarnings(as.numeric(raw))
  s <- trimws(raw)
  count <- field %in% c("events", "n")
  no <- function(why) list(accept = FALSE, value = NULL, why = why, r_value = v)
  if (s == "") return(no("empty"))
  m <- regmatches(s, regexec(GRAMMAR, s))[[1]]
  if (length(m) == 0 || nchar(paste0(m[3], m[5])) == 0) return(no("not a number"))
  sign <- m[2]; int <- m[3]; frac <- m[5]; ex <- if (m[7] == "") 0 else as.numeric(m[7])
  core <- sub("^0+", "", paste0(int, frac))           # significant digits, leading zeros dropped
  zero <- core == ""                                   # the written value is exactly 0
  if (count) {
    if (zero) val <- 0 else {
      tz <- nchar(core) - nchar(sub("0+$", "", core))  # trailing zeros move into the exponent
      core <- sub("0+$", "", core)
      e2 <- ex - nchar(frac) + tz                      # written value = core * 10^e2, exactly
      if (e2 < 0) return(no("not a whole number"))
      if (sign == "-") return(no("negative"))
      if (nchar(core) + e2 > 16) return(no("not a safe integer"))
      val <- as.numeric(paste0(core, strrep("0", e2)))
      if (val > MAX_SAFE) return(no("not a safe integer"))
      if (val != v) stop("as.numeric disagrees with the exact value for ", raw)
    }
    if (field == "n" && val < 1) return(no("n is not positive"))
    return(list(accept = TRUE, value = val, why = "", r_value = v))
  }
  if (is.na(v) || !is.finite(v)) return(no("not finite"))
  if (v == 0 && !zero) return(no("underflows to 0"))
  if (field == "sd" && !(v > 0)) return(no("sd is not positive"))
  list(accept = TRUE, value = v, why = "", r_value = v)
}

cells <- list(
  c("events", "23.7"), c("events", "12"), c("n", "1e2"), c("events", "5abc"), c("mean", "-1.25"), c("sd", ".5"),
  c("mean", "0.5x"), c("n", "50.5"), c("n", "2,5"), c("events", "9007199254740993"), c("n", "9007199254740992"),
  c("events", "1e-400"), c("mean", "1e-400"), c("mean", "1e400"), c("n", "1e400"), c("events", "-3"), c("n", "-3"),
  c("events", ""), c("n", " 7 "), c("events", "+5"), c("events", "1.0"), c("mean", "1e309"), c("n", "1e309"),
  c("sd", "-1.25"), c("mean", "0"), c("events", "0"), c("events", "0e5"), c("n", "9007199254740991"),
  c("events", "120e-1"), c("mean", "5e-324"), c("events", "1.2e1"), c("events", "120e-2"))

esc <- function(x) gsub("\r", "\\\\r", gsub("\n", "\\\\n", gsub("\t", "\\\\t", gsub("([\"\\\\])", "\\\\\\1", x))))
num <- function(x) if (is.null(x) || is.na(x)) "null" else if (!is.finite(x)) sprintf("\"%s\"", format(x)) else sprintf("%.17g", x)
rows <- character(0)
for (cl in cells) {
  d <- decide(cl[1], cl[2])
  cat(sprintf("%-6s %-20s as.numeric %-24s R accepts: %-5s %s\n", cl[1], dQuote(cl[2], FALSE),
              format(d$r_value, digits = 17), d$accept, d$why))
  rows <- c(rows, sprintf("  {\"field\": \"%s\", \"raw\": \"%s\", \"r_as_numeric\": %s, \"accept\": %s, \"value\": %s, \"why\": \"%s\"}",
                          cl[1], esc(cl[2]), num(d$r_value), if (d$accept) "true" else "false",
                          if (d$accept) num(d$value) else "null", d$why))
}
## [B6 review 3] R is also the oracle for how a CSV line splits into fields (RFC 4180 quoting: a double-quoted field may
## hold the delimiter and doubled quotes ""). read.csv reads each text with the page's delimiter; its fields are what
## the page must load. A text R can only read with "EOF within quoted string" (an unterminated quote) is recorded as
## refused: the page must load none of its rows and name the line.
csv_cases <- list(
  list(name = "semicolon, delimiter inside quotes", sep = ";", text = "trial;events;n\n\"A;1\";2;10\n"),
  list(name = "comma, delimiter inside quotes", sep = ",", text = "trial,events,n\n\"Smith, 2001\",3,40\n"),
  list(name = "doubled quotes", sep = ",", text = "trial,events,n\n\"He said \"\"x\"\"\",1,5\n"),
  list(name = "tab, delimiter inside quotes", sep = "\t", text = "trial\tevents\tn\n\"T\t1\"\t4\t20\n"),
  list(name = "quoted numbers and plain row", sep = ";", text = "trial;events;n\n\"Q\";\"6\";\"60\"\nR;7;70\n"),
  list(name = "unterminated quote", sep = ",", text = "trial,events,n\n\"Bad,1,5\n"),
  ## [B6 review 4] records, not lines: a quoted field may hold newlines (LF or CRLF), and R keeps them inside the field
  list(name = "quoted newline hides a fake row", sep = ",", text = "trial,events,n\n\"Start\nFake,2,10\nEnd\",3,40\nC,1,9\n"),
  list(name = "quoted CRLF inside a CRLF file", sep = ",", text = "trial,events,n\r\n\"X\r\nY\",1,5\r\nC,2,20\r\n"),
  list(name = "more fields than the header", sep = ",", text = "trial,events,n\nA,2,5,100\nB,3,30\n"),
  list(name = "fewer fields than the header", sep = ",", text = "trial,events,n\nA,2\nB,3,30\n"),
  list(name = "single-field row", sep = ",", text = "trial,events,n\nlonely\nB,3,30\n"),
  list(name = "unterminated quote after good rows", sep = ";", text = "trial;events;n\nA;1;10\n\"B;2;20\nC;3;30\n"))
## The page's rule, applied to R's records: a record is loaded only if R counts as many fields in it as in the header
## (count.fields: one count per record, NA on the continuation lines of a quoted newline) and none of its fields holds a
## newline (the page refuses such a record rather than put a newline into a one-line input; it never splits it). An
## unclosed quote (R: "EOF within quoted string") refuses the whole import.
csv_rows <- character(0)
for (cc in csv_cases) {
  warned <- FALSE
  quote_trouble <- "EOF within quoted string|incomplete final line"
  rd <- function(expr) tryCatch(withCallingHandlers(expr,
    warning = function(w) { if (grepl(quote_trouble, conditionMessage(w))) warned <<- TRUE
                            invokeRestart("muffleWarning") }),
    error = function(e) { if (!grepl(quote_trouble, conditionMessage(e))) stop(e)  # only the quote may stop R reading
                          warned <<- TRUE; NULL })
  counts <- rd(count.fields(textConnection(cc$text), sep = cc$sep, quote = "\"", blank.lines.skip = TRUE))
  counts <- counts[!is.na(counts)]
  d <- if (warned) NULL else rd(read.csv(text = cc$text, header = FALSE, sep = cc$sep, quote = "\"", fill = TRUE,
    col.names = paste0("V", seq_len(max(counts))), colClasses = "character", na.strings = character(0), strip.white = FALSE))
  rows_json <- "[]"
  if (!warned) {
    stopifnot(nrow(d) == length(counts))
    hdr <- unlist(d[1, seq_len(counts[1])]); col <- function(nm) match(nm, hdr)
    keep <- which(seq_len(nrow(d)) > 1 & counts == counts[1] & !apply(d, 1, function(r) any(grepl("\n", r))))
    rows_json <- paste0("[", paste(vapply(keep, function(k) sprintf("[\"%s\", %s, %s]", esc(d[k, col("trial")]),
      num(as.numeric(d[k, col("events")])), num(as.numeric(d[k, col("n")]))), ""), collapse = ", "), "]")
  }
  cat(sprintf("csv %-38s refused: %-5s rows: %s\n", cc$name, warned, rows_json))
  csv_rows <- c(csv_rows, sprintf("  {\"name\": \"%s\", \"sep\": \"%s\", \"text\": \"%s\", \"refused\": %s, \"rows\": %s}",
                                  cc$name, esc(cc$sep), esc(cc$text), if (warned) "true" else "false", rows_json))
}
if (!any(grepl("\"refused\": true", csv_rows))) { cat("R read the unterminated quote without complaint\n"); quit(status = 1) }

out <- file.path(here, "strict_cells.json")
writeLines(c("{\"generated_by\": \"mapriors/tests/strict_cells.R\", \"r_version\": \"", R.version.string,
             "\", \"cells\": [\n", paste(rows, collapse = ",\n"), "\n],\n\"csv_cases\": [\n",
             paste(csv_rows, collapse = ",\n"), "\n]}\n"), out, sep = "")
## R-side sanity: the cases named in the review must come out as the review requires.
must <- list(c("events", "9007199254740993", FALSE), c("n", "9007199254740992", FALSE), c("events", "1e-400", FALSE),
             c("events", "1.0", TRUE), c("n", " 7 ", TRUE), c("mean", "1e-400", FALSE), c("mean", "1e400", FALSE),
             c("events", "-3", FALSE), c("n", "1e2", TRUE), c("events", "23.7", FALSE), c("events", "1.2e1", TRUE),
             c("events", "120e-2", FALSE))
for (k in must) if (decide(k[1], k[2])$accept != as.logical(k[3])) { cat("R rule broken for", k[2], "\n"); quit(status = 1) }
cat(sprintf("wrote %s (%d cells)\n", out, length(cells)))
