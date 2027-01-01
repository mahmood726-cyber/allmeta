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

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/cinema/
