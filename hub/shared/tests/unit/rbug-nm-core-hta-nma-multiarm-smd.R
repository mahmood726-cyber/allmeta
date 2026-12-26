# Reference for rbug-nm-core-hta-nma-multiarm-smd.test.mjs: common-effect network meta-analysis of arm-level
# continuous data with a three-arm and a four-arm study (R netmeta). The SMDs of one multi-arm study are all
# divided by the SD pooled over ALL its arms (as meta::pairwise does), here with the exact Hedges factor on the
# pooled degrees of freedom (HTA Pro's convention, as metafor::escalc("SMD")); var = 1/n1 + 1/n2 + g^2 / (2 N).
library(netmeta)
arms <- data.frame(
  study = c("s1","s1","s1","s2","s2","s3","s3","s4","s4","s5","s5","s5","s5"),
  treatment = c("A","B","C","A","B","A","C","B","C","A","B","C","D"),
  n = c(50,60,40,80,80,70,70,90,90,30,45,35,55),
  mean = c(10,12,14,10,11.5,10,13,12,13,9,11,13.5,12),
  sd = c(4,6,9,5,5,5,6,5,6,3,5,8,6))
rows <- do.call(rbind, lapply(split(arms, arms$study), function(a) {
  df <- sum(a$n - 1); sp <- sqrt(sum((a$n - 1) * a$sd^2) / df); N <- sum(a$n)
  J <- exp(lgamma(df / 2) - 0.5 * log(df / 2) - lgamma((df - 1) / 2))
  do.call(rbind, combn(nrow(a), 2, function(i) {
    g <- J * (a$mean[i[1]] - a$mean[i[2]]) / sp
    data.frame(studlab = a$study[1], treat1 = a$treatment[i[1]], treat2 = a$treatment[i[2]], TE = g,
               seTE = sqrt(1 / a$n[i[1]] + 1 / a$n[i[2]] + g^2 / (2 * N)))
  }, simplify = FALSE))
}))
nm <- netmeta(TE, seTE, treat1, treat2, studlab, data = rows, sm = "SMD", common = TRUE, random = FALSE, reference.group = "A")
# meta::pairwise itself also uses the study-wide SD: within s1 its three SMDs add up exactly
pw <- pairwise(treat = treatment, mean = mean, sd = sd, n = n, studlab = study, data = arms, sm = "SMD")
s1 <- pw$TE[pw$studlab == "s1"]; stopifnot(abs(s1[1] + s1[3] - s1[2]) < 1e-12)
num <- function(x) paste0("[", paste(formatC(x, digits = 15, format = "g"), collapse = ","), "]")
str <- function(x) paste0("[", paste0('"', x, '"', collapse = ","), "]")
tr <- c("B", "C", "D")
writeLines(paste0('{"netmeta":"', packageVersion("netmeta"), '","study":', str(arms$study), ',"treatment":', str(arms$treatment),
  ',"n":', num(arms$n), ',"mean":', num(arms$mean), ',"sd":', num(arms$sd), ',"treatments":', str(tr),
  ',"effect":', num(nm$TE.common[tr, "A"]), ',"se":', num(nm$seTE.common[tr, "A"]),
  ',"Q":', num(nm$Q), ',"df":', num(nm$df.Q), '}'), "rbug-nm-core-hta-nma-multiarm-smd.json")
