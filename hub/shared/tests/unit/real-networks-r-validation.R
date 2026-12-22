# real-networks-r-validation.R -- published networks run through the B10 network pages and through R.
#
# The synthetic corpora next to this file (bucher 200, global inconsistency 60, bayesian-nma 96, multi-outcome 72) show
# the pages equal R on built networks. This script adds REAL data: the 14 network meta-analysis data sets shipped with
# netmeta 3.4 (Baker 2009, Dogliotti 2014, Dong 2013, Franchini 2012, Gurusamy 2011, Linde 2015 response and remission,
# Linde 2016, Senn 2013, Stowe 2010, Woods 2010, dietary fat, Parkinson, smoking cessation).
#
# Input to the pages: every data set is turned into contrast rows (treat1, treat2, TE, seTE) by meta::pairwise
# (netmeta's own route; default zero-cell correction) and, for multi-arm studies, only the contrasts against the study's
# first arm are kept. Each ROW is then its own two-arm study: the pages read rows, not arms, so the multi-arm
# correlation is not modelled by the page and not by the reference either. The comparison is therefore page against R
# on identical rows, not a re-analysis of the published trial.
#   nma      netmeta(random, DL, reference group) : estimates, SEs, tau2, Q, I2, and netrank P-scores in both directions
#            netmeta(common + random, DL) + decomp.design : Q total / within / between designs, df, p
#   bucher   for chosen triples A-C-B: metafor::rma(method = "FE") per link, indirect difference, SE, 95% interval, p
#            and netmeta(common) on the A-C and B-C rows only
#   mo       Linde 2015, outcomes response + remission (+ dropout): the base-R / metafor reference of
#            multi-outcome-nma-r-validation.R (generalised DL per outcome, residual correlation, GLS on observed rows,
#            rma.mv check)
# Output: sections "@@name" + one JSON line each on stdout.  Merged into the fixture by real-networks-r-validation-merge.mjs.
suppressMessages({ library(metafor); library(netmeta); library(meta); library(Matrix) })
if (!exists("SEC")) SEC <- c("nma", "bucher", "mo")
sc <- 1
nmfit <- function(...) suppressWarnings(do.call(netmeta::netmeta, list(...)))
num <- function(x) { x <- as.numeric(x); ifelse(is.na(x) | !is.finite(x), "null", sprintf("%.17g", x)) }
arr <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
mat <- function(M) paste0("[", paste(apply(M, 1, arr), collapse = ","), "]")
strs <- function(x) paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]")
clean <- function(x) gsub("[,;\t\"\\\\]", " ", trimws(as.character(x)))
ld <- function(n) { e <- new.env(); data(list = n, package = "netmeta", envir = e); get(n, e) }

# ---- rows from each data set -------------------------------------------------------------------------------------
firstarm_filter <- function(pw, first) {   # keep contrasts that involve the study's first arm
  keep <- mapply(function(s, a, b) { f <- first[[as.character(s)]]; is.null(f) || a == f || b == f }, pw$studlab, pw$treat1, pw$treat2)
  pw[keep, , drop = FALSE]
}
mk <- function(id, name, sm, pw, first = NULL) {
  pw <- pw[is.finite(pw$TE) & is.finite(pw$seTE) & pw$seTE > 0, ]
  pw$treat1 <- clean(pw$treat1); pw$treat2 <- clean(pw$treat2)
  if (!is.null(first)) { first <- lapply(first, clean); pw <- firstarm_filter(pw, first) }
  list(id = id, name = name, sm = sm, t1 = as.character(pw$treat1), t2 = as.character(pw$treat2), te = pw$TE, se = pw$seTE,
       study = as.character(pw$studlab))
}
long_first <- function(d, s, t) tapply(as.character(d[[t]]), d[[s]], function(x) x[1])
nets <- list()
d <- ld("Baker2009");  nets$Baker2009  <- mk("Baker2009", "COPD exacerbations (OR)", "OR", pairwise(treat = treatment, event = exac, n = total, studlab = study, data = d, sm = "OR"), long_first(d, "study", "treatment"))
d <- ld("Dogliotti2014"); nets$Dogliotti2014 <- mk("Dogliotti2014", "Stroke in atrial fibrillation (OR)", "OR", pairwise(treat = treatment, event = stroke, n = total, studlab = study, data = d, sm = "OR"), long_first(d, "study", "treatment"))
d <- ld("Dong2013");   nets$Dong2013   <- mk("Dong2013", "COPD mortality (OR)", "OR", pairwise(treat = treatment, event = death, n = randomized, studlab = id, data = d, sm = "OR"), long_first(d, "id", "treatment"))
d <- ld("Gurusamy2011"); nets$Gurusamy2011 <- mk("Gurusamy2011", "Mortality after liver surgery (OR)", "OR", pairwise(treat = treatment, event = death, n = n, studlab = study, data = d, sm = "OR"), long_first(d, "study", "treatment"))
d <- ld("Woods2010");  nets$Woods2010  <- mk("Woods2010", "COPD mortality (OR)", "OR", pairwise(treat = treatment, event = r, n = N, studlab = author, data = d, sm = "OR"), long_first(d, "author", "treatment"))
d <- ld("Senn2013");   nets$Senn2013   <- mk("Senn2013", "HbA1c in diabetes (MD), contrast data", "MD", data.frame(TE = d$TE, seTE = d$seTE, treat1 = d$treat1, treat2 = d$treat2, studlab = d$studlab))
d <- ld("Linde2016");  nets$Linde2016  <- mk("Linde2016", "Depression response (log OR), contrast data", "OR", data.frame(TE = d$lnOR, seTE = d$selnOR, treat1 = d$treat1, treat2 = d$treat2, studlab = d$id))
d <- ld("Franchini2012"); nets$Franchini2012 <- mk("Franchini2012", "Franchini 2012 (MD)", "MD", pairwise(treat = list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), studlab = Study, data = d, sm = "MD"), as.list(setNames(as.character(d$Treatment1), d$Study)))
d <- ld("parkinson");  nets$parkinson  <- mk("parkinson", "Parkinson off-time (MD)", "MD", pairwise(treat = list(Treatment1, Treatment2, Treatment3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), studlab = Study, data = d, sm = "MD"), as.list(setNames(as.character(d$Treatment1), d$Study)))
d <- ld("Stowe2010");  nets$Stowe2010  <- mk("Stowe2010", "Stowe 2010 (MD)", "MD", pairwise(treat = list(t1, t2, t3), n = list(n1, n2, n3), mean = list(y1, y2, y3), sd = list(sd1, sd2, sd3), studlab = study, data = d, sm = "MD"), as.list(setNames(as.character(d$t1), d$study)))
d <- ld("smokingcessation"); d$sl <- paste0("S", seq_len(nrow(d)))
nets$smokingcessation <- mk("smokingcessation", "Smoking cessation (OR)", "OR", pairwise(treat = list(treat1, treat2, treat3), event = list(event1, event2, event3), n = list(n1, n2, n3), studlab = sl, data = d, sm = "OR"), as.list(setNames(as.character(d$treat1), d$sl)))
d <- ld("dietaryfat"); d$sl <- paste0("S", seq_len(nrow(d)))
nets$dietaryfat <- mk("dietaryfat", "Dietary fat, mortality (IRR)", "IRR", pairwise(treat = list(treat1, treat2, treat3), event = list(d1, d2, d3), time = list(years1, years2, years3), studlab = sl, data = d, sm = "IRR"), as.list(setNames(as.character(d$treat1), d$sl)))
d <- ld("Linde2015")
lin <- do.call(rbind, lapply(1:3, function(k) data.frame(id = d$id, tr = d[[paste0("treatment", k)]], n = d[[paste0("n", k)]], resp = d[[paste0("resp", k)]], remi = d[[paste0("remi", k)]], loss = d[[paste0("loss", k)]], ord = k)))
lin <- lin[!is.na(lin$tr) & !is.na(lin$n), ]; lin <- lin[order(lin$id, lin$ord), ]
for (oc in c("resp", "remi")) {
  x <- lin[!is.na(lin[[oc]]), ]; cnt <- table(x$id); x <- x[x$id %in% names(cnt)[cnt >= 2], ]
  nets[[paste0("Linde2015_", oc)]] <- mk(paste0("Linde2015_", oc), paste("Depression", oc, "(OR), Linde 2015"), "OR",
    pairwise(treat = tr, event = x[[oc]], n = n, studlab = id, data = x, sm = "OR"), long_first(x, "id", "tr"))
}
if ("nma" %in% SEC) {
  out <- character(0)
  for (nt in nets) {
    rows <- data.frame(t1 = nt$t1, t2 = nt$t2, TE = nt$te, se = nt$se, stringsAsFactors = FALSE)
    lab <- paste0("s", seq_len(nrow(rows)))
    # orient: netmeta reads TE as treat1 versus treat2
    r <- tryCatch({
      nm <- nmfit(TE = rows$TE, seTE = rows$se, treat1 = rows$t1, treat2 = rows$t2, studlab = lab, common = TRUE, random = TRUE, method.tau = "DL")
      tr <- nm$trts; ref <- nm$reference.group
      qd <- decomp.design(nm)$Q.decomp
      paste0('{"id":"', nt$id, '","name":"', nt$name, '","sm":"', nt$sm, '","k":', nrow(rows), ',"trts":', strs(tr), ',"ref":"', ref, '"',
        ',"t1":', strs(rows$t1), ',"t2":', strs(rows$t2), ',"te":', arr(rows$TE), ',"se":', arr(rows$se),
        ',"est":', arr(nm$TE.random[, ref]), ',"se_est":', arr(nm$seTE.random[, ref]), ',"tau2":', num(nm$tau2), ',"Q":', num(nm$Q), ',"I2":', num(nm$I2),
        ',"pscore_small":', arr(netrank(nm, small.values = "desirable", random = TRUE)$ranking.random[tr]),
        ',"pscore_large":', arr(netrank(nm, small.values = "undesirable", random = TRUE)$ranking.random[tr]),
        ',"est_common":', arr(nm$TE.common[, ref]),
        ',"decomp":{"Q_total":', num(qd["Total", "Q"]), ',"df_total":', num(qd["Total", "df"]), ',"Q_within":', num(qd["Within designs", "Q"]),
        ',"df_within":', num(qd["Within designs", "df"]), ',"Q_between":', num(qd["Between designs", "Q"]), ',"df_between":', num(qd["Between designs", "df"]),
        ',"p_between":', num(qd["Between designs", "pval"]), '}}')
    }, error = function(e) paste0('{"id":"', nt$id, '","error":"', gsub('["\n\\\\]', " ", conditionMessage(e)), '"}'))
    out <- c(out, r)
  }
  cat("@@nma\n[", paste(out, collapse = ","), "]\n", sep = "")
}
if ("bucher" %in% SEC) {
  out <- character(0)
  for (nt in nets) {
    d <- data.frame(study = paste0("s", seq_along(nt$te)), t1 = nt$t1, t2 = nt$t2, TE = nt$te, se = nt$se, stringsAsFactors = FALSE)
    trts <- sort(unique(c(d$t1, d$t2)))
    nlink <- function(a, b) sum((d$t1 == a & d$t2 == b) | (d$t1 == b & d$t2 == a))
    cand <- NULL
    for (C in trts) for (A in setdiff(trts, C)) for (B in setdiff(trts, C)) if (A < B) {
      nac <- nlink(A, C); nbc <- nlink(B, C)
      if (nac >= 1 && nbc >= 1) cand <- rbind(cand, data.frame(A = A, B = B, C = C, nac = nac, nbc = nbc, nab = nlink(A, B), stringsAsFactors = FALSE))
    }
    if (is.null(cand)) next
    cand$score <- pmin(cand$nac, cand$nbc) * 100 + cand$nac + cand$nbc
    cand <- cand[order(-cand$score), ]
    pick <- NULL; usedC <- character(0)                  # best triple per hub first, then the rest
    for (i in seq_len(nrow(cand))) if (!(cand$C[i] %in% usedC) && length(usedC) < 3) { pick <- rbind(pick, cand[i, ]); usedC <- c(usedC, cand$C[i]) }
    pick <- pick[seq_len(min(3, nrow(pick))), , drop = FALSE]
    # one triple where a direct A-B trial exists (set aside by the page), when the data set has one
    wab <- cand[cand$nab > 0, ]; if (nrow(wab)) { w <- wab[1, ]; if (!any(pick$A == w$A & pick$B == w$B & pick$C == w$C)) pick <- rbind(pick, w) }
    for (i in seq_len(nrow(pick))) {
      A <- pick$A[i]; B <- pick$B[i]; C <- pick$C[i]
      link <- function(T) { s <- (d$t1 == T & d$t2 == C) | (d$t1 == C & d$t2 == T); y <- ifelse(d$t1[s] == T, d$TE[s], -d$TE[s])
        f <- rma(y, sei = d$se[s], method = "FE"); c(mu = c(f$beta), se = f$se, n = sum(s)) }
      ac <- link(A); bc <- link(B); mu <- ac[["mu"]] - bc[["mu"]]; se <- sqrt(ac[["se"]]^2 + bc[["se"]]^2)
      ci_of <- function(l) mu + c(-1, 1) * qnorm(1 - (1 - l) / 2) * se
      s <- d$t1 == C | d$t2 == C
      nmj <- tryCatch({
        dd <- d[(d$t1 %in% c(A, B, C)) & (d$t2 %in% c(A, B, C)) & (d$t1 == C | d$t2 == C), ]
        nm <- suppressWarnings(netmeta(TE, se, t1, t2, studlab = study, data = dd, common = TRUE, random = FALSE))
        paste0('{"mu":', num(nm$TE.common[A, B]), ',"se":', num(nm$seTE.common[A, B]), "}")
      }, error = function(e) "null")
      out <- c(out, paste0('{"id":"', nt$id, '_', A, '_', B, '_', C, '","net":"', nt$id, '","A":"', A, '","B":"', B, '","C":"', C, '","study":', strs(d$study),
        ',"t1":', strs(d$t1), ',"t2":', strs(d$t2), ',"TE":', arr(d$TE), ',"se":', arr(d$se), ',"AC":', arr(ac), ',"BC":', arr(bc),
        ',"mu":', num(mu), ',"se_ind":', num(se), ',"ci95":', arr(ci_of(.95)), ',"p":', num(2 * pnorm(-abs(mu / se))), ',"nAB":', pick$nab[i], ',"netmeta":', nmj, "}"))
    }
  }
  cat("@@bucher\n[", paste(out, collapse = ","), "]\n", sep = "")
}
if ("mo" %in% SEC) {
reference <- function(rows, trts, K, with_netmeta) {
  nb <- length(trts) - 1; n <- nrow(rows)
  Xr <- matrix(0, n, nb)
  for (i in 1:n) { a <- match(rows$tA[i], trts); b <- match(rows$tB[i], trts); if (a > 1) Xr[i, a - 1] <- -1; if (b > 1) Xr[i, b - 1] <- 1 }
  Y <- as.matrix(rows[, paste0("y", 1:K)]); S <- as.matrix(rows[, paste0("se", 1:K)])
  tau2 <- numeric(K); res <- matrix(NA, n, K); nm_tau2 <- rep(NA, K)
  for (k in 1:K) {
    ok <- !is.na(Y[, k]); df <- sum(ok) - nb
    if (sum(ok) >= 2 && df >= 1) {
      Xk <- Xr[ok, , drop = FALSE]; W <- diag(1 / S[ok, k]^2, sum(ok)); XtWXi <- solve(t(Xk) %*% W %*% Xk)
      P <- W - W %*% Xk %*% XtWXi %*% t(Xk) %*% W
      Q <- c(t(Y[ok, k]) %*% P %*% Y[ok, k])
      tau2[k] <- max(0, (Q - df) / sum(diag(P)))
      res[ok, k] <- Y[ok, k] - c(Xk %*% XtWXi %*% t(Xk) %*% W %*% Y[ok, k])
      if (with_netmeta && !any(duplicated(rows$study[ok])))
        nm_tau2[k] <- tryCatch(nmfit(TE = Y[ok, k], seTE = S[ok, k], treat1 = rows$tB[ok], treat2 = rows$tA[ok],
                            studlab = rows$study[ok], method.tau = "DL")$tau2, error = function(e) NA)
    } else res[ok, k] <- Y[ok, k]
  }
  R <- diag(K)
  if (K > 1) for (a in 1:(K - 1)) for (b in (a + 1):K) {
    both <- !is.na(Y[, a]) & !is.na(Y[, b]); r <- 0
    if (sum(both) >= 3) {
      ea <- res[both, a]; eb <- res[both, b]
      if (sum(ea^2) > 0 && sum(eb^2) > 0) r <- sum(ea * eb) / sqrt(sum(ea^2) * sum(eb^2))
      r <- max(-0.99, min(0.99, r))
    }
    R[a, b] <- R[b, a] <- r
  }
  live <- which(tau2 > 0); repaired <- FALSE
  if (length(live) > 1 && min(eigen(R[live, live], symmetric = TRUE)$values) < 0) {
    R[live, live] <- as.matrix(nearPD(R[live, live], corr = TRUE)$mat); repaired <- TRUE
  }
  Sig <- diag(sqrt(tau2), K) %*% R %*% diag(sqrt(tau2), K)
  for (a in 1:K) for (b in 1:K) if (a != b && !(a %in% live && b %in% live)) Sig[a, b] <- 0
  # stacked observed rows
  idx <- which(!is.na(t(Y)))                      # row-major (row, outcome)
  ri <- (idx - 1) %/% K + 1; ko <- (idx - 1) %% K + 1
  y <- t(Y)[idx]; v <- (t(S)[idx])^2; N <- length(y)
  X <- matrix(0, N, nb * K)
  for (j in 1:N) X[j, (ko[j] - 1) * nb + 1:nb] <- Xr[ri[j], ]
  V <- diag(v, N)
  for (i in 1:N) for (j in 1:N) if (rows$study[ri[i]] == rows$study[ri[j]])
    V[i, j] <- V[i, j] + Sig[ko[i], ko[j]] * (if (ri[i] == ri[j]) 1 else 0.5)
  Vi <- solve(V); cv <- solve(t(X) %*% Vi %*% X); beta <- c(cv %*% t(X) %*% Vi %*% y); se <- sqrt(diag(cv))
  f <- rma.mv(y, V, mods = X, intercept = FALSE, method = "FE")
  stopifnot(max(abs(c(f$beta) - beta) / pmax(abs(beta), sc * 1e-3)) < 1e-6, max(abs(f$se - se) / se) < 1e-6)
  list(tau2 = tau2, nm_tau2 = nm_tau2, R = R, Sig = Sig, beta = beta, se = se, repaired = repaired)
}

  lor <- function(e1, n1, e0, n0) { z <- any(c(e1, n1 - e1, e0, n0 - e0) == 0); k <- if (z) 0.5 else 0
    a <- e1 + k; b <- n1 - e1 + k; c0 <- e0 + k; d0 <- n0 - e0 + k; c(log(a * d0 / (b * c0)), sqrt(1/a + 1/b + 1/c0 + 1/d0)) }
  mkrows <- function(outs) {
    rows <- NULL
    for (id in unique(lin$id)) {
      x <- lin[lin$id == id, ]; if (nrow(x) < 2) next
      for (j in 2:nrow(x)) {
        yy <- numeric(0); ss <- numeric(0)
        for (o in outs) { e1 <- x[[o]][j]; e0 <- x[[o]][1]
          if (is.na(e1) || is.na(e0)) { yy <- c(yy, NA); ss <- c(ss, NA) } else { v <- lor(e1, x$n[j], e0, x$n[1]); yy <- c(yy, v[1]); ss <- c(ss, v[2]) } }
        if (all(is.na(yy))) next
        rows <- rbind(rows, data.frame(study = paste0("S", id), tA = clean(x$tr[1]), tB = clean(x$tr[j]), t(setNames(yy, paste0("y", seq_along(outs)))), t(setNames(ss, paste0("se", seq_along(outs)))), stringsAsFactors = FALSE))
      }
    }
    rows
  }
  out <- character(0)
  for (cfg in list(list(id = "Linde2015_resp_remi", outs = c("resp", "remi")), list(id = "Linde2015_resp_remi_loss", outs = c("resp", "remi", "loss")))) {
    K <- length(cfg$outs); rows <- mkrows(cfg$outs)
    trts <- sort(unique(c(rows$tA, rows$tB)))
    # an outcome whose own network is not connected (design matrix of less than full rank) cannot enter; report and stop
    for (k in 1:K) { ok <- !is.na(rows[[paste0("y", k)]]); X <- matrix(0, sum(ok), length(trts) - 1)
      a <- match(rows$tA[ok], trts); b <- match(rows$tB[ok], trts)
      for (i in seq_len(sum(ok))) { if (a[i] > 1) X[i, a[i] - 1] <- -1; if (b[i] > 1) X[i, b[i] - 1] <- 1 }
      cat("rank outcome", cfg$outs[k], qr(X)$rank, "of", length(trts) - 1, "rows", sum(ok), "\n") }
    ref <- reference(rows, trts, K, TRUE)
    rj <- sapply(seq_len(nrow(rows)), function(i) paste0('{"study":"', rows$study[i], '","tA":"', rows$tA[i], '","tB":"', rows$tB[i],
      '","y":', arr(unlist(rows[i, paste0("y", 1:K)])), ',"se":', arr(unlist(rows[i, paste0("se", 1:K)])), "}"))
    out <- c(out, paste0('{"id":"', cfg$id, '","K":', K, ',"outcomes":', strs(cfg$outs), ',"scale":1,"treatments":', strs(trts), ',"rows":[', paste(rj, collapse = ","),
      '],"tau2":', arr(ref$tau2), ',"netmeta_tau2":', arr(ref$nm_tau2), ',"R":', mat(ref$R), ',"Sigma":', mat(ref$Sig),
      ',"repaired":', if (ref$repaired) "true" else "false", ',"beta":', arr(ref$beta), ',"se":', arr(ref$se), "}"))
  }
  cat("@@mo\n[", paste(out, collapse = ","), "]\n", sep = "")
}
