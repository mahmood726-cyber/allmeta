# Plan, written before any simulation was run

**Question.** With a bivariate random-effects meta-analysis, "if a treatment changes endpoint 1 by x (true effect), what is expected on endpoint 2,
and where would a new study's true effect lie?" Are the answers unbiased, and do their intervals cover 95%?

**Source.** Rabbee 2026, BMC Med Res Methodol, doi:10.1186/s12874-026-02852-x ("SLIM"). Its slope is eta = tau12/tau11 from the REML G; its prediction is
m(x) = mu2 + eta (x - mu1). This is the standard conditional mean of a bivariate normal (van Houwelingen, Arends and Stijnen 2002), not a new formula.
Its interval is m +- 1.96 sqrt(tau22 - tau12^2/tau11), printed as a "confidence interval for the conditional mean". It has no term for the estimation of mu and G.
Its simulation reports the two pooled means only; eta and m(x) were never simulated there. That is the gap tested here.

## Methods compared
- **P** the paper's interval, scored both as a confidence interval for m(x) and as a prediction interval.
- **C** (derived here) SE of m(x) by the delta method from the REML fit: c'Var(mu)c + (x-mu1)^2 Var(eta), Var(eta) from the expected REML information of G.
  Interval m +- t(k-2) sqrt(f Var), prediction interval m +- t(k-2) sqrt(f (Var + sigma^2)), f = (k-1)/(k-2). With no sampling error these are
  exactly the ordinary regression intervals.
- **E** (derived here) profile likelihood (ML) for m(x), cut-off k log(1 + t(k-2)^2/(k-2)): also exactly the regression interval when there is no sampling error.
  May be unbounded. Prediction interval: m +- sqrt(distance^2 + t(k-2)^2 f sigma^2) on each side.
- **N** comparator: random-effects meta-regression of the observed effect 2 on the observed effect 1 (REML tau^2, t(k-2) intervals with the Knapp-Hartung
  factor not below 1). This is what the paper calls "Daniels-Hughes". The model of Daniels and Hughes 1997 does include the error of effect 1.
- **D** secondary comparator, slope only: likelihood of Daniels and Hughes 1997 with flat priors for the true effects on endpoint 1.

## Settings
True means (0, 0), between-study SDs 1 and 1. Within-study variances = vbar times independent uniform(0.4, 1.6), vbar = (1-R)/R so R is the reliability.
Main grid, 24 cells: k = 5, 10, 20, 40; between-study correlation 0, 0.6, 0.95; R = 0.4, 0.8; within-study correlation 0.5, known.
Extra cells: k = 7 (rho 0.6, R 0.4 and 0.8); almost no heterogeneity in effect 1 (tau11 = 0.05 with vbar = 1; k = 10, 20; rho 0.6);
wrong within-study correlation (true 0.7 taken as 0; true 0 taken as 0.7; k = 10, 40; R = 0.4; rho 0.6);
curved relation u2 = 0.6 u1 + 0.4 (u1^2 - 1) + 0.69 e (k = 20, 40; R = 0.8). 1,000 data sets per cell. Seed 20261226 + cell number.
Predictions at x = mu1 + 1 SD (primary) and mu1 + 2 SD. A data set with estimated tau11 at zero has no eta: counted as "refused", left out, and reported.

## Rules
1. Bias: m(x) is called unbiased in a cell if |mean error| <= 3 Monte Carlo SE. Means and medians of eta are both reported.
2. "Better" than N in a cell: lower RMSE of m(x), paired bootstrap-free z on squared-error difference > 2. Wins, losses and ties are all reported.
3. Coverage within 93 to 97% is "near nominal"; below 93% is a failure.
4. The page uses C or E, whichever has fewer main-grid cells with confidence-interval coverage below 93% at 1 SD; a tie goes to the shorter median width.
   The chosen one is then re-run with a new seed (offset 1,000,000), and only the re-run is quoted.
5. P is called "not nominal" if it fails rule 3 in more than half of the main grid.
Expected in advance: P far from nominal as a confidence interval, too short as a prediction interval for small k; N attenuated, but possibly lower RMSE at small k.
