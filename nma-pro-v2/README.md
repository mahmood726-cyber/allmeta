# NMA Pro v8.1

Full-featured network meta-analysis platform. Frequentist (Rücker 2012 graph-Laplacian) and Bayesian MCMC analysis with P-scores, SUCRA, league tables, node-splitting, CINeMA, GRADE, publication bias, and meta-regression.

## Tests

```
cd nma-pro-v2
pytest tests/ -q
```

R-parity test (`tests/test_netmeta_compare.py`) validates random-effects NMA estimates (TE.random, seTE.random, P-scores) against `netmeta::netmeta` in R.

## Data format

Long format (pre-computed effects):
```
study,treat1,treat2,yi,sei
Trial1,A,B,-0.20,0.18
```

Binary arm format:
```
study,treatment1,events1,n1,treatment2,events2,n2
Trial1,Drug,15,100,Placebo,25,100
```

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Network MA
- **Data shape:** multi-arm trials in NMA shape — multiple rows per study, one per arm.
- **Purpose:** Full network meta-analysis platform.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

## R references beyond the first fixture (24 Dec 2026)
Besides `tests/test_netmeta_compare.py`, the page has netmeta/meta/metafor references for decomposition, node-splitting, multi-arm networks, leave-one-out, scale, Knapp-Hartung, prediction intervals and more (`tests/nmapro3`..`nmapro6`, `secondary`, `floor`; see the headers of the `*_reference.R` files). Added: `hub/shared/tests/unit/nma-pro-v2-contribution-r-validation.*` for the evidence-contribution table against `netmeta::netcontrib` (11 networks). The table equals netcontrib on star networks and differs by up to 28 percentage points of a cell where indirect paths exist; the page now says what it computes. Not checked against R: POTH (netmeta 3.4 has no `poth`), the net heat plot, and the Bayesian ranking panels.
