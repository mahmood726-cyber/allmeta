# Base R: qnorm(0.975) and the documented MCID rules (Norman 0.5 SD; de Vet SDC = qnorm(.975) sqrt(2) SEM; Juniper anchor; NI margin (1-f) M1).
suppressPackageStartupMessages(library(jsonlite))
cases <- fromJSON("validation/r-hub-live/mcid/cases.json", simplifyVector = FALSE)
z <- qnorm(0.975); out <- list()
for (i in cases) out[[i$name]] <- list(z975 = z, halfSD = 0.5 * i$sd, threeSD = 0.3 * i$sd, oneSEM = i$sem, semBand95 = z * i$sem,
  sdc = z * sqrt(2) * i$sem, anchor = i$somewhat - i$none, niMargin = (1 - i$frac) * i$hist)
cat(toJSON(out, auto_unbox = TRUE, digits = NA))
