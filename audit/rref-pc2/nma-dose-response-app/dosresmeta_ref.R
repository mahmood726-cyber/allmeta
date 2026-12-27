## dosresmeta reference for the page's agent-restricted log-linear fit, on data/*.csv.
## For each dataset and agent a: studies containing agent a; keep only a's arms and Placebo arms (studies left with >= 2 arms) -- the same
## subset run_page.cjs gives the page ("agent:<a>"). Curve (as the page's log_linear without free baseline): arm effect = study offset +
## lambda * z, z = log(dose + shift_a) for agent arms and 0 for Placebo, shift_a = half the agent's smallest positive dose in the subset.
## dosresmeta(y ~ z, id = study, v = v, covariance = "user", Slist = within-study covariance of the contrasts to the first arm
## [diag(se_j^2) + se_ref^2], method = "fixed", proc = "2stage") = fixed-effect two-stage dose-response meta-analysis with study-specific baselines.
## Stored: lambda, se(lambda), shift, number of studies / arms.   Usage (repo root): Rscript audit/rref-pc2/nma-dose-response-app/dosresmeta_ref.R
suppressMessages({ library(dosresmeta); library(jsonlite) })
dd <- "audit/rref-pc2/nma-dose-response-app/data"; OUT <- "audit/rref-pc2/nma-dose-response-app/dosresmeta_results.json"
res <- list()
for (f in sort(list.files(dd, "\\.csv$"))) { s <- sub("\\.csv$", "", f); d <- read.csv(file.path(dd, f), stringsAsFactors = FALSE)
  for (a in setdiff(unique(d$treatment), "Placebo")) {
    st <- unique(d$study[d$treatment == a]); sub <- d[d$study %in% st & d$treatment %in% c(a, "Placebo"), ]
    cn <- table(sub$study); sub <- sub[sub$study %in% names(cn)[cn >= 2], ]
    rec <- list(dataset = s, agent = a)
    if (!nrow(sub) || !any(sub$dose > 0)) { rec$error <- "no usable studies"; res[[length(res) + 1]] <- rec; next }
    shift <- min(sub$dose[sub$treatment == a & sub$dose > 0]) / 2
    sub <- sub[order(sub$study, sub$dose), ]; sub$z <- ifelse(sub$dose > 0, log(sub$dose + shift), 0)
    ## dosresmeta wants contrasts to the reference arm (first row of each study, v = 0): y_j - y_ref, with the reference row y = 0, v = 0
    Sl <- lapply(split(sub, sub$study), function(g) { m <- nrow(g) - 1; matrix(g$se[1]^2, m, m) + diag(g$se[-1]^2, m) })
    sub$y <- ave(sub$effect, sub$study, FUN = function(v) v - v[1]); first <- !duplicated(sub$study); sub$v <- ifelse(first, 0, sub$se^2)
    fit <- tryCatch(dosresmeta(y ~ z, id = study, v = v, covariance = "user", Slist = Sl, data = sub, method = "fixed", proc = "2stage"), error = function(e) e)
    if (inherits(fit, "error")) { rec$error <- conditionMessage(fit); res[[length(res) + 1]] <- rec; next }
    rec <- c(rec, list(lambda = unname(coef(fit)[1]), se = unname(sqrt(vcov(fit)[1, 1])), shift = shift, nStudies = length(unique(sub$study)), nArms = nrow(sub)))
    res[[length(res) + 1]] <- rec }
  cat(s, "done\n"); flush.console() }
writeLines(toJSON(list(versions = list(R = R.version.string, dosresmeta = as.character(packageVersion("dosresmeta")), jsonlite = as.character(packageVersion("jsonlite"))), results = res),
  auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "null"), OUT)
