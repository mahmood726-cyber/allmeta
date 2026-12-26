# pimeta analysis of the studies entered on the allmeta page 'Prediction intervals' (prediction-interval-ma).
# Needs the R package pimeta (1.1.4 or later).
library(pimeta)

y  <- c(-0.8832, -0.1067, -0.144, -0.2144, -0.9827, -0.9254, -0.59, -0.5215, -0.2684, -0.3659, -0.2086, -0.5264)
se <- c(0.1998, 0.1358, 0.3208, 0.1068, 0.2783, 0.2153, 0.1015, 0.2678, 0.0939, 0.2404, 0.1058, 0.1136)
alpha <- 0.05

pima(y, se, alpha = alpha, method = "HTS")
pima(y, se, alpha = alpha, method = "HK")
pima(y, se, alpha = alpha, method = "SJ")
pima(y, se, alpha = alpha, method = "KR")
pima(y, se, alpha = alpha, method = "APX")
pima(y, se, alpha = alpha, method = "boot", B = 25000, seed = 3141592, sampling = "table", nodes = 400)   # shown in the plot
cima(y, se, alpha = alpha, method = "PL")
cima(y, se, alpha = alpha, method = "BC")

# Page results (analysis scale):
#   boot: prediction -0.9968317591345071 to 0.09264305984090665; confidence -0.6349710465128889 to -0.2561893905075717
#   HTS: prediction -0.9401954773283804 to 0.054216063836819095; confidence -0.614693645154097 to -0.2712857683374643
#   HK: prediction -0.9943478308475251 to 0.09998393875928718; confidence -0.6347981888245099 to -0.25956570326372796
#   SJ: prediction -0.9926779478291814 to 0.0983140557409436; confidence -0.6299917877552517 to -0.2643721043329862
#   KR: prediction -1.0078183638715483 to 0.11345447178331042; confidence -0.6366878484403014 to -0.2576760436479365
#   APX: prediction -0.992858506301924 to 0.09849461421368605; confidence -0.6305168469072349 to -0.263847045181003
#   PL: confidence -0.6265143121957112 to -0.28254476056039723
#   BC: confidence -0.6461074934769994 to -0.2656876535040793
