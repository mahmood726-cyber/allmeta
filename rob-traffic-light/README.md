# Risk-of-Bias Traffic Light

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/rob-traffic-light/

For RoB 2, optional `label, effect, SE` input links ratings to random-effects
weights (DL or REML). The weighted bars use matched studies; the traffic lights
retain all ratings. ROBINS-I/E keep their count plots. The sensitivity table
refits each subset with normal intervals. The High-risk/reference contrast uses
one residual tau-squared and a Knapp-Hartung t interval with scale floored at one.
The editable difference/p-value rule is an advisory GRADE prompt, never a rating.
Exposure and changes after exclusion do not trigger it. Missing Overall ratings
use the draft's worst-domain heuristic; this is not a formal RoB assessment.

Offline checks from the repository root:

```text
node rob-traffic-light/tests/b12_rob_weighted.test.cjs
node rob-traffic-light/tests/weighted-page.test.cjs
python -m pytest rob-traffic-light/tests -q -p no:cacheprovider
node rob-traffic-light/tests/weighted-r-input.cjs
Rscript rob-traffic-light/tests/check-r.R
```

The DOM test uses `linkedom`. R validation uses installed `metafor` and `jsonlite`,
checking the synthetic page example and deterministic synthetic datasets. Its
intermediate `tests/weighted-r-actual.json` can be removed after the check.
