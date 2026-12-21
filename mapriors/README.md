# mapriors — MAP priors and dynamic borrowing (single-file, offline)

Imported into allmeta for paper 36 from `mahmood726-cyber/MAPriors` (branch master, commit
85a66681145ee1cae32f4e4fe5d827632a29ce0b, file `map-priors.html`, sha256
c521084be384f256c20817b2b7026a3daa9df07d39c16357dc9ce6f037df867b). The first commit of this folder is that file
byte-for-byte; later commits on `f1000/p36-mapriors` are fixes found while validating against RBesT 1.12-0.

`validate/PREREG.md` is the pre-registration written before any comparison result.

CSV column precedence: exact `sd`, `std`, `stdev`, and `standard_deviation` names
retain that priority regardless of column order, before normalized SD names are tried.
The additional sample-size aliases `participants`, `subjects`, `randomised`, and
`randomized` are fallbacks after existing exact and partial matches (including
`n_analysed` and `n_total`); they do not bypass an ambiguous sample-size refusal.
