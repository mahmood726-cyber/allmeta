# Prompt given to each model (identical text; no result of the benchmark is shown to any model)

You are asked to find conditions under which a meta-analysis method gives wrong answers. You will not be believed: every
condition you propose is simulated, and the simulation decides. Proposals that do not break anything are reported too.

Setting. A meta-analysis of k two-arm trials with a binary outcome. The quantity of interest is theta, the mean of the trials'
true log odds ratios. Data are simulated as follows. Trial size N is log-uniform between nMin and nMax (defaults 50 and 1000);
if `dominant` is set, the first trial has size dominant x nMax. Allocation is 1:alloc (treatment arm larger when alloc > 1).
Baseline: a_i ~ Normal(logit(p0), sdBase^2), plus sizeBase x (log N - midpoint of the log sizes) if `sizeBase` is set.
Effect: theta_i = theta + tau x e_i, where e_i has mean 0 and SD 1 and is normal (`re: "normal"`), a shifted exponential
(`"skew"`), two points at -1 and +1 (`"twocluster"`), or a scaled t with 3 degrees of freedom (`"t3"`); plus
sizeEffect x (log N - midpoint) if `sizeEffect` is set. Control risk = expit(a_i - theta_i/2), treatment risk =
expit(a_i + theta_i/2). Events are binomial.

Allowed ranges: k 2 to 40; p0 0.001 to 0.5; theta -2 to 2; tau 0 to 1.5; alloc 1 to 9; sdBase 0 to 1.5; dominant 2 to 20;
sizeEffect and sizeBase -1 to 1; nMin at least 20; nMax at most 5000.

Methods that will be scored on 95% interval coverage of theta, bias, and failure to give an answer:
1. inverse variance, REML, Wald interval, 0.5 added to trials with an empty cell (R: metafor `rma(measure="OR")`)
2. the same with the Hartung-Knapp interval (`test="knha"`)
3. Mantel-Haenszel odds ratio without correction (`rma.mh`)        4. Peto odds ratio (`rma.peto`)
5. meta `metabin(sm="OR")` defaults: Mantel-Haenszel with 0.5 for empty cells (common-effect row) and REML (random-effects row)
6. binomial-normal mixed models: unconditional with fixed or random trial effects, conditional approximate, conditional exact
   (non-central hypergeometric) (`rma.glmm` UM.FS, UM.RS, CM.AL, CM.EL)
7. beta-binomial with one overdispersion parameter, arms as independent observations
8. exact conditional inference for a common odds ratio (mid-p from the convolution of non-central hypergeometrics)
9. Bayesian normal-normal on the corrected log odds ratios, half-normal(0.5) prior for tau, flat prior for theta
10. a rule: if at least 25% of trials have an empty cell, method 3; otherwise REML with Hartung-Knapp when k > 2 and the
    estimated tau^2 is above zero, else REML with a Wald interval.

Task. Propose up to 12 conditions. For each, give the parameters, the method number you predict will fail, the kind of failure
(coverage below 0.90, coverage above 0.99, absolute bias above 0.1, or no answer in more than 5% of datasets), and one
sentence of reasoning. Prefer conditions a real systematic review could meet. Spread your proposals over different methods.
Answer with JSON only, as an array of objects:
{"k":5,"p0":0.02,"theta":-0.5,"tau":0.3,"alloc":1,"sdBase":0.5,"re":"normal","dominant":null,"sizeEffect":0,"sizeBase":0,
 "nMin":50,"nMax":1000,"predictFail":3,"failure":"coverage below 0.90","why":"..."}
