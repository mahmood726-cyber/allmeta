# mapriors — MAP priors and dynamic borrowing (single-file, offline)

Imported into allmeta for paper 36 from `mahmood726-cyber/MAPriors` (branch master, commit
85a66681145ee1cae32f4e4fe5d827632a29ce0b, file `map-priors.html`, sha256
c521084be384f256c20817b2b7026a3daa9df07d39c16357dc9ce6f037df867b). The first commit of this folder is that file
byte-for-byte; later commits on `f1000/p36-mapriors` are fixes found while validating against RBesT 1.12-0.

`validate/PREREG.md` is the pre-registration written before any comparison result.

The R-check (WebR) panel's prediction interval of the frequentist REML pool is
mu +/- qt(1 - (1 - level)/2, k - 1) * sqrt(tau2 + SE^2) (undefined for k < 2), compared with metafor
`predict(rma(..., method = "REML", test = "t"))`. Protocol: `PI_FIX_PROTOCOL.md`; reference fixture:
`tests/fixtures/pi_oracle.json`, regenerated with
`Rscript --vanilla mapriors/tests/pi_oracle.R mapriors/tests/fixtures/pi_oracle.json`; tests:
`node mapriors/tests/pi_t.test.js` and `node mapriors/tests/pi_planted.test.js`. The MAP prior interval itself
(quantiles of the normal-approximation prior N(mu, tau2 + SE^2)) is a different quantity and is unchanged.
