# GRADE SoF Builder

Interactive Summary of Findings table builder following GRADE guidance. Exports a formatted table for systematic review reports.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/grade-sof/

## Rule-checked consistency panel (beyond-R)

In the GRADE wizard, optional inputs (I², prediction interval, MCID bounds, OIS, high-RoB study count, k, Egger p) produce a **suggested** downgrade per domain, with the rule and the numbers stated. Where your manual judgement is below a suggestion it is shown as a *Check* prompt; it is never overridden. The level arithmetic (start level, upgrades only when observational with no downgrades, clamp to 1..4) lives in `shared/grade-rules.js`, is exhaustively tested over all 5,832 input states, and is checked equal to the page's own `__almGrade`.

The thresholds are explicit conventions (I² >= 75, PI crossing the null, CI versus MCID/OIS, share of high-RoB studies, Egger only for k >= 10), not an official GRADE algorithm. `benchmark/beyond-r/grade-consistency/rows.json` holds 14 *illustrative* rows with hand-coded expectations; they are not real assessments, so the match rate shows the code follows its stated rules, not that the rules are correct. GRADEpro's documentation describes manual judgement entry only; this was not tested against the product.
