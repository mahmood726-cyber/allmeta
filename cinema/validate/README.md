# cinema: R reference

`cinema-reference.R` runs netmeta on three of its own data sets (Senn2013; Senn2013 without its three-arm trial, the
network of the B10 use case; Linde2015) under the common and the random effects model and writes

- `cinema-input.tsv`: the study comparisons in the page's layout (estimate = treatment B minus treatment A);
- `cinema-reference.tsv`: network estimates with 95% confidence and prediction intervals, per-study contributions
  (`netcontrib(method = "shortestpath", study = TRUE)`), direct and indirect estimates, direct proportions and SIDE
  p-values (`netsplit`, back-calculation), and the between-designs Q, df and p (`decomp.design`).

The committed files were written by netmeta 3.4-0 under R 4.5.1 (the webR build bundled in `r-shiny/`).
`hub/shared/tests/unit/b10-cinema-data-r.test.mjs` compares `cinema/cinema-data.js` with them at a relative
tolerance of 1e-8.

What is and is not checked against R: the numbers the judgements are read from are. The judgement rules themselves
(crossings of the range of equivalence, Tables 4 and 5 of Papakonstantinou et al. 2020, the majority / average /
highest rules) have no R function; they are tested on the worked examples printed in the two CINeMA papers
(`b10-cinema-placeholders.test.mjs`). The official CINeMA web application was not run.

One netmeta convention is copied as it is: under random effects, a comparison's contribution is split among its
studies with weights 1 / (seTE.adj^2 + tau^2), where seTE.adj is the multi-arm-adjusted standard error of the
common effect model. With two-arm studies only this is the ordinary random effects weight.
