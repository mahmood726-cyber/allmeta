Run with native R (CRAN mixmeta 1.2.2 and metafor installed), from this folder:
  Rscript mixmeta_checks_A.R  > native_out_A.txt  2>&1   (stops at row 10 by design: row 27 crash)
  Rscript mixmeta_checks_A2.R > native_out_A2.txt 2>&1
  Rscript mixmeta_checks_B.R  > native_out_B.txt  2>&1
Then also write sessionInfo() and packageVersion("mixmeta") to native_session.txt.
