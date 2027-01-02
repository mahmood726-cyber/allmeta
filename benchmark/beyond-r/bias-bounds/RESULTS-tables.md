10000 simulated reviews per scenario, limit on observational bias 0.2. Largest Monte Carlo standard error of a coverage: 0.50 points.

### A. Observational bias: none

| Method | Bias | RMSE | Coverage | Mean length |
|---|---|---|---|---|
| Trials only (REML, Wald) | 0.001 | 0.098 | 96.0% | 0.420 |
| Trials only (REML, Hartung-Knapp) | 0.001 | 0.098 | 99.6% | 0.601 |
| Trials only (same tau as the method) | 0.001 | 0.097 | 94.7% | 0.376 |
| Naive pool of all studies (REML) | -0.000 | 0.038 | 95.9% | 0.160 |
| Power prior, alpha 0.5 | 0.000 | 0.043 | 99.0% | 0.215 |
| Design-bias, normal prior | 0.000 | 0.058 | 98.9% | 0.314 |
| Bias limit, inverse-variance weights | 0.000 | 0.037 | 100.0% | 0.460 |
| Bias limit, chosen weights | 0.001 | 0.077 | 97.0% | 0.338 |

Model check rejects the limits at 5%: 0.0%.

### B. Observational bias: all +0.1

| Method | Bias | RMSE | Coverage | Mean length |
|---|---|---|---|---|
| Trials only (REML, Wald) | 0.002 | 0.098 | 96.2% | 0.421 |
| Trials only (REML, Hartung-Knapp) | 0.002 | 0.098 | 99.6% | 0.602 |
| Trials only (same tau as the method) | 0.002 | 0.097 | 94.9% | 0.376 |
| Naive pool of all studies (REML) | 0.080 | 0.090 | 47.8% | 0.165 |
| Power prior, alpha 0.5 | 0.065 | 0.080 | 77.3% | 0.224 |
| Design-bias, normal prior | 0.044 | 0.073 | 96.9% | 0.314 |
| Bias limit, inverse-variance weights | 0.085 | 0.093 | 100.0% | 0.460 |
| Bias limit, chosen weights | 0.021 | 0.080 | 96.6% | 0.338 |

Model check rejects the limits at 5%: 0.0%.

### C. Observational bias: all +0.2 (at the limit)

| Method | Bias | RMSE | Coverage | Mean length |
|---|---|---|---|---|
| Trials only (REML, Wald) | 0.001 | 0.098 | 96.0% | 0.423 |
| Trials only (REML, Hartung-Knapp) | 0.001 | 0.098 | 99.5% | 0.606 |
| Trials only (same tau as the method) | 0.001 | 0.097 | 94.8% | 0.376 |
| Naive pool of all studies (REML) | 0.154 | 0.161 | 16.6% | 0.184 |
| Power prior, alpha 0.5 | 0.120 | 0.133 | 48.5% | 0.254 |
| Design-bias, normal prior | 0.088 | 0.106 | 87.0% | 0.316 |
| Bias limit, inverse-variance weights | 0.170 | 0.174 | 95.1% | 0.460 |
| Bias limit, chosen weights | 0.041 | 0.088 | 95.0% | 0.338 |

Model check rejects the limits at 5%: 0.0%.

### D. Observational bias: +0.2 or -0.2 at random

| Method | Bias | RMSE | Coverage | Mean length |
|---|---|---|---|---|
| Trials only (REML, Wald) | 0.001 | 0.097 | 96.3% | 0.422 |
| Trials only (REML, Hartung-Knapp) | 0.001 | 0.097 | 99.7% | 0.604 |
| Trials only (same tau as the method) | 0.001 | 0.096 | 95.1% | 0.377 |
| Naive pool of all studies (REML) | -0.001 | 0.079 | 87.9% | 0.279 |
| Power prior, alpha 0.5 | -0.000 | 0.075 | 93.2% | 0.335 |
| Design-bias, normal prior | -0.000 | 0.074 | 97.0% | 0.335 |
| Bias limit, inverse-variance weights | -0.001 | 0.095 | 99.6% | 0.460 |
| Bias limit, chosen weights | 0.001 | 0.079 | 96.7% | 0.339 |

Model check rejects the limits at 5%: 2.5%.

### E. Observational bias: all +0.3 (limit broken)

| Method | Bias | RMSE | Coverage | Mean length |
|---|---|---|---|---|
| Trials only (REML, Wald) | -0.001 | 0.099 | 96.1% | 0.422 |
| Trials only (REML, Hartung-Knapp) | -0.001 | 0.099 | 99.6% | 0.605 |
| Trials only (same tau as the method) | -0.001 | 0.098 | 94.7% | 0.377 |
| Naive pool of all studies (REML) | 0.215 | 0.222 | 13.0% | 0.227 |
| Power prior, alpha 0.5 | 0.161 | 0.175 | 45.3% | 0.302 |
| Design-bias, normal prior | 0.130 | 0.143 | 66.9% | 0.315 |
| Bias limit, inverse-variance weights | 0.255 | 0.258 | 25.3% | 0.460 |
| Bias limit, chosen weights | 0.060 | 0.099 | 92.0% | 0.339 |

Model check rejects the limits at 5%: 0.1%.

### F. Observational bias: all +0.2, tau 0.1

| Method | Bias | RMSE | Coverage | Mean length |
|---|---|---|---|---|
| Trials only (REML, Wald) | -0.001 | 0.108 | 94.9% | 0.444 |
| Trials only (REML, Hartung-Knapp) | -0.001 | 0.108 | 99.2% | 0.637 |
| Trials only (same tau as the method) | -0.001 | 0.108 | 95.1% | 0.419 |
| Naive pool of all studies (REML) | 0.141 | 0.153 | 36.2% | 0.234 |
| Power prior, alpha 0.5 | 0.107 | 0.127 | 65.5% | 0.297 |
| Design-bias, normal prior | 0.084 | 0.109 | 86.9% | 0.335 |
| Bias limit, inverse-variance weights | 0.149 | 0.159 | 94.8% | 0.474 |
| Bias limit, chosen weights | 0.045 | 0.096 | 94.9% | 0.371 |

Model check rejects the limits at 5%: 0.2%.

### G. Observational bias: none, tau 0.1

| Method | Bias | RMSE | Coverage | Mean length |
|---|---|---|---|---|
| Trials only (REML, Wald) | 0.000 | 0.108 | 94.8% | 0.446 |
| Trials only (REML, Hartung-Knapp) | 0.000 | 0.108 | 99.3% | 0.639 |
| Trials only (same tau as the method) | 0.000 | 0.107 | 95.1% | 0.420 |
| Naive pool of all studies (REML) | 0.001 | 0.055 | 91.1% | 0.204 |
| Power prior, alpha 0.5 | 0.001 | 0.058 | 96.3% | 0.259 |
| Design-bias, normal prior | 0.001 | 0.067 | 97.9% | 0.335 |
| Bias limit, inverse-variance weights | 0.001 | 0.053 | 100.0% | 0.475 |
| Bias limit, chosen weights | 0.000 | 0.083 | 97.5% | 0.371 |

Model check rejects the limits at 5%: 0.0%.

### H. Observational bias: all +0.2, tau 0.2 (method given 0.1)

| Method | Bias | RMSE | Coverage | Mean length |
|---|---|---|---|---|
| Trials only (REML, Wald) | -0.001 | 0.135 | 91.5% | 0.517 |
| Trials only (REML, Hartung-Knapp) | -0.001 | 0.135 | 98.0% | 0.741 |
| Trials only (same tau as the method) | -0.001 | 0.135 | 87.6% | 0.420 |
| Naive pool of all studies (REML) | 0.124 | 0.149 | 64.6% | 0.325 |
| Power prior, alpha 0.5 | 0.090 | 0.128 | 82.6% | 0.392 |
| Design-bias, normal prior | 0.079 | 0.123 | 87.2% | 0.392 |
| Bias limit, inverse-variance weights | 0.148 | 0.170 | 85.4% | 0.475 |
| Bias limit, chosen weights | 0.045 | 0.116 | 88.6% | 0.371 |

Model check rejects the limits at 5%: 10.8%.

### Mean interval length relative to the trials alone

| Limit | Chosen weights | Inverse-variance weights | Share given to observational studies |
|---|---|---|---|
| 0.05 | 0.536 | 0.550 | 74.3% |
| 0.1 | 0.714 | 0.777 | 59.3% |
| 0.2 | 0.901 | 1.230 | 20.1% |
| 0.4 | 0.972 | 2.138 | 5.5% |
| 0.8 | 0.993 | 3.952 | 1.4% |
