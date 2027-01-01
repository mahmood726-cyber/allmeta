# SPDX-License-Identifier: GPL-3.0-or-later
# Ported in part or in full from: gsDesign 4.0.0 (GPL (>= 3)).
# Not covered by allmeta's MIT licence. Details: NOTICE.
# gsDesign 4.0.0 (CRAN, GPL-3) keeps its numerical kernel in compiled C (src/gridpts.c, h1.c, hupdate.c, gsbound.c,
# gsbound1.c, probpos.c, rprobrej.c), which the repository's WebR cannot load. This file is a line-by-line R
# transcription of those routines (Jennison-Turnbull grid only: options(gsDesign.quadrature = "jt"), the default)
# behind a replacement for .C(), so that the package's own, unmodified R code (R/gsDesign.R, R/gsSpending.R, ...)
# runs on top of it. Test-only.
# Use:  GSDESIGN_SRC <- "<path to a checkout of github.com/cran/gsDesign>"; source("gsdesign-4.0.0-c-shim.R")
gs_c <- local({
  inv_sqrt_2pi <- 0.3989422804014327
  ZCLAMP <- 20; MAXITER <- 20L; MAXR <- 83L
  gridpts <- function(r, mu, a, b) {
    r6 <- 6L * r; r5 <- 5L * r; rdbl <- r; r2dbl <- 2 * r
    z <- numeric(12L * r); w <- numeric(12L * r); j <- 0L; done <- FALSE      # index j is 0-based as in the C code
    ztem <- mu - 3 - 4 * log(rdbl)
    if (ztem <= a) z[1] <- a else if (ztem >= b) { z[1] <- b; done <- TRUE } else z[1] <- ztem
    i <- 2L
    while (i < r6 && !done) {
      ztem <- if (i < r) mu - 3 - 4 * log(rdbl / i) else if (i <= r5) mu + 3 * (-1 + (i - r) / r2dbl) else mu + 3 + 4 * log(rdbl / (r6 - i))
      if (ztem > a) {
        j <- j + 2L; z[j + 1L] <- ztem
        if (ztem >= b) { z[j + 1L] <- b; done <- TRUE }
        z[j] <- (z[j + 1L] + z[j - 1L]) / 2
      }
      i <- i + 1L
    }
    if (j > 0L) {
      w[1] <- (z[3] - z[1]) / 6; w[j + 1L] <- (z[j + 1L] - z[j - 1L]) / 6; w[j] <- 2 * (z[j + 1L] - z[j - 1L]) / 3
    }
    i <- 1L
    while (i < j - 1L) {
      w[i + 1L] <- 2 * (z[i + 2L] - z[i]) / 3
      w[i + 2L] <- (z[i + 4L] - z[i]) / 6
      i <- i + 2L
    }
    list(z = z[seq_len(j + 1L)], w = w[seq_len(j + 1L)])
  }
  h1 <- function(theta, g, I) { x <- g$z - theta * sqrt(I); g$w * exp(-x * x / 2) * inv_sqrt_2pi }
  hupdate <- function(theta, g2, Ikm1, g1, hkm1, Ik) {
    deltak <- Ik - Ikm1; rtdeltak <- sqrt(deltak); rtIk <- sqrt(Ik); rtIkm1 <- sqrt(Ikm1)
    scale <- inv_sqrt_2pi * rtIk / rtdeltak
    cc <- (g1$z * rtIkm1 + theta * deltak) / rtdeltak; u <- g2$z * rtIk / rtdeltak
    x <- outer(u, cc, "-")
    g2$w * scale * as.vector(exp(-0.5 * x * x) %*% hkm1)
  }
  up <- function(x) pnorm(x, lower.tail = FALSE)
  gsbound <- function(k, I, a, b, problo, probhi, tol, r, retval, printerr, method) {
    if (method != 0L) stop("shim: Jennison-Turnbull grid only")
    if (k < 1L || r < 1L || r > MAXR) return(list(k, I, a, b, problo, probhi, tol, r, 1L, printerr, method))
    a[1] <- if (problo[1] <= 0) -Inf else qnorm(problo[1])
    b[1] <- if (probhi[1] <= 0) Inf else qnorm(probhi[1], lower.tail = FALSE)
    if (k == 1L) return(list(k, I, a, b, problo, probhi, tol, r, 0L, printerr, method))
    g <- gridpts(r, 0, a[1], b[1]); h <- h1(0, g, I[1]); rtIk <- sqrt(I[1])
    for (i in 2:k) {
      rtIkm1 <- rtIk; rtIk <- sqrt(I[i]); rtdeltak <- sqrt(I[i] - I[i - 1]); scale <- inv_sqrt_2pi * rtIk / rtdeltak
      loA <- problo[i] > 0; hiA <- probhi[i] > 0
      atem2 <- if (loA) qnorm(problo[i]) else -Inf; btem2 <- if (hiA) qnorm(probhi[i], lower.tail = FALSE) else Inf
      atem <- atem2; btem <- btem2; adelta <- if (loA) 1 else 0; bdelta <- if (hiA) 1 else 0; j <- 0L
      while ((adelta > tol || bdelta > tol) && j < MAXITER) {
        j <- j + 1L; plo <- 0; phi <- 0; dplo <- 0; dphi <- 0; atem <- atem2; btem <- btem2
        if (loA) { xlo <- (g$z * rtIkm1 - atem * rtIk) / rtdeltak; plo <- sum(h * up(xlo)); dplo <- sum(h * exp(-xlo * xlo / 2)) * scale }
        if (hiA) { xhi <- (g$z * rtIkm1 - btem * rtIk) / rtdeltak; phi <- sum(h * pnorm(xhi)); dphi <- -sum(h * exp(-xhi * xhi / 2)) * scale }
        if (loA) {
          adelta <- problo[i] - plo
          atem2 <- if (adelta > dplo) atem + 1 else if (adelta < -dplo) atem - 1 else if (adelta == 0) atem else atem + adelta / dplo
          atem2 <- max(-ZCLAMP, min(ZCLAMP, atem2))
        }
        if (hiA) {
          bdelta <- probhi[i] - phi
          btem2 <- if (bdelta < dphi) btem + 1 else if (bdelta > -dphi) btem - 1 else if (bdelta == 0) btem else btem + bdelta / dphi
          btem2 <- max(-ZCLAMP, min(ZCLAMP, btem2))
        }
        if (atem2 > btem2) atem2 <- btem2
        adelta <- if (loA) abs(atem2 - atem) else 0; bdelta <- if (hiA) abs(btem2 - btem) else 0
      }
      a[i] <- atem; b[i] <- btem
      if (adelta > tol || bdelta > tol) return(list(k, I, a, b, problo, probhi, tol, r, 1L, printerr, method))
      if (i < k) { g2 <- gridpts(r, 0, a[i], b[i]); h <- hupdate(0, g2, I[i - 1], g, h, I[i]); g <- g2 }
    }
    list(k, I, a, b, problo, probhi, tol, r, 0L, printerr, method)
  }
  gsbound1 <- function(k, theta, I, a, b, problo, probhi, tol, r, retval, printerr, method) {
    if (method != 0L) stop("shim: Jennison-Turnbull grid only")
    if (k < 1L || r < 1L || r > MAXR) return(list(k, theta, I, a, b, problo, probhi, tol, r, 1L, printerr, method))
    rtIk <- sqrt(I[1]); mu <- rtIk * theta
    problo[1] <- up(mu - a[1])
    b[1] <- if (probhi[1] <= 0) Inf else qnorm(probhi[1], mu, 1, lower.tail = FALSE)
    if (k == 1L) return(list(k, theta, I, a, b, problo, probhi, tol, r, 0L, printerr, method))
    g <- gridpts(r, mu, a[1], b[1]); h <- h1(theta, g, I[1]); ret <- 0L
    for (i in 2:k) {
      rtIkm1 <- rtIk; rtIk <- sqrt(I[i]); mu <- rtIk * theta; rtdeltak <- sqrt(I[i] - I[i - 1]); drift <- theta * (I[i] - I[i - 1])
      scale <- inv_sqrt_2pi * rtIk / rtdeltak; hiA <- probhi[i] > 0
      btem2 <- if (hiA) qnorm(probhi[i], mu, 1, lower.tail = FALSE) else Inf
      btem <- btem2; bdelta <- if (hiA) 1 else 0; j <- 0L
      while (bdelta > tol && j < MAXITER) {
        j <- j + 1L; btem <- btem2
        xhi <- (g$z * rtIkm1 - btem * rtIk + drift) / rtdeltak
        phi <- sum(pnorm(xhi) * h); dphi <- -sum(h * exp(-xhi * xhi / 2)) * scale
        bdelta <- probhi[i] - phi
        btem2 <- if (bdelta < dphi) btem + 1 else if (bdelta > -dphi) btem - 1 else if (bdelta == 0) btem else btem + bdelta / dphi
        btem2 <- max(-ZCLAMP, min(ZCLAMP, btem2))
        bdelta <- abs(btem2 - btem)
      }
      xlo <- (g$z * rtIkm1 - a[i] * rtIk + drift) / rtdeltak
      b[i] <- btem; problo[i] <- sum(up(xlo) * h)
      if (bdelta > tol) ret <- 1L
      if (i < k) { g2 <- gridpts(r, mu, a[i], b[i]); h <- hupdate(theta, g2, I[i - 1], g, h, I[i]); g <- g2 }
    }
    list(k, theta, I, a, b, problo, probhi, tol, r, ret, printerr, method)
  }
  probrej <- function(k, ntheta, theta, I, a, b, plo, phi, r, method) {
    if (method != 0L) stop("shim: Jennison-Turnbull grid only")
    if (k < 1L) return(list(k, ntheta, theta, I, a, b, plo, phi, r, method))
    for (q in seq_len(ntheta)) {
      th <- theta[q]; o <- (q - 1L) * k; mu <- th * sqrt(I[1])
      plo[o + 1L] <- up(mu - a[1]); phi[o + 1L] <- up(b[1] - mu)
      if (k == 1L) next
      g <- gridpts(r, mu, a[1], b[1]); h <- h1(th, g, I[1])
      for (i in 2:k) {
        m <- th * (I[i] - I[i - 1]); rtd <- sqrt(I[i] - I[i - 1]); base <- g$z * sqrt(I[i - 1]) + m
        phi[o + i] <- sum(pnorm((base - b[i] * sqrt(I[i])) / rtd) * h)
        plo[o + i] <- sum(up((base - a[i] * sqrt(I[i])) / rtd) * h)
        if (i < k) { g2 <- gridpts(r, th * sqrt(I[i]), a[i], b[i]); h <- hupdate(th, g2, I[i - 1], g, h, I[i]); g <- g2 }
      }
    }
    list(k, ntheta, theta, I, a, b, plo, phi, r, method)
  }
  list(gsbound = gsbound, gsbound1 = gsbound1, probrej = probrej, gridpts = gridpts)
})
.C <- function(.NAME, ..., NAOK = FALSE, PACKAGE) {
  f <- gs_c[[.NAME]]
  if (is.null(f)) stop("gsDesign shim: C routine '", .NAME, "' is not transcribed")
  f(...)
}
if (exists("GSDESIGN_SRC")) {
  for (f in c("gsUtilities.R", "gsSpending.R", "gsDesign.R")) source(file.path(GSDESIGN_SRC, "R", f))
  GSDESIGN_VERSION <- as.character(read.dcf(file.path(GSDESIGN_SRC, "DESCRIPTION"))[, "Version"])
}
