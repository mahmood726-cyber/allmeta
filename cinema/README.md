# CINeMA

Confidence in Network Meta-Analysis (CINeMA) framework for rating certainty of NMA evidence across six domains.

Paste the network (the rows of the network meta-analysis page, plus an optional risk of bias and indirectness rating
per study) and the page works out, by the rules of Nikolakopoulou et al. 2020 and Papakonstantinou et al. 2020:

- imprecision, heterogeneity and incoherence, from the network estimates, confidence and prediction intervals, the
  direct and indirect estimates and the design-by-treatment test, against a clinically important difference you set;
- within-study bias and indirectness, from your study ratings and the percentage contribution of each study.

Reporting bias has no rule in CINeMA and is never assessed from data. A domain the data cannot settle stays
unresolved (no domain starts at "no concerns"), and a judgement entered or changed by hand counts only with a written
reason. `cinema-data.js` holds the rules; `validate/` holds the netmeta reference (script, input, output).

Prediction-interval df is selectable. The default remains the network residual df used by netmeta (Q's df),
with an interval only when that df is at least 2. Alternatives are studies minus 2 (`k-2`), studies minus 1
(`k-1`) and the normal quantile (`z`). Studies are counted once, including multi-arm studies. Alternative t
intervals need at least 1 df. All intervals require random effects and estimable heterogeneity; zero tau-squared
still permits an interval. These choices affect prediction intervals and their heterogeneity judgements only.

`AlmCinemaData.assess(rows, { piDfRule })` accepts `residual` (default), `k-2`, `k-1` or `z`. A finite numeric
`piDf` of at least 1 overrides any rule. Results include `piDfRule`, the effective `piDf` and `tq` (null when no
interval is available). Normal intervals use `piDf: Infinity`; JSON exports represent it as null alongside
`piDfRule: "z"`. The page status and exported network record identify the selected rule and df.

The synthetic reference check uses base R only: from the repository root run
`Rscript cinema/validate/pi-df-reference.R`, then `node --test --test-isolation=none cinema/tests/pi-df.test.mjs`.
It checks the network fit, quantiles, interval limits and displayed interval text against R for every choice.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/cinema/
