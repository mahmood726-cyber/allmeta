# PC2 native R run (R 4.6.0, Windows, run 2026-12-24)
Versions: see versions.txt. gmeta 2.3-1 is archived on CRAN; installed from the CRAN archive source tarball with Rtools45 (compiled fine). Other packages from CRAN Windows binaries (versions match the named ones). R_LIBS = private Rlib + relbench/esbench/robubench libs. Each script run in its own Rscript process; exit codes in exitcodes.txt (all 0, no process crash).

## Script changes (originals kept as *.orig.R)
- scrutiny_rows.R: scrutiny 1.0.0 requires numeric x/sd. Wrapped as grim(as.numeric(x), n, digits_x = 2, items_averaged = 1, data_type = "integer"); grimmer(as.numeric(x), as.numeric(s), n, digits_x = 2, digits_sd = 2, items_averaged = 1, data_type = "integer"); debit(as.numeric(x), as.numeric(s), n, digits_x = 2, digits_sd = 2, data_type = "integer"). data_type "discrete"/"count"/"binary" are invalid (only "integer" or "continuous"). SC1a-d now run: 71210 real means / 2424 real (mean,sd) / 45448 real binary pairs, 0 wrongly rejected; 34090 impossible means, 0 wrongly passed.
- robvis_rows.R and audit_examples.R: removed `quiet = TRUE`. In robvis 0.3.1 quiet = TRUE makes rob_summary/rob_traffic_light return NULL, so every ggplot_build() failed (script reason). Original audit_examples output kept as audit_examples.orig.R.out.
- gmeta_np.R: unchanged; n/m/len calls already ran at len = 10, 5, 20 (len=20 gives a "data length differs from size of matrix: 400 != 10 x 10" warning and a 10x10 distance matrix).

## Remaining ERROR lines (behaviours under test, not script faults, as far as I can tell)
- gmeta_rows/audit_examples G8a-d: exact1 single study "incorrect number of dimensions"; identical control rates "non-finite value supplied by optim".
- metalik_rows M1a: metafor Fisher scoring did not converge on the large-scale outcome (comparison fit, not metaLik).
- statcheck_rows S3/S3b/S3c/SX6 and audit S3: "missing value where TRUE/FALSE needed" (r = 1.00 crash).
- robvis_rows R4 duplicate study names: "level sets of factors are different" (not checked whether script or package).
