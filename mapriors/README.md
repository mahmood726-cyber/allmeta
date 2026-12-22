# mapriors — MAP priors and dynamic borrowing (single-file, offline)

Imported into allmeta for paper 36 from `mahmood726-cyber/MAPriors` (branch master, commit
85a66681145ee1cae32f4e4fe5d827632a29ce0b, file `map-priors.html`, sha256
c521084be384f256c20817b2b7026a3daa9df07d39c16357dc9ce6f037df867b). The first commit of this folder is that file
byte-for-byte; later commits on `f1000/p36-mapriors` are fixes found while validating against RBesT 1.12-0.

`validate/PREREG.md` is the pre-registration written before any comparison result.

CSV column precedence: exact `sd`, `std`, `stdev`, and `standard_deviation` names
retain that priority regardless of column order, before normalized SD names are tried.
The additional sample-size aliases `participants`, `subjects`, `randomised`, and
`randomized` are fallbacks after exact sample-size aliases and recognized partial matches (including
`ni`, `nobs`, `nt`, `n_analysed`, `NAnalyzed`, `NANALYZED`, `nanalyzed`, `n_total`, and numbered names such as `n1`, `n1i`, `ni1`, `nt1`, and `nobs1`); they do not bypass an
ambiguous sample-size refusal. With Continuous selected and mean and SD/SE columns
present, `n_x` and `n_responders` remain sample-size candidates. Multiple matching
sample-size words (including compact `nanalyzed`/`nanalysed` and `nt`) require an explicit sample-size header such as `n`.
An `sd` header alone does not guarantee an unchanged import: the mean and sample
size must also be identified unambiguously.
Numbered `yi` words such as `yi1` and `YI1` remain effect-estimate candidates before
partial `effect` matches such as `effect_direction`; exact mean aliases still take priority.
Compact event words such as `ri`, `r1i`, `r1`, and `x1` remain event-count candidates before
partial `cases` matches such as `cases_screened`; exact event aliases still take priority.
Header words split at camel-case and uppercase acronym boundaries (`NAnalyzed`,
`SDChange`), while SD aliases such as `SDs` remain intact. Dispersion precedence
is exact SD, exact SE, one SD word match, then one SE word match; multiple candidates
at a word-match step are refused.
