### no_bias: 8 conditions, 1000 repetitions each

| method | datasets | allmeta answered | R answered | both answered | estimates differing by more than 0.0001 | by more than 0.01 | of those, allmeta nearer the truth | R nearer | only allmeta answered | only R answered |
|---|---|---|---|---|---|---|---|---|---|---|
| RMA | 8000 | 100.00% | 100.00% | 8000 | 1 | 0 | 0 | 1 | 0 | 0 |
| trimfill | 8000 | 100.00% | 99.99% | 7999 | 2 | 0 | 0 | 2 | 1 | 0 |
| SM-3PSM | 8000 | 100.00% | 96.95% | 7756 | 357 | 42 | 208 | 149 | 244 | 0 |
| WLS | 8000 | 100.00% | 100.00% | 8000 | 0 | 0 | 0 | 0 | 0 | 0 |

| method | program | median absolute bias | median RMSE | conditions with coverage 0.93 to 0.97 | lowest coverage | median coverage | median interval width | conditions answered in under 95% of datasets |
|---|---|---|---|---|---|---|---|---|
| RMA | allmeta | 0.001 | 0.057 | 8 of 8 | 0.933 | 0.956 | 0.259 | 0 |
| RMA | R | 0.001 | 0.057 | 8 of 8 | 0.933 | 0.956 | 0.259 | 0 |
| trimfill | allmeta | 0.015 | 0.061 | 2 of 8 | 0.832 | 0.913 | 0.247 | 0 |
| trimfill | R | 0.015 | 0.061 | 3 of 8 | 0.836 | 0.912 | 0.256 | 0 |
| SM-3PSM | allmeta | 0.004 | 0.079 | 7 of 8 | 0.893 | 0.957 | 0.303 | 0 |
| SM-3PSM | R | 0.004 | 0.082 | 7 of 8 | 0.894 | 0.957 | 0.301 | 2 |
| WLS | allmeta | 0.001 | 0.057 | 8 of 8 | 0.930 | 0.952 | 0.254 | 0 |
| WLS | R | 0.001 | 0.057 | 8 of 8 | 0.930 | 0.952 | 0.254 | 0 |

### Stanley2017: 324 conditions, 1000 repetitions each

| method | datasets | allmeta answered | R answered | both answered | estimates differing by more than 0.0001 | by more than 0.01 | of those, allmeta nearer the truth | R nearer | only allmeta answered | only R answered |
|---|---|---|---|---|---|---|---|---|---|---|
| RMA | 324000 | 100.00% | 100.00% | 324000 | 1533 | 1 | 1373 | 160 | 0 | 0 |
| trimfill | 324000 | 100.00% | 99.99% | 323973 | 397 | 9 | 178 | 219 | 27 | 0 |
| SM-3PSM | 324000 | 100.00% | 97.81% | 316903 | 11477 | 690 | 6268 | 5209 | 7097 | 0 |
| WLS | 324000 | 100.00% | 100.00% | 324000 | 0 | 0 | 0 | 0 | 0 | 0 |

| method | program | median absolute bias | median RMSE | conditions with coverage 0.93 to 0.97 | lowest coverage | median coverage | median interval width | conditions answered in under 95% of datasets |
|---|---|---|---|---|---|---|---|---|
| RMA | allmeta | 0.027 | 0.083 | 112 of 324 | 0.000 | 0.816 | 0.114 | 0 |
| RMA | R | 0.027 | 0.083 | 112 of 324 | 0.000 | 0.816 | 0.114 | 0 |
| trimfill | allmeta | 0.027 | 0.086 | 37 of 324 | 0.000 | 0.736 | 0.110 | 0 |
| trimfill | R | 0.027 | 0.086 | 35 of 324 | 0.000 | 0.744 | 0.112 | 0 |
| SM-3PSM | allmeta | 0.009 | 0.049 | 174 of 324 | 0.000 | 0.933 | 0.152 | 0 |
| SM-3PSM | R | 0.009 | 0.048 | 183 of 324 | 0.000 | 0.936 | 0.153 | 39 |
| WLS | allmeta | 0.013 | 0.083 | 54 of 324 | 0.000 | 0.813 | 0.103 | 0 |
| WLS | R | 0.013 | 0.083 | 54 of 324 | 0.000 | 0.813 | 0.103 | 0 |

