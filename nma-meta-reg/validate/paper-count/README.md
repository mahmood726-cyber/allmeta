# nma-meta-reg: where "9,301 of 9,312" comes from

It is the PRE-REGISTERED gate result (R's default optimiser control) for the fixed page, A6 in the archive's PREREG.md. The README of the
archive headlines the post-hoc amended 9,312 of 9,312; a paper must show both and label the second post hoc.
Source: public archive https://github.com/mahmood726-cyber/nma-meta-reg-reproducible (PIN.txt). `Rscript --vanilla replay.R <clone>`
re-scores the archived app output (or `--fresh-app`: a fresh Node run of the archived page) against the archived R reference with the archive's own compare.R.
Not re-run here: the netmeta 3.7-0 / metafor 5.2-1 reference (this machine has netmeta 3.9.0, metafor 5.0.1; the archive's validate.R refuses other versions).
Planted defects: the script perturbs/removes/flips archived page output and requires the count to move.
