# B12: prisma-screen kappa (irr::kappa2), rob-traffic-light summary (robvis), grade-sof absolute effects (formula), PRISMA count arithmetic.
suppressMessages({library(jsonlite); library(irr)}); cat("R", as.character(getRversion()), "| irr", as.character(packageVersion("irr")), "| robvis", as.character(packageVersion("robvis")), "\n")
# ---- prisma-screen "Load example": 11 dual-tagged rows -> agreement and Cohen's kappa ----
pg <- fromJSON("b12_prismascreen_page.json"); rec <- fromJSON(pg$json)$records
two <- rec[nzchar(rec$tag1) & nzchar(rec$tag2), ]
k <- kappa2(two[, c("tag1","tag2")], weight="unweighted")
cat(sprintf("dual-tagged rows: %d (page 11) | agreement %.4f (page 81.8%%) | Cohen's kappa irr::kappa2 %.4f (page 0.738), difference %.2e\n", nrow(two), mean(two$tag1==two$tag2), k$value, abs(k$value-0.738)))
cat(sprintf("kappa full precision: %.10f ; by hand po=%.6f pe=%.6f\n", k$value, mean(two$tag1==two$tag2), sum(prop.table(table(factor(two$tag1,unique(c(two$tag1,two$tag2)))))*prop.table(table(factor(two$tag2,unique(c(two$tag1,two$tag2))))))))
# PRISMA counts of the example: identified 12, duplicates removed 2 ...
cat("tag1 counts by stage (page: duplicates removed 2, screened 10, excluded at screening 4, maybe/undecided 2, sought 6, not retrieved 1, assessed 5, included 3):\n"); print(table(rec$tag1, rec$stage, useNA="ifany"))
# ---- grade-sof 'Load example' absolute effects: assumed risk per 1000 x relative effect ----
g <- data.frame(outcome=c("1","2","3"), ac=c(72,118,215), rr=c(0.85,0.71,0.98), lo=c(0.68,NA,NA), hi=c(1.06,NA,NA))
cat("\ngrade-sof: assumed risk x RR per 1000 (page: 61 (49 to 76); 84 (71 to 99); 211 (198 to 226))\n")
cat(sprintf("  outcome1: %.1f (%.1f to %.1f)\n", 72*0.85, 72*0.68, 72*1.06))
cat("  outcome2: ", sprintf("%.1f", 118*0.71), "; outcome3: ", sprintf("%.1f", 215*0.98), "(CI bounds for 2 and 3 need their RR limits, which the use case text does not list)\n")
# ---- rob-traffic-light weighted summary vs robvis ----
suppressMessages(library(robvis))
d <- data.frame(Study=c("Smith 2018","Jones 2019","Lee 2020","Patel 2021","Khan 2022","Okafor 2023","Tanaka 2024"),
  D1=c("Low","Low","Some concerns","Low","Low","Some concerns","High"), D2=c("Low","High","Some concerns","Low","Low","Low","High"),
  D3=c("Low","Low","Low","High","Low","No information","Low"), D4=c("Some concerns","Low","Low","Low","Low","Low","Low"),
  D5=c("Low","Low","Low","Some concerns","Low","Low","Low"), Overall=c("Low","High","Some concerns","High","Low","Some concerns","High"), Weight=1, stringsAsFactors=FALSE)
p <- rob_summary(d, tool="ROB2", weighted=TRUE, overall=TRUE)
pd <- p$data; pd$judgement <- as.character(pd$judgement)
tb <- aggregate(Weights ~ domain + judgement, data=pd, FUN=sum); tb$pct <- 100*tb$Weights/ave(tb$Weights, tb$domain, FUN=sum)
tb$domain <- sub("^Bias (arising from the |due to |in |in measurement of the )","",tb$domain); print(tb[order(tb$domain, tb$judgement), c("domain","judgement","Weights","pct")], digits=3, row.names=FALSE)
ev <- ggplot2::ggplot_build(p)$data[[1]]; cat("\nplotted bar rows (ggplot_build): ", nrow(ev), "\n")
cat("page weighted summary (Low, Some, High, % of 7): D1 57,29,14; D2 57,14,29; D3 71,14(High),14(unclear shown no symbol); D4 86,14; D5 86,14; Overall 29,29,43\n")
# plotted proportions (the rendered bars), so unknown/NA handling is visible: fill colour = judgement, x = domain, y span = share
ev2 <- ev[, intersect(c("x","fill","ymin","ymax","xmin","xmax"), names(ev))]; ev2$share_pct <- round(100*(ev$ymax-ev$ymin)/ave(ev$ymax-ev$ymin, ev$x, FUN=sum), 1); print(ev2[order(ev2$x), ], row.names=FALSE)
cat("domain order along x (bottom to top as drawn): ", paste(levels(factor(pd$domain)), collapse=" | "), "\n")
