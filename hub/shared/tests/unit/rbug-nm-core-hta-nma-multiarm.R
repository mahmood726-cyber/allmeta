# Reference for rbug-nm-core-hta-nma-multiarm.test.mjs: common-effect network meta-analysis of arm-level binary
# data with a three-arm and a four-arm study (R netmeta, log odds ratios, no continuity correction needed).
library(netmeta)
arms <- data.frame(
  study = c("s1","s1","s1","s2","s2","s3","s3","s4","s4","s5","s5","s6","s6","s6","s6"),
  treatment = c("A","B","C","A","B","A","C","B","C","A","B","A","B","C","D"),
  n = c(100,100,100,150,150,120,120,200,200,80,80,90,90,90,90),
  events = c(20,30,40,30,42,25,45,60,75,15,22,18,25,33,29))
pw <- pairwise(treat = treatment, event = events, n = n, studlab = study, data = arms, sm = "OR")
nm <- netmeta(pw, common = TRUE, random = FALSE, reference.group = "A")
num <- function(x) paste0("[", paste(formatC(x, digits = 15, format = "g"), collapse = ","), "]")
str <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")
tr <- c("B", "C", "D")
writeLines(paste0('{"netmeta":"', packageVersion("netmeta"), '","study":', str(arms$study), ',"treatment":', str(arms$treatment),
  ',"n":', num(arms$n), ',"events":', num(arms$events), ',"treatments":', str(tr),
  ',"effect":', num(nm$TE.common[tr, "A"]), ',"se":', num(nm$seTE.common[tr, "A"]),
  ',"Q":', num(nm$Q), ',"df":', num(nm$df.Q), '}'), "rbug-nm-core-hta-nma-multiarm.json")
