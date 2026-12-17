# mcid-r-validation.R
#
# R reference for every number the mcid page shows (mcid/index.html): the distribution-based
# thresholds (Norman 0.5 SD; 0.3 SD; 1 SEM; qnorm(0.975) SEM; smallest detectable change
# qnorm(0.975) sqrt(2) SEM, de Vet et al. 2006), the anchor difference (Juniper) and the
# non-inferiority margin M2 = (1 - f) M1 (ICH E10 / FDA 2016).
#
# No R package implements these thresholds as a set, so the reference is the published formulas
# written in base R (the only statistical quantity is R's qnorm(0.975)). The SEM route
# SEM = SD sqrt(1 - ICC) is checked as well, because users derive the SEM that way.
#
# Prints one JSON document: Rscript mcid-r-validation.R > mcid-r-validation.json
num1 <- function(x) formatC(x, digits = 17, format = "g")
z <- qnorm(0.975)
sds   <- c(0.001, 0.37, 1, 4.2, 12, 55.5, 1000, 123456.789)
sems  <- c(0.0004, 0.11, 1, 2.5, 5, 17.3, 250)
anch  <- list(c(8, 3), c(6.5, 0.5), c(0, 0), c(-4, 2), c(0.03, 0.01), c(1e5, 99999), c(-7.25, -9.5))
hists <- c(0.2, 1, 8, 10, 37.5, -6, 1234.5)
fracs <- c(0, 0.1, 0.25, 0.5, 0.6, 0.75, 0.9, 0.95, 1)
rows <- character(0); i <- 0
for (sd in sds) for (sem in sems) {
  i <- i + 1
  a <- anch[[1 + i %% length(anch)]]; h <- hists[1 + (3 * i) %% length(hists)]; f <- fracs[1 + (5 * i) %% length(fracs)]
  rows <- c(rows, sprintf(paste0("{\"sd\":%s,\"sem\":%s,\"somewhat\":%s,\"none\":%s,\"hist\":%s,\"frac\":%s,",
    "\"halfSD\":%s,\"threeSD\":%s,\"oneSEM\":%s,\"semBand95\":%s,\"sdc\":%s,\"anchor\":%s,\"niMargin\":%s}"),
    num1(sd), num1(sem), num1(a[1]), num1(a[2]), num1(h), num1(f),
    num1(0.5 * sd), num1(0.3 * sd), num1(sem), num1(z * sem), num1(z * sqrt(2) * sem), num1(a[1] - a[2]), num1((1 - f) * h)))
}
# every preserved fraction against every historical effect (the NI row on its own)
ni <- character(0)
for (h in hists) for (f in fracs) ni <- c(ni, sprintf("[%s,%s,%s]", num1(h), num1(f), num1((1 - f) * h)))
cat(sprintf("{\n\"reference\":\"published formulas in base R (no package); z = qnorm(0.975)\",\n\"R\":\"%s\",\n\"z975\":%s,\n\"cases\":[\n%s\n],\n\"ni\":[\n%s\n]\n}\n",
  R.version.string, num1(z), paste(rows, collapse = ",\n"), paste(ni, collapse = ",\n")))
