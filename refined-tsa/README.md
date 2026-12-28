# Refined TSA

This page extends the existing TSA pages with heterogeneity-adjusted required information size (tau-squared, diversity D-squared or I-squared), binding and non-binding beta-spending futility, TSA-adjusted confidence intervals, prediction intervals and a locked living-update design. The engine lives beside the page in `refined-tsa.js`. Existing `tsa/`, `sequential-ma/`, `powerma/`, shared engines and hub files are unchanged.

The allmeta profile uses REML, total two-sided alpha spending, and corrections to the RTSA conventions. The RTSA profile preserves RTSA 0.2.2 conventions for comparison; select per-side spending for those comparisons. RD uses raw trial risk differences with continuity-corrected MH weights and variance in allmeta, matching `meta::metabin`. Double-zero RD trials and all-event RR trials are retained in allmeta. Removed trials and continuity-correction pseudo-counts do not increase its observed information size.

This port repairs three additional draft defects: REML now compares positive likelihood maxima found by a logarithmic score scan as well as the fixed point and zero; cumulative RD analyses preserve raw counts; and a one-off observed look near the terminal information point is retained. The REML scan is numerical, not a proof of a global maximum for arbitrary inputs. The page example and repair tests use synthetic trials only.

Run the Node tests from the repository root:

```powershell
node --test --test-isolation=none refined-tsa/tests/*.test.cjs
```

Regenerate the R checks with installed R packages `metafor`, `meta` and `jsonlite`:

```powershell
node refined-tsa/tests/r-export.cjs
& 'C:\Program Files\R\R-4.6.0\bin\Rscript.exe' --vanilla refined-tsa/tests/r-check.R
```

`tests/fixtures/repair-r.json` records independent R results for every cumulative estimate and interval in the simulated example and three repaired cases. The R check also verifies information sizes and checks design power and monitoring boundaries with the draft's independent recursive-integration reference. `tests/fixtures/oracle.json` contains only the draft's mathematical design, analysis-boundary and RIS probes; its clinical corpus and historical comparison summary are not imported. The six draft mutations are tested with these probes and synthetic inputs. No Cochrane data are used.

Chromium launch is blocked in this sandbox (`spawn EPERM`). Node tests exercise the actual inline page handlers using a minimal DOM; they do not verify browser rendering or layout. RTSA itself is not installed locally: live checks use R 4.6.0, metafor 5.2.1 and meta 8.5.0, while retained mathematical fixtures record RTSA 0.2.2.

The TSA interval is the estimate plus/minus the efficacy boundary times its SE, not stage-wise inference after stopping. Two-sided binding futility uses the full continuation region and can differ from RTSA's upper-region convention. Binary outcomes only are supported on the page. Retrospective analyses re-estimate their design; living updates lock RIS, inflation and the effective model and retain historical boundaries. This is a methods tool, not a clinical recommendation.

References: Wetterslev et al., J Clin Epidemiol 2008;61:64–75 (TSA); Wetterslev et al., BMC Med Res Methodol 2009;9:86 (diversity); Lan and DeMets, Biometrika 1983;70:659–663 (spending); Jennison and Turnbull, Group Sequential Methods, 2000; RTSA 0.2.2 (Soerensen, Olsen, Lange and Gluud).
