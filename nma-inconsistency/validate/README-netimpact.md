# nma-inconsistency: impact of single studies and pairwise meta-analyses, checked against netmeta

Panel "Impact of single studies and pairwise meta-analyses" (`net-impact.js`), the page's counterpart of
`netmeta::netimpact()` and `netmeta::netpairwise()`.

- **Impact**: for every study and every pair of treatments, 1 - (SE of the network estimate / SE after the study is
  removed)^2. As in netimpact, "removed" means its standard errors are set to 1000 x the largest SE in the data and
  the heterogeneity is held fixed (netimpact refits with `tau.preset = x$tau`); values below sqrt(machine epsilon) in
  size are shown as 0. The refits use the page's own network fit (`fitNMA`, with netmeta's reduced weights for
  multi-arm studies), at tau = 0 for the fixed-effect model and at the tau of the model chosen on the page otherwise.
- **Pairwise meta-analyses**: per direct comparison, the contrasts as entered (those of multi-arm studies included, as
  in netpairwise), pooled by inverse variance: common effect, random effects with tau-squared per comparison
  (DerSimonian-Laird; REML or ML when that model is chosen), Q, I-squared with the Higgins-Thompson interval, normal
  95% limits. netpairwise offers DL, REML and ML only, so with the Paule-Mandel or fixed-effect model the panel uses DL.

## Reference

`netimpact-reference.R` writes `netimpact-reference.json` (R 4.5.1, netmeta 3.4-0, meta 8.3-0, metafor 4.8-0, run in
webR): netmeta's data sets Senn2013, smokingcessation, Woods2010, Franchini2012, parkinson (the same data as
Franchini2012), Baker2009, Gurusamy2011, Stowe2010, dietaryfat, Linde2015, Linde2016 and six seeded simulated networks
(three to eight treatments, with and without three- and four-arm studies, one homogeneous). Dong2013 is left out:
`netmeta()` stops on it.

- **netpairwise**: 17 networks, 193 direct comparisons, each with DL, REML and ML: 3,906 values (estimates and SEs of
  both models, tau-squared, Q, I-squared and its limits). Largest difference relative to max(1, |R|): DL 5.0e-16,
  REML 2.3e-13, ML 2.8e-13. The REML/ML reference is run with `control = list(threshold = 1e-13, maxiter = 10000)`.
- **netimpact**: 14 networks (those up to 30 studies; netimpact refits the network once per study, which takes hours
  in webR for the larger ones), at the network's DerSimonian-Laird tau and, for the ten networks up to 20 studies,
  also at a preset tau: 638 study removals, 9,408 impact values, common and random. Largest difference from the
  reference values: 4.2e-9 (absolute; one SE is 1000 x the largest in both programs, which costs both about six
  digits in the refit).

Tests: `hub/shared/tests/unit/nma-inconsistency-netimpact.test.mjs` (all of the above; tolerances fixed beforehand:
impact 1e-8, pairwise 1e-9, REML/ML 1e-7), `hub/shared/tests/nma-inconsistency-netimpact.spec.mjs` (the panel in the
browser on three reference fits, downloads, edits, phone width, and that the page's results and pinned page text are
untouched) and `nma-inconsistency-netimpact-a11y.spec.mjs` (axe).

To rebuild: `Rscript netimpact-reference.R > netimpact-reference.json` (`ALM_PARTS=<dir>` keeps each network's result
in a file so that an interrupted run can be resumed; `NI_ONLY=<id,id>` fills that cache for some networks only).

## Faults found in R

1. **`netimpact()` reports wrong impacts when a study is much more precise than the least precise one.** netmeta 3.4
   takes the standard errors of a fit (`seTE.common`, `seTE.random`) through `MASS::ginv()` of the contrasts'
   covariance matrix. `ginv` drops every variance below sqrt(machine epsilon) x the largest one. netimpact sets one
   study's SE to 1000 x the largest SE, so in every refit all studies with SE below 0.122 x the largest SE are
   silently dropped as well, and the "impact" of the removed study is inflated. In the reference this happens in 2 of
   14 networks: dietaryfat (smallest / largest SE 0.072: 28 of 30 common-effect values wrong; study "2 DART" on the
   comparison 1 vs 2 is reported as 0.792, the correct value is 0.162) and smokingcessation (ratio 0.094: all 144
   common-effect values wrong, by up to 0.84). The same refits also return `Lplus.matrix.common` / `.random`, which are
   not affected; the reference therefore holds, next to netimpact's own numbers, netimpact's formula applied to the
   standard errors from those matrices (`common_lplus`, `random_lplus`). The page agrees with these in all 14
   networks, and with netimpact's own numbers in the 12 networks where no variance is dropped. A unit test keeps
   the fault on record. (Outside netimpact the same step makes `netmeta()` return wrong SEs whenever the SEs of a
   network span a factor above about 8,000.)
2. **`netpairwise(method.tau = "REML")` stops with an error on netmeta's own Baker2009 data** ("Fisher scoring
   algorithm did not converge", comparison Placebo vs Salmeterol, 15 studies), with metafor's default control and
   with a tighter threshold alike. With the step halved (`control = list(stepadj = 0.5)`) it converges; the reference
   uses that for this network (the control used is stored with every fit) and the page agrees with it.
3. `netpairwise()` lists a comparison whose only study netmeta left out for want of an estimable effect (Gurusamy2011,
   Control/Placebo vs Solvent detergent plasma: k = 0, all NA). The page lists the comparisons that have data.

## Not covered

- netimpact for `netmetabin` objects (Mantel-Haenszel and non-central hypergeometric networks).
- netpairwise's Hartung-Knapp intervals, prediction intervals and its forest plot (`forest.netpairwise`); the panel
  gives tables, CSV and R code.
- The netimpact graph (`netgraph(netimpact)`), which draws the impacts on the network plot.
