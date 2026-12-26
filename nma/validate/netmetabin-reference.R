# Reference values for nma/netmetabin-panel.js: network meta-analysis of binary arm data by the Mantel-Haenszel
# method (Efthimiou et al. 2019) and the common-effect non-central hypergeometric model (Stijnen et al. 2010),
# netmeta::netmetabin(method = "MH" | "NCH"). Needs netmeta (3.4-0) and meta.
#   Rscript netmetabin-reference.R > out.txt && node netmetabin-reference-build.mjs out.txt
# ALM_PART "i/n": every n-th data set (to run in parallel).
#
# For NCH, netmetabin maximises the likelihood with optim(L-BFGS-B) and takes standard errors from optim's
# finite-difference Hessian. This script also maximises the same likelihood by Newton's method with the exact
# gradient and Hessian ("exact"), on the data netmetabin kept (res$data.design), and reports the log-likelihood and
# the gradient at both solutions, so the test can tell which one is at the optimum.
suppressMessages({ library(netmeta); library(meta) })
f <- function(v) { v <- as.numeric(v); ifelse(is.finite(v), sprintf("%.17g", v), "null") }
j <- function(v) paste0("[", paste(f(v), collapse = ","), "]")
s <- function(v) paste0("[", paste0('"', gsub('"', '\\\\"', gsub("\\\\", "\\\\\\\\", as.character(v))), '"', collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(as.matrix(M), 1, j), collapse = ","), "]")
cat("ALMVER", paste(R.version$major, R.version$minor, sep = "."), as.character(packageVersion("netmeta")), as.character(packageVersion("meta")), "\n")

sets <- list()
add <- function(name, studlab, treat, event, n) {
  d <- data.frame(studlab = as.character(studlab), treat = as.character(treat), event = as.numeric(event), n = as.numeric(n), stringsAsFactors = FALSE)
  sets[[name]] <<- d[!is.na(d$event) & !is.na(d$n), ]
}
thin <- function(name, q) { d <- sets[[name]]; add(paste0(name, "_div", q), d$studlab, d$treat, floor(d$event / q), d$n) }
data(Dong2013); add("Dong2013", Dong2013$id, Dong2013$treatment, Dong2013$death, Dong2013$randomized)
data(Gurusamy2011); add("Gurusamy2011", Gurusamy2011$study, Gurusamy2011$treatment, Gurusamy2011$death, Gurusamy2011$n)
data(Dogliotti2014); add("Dogliotti2014", Dogliotti2014$study, Dogliotti2014$treatment, Dogliotti2014$stroke, Dogliotti2014$total)
data(Baker2009); add("Baker2009", Baker2009$study, Baker2009$treatment, Baker2009$exac, Baker2009$total)
data(Woods2010); add("Woods2010", Woods2010$author, Woods2010$treatment, Woods2010$r, Woods2010$N)
data(smokingcessation)
sm <- smokingcessation; sm$id <- paste0("s", seq_len(nrow(sm)))
add("smokingcessation", rep(sm$id, 3), c(sm$treat1, sm$treat2, sm$treat3), c(sm$event1, sm$event2, sm$event3), c(sm$n1, sm$n2, sm$n3))
sets$smokingcessation <- sets$smokingcessation[sets$smokingcessation$treat != "" & !is.na(sets$smokingcessation$treat), ]
data(Linde2015)
li <- Linde2015; lt <- c(li$treatment1, li$treatment2, li$treatment3); lid <- rep(paste0("L", li$id), 3); ln <- c(li$n1, li$n2, li$n3)
keep <- !is.na(lt) & lt != ""
add("Linde2015_resp", lid[keep], lt[keep], c(li$resp1, li$resp2, li$resp3)[keep], ln[keep])
add("Linde2015_lossae", lid[keep], lt[keep], c(li$loss.ae1, li$loss.ae2, li$loss.ae3)[keep], ln[keep])
# studies left with one arm after missing values cannot be used
for (nm in names(sets)) { tb <- table(sets[[nm]]$studlab); sets[[nm]] <- sets[[nm]][sets[[nm]]$studlab %in% names(tb)[tb > 1], ] }
for (nm in c("Dong2013", "Gurusamy2011", "Dogliotti2014", "Baker2009", "smokingcessation", "Linde2015_resp")) { thin(nm, 4); thin(nm, 15) }
thin("Woods2010", 3)
# small hand-made networks for the edge cases
add("edge_two_treatments", c(1, 1, 2, 2, 3, 3), c("A", "B", "A", "B", "A", "B"), c(3, 7, 0, 2, 5, 9), c(100, 100, 80, 85, 120, 118))
add("edge_four_arm", c(1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 4, 4, 5, 5, 5), c("A", "B", "C", "D", "A", "B", "C", "D", "A", "B", "C", "D", "A", "C", "D"),
  c(4, 7, 2, 9, 1, 3, 0, 5, 6, 11, 2, 8, 3, 1, 6), c(90, 92, 88, 91, 50, 51, 49, 52, 150, 149, 70, 72, 60, 61, 59))
# arm C has no events in the only design that contains it: the treatment leaves the network (cc.pooled = FALSE)
add("edge_treatment_leaves", c(1, 1, 2, 2, 3, 3, 4, 4), c("A", "B", "A", "B", "B", "C", "B", "C"), c(3, 6, 2, 5, 4, 0, 7, 0), c(50, 50, 60, 60, 55, 55, 65, 65))
# the zero arm sits on the only link between two halves of the network
add("edge_network_splits", c(1, 1, 2, 2, 3, 3, 4, 4), c("A", "B", "B", "C", "C", "D", "C", "D"), c(3, 6, 0, 5, 4, 2, 7, 3), c(50, 50, 60, 60, 55, 55, 65, 65))
# every study has either no event or only events on arm A, so sum(event * non-event / n) is 0 for A with itself
add("edge_c_diag_zero", c(1, 1, 2, 2, 3, 3, 4, 4), c("A", "B", "A", "B", "B", "C", "A", "C"), c(0, 3, 6, 2, 4, 2, 0, 3), c(10, 12, 6, 11, 40, 41, 9, 30))
add("edge_study_without_events", c(1, 1, 2, 2, 3, 3, 4, 4, 5, 5), c("A", "B", "A", "B", "B", "C", "A", "C", "A", "C"), c(0, 0, 6, 2, 4, 2, 5, 3, 20, 20), c(10, 12, 60, 61, 40, 41, 90, 93, 20, 20))

ids <- names(sets)
part <- Sys.getenv("ALM_PART", "all")
if (part != "all") { kn <- as.integer(strsplit(part, "/")[[1]]); ids <- ids[seq_along(ids) %% kn[2] == kn[1] %% kn[2]] }

# exact maximum of the likelihood netmetabin uses for NCH, on the arms it kept
nch_exact <- function(dd, trts, start = NULL) {
  n.t <- length(trts); tt <- match(dd$treat, trts); st <- as.integer(factor(dd$studlab))
  ll <- function(x) { v <- 0; for (i in unique(st)) { r <- st == i; v <- v + sum(dd$event[r] * x[tt[r]]) - sum(dd$event[r]) * log(sum(dd$n[r] * exp(x[tt[r]]))) }; v }
  gh <- function(x) {
    g <- numeric(n.t); H <- matrix(0, n.t, n.t)
    for (i in unique(st)) {
      r <- which(st == i); w <- dd$n[r] * exp(x[tt[r]]); p <- w / sum(w); N <- sum(dd$event[r])
      g[tt[r]] <- g[tt[r]] + dd$event[r] - N * p
      H[tt[r], tt[r]] <- H[tt[r], tt[r]] - N * (diag(p, length(p)) - p %o% p)
    }
    list(g = g[-1], H = H[-1, -1, drop = FALSE])
  }
  x <- if (is.null(start)) numeric(n.t) else start; it <- 0
  repeat {
    it <- it + 1; d <- gh(x); step <- solve(d$H, -d$g); l0 <- ll(x); a <- 1
    repeat { xn <- x; xn[-1] <- x[-1] + a * step; if (ll(xn) >= l0 - 1e-12 || a < 1e-8) break; a <- a / 2 }
    x <- xn
    if (max(abs(a * step)) < 1e-13 || it > 200) break
  }
  d <- gh(x)
  list(x = x, cov = solve(-d$H), loglik = ll(x), grad = max(abs(d$g)), iter = it, ll = ll, gh = gh)
}

for (id in ids) {
  d <- sets[[id]]
  cat("ALMDATA", id, paste0('{"study":', s(d$studlab), ',"treat":', s(d$treat), ',"event":', j(d$event), ',"n":', j(d$n), '}'), "\n")
  p <- suppressWarnings(pairwise(treat = treat, event = event, n = n, studlab = studlab, data = d, sm = "OR"))
  for (method in c("MH", "NCH")) for (cc in c(FALSE, TRUE)) {
    key <- paste(id, method, if (cc) "cc" else "nocc")
    w <- character(0)
    r <- withCallingHandlers(try(netmetabin(p, method = method, cc.pooled = cc), silent = TRUE), warning = function(e) { w <<- c(w, gsub("\\s*[\r\n]+\\s*", " ", conditionMessage(e))); invokeRestart("muffleWarning") })
    if (inherits(r, "try-error")) { cat("ALMFIT", key, paste0('{"error":', s(gsub("[\r\n]+", " ", conditionMessage(attr(r, "condition")))), ',"warnings":', if (length(w)) s(w) else "[]", '}'), "\n"); next }
    dd <- do.call(rbind, r$data.design)
    out <- paste0('{"trts":', s(r$trts), ',"k":', r$k, ',"m":', r$m, ',"d":', r$d, ',"designs":', s(r$designs),
      ',"kept_study":', s(dd$studlab), ',"kept_treat":', s(dd$treat), ',"kept_design":', s(dd$design), ',"kept_event":', j(dd$event), ',"kept_n":', j(dd$n),
      ',"wide_study":', s(r$studlab), ',"wide_t1":', s(r$treat1), ',"wide_t2":', s(r$treat2),
      ',"TE":', mat(r$TE.common), ',"seTE":', mat(r$seTE.common), ',"lower":', mat(r$lower.common), ',"upper":', mat(r$upper.common), ',"pval":', mat(r$pval.common),
      ',"Q":', f(r$Q.inconsistency), ',"df":', f(r$df.Q.inconsistency), ',"pQ":', f(r$pval.Q.inconsistency),
      ',"TE_direct":', mat(r$TE.direct.common), ',"seTE_direct":', mat(r$seTE.direct.common), ',"Q_direct":', mat(r$Q.direct), ',"tau2_direct":', mat(r$tau2.direct), ',"I2_direct":', mat(r$I2.direct),
      ',"P":', mat(r$P.common), ',"prop_names":', s(names(r$prop.direct.common)), ',"prop":', j(r$prop.direct.common),
      ',"TE_indirect":', mat(r$TE.indirect.common), ',"seTE_indirect":', mat(r$seTE.indirect.common),
      ',"warnings":', if (length(w)) s(w) else "[]")
    if (method == "NCH") {
      ex <- try(nch_exact(dd, r$trts), silent = TRUE)
      if (!inherits(ex, "try-error")) {
        xr <- c(0, -r$TE.common[1, -1])   # netmetabin's solution in the same parametrisation
        n.t <- length(r$trts); TEx <- outer(ex$x, ex$x, "-"); cv <- rbind(0, cbind(0, ex$cov))
        sex <- sqrt(pmax(outer(diag(cv), diag(cv), "+") - 2 * cv, 0))
        out <- paste0(out, ',"exact":{"TE":', mat(TEx), ',"seTE":', mat(sex), ',"loglik":', f(ex$loglik), ',"grad":', f(ex$grad), ',"iter":', ex$iter,
          ',"loglik_netmeta":', f(ex$ll(xr)), ',"grad_netmeta":', f(max(abs(ex$gh(xr)$g))), '}')
      } else out <- paste0(out, ',"exact":{"error":', s(gsub("[\r\n]+", " ", conditionMessage(attr(ex, "condition")))), '}')
    }
    if (method == "MH" && all(sapply(r$data.design, function(x) length(unique(x$treat))) == 2)) {
      # independent route for networks of two-arm designs: the usual Mantel-Haenszel log odds ratio and
      # Robins-Breslow-Greenland variance of each design, combined by netmeta's common-effect model
      dl <- do.call(rbind, lapply(r$data.design, function(x) {
        tr <- sort(unique(x$treat)); a <- x[x$treat == tr[1], ]; b <- x[x$treat == tr[2], ]; b <- b[match(a$studlab, b$studlab), ]
        ai <- a$event; bi <- a$n - a$event; ci <- b$event; di <- b$n - b$event; N <- a$n + b$n
        R <- sum(ai * di / N); S <- sum(bi * ci / N); P <- (ai + di) / N; Qq <- (bi + ci) / N
        data.frame(TE = log(R / S), seTE = sqrt(sum(P * ai * di / N) / (2 * R^2) + sum(P * bi * ci / N + Qq * ai * di / N) / (2 * R * S) + sum(Qq * bi * ci / N) / (2 * S^2)),
          t1 = tr[1], t2 = tr[2], lab = x$design[1], stringsAsFactors = FALSE) }))
      ind <- try(suppressWarnings(netmeta(TE, seTE, t1, t2, lab, data = dl, common = TRUE, random = FALSE)), silent = TRUE)
      if (!inherits(ind, "try-error") && all(r$trts %in% ind$trts))
        out <- paste0(out, ',"two_arm_route":{"TE":', mat(ind$TE.common[r$trts, r$trts]), ',"seTE":', mat(ind$seTE.common[r$trts, r$trts]), ',"Q":', f(ind$Q), ',"df":', f(ind$df.Q), '}')
    }
    cat("ALMFIT", key, paste0(out, "}"), "\n")
  }
}
cat("ALMEND\n")
