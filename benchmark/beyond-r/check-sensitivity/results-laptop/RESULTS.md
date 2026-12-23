# Does the in-page R check notice a wrong number?

**COMPLETE.** Tested on **44** pages, in real Chromium with real webR. Errors were planted only in the copy served to the test browser; no shipped file was changed.

| What was planted | The check flagged it |
|---|---|
| Nothing (false alarms) | 6 of 132 (5%, 95% CI 2 to 10%) |
| One reported value moved by 0.5 times its tolerance (inside tolerance: should pass) | 4 of 76 (5%, 95% CI 2 to 13%) |
| One reported value moved by 2 times its tolerance | 68 of 76 (89%, 95% CI 81 to 95%) |
| One reported value moved by 10 times its tolerance | 74 of 76 (97%, 95% CI 91 to 99%) |
| One reported value moved by 1000 times its tolerance | 76 of 76 (100%, 95% CI 95 to 100%) |
| One line of the page's calculation code changed, so that a displayed number is wrong and nothing looks broken | 111 of 164 (68%, 95% CI 60 to 74%) |

Code changes tried: 873. Only 164 silently changed a displayed number; the others changed nothing for the example, broke the page visibly, or changed its layout, and are not counted either way. In 0 of the 164 the check gave no verdict, so the page was neither cleared nor flagged; those are left out of the rate.

By the largest relative change in a displayed number:

| Largest change | Flagged |
|---|---|
| below 0.1% | 2 of 2 (100%, 95% CI 34 to 100%) |
| 0.1% to 1% | 4 of 9 (44%, 95% CI 19 to 73%) |
| 1% to 10% | 12 of 15 (80%, 95% CI 55 to 93%) |
| 10% or more | 93 of 138 (67%, 95% CI 59 to 75%) |

## Compared with using R alone

Someone who runs the analysis once in R gets no signal of this kind: there is one answer and nothing to compare it with, so none of these errors, if made in their own code or data entry, would be flagged. That is a fact about running one calculation, not a weakness of R's arithmetic. **R does as well or better** when the analyst checks one package against another by hand: that comparison can cover any quantity, while the in-page check covers only the quantities its authors listed. CRAN packages such as metafor also have their own test suites, which this test does not measure.

## Page by page

Flagged / planted.

| Page | False alarms | 0.5x | 2x | 10x | 1000x | Code changes flagged | Missed | No verdict |
|---|---|---|---|---|---|---|---|---|
| analyse-my-data | 0/3 | - | - | - | - | 0/0 | 0 | 0 |
| bayesian-ma | 0/3 | 1/3 | 3/3 | 3/3 | 3/3 | 0/0 | 0 | 0 |
| bayesian-mcmc | 0/3 | 0/3 | 2/3 | 2/3 | 3/3 | 0/0 | 0 | 0 |
| benefit-risk | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 5/6 | 1 | 0 |
| bma-tau-priors | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/0 | 0 | 0 |
| correlation-ma | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 4/6 | 2 | 0 |
| cumulative-subgroup | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/0 | 0 | 0 |
| dose-response-ma | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 4/6 | 2 | 0 |
| dta-sroc | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 3/6 | 3 | 0 |
| effect-size-converter | 3/3 | - | - | - | - | 0/0 | 0 | 0 |
| fragility | 0/3 | - | - | - | - | 0/0 | 0 | 0 |
| gosh | 0/3 | 0/3 | 2/3 | 3/3 | 3/3 | 0/0 | 0 | 0 |
| heterogeneity | 0/3 | 0/3 | 2/3 | 2/3 | 3/3 | 6/6 | 0 | 0 |
| influence | 0/3 | 0/3 | 2/3 | 3/3 | 3/3 | 0/5 | 5 | 0 |
| inspect-sr | 0/3 | - | - | - | - | 0/0 | 0 | 0 |
| limit-ma | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/6 | 6 | 0 |
| median-to-mean | 0/3 | - | - | - | - | 0/0 | 0 | 0 |
| meta-regression | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 3/6 | 3 | 0 |
| mh-peto | 0/3 | 0/3 | 2/3 | 3/3 | 3/3 | 0/6 | 6 | 0 |
| multilevel-ma | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 3/6 | 3 | 0 |
| multiplicative-ma | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 6/6 | 0 | 0 |
| multiplicative-nma | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 6/6 | 0 | 0 |
| nma-dose-response-app | 0/3 | - | - | - | - | 0/6 | 6 | 0 |
| nma-inconsistency | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/6 | 6 | 0 |
| nma-meta-reg | 0/3 | 3/3 | 3/3 | 3/3 | 3/3 | 6/6 | 0 | 0 |
| nma-survival-nph | 0/3 | - | - | - | - | 6/6 | 0 | 0 |
| nma | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 5/6 | 1 | 0 |
| p-curve | 0/3 | - | - | - | - | 0/0 | 0 | 0 |
| poth | 0/3 | 0/1 | 1/1 | 1/1 | 1/1 | 5/5 | 0 | 0 |
| powerma | 0/3 | - | - | - | - | 0/0 | 0 | 0 |
| proportion-ma | 0/3 | 0/3 | 2/3 | 3/3 | 3/3 | 4/4 | 0 | 0 |
| pubbias-tests | 0/3 | 0/3 | 1/3 | 3/3 | 3/3 | 0/6 | 6 | 0 |
| rare-events-glmm | 0/3 | - | - | - | - | 0/0 | 0 | 0 |
| reverse-bayes | 0/3 | - | - | - | - | 5/6 | 1 | 0 |
| rmst-ma | 0/3 | - | - | - | - | 0/0 | 0 | 0 |
| robma | 3/3 | - | - | - | - | 6/6 | 0 | 0 |
| sequential-ma | 0/3 | - | - | - | - | 6/6 | 0 | 0 |
| spec-collapse | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 5/6 | 1 | 0 |
| surrogate-validation | 0/3 | - | - | - | - | 6/6 | 0 | 0 |
| transportability | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 6/6 | 0 | 0 |
| transported-nma | 0/3 | 0/3 | 3/3 | 3/3 | 3/3 | 6/6 | 0 | 0 |
| tsa | 0/3 | - | - | - | - | 0/0 | 0 | 0 |
| umbrella-overlap | 0/3 | - | - | - | - | 5/6 | 1 | 0 |
| webr-validator | 0/3 | - | - | - | - | 0/0 | 0 | 0 |

A dash means no single page value with a readable tolerance could be moved without touching another value in the script.

## Code changes the check missed

- **benefit-risk** `shared/benefit-risk-v1.js` line 270: `/` to `*` in `urn { id: t.id, name: name(k), pBest: win[k] / iters }; }) }; } var api = { analyz`; 3 displayed number(s) changed, largest 1.0e+10%
- **correlation-ma** `shared/ma-core.js` line 534: `/` to `*` in `ts.md floor (opt-in) se = Math.sqrt(q / sw); } var crit; if (knha) c`; 24 displayed number(s) changed, largest 7.5e+2%
- **correlation-ma** `shared/ma-core.js` line 534: `Math.sqrt(` to `Math.cbrt(` in `advanced-stats.md floor (opt-in) se = Math.sqrt(q / sw); } var crit; `; 24 displayed number(s) changed, largest 1.1e+2%
- **dose-response-ma** `shared/dose-response.js` line 123: `+` to `-` in `turn sorted[lo] + frac * (sorted[Math.min(lo + 1, n - 1)] - sorted[lo]); } // Harrel`; 24 displayed number(s) changed, largest 80%; the data sent to R changed too, so both sides agreed on the wrong input
- **dose-response-ma** `shared/dose-response.js` line 898: `/` to `*` in ` var npar = q * pm + (Psi ? q * (q + 1) / 2 : 0); return { coef: coef, vcov: vco`; 1 displayed number(s) changed, largest 25%
- **dta-sroc** `shared/dta-bivariate.js` line 474: `+` to `-` in `d * c; aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2)); d = 1 + aa * d; if (Ma`; 1 displayed number(s) changed, largest 2.6%
- **dta-sroc** `shared/dta-bivariate.js` line 474: `*` to `/` in ` aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2)); d = 1 + aa * d; if (Math.abs`; 1 displayed number(s) changed, largest 1.3%
- **dta-sroc** `shared/dta-bivariate.js` line 454: `+` to `-` in `; fn += 0.5; tn += 0.5; } var n1 = tp + fn, n0 = fp + tn, ess = 4 * n1 * n0 / (n1 +`; 1 displayed number(s) changed, largest 2.5e+2%
- **influence** `influence/influence-extra.js` line 42: `-` to `+` in ` } return Math.exp(-x + a * Math.log(x) - gln) * h; } function pnormUpper(z) `; 1 displayed number(s) changed, largest 1.0e+2%
- **influence** `influence/influence-extra.js` line 50: `/` to `*` in `er(x, df) { return df > 0 ? gammaQ(df / 2, x / 2) : null; } // p: pooled object {mu, `; 1 displayed number(s) changed, largest 1.0e+2%
- **influence** `shared/ma-core.js` line 561: `+` to `-` in ` var sePred = Math.sqrt((fit.tau2 \|\| 0) + fit.se * fit.se); var t = _qt(1 - alph`; 2 displayed number(s) changed, largest 44%
- **influence** `shared/ma-core.js` line 591: `-` to `+` in ` = 1e-300, qab = a + b, qap = a + 1, qam = a - 1; var c = 1, d = 1 - qab * x / qap; `; 2 displayed number(s) changed, largest 0.62%
- **influence** `influence/influence-residuals.js` line 37: `*` to `/` in `est += w[j]; var se = fin(Math.sqrt(a * rest / S)), z = se !== null && se > 0 ? fin`; 40 displayed number(s) changed, largest 1.9e+4%
- **limit-ma** `shared/ma-core.js` line 558: `-` to `+` in `ypeof fit.df === "number") ? fit.df : (fit.k - 1); if (!(df >= 1)) return null; `; 2 displayed number(s) changed, largest 1.9%
- **limit-ma** `shared/ma-core.js` line 593: `/` to `*` in ` if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; var h = d; for (var m = 1; m <= 300`; 2 displayed number(s) changed, largest 21%
- **limit-ma** `shared/ma-core.js` line 610: `-` to `+` in `= Math.exp(_lnGammaMC(a + b) - _lnGammaMC(a) - _lnGammaMC(b) + a * Math.log(x) + b * Math.`; 2 displayed number(s) changed, largest 21%
- **limit-ma** `shared/ma-core.js` line 614: `/` to `*` in `} function _tcdf(t, df) { var x = df / (df + t * t), ib = 0.5 * _betai(df / 2, 0.5`; 2 displayed number(s) changed, largest 2.0e+62%
- **limit-ma** `shared/ma-core.js` line 585: `5.5` to `5.555` in `-5.395239384953e-6]; var y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); var s`; 2 displayed number(s) changed, largest 0.64%
- **limit-ma** `shared/ma-core.js` line 614: `+` to `-` in `unction _tcdf(t, df) { var x = df / (df + t * t), ib = 0.5 * _betai(df / 2, 0.5, x); `; 2 displayed number(s) changed, largest 22%
- **meta-regression** `shared/ma-core.js` line 601: `*` to `/` in `/ ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; `; 2 displayed number(s) changed, largest 72%
- **meta-regression** `shared/permutest.js` line 24: `+` to `-` in `gth; for(var i=0;i<n;i++){var w=1/(vi[i]+tau2);sw+=w;swx+=w*xi[i];swy+=w*yi[i];} `; 1 displayed number(s) changed, largest 10%
- **meta-regression** `shared/ma-core.js` line 585: `+` to `-` in `53e-6]; var y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); var s = 1.00000000`; 2 displayed number(s) changed, largest 1.0e+2%
- **mh-peto** `shared/ma-core.js` line 27: `*` to `/` in ` var w = 1 / (vi[i] + t2); sw += w; swy += w * yi[i]; } var mu = swy / sw, Q = 0; `; 2 displayed number(s) changed, largest 29%
- **mh-peto** `shared/ma-core.js` line 49: `-` to `+` in `c > 0)) return 0; return Math.max(0, (Q - (k - 1)) / c); } // Paule-Mandel: r`; 2 displayed number(s) changed, largest 74%
- **mh-peto** `shared/fragility.js` line 36: `1.959963984540054` to `1.97956362438545` in ` (global) { "use strict"; var Z975 = 1.959963984540054; var MAX_CHANGES = 10000`; 2 displayed number(s) changed, largest 16%
- **mh-peto** `shared/fragility.js` line 90: `-` to `+` in `r d = studies.map(function (s) { return s.n0 - s.e0; }); // control non-events var `; 2 displayed number(s) changed, largest 16%
- **mh-peto** `shared/fragility.js` line 138: `/` to `*` in ` return { FI: FI, FQ: sig ? null : FI / totalN, dir: sig ? "significance cannot be `; 1 displayed number(s) changed, largest 1.4e+9%
- **mh-peto** `shared/fragility.js` line 60: `*` to `/` in `dd) }; } return { yi: Math.log((aa * dd) / (bb * cc)), vi: 1 / aa + 1 / bb + 1 /`; 2 displayed number(s) changed, largest 6.3e+3%
- **multilevel-ma** `shared/ma-core.js` line 563: `*` to `/` in `alpha / 2, df); return { lo: fit.mu - t * sePred, hi: fit.mu + t * sePred, t: t, sePr`; 1 displayed number(s) changed, largest 1.2e+5%
- **multilevel-ma** `shared/stats-qt.js` line 84: `/` to `*` in ` / (a + b + 2)) return bt * _betacf(a, b, x) / a; return 1 - bt * _betacf(b, a, 1 - x`; 6 displayed number(s) changed, largest 1.4e+3%
- **multilevel-ma** `shared/stats-qt.js` line 71: `+` to `-` in ` * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;`; 6 displayed number(s) changed, largest 8.9e+2%
- **nma-dose-response-app** `nma-dose-response-app/app.js` line 10038: `5.5` to `5.555` in `alue; let y = value; let tmp = x + 5.5; tmp -= (x + 0.5) * Math.log(tmp); `; 1 displayed number(s) changed, largest 0.21%
- **nma-dose-response-app** `nma-dose-response-app/app.js` line 10304: `*` to `/` in `(varMean / n); const seCr2 = n > 2 ? se * Math.sqrt(n / (n - 1)) : se; return { `; 1 displayed number(s) changed, largest 28%
- **nma-dose-response-app** `nma-dose-response-app/app.js` line 10303: `Math.sqrt(` to `Math.cbrt(` in ` * (v - mean), 0) / (n - 1); const se = Math.sqrt(varMean / n); const seCr2 = n `; 1 displayed number(s) changed, largest 2.9e+2%
- **nma-dose-response-app** `nma-dose-response-app/app.js` line 10045: `2.5066282746310005` to `2.53169455737731` in `f[i] / y; } return -tmp + Math.log(2.5066282746310005 * ser / x); } func`; 1 displayed number(s) changed, largest 0.10%
- **nma-dose-response-app** `nma-dose-response-app/app.js` line 8763: `*` to `/` in `t = Number.isFinite(minPosDose) ? minPosDose * 0.5 : Math.max(1, maxDose * 0.1); cons`; 66 displayed number(s) changed, largest 2.0e+14%
- **nma-dose-response-app** `nma-dose-response-app/app.js` line 7672: `-` to `+` in `ns. return aic + (2 * k * (k + 1)) / (n - k - 1); } function computeWeightedS`; 10 displayed number(s) changed, largest 2.0e+11%
- **nma-inconsistency** `nma-inconsistency/plus-netsplit.js` line 54: `-` to `+` in `[ia - 1][ib - 1] : 0; return { mean: ga - gb, v: vaa + vbb - 2 * vab }; } // `; 18 displayed number(s) changed, largest 1.9e+3%
- **nma-inconsistency** `nma-inconsistency/plus-netsplit.js` line 46: `Math.exp(` to `Math.expm1(` in `xp(logH - z * se))), upper: toI2(Math.max(1, Math.exp(logH + z * se))) }; } functi`; 1 displayed number(s) changed, largest 1.0e+2%
- **nma-inconsistency** `nma-inconsistency/plus-netsplit.js` line 40: `*` to `/` in `; else if (k > 2) se = Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) ** 2))); `; 1 displayed number(s) changed, largest 54%
- **nma-inconsistency** `nma-inconsistency/plus-netsplit.js` line 41: `*` to `/` in ` 2))); const toI2 = h => Math.max(0, (h * h - 1) / (h * h)); const I2 = toI2(Mat`; 1 displayed number(s) changed, largest 1.0e+2%
- **nma-inconsistency** `nma-inconsistency/plus-netsplit.js` line 46: `-` to `+` in ` { I2, lower: toI2(Math.max(1, Math.exp(logH - z * se))), upper: toI2(Math.max(1, Math.exp`; 1 displayed number(s) changed, largest 6.5e+15%
- **nma-inconsistency** `nma-inconsistency/plus-netsplit.js` line 40: `-` to `+` in `k > 2) se = Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) ** 2))); const toI2 =`; 1 displayed number(s) changed, largest 0.31%
- **nma** `shared/nma-multiarm-v1.js` line 766: `-` to `+` in `* p; }); var Qb = Q - Qw, dfb = df - dfw, pv = function (q, d) { return d > 0 ? `; 2 displayed number(s) changed, largest 1.0e+2%
- **pubbias-tests** `shared/selmodel.js` line 123: `Math.exp(` to `Math.expm1(` in `ion unpack(x) { var mu = x[0], tau2 = Math.exp(x[1]); var delta = [1]; for (`; 3 displayed number(s) changed, largest 9.3e+2%
- **pubbias-tests** `shared/selmodel.js` line 160: `*` to `/` in `th; i++) { var e2 = vi[i] + tau2; ll += -0.5 * Math.log(2 * Math.PI * e2) - (yi[i] - mu) *`; 2 displayed number(s) changed, largest 9.3e+2%
- **pubbias-tests** `shared/ma-core.js` line 614: `/` to `*` in ` x = df / (df + t * t), ib = 0.5 * _betai(df / 2, 0.5, x); return t >= 0 ? 1 - ib : i`; 2 displayed number(s) changed, largest 28%
- **pubbias-tests** `shared/selmodel.js` line 195: `Math.exp(` to `Math.expm1(` in `Math.abs(sum) * 1e-14) break; } return sum * Math.exp(-xx + a * Math.log(xx) - lng(a)); } `; 1 displayed number(s) changed, largest 5.6e+3%
- **pubbias-tests** `shared/ma-core.js` line 577: `*` to `/` in `r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5`; 3 displayed number(s) changed, largest 8.1e+3%
- **pubbias-tests** `shared/ma-core.js` line 610: `+` to `-` in `mmaMC(a + b) - _lnGammaMC(a) - _lnGammaMC(b) + a * Math.log(x) + b * Math.log(1 - x)); `; 2 displayed number(s) changed, largest 1.5e+62%
- **reverse-bayes** `reverse-bayes/presentation.js` line 11: `Math.exp(` to `Math.expm1(` in `al(iv) { var lo = Math.exp(iv[0]), hi = Math.exp(iv[1]); return lo > 0 && Number`; 1 displayed number(s) changed, largest 72%
- **spec-collapse** `shared/ma-core.js` line 563: `+` to `-` in `return { lo: fit.mu - t * sePred, hi: fit.mu + t * sePred, t: t, sePred: sePred }; } `; 36 displayed number(s) changed, largest 1.5e+3%
- **umbrella-overlap** `umbrella-overlap/matrix-view.js` line 8: `+` to `-` in `ope=\"row\" style=\"text-align:left\">" + (i + 1) + ". " + esc(r.labels[i]) + "</th>" `; 4 displayed number(s) changed, largest 2.0e+2%

A miss usually means the wrong number is one the check does not compare. These are the places to widen each page's check.

## Pages left out

- **evalue**: the untouched page gives no R verdict here: Verify in R cannot run in this browser: the R package EValue, which this check uses (as the P22 validation did), is not in this site's pinned WebR package repository, so nothing was run in the browser
- **forest-plot**: this page starts its own copy of R, not the shared runner, so the test cannot stand between them
- **gsdesign**: the untouched page gives no R verdict here: R finished (R version 4.5.1 (2025-06-13), webR 0.5.5): NOT CHECKED 0/24 (package gsDesign not available)
- **HTA**: the untouched page gives no R verdict here: WebR 0.5.5 · R version 4.5.1 (2025-06-13) — base-R checks: R version 4.5.1 (2025-06-13). heemod is not in this site's pinned WebR package repository, so its trace check did not run here; the downloada
- **IPD-Meta-Pro__ipd-meta-pro.html**: this page starts its own copy of R, not the shared runner, so the test cannot stand between them
- **km-reconstructor**: the untouched page gives no R verdict here: NOT CHECKED: package IPDfromKM is not installed here (in R: install.packages('IPDfromKM')); the Guyot method is checked only against it — R R version 4.5.1 (2025-06-13); webR 0.5.5
- **mapriors**: this page starts its own copy of R, not the shared runner, so the test cannot stand between them
- **nma-pro-v2__nma-pro-v8.0.html**: the untouched page gives no R verdict here: The in-browser R engine could not complete validation.Common causes: (1) page not served over HTTPS, (2) browser does not support SharedArrayBuffer, (3) NMA analysis not yet run, (4) network issue dow

## Limits

- Code changes are single edits of one operator, constant or function chosen at random with a fixed seed from code the example executes. Real mistakes can be larger or subtler.
- One data set per page.
- For the shared validation widget the value was moved on R's side of the comparison by the same amount, which the comparison cannot tell apart from moving the page's side.
- Small numbers per page: read the overall rate, not one page's.

Regenerate: serve the repository, then `PW_PACKAGE=<playwright-core folder> node run.cjs --base http://localhost:<port>` and `node report.cjs`.
