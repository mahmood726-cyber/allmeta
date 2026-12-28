# Synthetic draft fixture. Pass stdout as RPB_R_CHECK to egger-low-power.test.mjs.
# Run R separately so the Node tests do not need permission to spawn a process.
y <- c(-12, -11.5, -13, -9, -8, -7.5)
s <- c(.3, .35, .4, .8, .9, 1)
fit <- lm(I(y/s) ~ I(1/s))
cat(length(y), format(coef(summary(fit))[1, 4], digits = 17), "\n")
