#!/usr/bin/env bash
# Re-run the whole b5-residual check from the repository root of a clean checkout. Needs node and R (survival, survRM2,
# metafor, IPDfromKM, netmeta, mvmeta, jsonlite). Writes out/. Windows: Rscript = "C:/Program Files/R/R-4.6.0/bin/Rscript.exe".
set -euo pipefail
RS="${RSCRIPT:-Rscript}"
cd "$(dirname "$0")"; mkdir -p out
node step1_page_ipdmeta.cjs        # page engines: Guyot reconstruction, IPD-Meta-Pro survival functions
$RS step2_r_survival.R > out/step2_output.txt 2>&1   # R: survRM2 / survival / metafor / IPDfromKM on the same pseudo-IPD
node step3_rmst_ma_page.cjs        # rmst-ma page pools the rows
$RS step4_compare_ipdmeta_rmst.R > out/step4_output.txt 2>&1
node step5_registry_survival.cjs   # registry-survival page
$RS step6_compare_registry.R > out/step6_output.txt 2>&1
node step7_nma_survival_page.cjs   # nma-survival-nph page
$RS step8_compare_nma.R > out/step8_output.txt 2>&1
$RS step9a_export_real_data.R      # real datasets from mvmeta
node step9b_surrogate_page.cjs     # surrogate-validation page
$RS step10_compare_surrogate.R > out/step10_output.txt 2>&1
python step11_collect.py
python -m pytest tests -q
