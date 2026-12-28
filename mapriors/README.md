# mapriors — MAP priors and dynamic borrowing (single-file, offline)

Imported into Ahmadmeta for paper 36 from `mahmood726-cyber/MAPriors` (branch master, commit
85a66681145ee1cae32f4e4fe5d827632a29ce0b, file `map-priors.html`, sha256
c521084be384f256c20817b2b7026a3daa9df07d39c16357dc9ce6f037df867b). The first commit of this folder is that file
byte-for-byte; later commits on `f1000/p36-mapriors` are fixes found while validating against RBesT 1.12-0.

`validate/PREREG.md` is the pre-registration written before any comparison result.

CSV dispersion column: the exact names `sd`, `std`, `stdev`, `stddev`, `standard_deviation` (spaces, dots and hyphens
read as underscores) are an SD and win over everything else. Otherwise a header that names a standard error (`se`,
`sei`, `sem`, `stderr`, `std_err`, `Std. Error` ...) is read as an SE, converted to sd = se x sqrt(n), and the import
says so. Otherwise one header with an sd/std/stdev word is an SD (whole words only: `USD` is not); several such headers
are refused and named. Other columns match an exact alias first, then a whole word (split at non-letter/digit
characters), and never take a header that names a standard error. Each matched column is reserved for one field:
`arm_mean` names a mean, `N_total` names N, and `n_events` cannot also supply N after it has supplied events.
