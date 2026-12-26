# Fixture source for rbug-nm-comp-netmetabin-shuffled-r.json. Each local({ ... }) block is the R script that
# nma/netmetabin-panel.js rScript() writes for the arm lines of one case (rows shuffled, treatments renamed so that
# their sort order reverses), followed by cat() lines that print the matrices at 15 digits.
cat("@@ netmeta", as.character(packageVersion("netmeta")), "\n")
local({
library(netmeta)
d <- data.frame(
  studlab = c("Williamson 1999", "Dalmau 2004", "Dalmau 2000", "Boylan 1996", "Pugliese 2007", "Garcia-Huete 1997", "Findlay 2001", "Dalmau 2000", "Garcia-Huete 1997", "Himmelreich 1992", "Dalmau 2004", "Kaspar 1997", "Porte 2000", "Porte 2000", "Baudo 1992", "Planinsic 2005", "Ickx 2006", "Dalmau 2000", "Pugliese 2007", "Lodge 2005", "Kaspar 1997", "Ickx 2006", "Williamson 1999", "Baudo 1992", "Findlay 2001", "Himmelreich 1992", "Lodge 2005", "Planinsic 2005", "Boylan 1996"),
  treat = c("T05 Control/Placebo", "T02 Tranexamic acid", "T02 Tranexamic acid", "T02 Tranexamic acid", "T05 Control/Placebo", "T06 Aprotonin", "T05 Control/Placebo", "T04 EACA", "T05 Control/Placebo", "T06 Aprotonin", "T06 Aprotonin", "T02 Tranexamic acid", "T05 Control/Placebo", "T06 Aprotonin", "T05 Control/Placebo", "T01 rFVIIa", "T06 Aprotonin", "T05 Control/Placebo", "T01 rFVIIa", "T01 rFVIIa", "T05 Control/Placebo", "T02 Tranexamic acid", "T03 Solvent detergent plasma", "T07 Antithrombin III", "T06 Aprotonin", "T05 Control/Placebo", "T05 Control/Placebo", "T05 Control/Placebo", "T05 Control/Placebo"),
  event = c(0, 4, 3, 0, 0, 1, 1, 3, 3, 0, 1, 1, 4, 5, 2, 5, 0, 2, 0, 3, 0, 2, 0, 0, 0, 0, 1, 1, 3),
  n = c(13, 64, 42, 25, 10, 39, 30, 42, 41, 13, 63, 16, 48, 89, 16, 64, 24, 20, 10, 121, 16, 27, 12, 13, 33, 10, 62, 19, 20))
p <- pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR")
nb <- netmetabin(p, method = "MH", cc.pooled = FALSE)
print(nb, digits = 4)
nb$TE.common; nb$seTE.common   # log odds ratios (row against column) and standard errors
nb$Q.inconsistency; nb$df.Q.inconsistency; nb$pval.Q.inconsistency

cat("@@", "Gurusamy2011-cc0", "trts", paste(rownames(nb$TE.common), collapse = "|"), "\n")
cat("@@", "Gurusamy2011-cc0", "TE", paste(formatC(as.vector(nb$TE.common), digits = 15, format = "g"), collapse = " "), "\n")
cat("@@", "Gurusamy2011-cc0", "se", paste(formatC(as.vector(nb$seTE.common), digits = 15, format = "g"), collapse = " "), "\n")
cat("@@", "Gurusamy2011-cc0", "Q", formatC(c(nb$Q.inconsistency, nb$df.Q.inconsistency), digits = 15, format = "g"), "\n")
})
local({
library(netmeta)
d <- data.frame(
  studlab = c("Williamson 1999", "Dalmau 2004", "Dalmau 2000", "Boylan 1996", "Pugliese 2007", "Garcia-Huete 1997", "Findlay 2001", "Dalmau 2000", "Garcia-Huete 1997", "Himmelreich 1992", "Dalmau 2004", "Kaspar 1997", "Porte 2000", "Porte 2000", "Baudo 1992", "Planinsic 2005", "Ickx 2006", "Dalmau 2000", "Pugliese 2007", "Lodge 2005", "Kaspar 1997", "Ickx 2006", "Williamson 1999", "Baudo 1992", "Findlay 2001", "Himmelreich 1992", "Lodge 2005", "Planinsic 2005", "Boylan 1996"),
  treat = c("T05 Control/Placebo", "T02 Tranexamic acid", "T02 Tranexamic acid", "T02 Tranexamic acid", "T05 Control/Placebo", "T06 Aprotonin", "T05 Control/Placebo", "T04 EACA", "T05 Control/Placebo", "T06 Aprotonin", "T06 Aprotonin", "T02 Tranexamic acid", "T05 Control/Placebo", "T06 Aprotonin", "T05 Control/Placebo", "T01 rFVIIa", "T06 Aprotonin", "T05 Control/Placebo", "T01 rFVIIa", "T01 rFVIIa", "T05 Control/Placebo", "T02 Tranexamic acid", "T03 Solvent detergent plasma", "T07 Antithrombin III", "T06 Aprotonin", "T05 Control/Placebo", "T05 Control/Placebo", "T05 Control/Placebo", "T05 Control/Placebo"),
  event = c(0, 4, 3, 0, 0, 1, 1, 3, 3, 0, 1, 1, 4, 5, 2, 5, 0, 2, 0, 3, 0, 2, 0, 0, 0, 0, 1, 1, 3),
  n = c(13, 64, 42, 25, 10, 39, 30, 42, 41, 13, 63, 16, 48, 89, 16, 64, 24, 20, 10, 121, 16, 27, 12, 13, 33, 10, 62, 19, 20))
p <- pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR")
nb <- netmetabin(p, method = "MH", cc.pooled = TRUE)
print(nb, digits = 4)
nb$TE.common; nb$seTE.common   # log odds ratios (row against column) and standard errors
nb$Q.inconsistency; nb$df.Q.inconsistency; nb$pval.Q.inconsistency

cat("@@", "Gurusamy2011-cc1", "trts", paste(rownames(nb$TE.common), collapse = "|"), "\n")
cat("@@", "Gurusamy2011-cc1", "TE", paste(formatC(as.vector(nb$TE.common), digits = 15, format = "g"), collapse = " "), "\n")
cat("@@", "Gurusamy2011-cc1", "se", paste(formatC(as.vector(nb$seTE.common), digits = 15, format = "g"), collapse = " "), "\n")
cat("@@", "Gurusamy2011-cc1", "Q", formatC(c(nb$Q.inconsistency, nb$df.Q.inconsistency), digits = 15, format = "g"), "\n")
})
local({
library(netmeta)
d <- data.frame(
  studlab = c("6", "27", "18", "8", "37", "20", "38", "1", "29", "38", "30", "5", "24", "2", "26", "14", "12", "28", "2", "36", "40", "39", "40", "35", "38", "36", "22", "37", "8", "13", "41", "35", "7", "15", "13", "37", "32", "36", "22", "1", "23", "31", "33", "11", "35", "21", "6", "27", "41", "25", "10", "16", "39", "35", "9", "41", "15", "10", "11", "18", "9", "29", "40", "3", "25", "21", "33", "36", "34", "16", "5", "34", "7", "13", "31", "28", "4", "19", "14", "33", "19", "17", "32", "32", "26", "24", "20", "23", "38", "41", "4", "40", "17", "37", "3", "39", "30", "39", "12"),
  treat = c("T02 TIO-HH", "T05 LABA", "T03 Placebo", "T03 Placebo", "T06 ICS", "T03 Placebo", "T05 LABA", "T03 Placebo", "T05 LABA", "T04 LABA-ICS", "T05 LABA", "T03 Placebo", "T03 Placebo", "T01 TIO-SMI", "T05 LABA", "T02 TIO-HH", "T02 TIO-HH", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T05 LABA", "T03 Placebo", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T04 LABA-ICS", "T06 ICS", "T04 LABA-ICS", "T02 TIO-HH", "T02 TIO-HH", "T05 LABA", "T05 LABA", "T02 TIO-HH", "T03 Placebo", "T05 LABA", "T03 Placebo", "T04 LABA-ICS", "T03 Placebo", "T03 Placebo", "T01 TIO-SMI", "T06 ICS", "T04 LABA-ICS", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T03 Placebo", "T03 Placebo", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T03 Placebo", "T03 Placebo", "T04 LABA-ICS", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T05 LABA", "T02 TIO-HH", "T02 TIO-HH", "T06 ICS", "T02 TIO-HH", "T04 LABA-ICS", "T06 ICS", "T03 Placebo", "T03 Placebo", "T06 ICS", "T05 LABA", "T05 LABA", "T04 LABA-ICS", "T05 LABA", "T02 TIO-HH", "T03 Placebo", "T03 Placebo", "T03 Placebo", "T05 LABA", "T05 LABA", "T03 Placebo", "T06 ICS", "T04 LABA-ICS", "T03 Placebo", "T03 Placebo", "T03 Placebo", "T05 LABA", "T03 Placebo", "T04 LABA-ICS", "T06 ICS", "T06 ICS", "T03 Placebo", "T03 Placebo", "T04 LABA-ICS", "T02 TIO-HH", "T03 Placebo", "T05 LABA", "T05 LABA", "T02 TIO-HH", "T05 LABA", "T04 LABA-ICS", "T06 ICS", "T05 LABA"),
  event = c(15, 6, 5, 8, 0, 0, 3, 38, 9, 2, 4, 0, 2, 35, 0, 38, 64, 6, 9, 246, 6, 5, 6, 1, 3, 193, 8, 0, 7, 1, 0, 1, 1, 5, 6, 0, 7, 231, 10, 52, 4, 5, 1, 7, 2, 36, 4, 4, 3, 0, 19, 0, 5, 7, 0, 0, 6, 22, 7, 5, 1, 7, 5, 411, 0, 32, 0, 205, 2, 3, 0, 0, 2, 5, 7, 3, 6, 3, 21, 0, 0, 2, 4, 4, 6, 0, 4, 5, 7, 0, 3, 9, 1, 0, 381, 13, 2, 6, 78),
  n = c(608, 403, 127, 510, 183, 121, 372, 2002, 487, 358, 184, 117, 139, 1337, 239, 665, 3707, 394, 653, 1552, 201, 256, 208, 300, 374, 1546, 634, 178, 500, 402, 160, 284, 69, 318, 405, 185, 988, 1544, 643, 1989, 145, 92, 131, 317, 275, 375, 305, 394, 181, 434, 915, 217, 254, 845, 53, 168, 316, 914, 550, 127, 55, 507, 198, 3006, 206, 376, 131, 1542, 297, 440, 117, 148, 73, 400, 94, 388, 288, 128, 658, 125, 132, 207, 495, 481, 479, 142, 123, 145, 361, 165, 266, 205, 201, 177, 2986, 255, 189, 257, 3669))
p <- pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR")
nb <- netmetabin(p, method = "MH", cc.pooled = FALSE)
print(nb, digits = 4)
nb$TE.common; nb$seTE.common   # log odds ratios (row against column) and standard errors
nb$Q.inconsistency; nb$df.Q.inconsistency; nb$pval.Q.inconsistency

cat("@@", "Dong2013-cc0", "trts", paste(rownames(nb$TE.common), collapse = "|"), "\n")
cat("@@", "Dong2013-cc0", "TE", paste(formatC(as.vector(nb$TE.common), digits = 15, format = "g"), collapse = " "), "\n")
cat("@@", "Dong2013-cc0", "se", paste(formatC(as.vector(nb$seTE.common), digits = 15, format = "g"), collapse = " "), "\n")
cat("@@", "Dong2013-cc0", "Q", formatC(c(nb$Q.inconsistency, nb$df.Q.inconsistency), digits = 15, format = "g"), "\n")
})
local({
library(netmeta)
d <- data.frame(
  studlab = c("6", "27", "18", "8", "37", "20", "38", "1", "29", "38", "30", "5", "24", "2", "26", "14", "12", "28", "2", "36", "40", "39", "40", "35", "38", "36", "22", "37", "8", "13", "41", "35", "7", "15", "13", "37", "32", "36", "22", "1", "23", "31", "33", "11", "35", "21", "6", "27", "41", "25", "10", "16", "39", "35", "9", "41", "15", "10", "11", "18", "9", "29", "40", "3", "25", "21", "33", "36", "34", "16", "5", "34", "7", "13", "31", "28", "4", "19", "14", "33", "19", "17", "32", "32", "26", "24", "20", "23", "38", "41", "4", "40", "17", "37", "3", "39", "30", "39", "12"),
  treat = c("T02 TIO-HH", "T05 LABA", "T03 Placebo", "T03 Placebo", "T06 ICS", "T03 Placebo", "T05 LABA", "T03 Placebo", "T05 LABA", "T04 LABA-ICS", "T05 LABA", "T03 Placebo", "T03 Placebo", "T01 TIO-SMI", "T05 LABA", "T02 TIO-HH", "T02 TIO-HH", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T05 LABA", "T03 Placebo", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T04 LABA-ICS", "T06 ICS", "T04 LABA-ICS", "T02 TIO-HH", "T02 TIO-HH", "T05 LABA", "T05 LABA", "T02 TIO-HH", "T03 Placebo", "T05 LABA", "T03 Placebo", "T04 LABA-ICS", "T03 Placebo", "T03 Placebo", "T01 TIO-SMI", "T06 ICS", "T04 LABA-ICS", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T03 Placebo", "T03 Placebo", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T03 Placebo", "T03 Placebo", "T04 LABA-ICS", "T04 LABA-ICS", "T03 Placebo", "T06 ICS", "T05 LABA", "T02 TIO-HH", "T02 TIO-HH", "T06 ICS", "T02 TIO-HH", "T04 LABA-ICS", "T06 ICS", "T03 Placebo", "T03 Placebo", "T06 ICS", "T05 LABA", "T05 LABA", "T04 LABA-ICS", "T05 LABA", "T02 TIO-HH", "T03 Placebo", "T03 Placebo", "T03 Placebo", "T05 LABA", "T05 LABA", "T03 Placebo", "T06 ICS", "T04 LABA-ICS", "T03 Placebo", "T03 Placebo", "T03 Placebo", "T05 LABA", "T03 Placebo", "T04 LABA-ICS", "T06 ICS", "T06 ICS", "T03 Placebo", "T03 Placebo", "T04 LABA-ICS", "T02 TIO-HH", "T03 Placebo", "T05 LABA", "T05 LABA", "T02 TIO-HH", "T05 LABA", "T04 LABA-ICS", "T06 ICS", "T05 LABA"),
  event = c(15, 6, 5, 8, 0, 0, 3, 38, 9, 2, 4, 0, 2, 35, 0, 38, 64, 6, 9, 246, 6, 5, 6, 1, 3, 193, 8, 0, 7, 1, 0, 1, 1, 5, 6, 0, 7, 231, 10, 52, 4, 5, 1, 7, 2, 36, 4, 4, 3, 0, 19, 0, 5, 7, 0, 0, 6, 22, 7, 5, 1, 7, 5, 411, 0, 32, 0, 205, 2, 3, 0, 0, 2, 5, 7, 3, 6, 3, 21, 0, 0, 2, 4, 4, 6, 0, 4, 5, 7, 0, 3, 9, 1, 0, 381, 13, 2, 6, 78),
  n = c(608, 403, 127, 510, 183, 121, 372, 2002, 487, 358, 184, 117, 139, 1337, 239, 665, 3707, 394, 653, 1552, 201, 256, 208, 300, 374, 1546, 634, 178, 500, 402, 160, 284, 69, 318, 405, 185, 988, 1544, 643, 1989, 145, 92, 131, 317, 275, 375, 305, 394, 181, 434, 915, 217, 254, 845, 53, 168, 316, 914, 550, 127, 55, 507, 198, 3006, 206, 376, 131, 1542, 297, 440, 117, 148, 73, 400, 94, 388, 288, 128, 658, 125, 132, 207, 495, 481, 479, 142, 123, 145, 361, 165, 266, 205, 201, 177, 2986, 255, 189, 257, 3669))
p <- pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR")
nb <- netmetabin(p, method = "MH", cc.pooled = TRUE)
print(nb, digits = 4)
nb$TE.common; nb$seTE.common   # log odds ratios (row against column) and standard errors
nb$Q.inconsistency; nb$df.Q.inconsistency; nb$pval.Q.inconsistency

cat("@@", "Dong2013-cc1", "trts", paste(rownames(nb$TE.common), collapse = "|"), "\n")
cat("@@", "Dong2013-cc1", "TE", paste(formatC(as.vector(nb$TE.common), digits = 15, format = "g"), collapse = " "), "\n")
cat("@@", "Dong2013-cc1", "se", paste(formatC(as.vector(nb$seTE.common), digits = 15, format = "g"), collapse = " "), "\n")
cat("@@", "Dong2013-cc1", "Q", formatC(c(nb$Q.inconsistency, nb$df.Q.inconsistency), digits = 15, format = "g"), "\n")
})
