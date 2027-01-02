# Independent equation-level oracle. Base/recommended R distribution only;
# no external packages, no authors' implementation. Run from any directory:
# Rscript validation/composite-likelihood-nma/oracle.R
args <- commandArgs(trailingOnly = FALSE)
script <- sub('^--file=', '', args[grepl('^--file=', args)])
base <- dirname(normalizePath(script, mustWork = TRUE))

row <- function(study, t1, t2, y, se) {
  data.frame(study = as.character(study), t1 = t1, t2 = t2, y = y, se = se)
}
triangle <- rbind(row(1, 'A', 'B', 0.3, 0.2), row(2, 'A', 'B', 1.1, 0.3),
                  row(3, 'A', 'C', -0.5, 0.25), row(4, 'A', 'C', 0.7, 0.4),
                  row(5, 'B', 'C', -0.8, 0.2), row(6, 'B', 'C', 0.2, 0.35))
multiarm <- rbind(row('three', 'A', 'B', 0.2, 0.4), row('three', 'A', 'C', -0.6, 0.5),
                  row('three', 'B', 'C', -0.8, 0.45), row(2, 'A', 'B', 1.4, 0.3),
                  row(3, 'B', 'D', 0.5, 0.6), row(4, 'C', 'D', 1.9, 0.4),
                  row(5, 'A', 'D', 0.1, 0.3), row(6, 'C', 'D', 0.4, 0.7),
                  row(7, 'A', 'C', 0.3, 0.5))
star <- rbind(row(1:3, 'A', 'B', c(-0.2, 0.3, 1.4), c(0.3, 0.4, 0.25)),
              row(4:6, 'A', 'C', c(0.4, 1.8, 2.5), c(0.2, 0.5, 0.4)),
              row(7:9, 'A', 'D', c(-1.4, -0.1, -0.6), c(0.25, 0.3, 0.5)))
unbalanced <- rbind(row(1:5, 'A', 'B', c(-1, 0.4, 1.2, 0.2, 0.7), c(0.15, 0.7, 0.3, 1.1, 0.2)),
                    row(6:7, 'A', 'C', c(0.2, 1.6), c(0.25, 0.8)),
                    row(8, 'B', 'C', -0.4, 0.3), row(9, 'B', 'D', 0.8, 0.5),
                    row(10, 'C', 'D', 1.7, 0.9))
iop <- read.csv(file.path(base, 'iop-125-contrasts.csv'), stringsAsFactors = FALSE)
cp <- read.csv(file.path(base, 'cpcpps-contrasts.csv'), stringsAsFactors = FALSE)
stopifnot(identical(names(iop), c('studyid', 'tt1', 'tt2', 'md', 'semd')),
          all(c('studlab', 'treat1', 'treat2', 'TE', 'seTE') %in% names(cp)))
# Source effects are first minus second; swap labels, preserving source effects.
ioprows <- row(iop$studyid, as.character(iop$tt2), as.character(iop$tt1), iop$md, iop$semd)
cprows <- row(cp$studlab, as.character(cp$treat2), as.character(cp$treat1), cp$TE, cp$seTE)

oracle <- function(dat, ref, reml) {
  treatments <- sort(unique(c(dat$t1, dat$t2)))
  basic <- setdiff(treatments, ref)
  X <- vapply(basic, function(t) as.numeric(dat$t2 == t) - as.numeric(dat$t1 == t), numeric(nrow(dat)))
  y <- dat$y; s2 <- dat$se^2; K <- ncol(X)
  objective <- function(par) {
    v <- s2 + par[K + 1]; e <- y - drop(X %*% par[seq_len(K)])
    H <- crossprod(X, X / v)
    0.5 * sum(log(v) + e^2 / v) + if (reml) sum(log(diag(chol(H)))) else 0
  }
  gradient <- function(par) {
    v <- s2 + par[K + 1]; e <- y - drop(X %*% par[seq_len(K)])
    H <- crossprod(X, X / v)
    a <- if (reml) rowSums((X %*% solve(H)) * X) / v^2 else rep(0, length(v))
    c(-drop(crossprod(X, e / v)), 0.5 * sum(1 / v - e^2 / v^2 - a))
  }
  # Joint constrained numerical minimization in K+1 dimensions, unlike JS's
  # profiled scalar variance search. Multiple initial points.
  starts <- c(0, median(s2), var(y))
  fits <- lapply(starts, function(tau) {
    mu <- solve(crossprod(X, X / (s2 + tau)), crossprod(X, y / (s2 + tau)))
    nlminb(c(mu, tau), objective, gradient = gradient,
           lower = c(rep(-Inf, K), 0),
           control = list(iter.max = 5000, eval.max = 10000, rel.tol = 1e-14, x.tol = 1e-13))
  })
  f <- fits[[which.min(vapply(fits, function(z) z$objective, numeric(1)))]]
  par <- f$par
  # Numerical-Hessian Newton polishing removes optimizer stopping noise at the
  # requested absolute 1e-6 tolerance; retain only feasible downhill updates.
  for (iteration in seq_len(8)) {
    if (par[K + 1] < 1e-10) {
      par <- c(solve(crossprod(X, X / s2), crossprod(X, y / s2)), 0)
      break
    }
    step <- solve(optimHess(par, objective, gradient), gradient(par))
    nextpar <- par - step
    if (nextpar[K + 1] < 0 || objective(nextpar) > objective(par) + 1e-12) break
    par <- nextpar
    if (max(abs(step)) < 1e-12) break
  }
  grad <- gradient(par)
  projected <- c(grad[seq_len(K)], if (par[K + 1] == 0) min(0, grad[K + 1]) else grad[K + 1])
  stopifnot(max(abs(projected)) < 1e-7)
  tau <- par[K + 1]; mu <- par[seq_len(K)]; v <- s2 + tau
  Hinv <- solve(crossprod(X, X / v)); e <- y - drop(X %*% mu)
  scores <- X * (e / v); h <- rowSums((X %*% Hinv) * X) / v
  stopifnot(all(h < 1 - 1e-12))
  covariances <- lapply(c(none = 0, KC = 0.5, MD = 1), function(power) {
    adjusted <- scores / (1 - h)^power
    Hinv %*% crossprod(adjusted) %*% Hinv
  })
  # Independent dense study-block calculation, preserving the legacy row output.
  # I-A = W^(-1/2) B W^(1/2). KC uses eigen(B); MD solves I-A directly.
  study_covariances <- lapply(c(none = 0, KC = 0.5, MD = 1), function(power) {
    S <- matrix(0, K, K)
    for (indices in split(seq_len(nrow(dat)), dat$study)) {
      Xc <- X[indices, , drop = FALSE]; vc <- v[indices]; ec <- e[indices]
      if (power > 0) {
        Z <- Xc / sqrt(vc)
        B <- diag(length(indices)) - Z %*% Hinv %*% t(Z)
        eig <- eigen(B, symmetric = TRUE)
        stopifnot(all(eig$values > 1e-12))
        if (power == 0.5) {
          adjusted <- eig$vectors %*% ((t(eig$vectors) %*% (ec / sqrt(vc))) / sqrt(eig$values))
          ec <- sqrt(vc) * drop(adjusted)
        } else {
          A <- Xc %*% Hinv %*% t(Xc / vc)
          ec <- drop(solve(diag(length(indices)) - A, ec))
        }
      }
      sc <- crossprod(Xc, ec / vc)
      S <- S + tcrossprod(sc)
    }
    Hinv %*% S %*% Hinv
  })
  names(mu) <- basic
  ses <- lapply(covariances, function(V) as.list(setNames(sqrt(diag(V)), basic)))
  list(reml = reml, ref = ref, basic = as.list(basic), mu = as.list(mu), tau2 = tau,
       se = ses, V = lapply(covariances, function(V) lapply(seq_len(K), function(i) as.list(unname(V[i, ])))),
       study_se = lapply(study_covariances, function(V) as.list(setNames(sqrt(diag(V)), basic))),
       study_V = lapply(study_covariances, function(V) lapply(seq_len(K), function(i) as.list(unname(V[i, ])))),
       diagnostics = list(nlminb_code = f$convergence, projected_gradient = max(abs(projected))))
}

# Minimal JSON writer: named lists are objects, unnamed lists are arrays. No
# packages needed. Fail closed on non-finite numbers and quote all text safely.
json <- function(x) {
  if (is.null(x)) return('null')
  if (is.list(x)) {
    if (is.null(names(x))) return(paste0('[', paste(vapply(x, json, ''), collapse = ','), ']'))
    return(paste0('{', paste(paste0(vapply(names(x), json, ''), ':', vapply(x, json, '')), collapse = ','), '}'))
  }
  stopifnot(length(x) == 1)
  if (is.character(x)) return(encodeString(enc2utf8(x), quote = '"'))
  if (is.logical(x)) return(if (x) 'true' else 'false')
  stopifnot(is.numeric(x), is.finite(x))
  sprintf('%.17g', x)
}
fixtures <- list(triangle = triangle, multiarm = multiarm, star = star, unbalanced = unbalanced,
                 iop = ioprows, cpcpps = cprows)
sets <- lapply(names(fixtures), function(name) {
  dat <- fixtures[[name]]; ref <- if (name == 'iop') '15' else if (name == 'cpcpps') '1' else 'A'
  message('Joint base-R oracle: ', name, ' (', nrow(dat), ' rows, ', length(unique(dat$study)), ' studies)')
  list(name = name, ref = ref, nRows = nrow(dat), nStudies = length(unique(dat$study)),
       rows = lapply(seq_len(nrow(dat)), function(i) as.list(dat[i, ])),
       fits = list(oracle(dat, ref, FALSE), oracle(dat, ref, TRUE)))
})
# Round 2: artificial stress fixtures, never clinical evidence. Keep these
# separate so the original source-data record and its six fixtures stay intact.
round2_fixtures <- list(
  boundaryTrap = row(0:2, 'A', 'B',
    c(0.2583212712779641, -0.6872983379289508, -0.8882514601573348),
    c(0.3450645325991288, 0.5406231581203342, 0.02642276090021539)),
  pair2 = row(0:1, 'A', 'B', c(-1, 2), c(0.2, 0.7)),
  pair3 = row(0:2, 'A', 'B', c(-1, 2, 0.4), c(0.2, 0.7, 0.3)),
  centered = row(0:3, 'A', 'B', c(0, 1, 2, 4), c(0.2, 0.7, 0.3, 1)))
for (arms in 3:6) {
  rows <- list()
  for (s in 0:2) for (a in 0:(arms-2)) for (b in (a+1):(arms-1)) {
    rows[[length(rows)+1]] <- row(paste0('multi',s), LETTERS[a+1], LETTERS[b+1],
      (b-a)*0.3 + sin((s+1)*(b+1)) - sin((s+1)*(a+1)), 0.3+((a+b+s)%%4)*0.2)
  }
  round2_fixtures[[paste0('arms',arms)]] <- do.call(rbind,rows)
}
round2_fixtures$shared <- rbind(subset(round2_fixtures$arms4, study!='multi2'),
  row('extra','A','B',2,0.5),row('extra2','C','D',-1,0.4))
round2_fixtures$fewClusters <- subset(round2_fixtures$arms6, study!='multi2')
round2_fixtures$star <- row(0:14,'A',LETTERS[2+(0:14)%%5],sin(1:15)+(0:14)%%5,0.2+0.1*((0:14)%%3))
# A specified LCG makes the large synthetic network independently reproducible.
state <- 2027
uniform <- function() { state <<- (1664525*state+1013904223)%%2^32; (state+0.5)/2^32 }
rows <- lapply(0:299,function(i) {
  a <- i%%60; b <- if(i<60) (a+1)%%60 else (a+1+floor(uniform()*59))%%60
  row(i,sprintf('T%02d',a),sprintf('T%02d',b),0.02*(b-a)+2*(uniform()-0.5),0.1+0.5*uniform())
})
round2_fixtures$large60 <- do.call(rbind,rows)
round2 <- lapply(names(round2_fixtures),function(name) {
  dat <- round2_fixtures[[name]]; ref <- sort(unique(c(dat$t1,dat$t2)))[1]
  message('Round 2 joint base-R oracle: ',name)
  fits <- list(oracle(dat,ref,FALSE),oracle(dat,ref,TRUE))
  # Keep the large-network reference compact: all means and the uncorrected
  # study covariance; small fixtures exercise all six sandwich variants.
  if(name=='large60') fits <- lapply(fits,function(f) {
    f$se <- f$V <- NULL; f$study_se <- f$study_se['none']; f$study_V <- f$study_V['none']; f
  })
  list(name=name,ref=ref,nRows=nrow(dat),nStudies=length(unique(dat$study)),
    rows=lapply(seq_len(nrow(dat)),function(i)as.list(dat[i,])),fits=fits)
})
output <- list(meta = list(source = 'Independent base-R joint nlminb optimization of paper equations',
                           R = R.version.string, correction = '-0.5 log det(X transpose W X)',
                           sandwich = 'se/V: legacy row; study_se/study_V: study-cluster; KC weighted symmetric inverse square root; MD direct block inverse',
                           iop_md5 = unname(tools::md5sum(file.path(base, 'iop-125-contrasts.csv'))),
                           cpcpps_md5 = unname(tools::md5sum(file.path(base, 'cpcpps-contrasts.csv')))),
               sets = sets, round2 = round2)
writeLines(json(output), file.path(base, 'reference.json'), useBytes = TRUE)
message('Wrote reference.json; all projected gradients < 1e-7')
