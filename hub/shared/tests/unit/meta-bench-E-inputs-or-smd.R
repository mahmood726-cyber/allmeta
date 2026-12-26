# Reference for meta-bench-E-inputs-or-smd.test.mjs (register rows 52-55, 78, 116: OR <-> SMD conversion).
# webR: meta 8.3-0, R 4.5.1. Prints one JSON line (strip the JSON prefix).
suppressMessages(library(meta)); options(warn = -1)
set.seed(78); n <- 30
lnOR <- round(rnorm(n, 0, 1.2), 4); seOR <- round(runif(n, 0.05, 0.9), 4)
smd <- round(rnorm(n, 0, 0.8), 4); seS <- round(runif(n, 0.03, 0.6), 4)
a <- or2smd(lnOR, seOR, backtransf = FALSE)      # per-study SMD and SE from log odds ratios
b <- smd2or(smd, seS, backtransf = FALSE)        # per-study log odds ratio and SE from SMDs
# what the register reports, on its own data: the conversion of an object made with subset= stops
set.seed(1); K <- 9
Dat <- data.frame(e1=c(4,0,12,7,30,5,1,9,14),n1=c(50,40,80,60,120,33,45,70,90),e2=c(9,3,15,15,41,0,4,11,30),n2=c(52,41,79,66,118,35,44,72,91))
msg <- function(e) tryCatch({ force(e); "no error" }, error = function(z) gsub("\"", "'", conditionMessage(z)))
r78 <- msg(or2smd(metabin(e1, n1, e2, n2, data = Dat, sm = "OR", subset = 4:6)))
w <- c(3,1,4,1,5,9,2,6,5); mw <- metabin(e1, n1, e2, n2, data = Dat, sm = "OR", method = "Inverse", weights.random = w)
r52 <- c(mw$TE.random * sqrt(3) / pi, or2smd(mw)$TE.random)
f <- function(v) paste0("[", paste(formatC(v, digits = 17, format = "g"), collapse = ","), "]")
cat("JSON{\"meta\":\"", as.character(packageVersion("meta")), "\",\"lnOR\":", f(lnOR), ",\"seOR\":", f(seOR), ",\"smd_from_or\":", f(a$TE), ",\"se_smd_from_or\":", f(a$seTE),
  ",\"smd\":", f(smd), ",\"seSMD\":", f(seS), ",\"lnor_from_smd\":", f(b$TE), ",\"se_lnor_from_smd\":", f(b$seTE),
  ",\"row78\":\"", r78, "\",\"row52_expected_and_meta\":", f(r52), "}\n", sep = "")
