# Reference for cnma-contributions.js, from the installed netmeta only.
#   Rscript contributions-reference.R <out.json>
# - component networks: netmeta::discomb estimates and row order;
# - standard networks: netmeta::netcontrib(method = "shortestpath"), to which the component method must reduce.
# The R function published with Yang et al. (2026) was NOT run; the paper's printed tables are used in the test instead.
suppressMessages({ library(netmeta); library(jsonlite) })
args <- commandArgs(TRUE)
lower <- function(x) gsub("\\s*\\+\\s*", "+", tolower(trimws(x)))
nets <- list()
nets$hypothetical <- list(inactive = "placebo", d = data.frame(
  studlab = as.character(1:8), treat1 = c("A", "B", "A", "A+B", "A", "C", "A+C", "A+C"),
  treat2 = c("Placebo", "Placebo", "B", "Placebo", "C", "Placebo", "Placebo", "C"),
  TE = c(-0.43, -0.39, -0.12, -0.82, 0.26, -0.51, -0.22, -0.19), seTE = c(0.34, 0.32, 0.33, 0.18, 0.23, 0.46, 0.29, 0.45)))
data(Linde2016)
nets$Linde2016 <- list(inactive = "placebo", d = with(Linde2016, data.frame(studlab = as.character(id), treat1, treat2, TE = lnOR, seTE = selnOR)))
data(Baker2009)
p <- suppressWarnings(pairwise(treatment, exac, total, studlab = paste(study, year), data = Baker2009, sm = "OR"))
nets$Baker2009 <- list(inactive = "placebo", d = data.frame(studlab = p$studlab, treat1 = p$treat1, treat2 = p$treat2, TE = p$TE, seTE = p$seTE))
data(Senn2013)
nets$Senn2013 <- list(inactive = "plac", std = TRUE, d = with(Senn2013, data.frame(studlab, treat1, treat2, TE, seTE)))
data(Woods2010)
p <- suppressWarnings(pairwise(treatment, r, N, studlab = author, data = Woods2010, sm = "OR"))
nets$Woods2010 <- list(inactive = "placebo", std = TRUE, d = data.frame(studlab = p$studlab, treat1 = p$treat1, treat2 = p$treat2, TE = p$TE, seTE = p$seTE))

num <- function(x) format(x, digits = 17)
out <- list(versions = list(R = R.version.string, netmeta = as.character(packageVersion("netmeta"))), data = list(), netcontrib = list())
for (id in names(nets)) {
  z <- nets[[id]]; d <- z$d
  d$treat1 <- lower(d$treat1); d$treat2 <- lower(d$treat2)
  d <- d[is.finite(d$TE) & is.finite(d$seTE), ]
  r <- tryCatch({
    if (isTRUE(z$std)) {
      nm <- netmeta(TE, seTE, treat1, treat2, studlab, data = d, common = TRUE, random = FALSE)
      nc <- netcontrib(nm, method = "shortestpath")$common
      for (rn in rownames(nc)) {
        tr <- strsplit(rn, ":")[[1]]
        if (z$inactive %in% tr) out$netcontrib[[length(out$netcontrib) + 1]] <- list(data = id, component = setdiff(tr, z$inactive), contributions = as.list(nc[rn, ]))
      }
      est <- nm$TE.common[, z$inactive]; est <- est[names(est) != z$inactive]
      nm
    } else {
      cn <- suppressWarnings(discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = z$inactive, common = TRUE, random = FALSE))
      est <- setNames(cn$Comp.common, cn$comps)
      cn
    }
  }, error = function(e) e)
  if (inherits(r, "error")) { cat(id, "refused:", conditionMessage(r), "\n"); out$data[[id]] <- list(refused = conditionMessage(r)); next }
  # rows as netmeta orders them internally
  d <- data.frame(s = r$studlab, a = r$treat1, b = r$treat2, y = r$TE, e = r$seTE)
  out$data[[id]] <- list(inactive = z$inactive, estimates = as.list(est),
    rows = unname(lapply(seq_len(nrow(d)), function(i) c(as.character(d$s[i]), d$a[i], d$b[i], num(d$y[i]), num(d$e[i])))))
  cat(id, "ok:", nrow(d), "contrasts,", length(est), "effects\n")
}
print(out$data$hypothetical$rows)
write(toJSON(out, auto_unbox = TRUE, digits = 15, null = "null"), args[1])
