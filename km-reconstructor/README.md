# K-M IPD Reconstructor

Reconstructs individual participant data from published Kaplan-Meier curves using the Guyot algorithm for survival meta-analysis.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/km-reconstructor/

## Licence

This page is MIT, like the rest of allmeta, **except** its default Guyot reconstruction,
[`shared/km-guyot-v1.js`](../shared/km-guyot-v1.js). That file is a line-by-line JavaScript
translation of `preprocess()` and `getIPD()` from the R package
[IPDfromKM](https://CRAN.R-project.org/package=IPDfromKM) 0.1.10 (Na Liu, J. Jack Lee, Yanhong Zhou),
which is licensed GPL-2, so the translation is licensed under the GNU General Public License
version 2 ([`shared/LICENSE-GPL-2.0-km-guyot`](../shared/LICENSE-GPL-2.0-km-guyot)). It is served
unminified, so the file a browser runs is its complete source. See also [`NOTICE`](../NOTICE).
