# B3 / B10 / B7 re-check fixes (lane fix-b3-b10)

R 4.6.0, metafor 5.2.1, meta 8.5.0, metasens 1.5.3, puniform 0.2.8, netmeta 3.6.1, gsDesign 4.0.0. Page engines run headlessly (node vm for the CINeMA engine; playwright + headless chromium for the TSA page). Nothing in the repo outside this folder is changed.

| file | what it does |
|---|---|
| b10_senn_treatments.R / _output.txt | treatments and rows of netmeta::Senn2013, with and without Willms1999 |
| cinema_engine.mjs / _output.txt | runs the CINeMA page's own engine (verbatim lines of cinema/index.html) on the B10 inputs |
| b3_adjusted.R / _output.txt | every adjusted estimate quoted in B3, with the unadjusted estimate of the same estimator (hackshaw_extdata.csv = the B3 Extended Data inputs; checked identical to metadat::dat.hackshaw1998) |
| b7_tsa_R.R / _output.txt | trial sequential analysis on metafor::dat.egger2001 (RIS, DARIS, pooled, Z, boundary, adjusted CI), plus gsDesign events; writes egger2001_logOR.csv |
| tsa_page_engine.py / _output.txt / tsa_page_values.json | the tsa page fed the same data, reading its own state (window.__almTsaRState) |
| compare_tsa.py / _output.txt | page versus R, quantity by quantity |

Run: `Rscript <script>.R`; `node cinema_engine.mjs`; `python tsa_page_engine.py <repo root>` (set CHROMIUM_EXE if playwright's own browser is not installed).
