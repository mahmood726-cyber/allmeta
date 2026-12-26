# B10 limits: what was closed and what is inherent

Draft work for the "Limitations" paragraph of the B10 paper (network pages: bucher, nma-global-inconsistency,
bayesian-nma, nmi, multi-outcome-nma, cross-network, transitivity, cinema). Results and suggested wording: RESULTS.md.

Files
- `ranking-vs-mcmc.mjs`, `ranking-vs-mcmc.json`: quick ranking against the MCMC panel's ranking on 14 real networks.
- Real-network comparison with R: `hub/shared/tests/unit/real-networks-r-validation.{R,json,test.mjs}` (generator: the .R file, merged by `real-networks-r-validation-merge.mjs`).
- nmi on the authors' own example data: `hub/shared/tests/unit/nmi-authors-example-r-validation.{R,json}` + `nmi-authors-example.test.mjs`.
- Cross-network external bias prior: `shared/cross-network-synthesis.js` (`opts.biasPrior`), `cross-network-bias-prior-r-validation.{R,json}`, `cross-network-bias-prior.test.mjs`.
- CINeMA / transitivity reasons and exports: `b10-judgement-rationale.test.mjs`.
