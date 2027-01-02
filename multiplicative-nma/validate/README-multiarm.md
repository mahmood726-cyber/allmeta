# Multiplicative heterogeneity with multi-arm studies: validation

Model: Xu, Biom J 2026, doi:10.1002/bimj.70202. y ~ N(Xd, phi V). The paper writes V with the covariance of multi-arm studies
but applies the model to networks of two-arm studies only. Module: `../multiarm.js`.

- Estimates are the common-effect ones. Standard errors are the common-effect ones times sqrt(phi).
- `fit()` follows the paper: phi = max(1, Q / df), and Delta AIC = AIC(multiplicative) - AIC(additive, DerSimonian-Laird tau2)
  at those estimates. The page keeps its own convention for all networks: phi = Q / df without the limit at 1, t intervals,
  Paule-Mandel tau2. Its AIC uses the maximum-likelihood phi and the maximum-likelihood tau2, because AIC is defined at the
  maximum of the likelihood; the Paule-Mandel tau2 is shown but not used there. Both conventions are returned.
- A multi-arm study must give all its contrasts. Its arm variances follow from the standard errors of all pairs. Contrasts or
  standard errors that do not fit together are refused; small rounding differences are averaged out.

## Check in R

`Rscript multiarm-reference.R multiarm-reference.json` (R 4.6.0, netmeta 3.6.1) uses 10 published networks that ship with
netmeta, with 38 multi-arm studies in total. Compared, with relative tolerance 1e-7 (1e-6 for Delta AIC):

- estimates, standard errors, Q, df and DerSimonian-Laird tau2 from `netmeta()`;
- multiplicative standard errors from `lm()` on the data whitened with the inverse Cholesky factor of V;
- Delta AIC from the full covariance matrices, in the paper's convention and in the page's (`dAICml`).

The unit test is `hub/shared/tests/unit/multiplicative-nma-multiarm.test.mjs`. It also checks that two-arm networks give the
same result as the page's two-arm engine, and compares the additive AIC with a direct search over tau2. The two-arm engine
may still take its additive AIC at the Paule-Mandel tau2; the test accepts that until it is changed there.

| Network | Studies | Multi-arm | Q (df) | Delta AIC, paper | Delta AIC, maximum likelihood |
|---|---|---|---|---|---|
| Senn2013 | 26 | 1 | 96.99 (18) | 3.41 | 4.13 |
| Linde2015 | 59 | 7 | 79.37 (58) | -1.10 | -0.72 |
| Linde2016 | 93 | 14 | 102.45 (87) | -0.71 | -0.15 |
| smokingcessation | 24 | 2 | 202.62 (23) | 13.42 | 14.55 |
| parkinson | 7 | 1 | 2.29 (4) | 0 | -4.30 |
| dietaryfat | 10 | 1 | 10.12 (9) | -0.36 | -0.04 |
| Gurusamy2011 | 11 | 1 | 3.79 (7) | 0 | -5.61 |
| Baker2009 | 38 | 9 | 60.86 (46) | -3.17 | -0.53 |
| Woods2010 | 3 | 1 | 0.57 (2) | 0 | -6.44 |
| Stowe2010 | 29 | 1 | 48.15 (27) | -1.42 | -1.00 |

Multiplicative minus additive, so negative favours the multiplicative model. "Paper" uses its plug-in estimates (phi at least 1,
DerSimonian-Laird tau2). "Maximum likelihood" is what the page's verdict uses, with phi also allowed below 1; the page shows it
with the opposite sign.

Seven networks have Q above df. In five of them the multiplicative model fits better, but at maximum likelihood by no more than
1.0, which is no real preference. The 3.17 for Baker2009 in the paper's convention falls to 0.53: it came from the plug-in
estimates. The additive model fits clearly better in Senn2013 and smokingcessation in both conventions.

In the other three (Q below df) both models are the common-effect model in the paper's convention. At maximum likelihood the
multiplicative model is ahead by 4.3 to 6.4 only because phi may fall below 1 there, while tau2 cannot be negative.

## Relation to R

`netmeta()` in netmeta 3.9-0 has no multiplicative model for effect estimates with standard errors. `netmetabin(method = "LRP")`
does inflate standard errors by an overdispersion factor phi >= 1, but it needs event counts (penalised logistic regression).
Neither compares the multiplicative with the additive model by AIC. The page's R code therefore multiplies the
standard errors of `netmeta()` by sqrt(Q / df).

## Limits

- The number of networks is small; the table does not show which model is right in general.
- phi multiplies every study by the same factor, also a very large one. Report both models when they disagree.
- The t intervals treat phi as estimated on Q's degrees of freedom; their coverage with multi-arm studies was not simulated.
- Dong2013 was not used: netmeta refuses it because of a study with unusable contrasts.
