# B8: independent R (esc package, EValue package, metafor) for the converter table and E-value pages.
# Page values are the full-precision numbers read off the pages (b8_converter_page.json; page runs for evalue below).
suppressMessages({library(metafor); library(EValue); library(esc)})
cat("R", as.character(getRversion()), "| metafor", as.character(packageVersion("metafor")), "| EValue", as.character(packageVersion("EValue")), "| esc", as.character(packageVersion("esc")), "\n")
rows <- list(); add <- function(q, src, pg, r) rows[[length(rows)+1]] <<- data.frame(quantity=q, R_source=src, page=pg, R=r, absdiff=abs(pg-r))
n1 <- 60; n2 <- 18; g <- 0.13495689725042928; seg <- 0.2689590573977677
# (a) study-data panel: g, SE from escalc on the Luo mean / Shi SD inputs
e <- escalc("SMD", m1i=5.35325, sd1i=3.7979126743041087, n1i=n1, m2i=4.836083333333333, sd2i=3.78095149658113, n2i=n2)
add("Hedges g", "metafor::escalc SMD", g, e$yi); add("SE of g", "metafor::escalc SMD", seg, sqrt(e$vi))
# esc package, same inputs (esc_mean_sd, es.type g)
ee <- esc_mean_sd(grp1m=5.35325, grp1sd=3.7979126743041087, grp1n=n1, grp2m=4.836083333333333, grp2sd=3.78095149658113, grp2n=n2, es.type="g")
add("Hedges g (independent package)", "esc::esc_mean_sd es.type=g", g, ee$es); add("SE of g (independent package)", "esc::esc_mean_sd es.type=g", seg, ee$se)
# (b) conversion table
J <- as.numeric(escalc("SMD", m1i=1, sd1i=1, n1i=n1, m2i=0, sd2i=1, n2i=n2)$yi)   # exact Hedges J (metafor)
add("recovered Cohen d = g/J", "metafor exact J", 0.1363072182428858, g/J)
add("SE of recovered d = se/J", "metafor exact J", 0.2716501466915709, seg/J)
# OR from g with the logit link: page treats the entered number as the d scale, OR = exp(g*pi/sqrt(3))
o <- convert_d2or(d=g, se=seg)    # esc: ln-OR = d*pi/sqrt(3), se = se*pi/sqrt(3)
add("OR (logit approximation)", "esc::convert_d2or", 1.2773463149269129, o$es); add("SE of ln OR", "esc::convert_d2or", 0.4878377673131055, o$se)
add("OR CI lower", "esc::convert_d2or", 0.49097615339029177, o$ci.lo); add("OR CI upper", "esc::convert_d2or", 3.323203371468726, o$ci.hi)
# (c) E-value widget on the SMD (d) g = 0.135, CI -0.392..0.662
m  <- evalues.MD(est=g, se=NA); mlo <- NULL
ev <- suppressMessages(evalues.MD(est=g))
add("E-value (point) SMD", "EValue::evalues.MD", 1.515046852898109, ev[2,1]); add("approx RR (SMD)", "EValue::evalues.MD", 1.13067045128156, ev[1,1])
cat("E-value CI bound nearest null: CI includes 0 -> 1 by definition (page 1.000)\n")
# (d) E-value page, paper case RR 2 (1.5, 2.7)
r <- suppressMessages(evalues.RR(est=2, lo=1.5, hi=2.7))
add("E-value point RR=2", "EValue::evalues.RR", 3.414213562373095, r[2,1]); add("E-value CI limit RR (1.5)", "EValue::evalues.RR", 2.3660254037844384, r[2,2])
r1 <- suppressMessages(evalues.RR(est=2, lo=1.5)); add("E-value lower, one-sided call (est 2, lo 1.5)", "EValue::evalues.RR", 2.3660254037844384, r1[2,2])
R <- do.call(rbind, rows); print(R, digits=12, row.names=FALSE)
cat("\nmax |diff|:", format(max(R$absdiff), digits=3), "\n")
