# B5 known-answer check: results (1000 replicates per scenario)

Protocol: PROTOCOL.md, fixed before this run. Truth = the simulated patients. Errors are reconstruction minus truth.

| scenario | method | failures | survival RMSE | MAE | MaxAE mean (95th; largest) | log HR bias | log HR mean abs (95th) | median abs err, mo (mismatch) | events signed / abs |
|---|---|---|---|---|---|---|---|---|---|
| S1 reference | plain IPDfromKM semantics | 0 | 0.009 | 0.005 | 0.037 (0.066; 0.092) | -0.001 | 0.008 (0.031) | 0.55 (33/1688) | -4.2 / 4.2 |
| S2 small trial | plain IPDfromKM semantics | 0 | 0.016 | 0.010 | 0.068 (0.133; 0.200) | 0.010 | 0.032 (0.080) | 0.99 (55/1622) | -0.8 / 0.8 |
| S3 few events | plain IPDfromKM semantics | 0 | 0.004 | 0.002 | 0.019 (0.039; 0.060) | 0.004 | 0.021 (0.115) | — (0/0) | -0.2 / 0.2 |
| S4 sparse at-risk | plain IPDfromKM semantics | 0 | 0.009 | 0.005 | 0.037 (0.065; 0.090) | -0.001 | 0.007 (0.029) | 0.54 (40/1715) | -3.0 / 3.0 |
| S5 start N only | plain IPDfromKM semantics | 0 | 0.009 | 0.005 | 0.038 (0.065; 0.095) | -0.001 | 0.006 (0.029) | 0.52 (4/1692) | -0.1 / 0.1 |
| S5t start N + total | plain IPDfromKM semantics | 0 | 0.009 | 0.006 | 0.037 (0.065; 0.090) | 0.001 | 0.028 (0.069) | 0.58 (61/1727) | -28.0 / 28.0 |
| S5t start N + total | page option: match reported total | 0 | 0.009 | 0.005 | 0.037 (0.065; 0.090) | -0.001 | 0.006 (0.028) | 0.51 (13/1713) | -0.1 / 0.1 |
| S6 noisy reading | plain IPDfromKM semantics | 0 | 0.012 | 0.009 | 0.037 (0.068; 0.091) | 0.001 | 0.019 (0.048) | 0.70 (65/1738) | -4.1 / 4.2 |
| S7 coarse reading | plain IPDfromKM semantics | 0 | 0.029 | 0.021 | 0.081 (0.144; 0.215) | -0.001 | 0.013 (0.053) | 1.44 (46/1727) | -11.5 / 11.5 |
| S8 heavy early dropout | plain IPDfromKM semantics | 0 | 0.010 | 0.006 | 0.041 (0.073; 0.103) | 0.001 | 0.010 (0.036) | 0.57 (32/1639) | -3.4 / 3.4 |
| S9 crossing hazards | plain IPDfromKM semantics | 0 | 0.010 | 0.006 | 0.046 (0.078; 0.115) | 0.012 | 0.013 (0.035) | 0.55 (10/1942) | -5.3 / 5.3 |
| S10 small sparse few events | plain IPDfromKM semantics | 4 | 0.005 | 0.002 | 0.027 (0.050; 0.100) | -0.002 | 0.012 (0.029) | — (0/0) | -0.0 / 0.0 |

Largest single curve error over all scenarios and replicates: 0.215.
