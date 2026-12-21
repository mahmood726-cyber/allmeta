# PR #1184: corrected latent-class method and validation description

Replacement wording for the latent-class method and validation claims in the PR
description (the GitHub description must be updated separately):

The default latent-class fit uses all-studies log-sum-exp likelihood, doubling
Gauss-Legendre quadrature from 200 up to 3,200 nodes and requiring convergence of
the likelihood, estimates, Hessian and available standard errors before reporting
a fit. The UI selects this mode by default.

Only R-compatibility mode (`{ mode: "r" }`) uses the 30-point rule and reproduces
underflow-based study dropping; it does not check quadrature convergence.
For the saved R fits, the page's log-likelihood is no lower only in R-compatibility mode.
This is a fixture comparison, not a guarantee for arbitrary data or a global optimum.
The two modes' log-likelihoods are not directly comparable when studies are dropped
or the quadrature approximation differs materially.

For the saved 59-study Pap counts in `validate/latent-class-reference.json`, with
logit-normal random prevalence (`select.random = 1`):

| Fit | Quadrature nodes | Log-likelihood |
| --- | ---: | ---: |
| Default all-studies | 400 | -20939.430758 |
| Saved R compatibility | 30 | -9792.930593 |

The default retains all 59 studies; compatibility mode drops five through underflow.
The executable fixture check is in
`hub/shared/tests/unit/dta-latent-method-docs.test.mjs`; the R comparison tests
explicitly request compatibility mode. `dta-latent-class.test.mjs` contains 8 tests.
Runtime depends on the environment and is not a fixed validation claim.
