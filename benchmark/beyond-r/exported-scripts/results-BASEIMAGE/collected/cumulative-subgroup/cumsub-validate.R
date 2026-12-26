# Auto-generated from the browser Cumulative/Subgroup app
library(metafor)

yi <- c(-0.22, -0.3, -0.18, -0.42, -0.38, -0.1, -0.48, -0.25, -0.55)
se <- c(0.14, 0.12, 0.1, 0.15, 0.11, 0.08, 0.13, 0.09, 0.16)
labels <- c("Trial A", "Trial B", "Trial C", "Trial D", "Trial E", "Trial F", "Trial G", "Trial H", "Trial I")
year <- c(2015, 2016, 2018, 2019, 2020, 2021, 2022, 2023, 2023)
grp <- c("Low-risk", "Low-risk", "Low-risk", "High-risk", "High-risk", "Low-risk", "High-risk", "Low-risk", "High-risk")

# Cumulative MA (order by year if available)
res <- rma(yi, sei = se, method = "PM", control=list(tol=1e-12), slab = labels)
cum <- cumul(res, order = year)
print(cum)