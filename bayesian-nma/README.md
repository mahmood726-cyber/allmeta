# Approximate-Bayes NMA

Approximate Bayesian network meta-analysis via weighted-least-squares with MVN posterior. Produces SUCRAs, rank probabilities, and league tables.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/bayesian-nma/

## Full Bayesian network meta-analysis by MCMC (the models of R's gemtc)

The panel below the quick analysis fits the Bayesian consistency model to the data of each arm by Markov chain Monte Carlo, in the browser, with no JAGS and no server (`mcmc-engine.js`, `mcmc-panel.js`). It is the model `gemtc::mtc.model(type = "consistency")` builds:

- **Data, one line per arm:** event counts (binomial, logit link), events with exposure time (Poisson, log link), arm means with standard errors or with SDs and sample sizes (normal), or differences against a baseline arm with standard errors (the baseline's standard error is needed in studies of three or more arms, because it gives the correlation between the differences). The page's own contrast lines can be copied in; each is then its own two-arm study.
- **Model:** random effects with one heterogeneity SD, or fixed effect. Multi-arm studies keep their correlation (study effects multivariate normal with covariance sd²(I + J)/2).
- **Priors, as gemtc except the study baselines:** effects against the reference N(0, (15 × om.scale)²); study baselines N(0, (15 × the larger of om.scale and the largest absolute arm value)²), which is gemtc's N(0, (15 × om.scale)²) whenever the baselines are no further from 0 than the effects are from each other, and wider otherwise (gemtc's prior pulls distant baselines towards 0 and the effects absorb the pull; engine option `baselinePrior: "gemtc"` restores it); heterogeneity SD uniform on (0, om.scale); Poisson baseline rates Gamma(0.001, 0.001). om.scale is the largest difference between two arms seen in any study (0.5 added to counts), gemtc's `guess.scale`.
- **Output:** posterior mean, SD, median and 95% credible interval of every treatment against the reference (odds or rate ratios too), the heterogeneity SD, rank probabilities, SUCRA and mean rank for either direction, mean residual deviance, pD and DIC, and for every quantity the Monte Carlo standard error, effective sample size and split R-hat. The run is refused line by line for bad data, a network in separate parts is refused with the reason, and a run with R-hat above 1.05 or fewer than 400 effective draws carries a warning. CSV download (all pairwise effects) and the R code for the same model in gemtc.
- **Sampler:** Gibbs steps where the conditional distribution is normal, slice sampling (Neal 2003) elsewhere, and two extra moves (a joint shift of a basic parameter with the study effects that depend on it; a joint rescaling of the heterogeneity SD and all study deviations, Liu and Sabatti 2000) that keep the chains moving when heterogeneity is small. A seed fixes a run exactly. Chains run in short slices so the page stays responsive and a run can be stopped.

### How it was checked

Two MCMC programs never agree digit for digit, so the checks are of three kinds (`validate/gemtc-reference.R`, `validate/normal-exact-reference.R`, `validate/gemtc-reference.json`, `hub/shared/tests/unit/b10-bayesian-nma-mcmc-r.test.mjs`, `hub/shared/tests/bayesian-nma-mcmc.spec.mjs`):

1. **Same model, exactly.** The log posterior density of gemtc's JAGS model, written out in base R (`dbinom`, `dpois`, `dnorm`, `dgamma`, and gemtc's chain of conditional normals for multi-arm studies), is compared with the page's at 72 random parameter values in 12 models (binomial, Poisson, normal arm data, contrasts, both mixed; random and fixed). The two differ by one constant per model, to 5e-11.
2. **Same posterior as gemtc with JAGS.** gemtc 1.1-2 ships data sets and the posterior summaries of long JAGS runs for its own tests. On eight of them (smoking, thrombolytics, 12 antidepressants, dietary fat random and fixed, Parkinson as arm data, as contrasts and mixed) the page's posterior means are within 2.6 combined Monte Carlo standard errors of gemtc's, SDs within 4.3%, rank probabilities within 0.016 and Dbar, pD and DIC within 0.22. The two largest networks at gemtc's own run lengths take about 90 seconds and run with `ALM_SLOW=1`.
3. **Same posterior as the exact answer.** For normal data the random-effects posterior can be computed without simulation (everything is normal given the heterogeneity SD, which is then integrated by quadrature). Against that exact answer in R, 20 relative effects and the heterogeneity SD in three data layouts: means within 2.7 Monte Carlo standard errors, SDs within 1.0%, quantiles within 0.05 posterior SDs. The fixed-effect model on contrasts is checked against its closed form, and in the browser against the page's own common-effect fit, which is itself checked against netmeta.

gemtc's shipped summaries are within their own Monte Carlo error of the exact answer as well; no fault was found in gemtc. At gemtc's own run length and thinning the page's effective sample sizes are 1.1 to 7.9 times gemtc's on the thrombolytics example (3.5 times for the heterogeneity SD) and about equal on the smoking example.

**Where this differs from gemtc:** basic parameters are a star from the reference treatment, where gemtc picks a spanning tree of the network. The model is the same; only the vague N(0, (15 × om.scale)²) prior sits on different contrasts, which moves nothing visible (check 2 uses gemtc's tree, the panel the star). Not covered here: node-splitting and inconsistency models, meta-regression, other heterogeneity priors and other link functions (cloglog, SMD).

The example data and the reference summaries come from the gemtc package (van Valkenhoef and Kuiper, CRAN, GPL-3) and the publications it cites.

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Network MA
- **Data shape:** multi-arm trials in NMA shape — multiple rows per study, one per arm.
- **Purpose:** Hierarchical Bayesian network pool.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
