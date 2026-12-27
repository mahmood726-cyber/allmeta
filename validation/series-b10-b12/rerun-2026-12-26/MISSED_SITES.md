# Missed planted changes, one by one (26 Dec 2026)

Every site that no check catches after the new checks, with the change, the source and why it is left. `diff` is the largest relative difference in any output field over the battery of datasets (`validation/series-b10-b12/rerun-2026-12-26/battery-*.mjs`); `flag` marks sites whose only visible effect is the EM `converged` flag or iteration count. The "why" column is a reading of the code; the measured difference is the evidence.

## snapshot page: 10 missed

| line:col | change | source | diff | flag | why |
|---|---|---|---|---|---|
| 327:14 | > -> >= | `if (!(I > lastI * (1 + 1e-12))) { skipped.push({ date: s.date, reason: "information did not increase` | 0.0e+0 |  | tie on information (equal information is skipped by both forms) |
| 283:41 | <= -> < | `for (var si = 1, sc = 1 + step; sc <= maxScale + 1e-9; si++, sc = 1 + si * step) {` | 0.0e+0 |  | step grid of the tipping search (0.01 steps, 1e-9 rounding guard, loop test): the first bracket found for a single change of conclusion is the same |
| 290:44 | > -> >= | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 0.0e+0 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |
| 290:23 | const 0 -> 1 | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 0.0e+0 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |
| 283:21 | const 1 -> 2 | `for (var si = 1, sc = 1 + step; sc <= maxScale + 1e-9; si++, sc = 1 + si * step) {` | 0.0e+0 |  | step grid of the tipping search (0.01 steps, 1e-9 rounding guard, loop test): the first bracket found for a single change of conclusion is the same |
| 283:59 | const 9 -> 10 | `for (var si = 1, sc = 1 + step; sc <= maxScale + 1e-9; si++, sc = 1 + si * step) {` | 0.0e+0 |  | step grid of the tipping search (0.01 steps, 1e-9 rounding guard, loop test): the first bracket found for a single change of conclusion is the same |
| 243:23 | <= -> < | `for (var t = lo; t <= hi; t += intervalDays * 24 * 3600 * 1000) {` | 0.0e+0 |  | snapshot grid loop test: the last date is appended when the grid misses it, so < and <= give the same list |
| 290:50 | const 9 -> 10 | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 5.0e-10 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |
| 290:28 | < -> <= | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 0.0e+0 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |
| 290:31 | const 60 -> 61 | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 0.0e+0 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |

## cross-design page: 17 missed

| line:col | change | source | diff | flag | why |
|---|---|---|---|---|---|
| 123:45 | > -> >= | `for (i = 0; i < yi.length; i++) if (w[i] > 0) Q += w[i] * (yi[i] - mu) * (yi[i] - mu);` | 0.0e+0 |  | weighted tau2: zero-weight study adds 0 to Q (> against >=, < against <=) |
| 138:41 | const 0 -> 1 | `var tau2 = alpha === 1 \|\| alpha === 0 ? _tau2_DL(yi, vi) : _tau2_weighted(yi, vi, ai);` | 1.5e-14 |  | alpha 0 and alpha 1 take the DL formula; the weighted formula with all weights 1 is the same number |
| 270:83 | > -> >= | `if (deltaSE !== null && ds.some(function (d) { return Math.abs(d - deltaObs) > deltaSE; })) {` | 0.0e+0 |  | tie in the leave-one-out rule (probability zero) |
| 317:16 | > -> >= | `var wO = vO > 0 ? 1 / vO : Infinity, muO = pO.mu - prior.mean;` | 0.0e+0 |  | vO = 0 gives Infinity either way |
| 203:19 | > -> >= | `if (obs.length > 0) {` | 0.0e+0 |  | with no observational studies the block gives biasVar 0 and no pool either way |
| 319:52 | const 1 -> 2 | `if (!isFinite(wO)) { mu = muO; se = 0; share = 1; }` | 0.0e+0 |  | branch reached only for a zero-variance observational study with an SD-0 prior (variances must be > 0): unreachable for valid input |
| 56:30 | const 0 -> 1 | `if (!(denom > 0)) return 0;` | 0.0e+0 |  | denominator of DL tau2 is a sum of positive terms (k >= 2): unreachable for valid input |
| 123:18 | < -> <= | `for (i = 0; i < yi.length; i++) if (w[i] > 0) Q += w[i] * (yi[i] - mu) * (yi[i] - mu);` | 0.0e+0 |  | weighted tau2: zero-weight study adds 0 to Q (> against >=, < against <=) |
| 319:41 | const 0 -> 1 | `if (!isFinite(wO)) { mu = muO; se = 0; share = 1; }` | 0.0e+0 |  | branch reached only for a zero-variance observational study with an SD-0 prior (variances must be > 0): unreachable for valid input |
| 56:16 | > -> >= | `if (!(denom > 0)) return 0;` | 0.0e+0 |  | denominator of DL tau2 is a sum of positive terms (k >= 2): unreachable for valid input |
| 53:29 | + -> - | `var suffix = new Array(k + 1); suffix[k] = 0;` | 0.0e+0 |  | array bookkeeping of the suffix sums (size, unused entry) |
| 54:28 | >= -> > | `for (var s2 = k - 1; s2 >= 0; s2--) suffix[s2] = suffix[s2 + 1] + w[s2];` | 0.0e+0 |  | array bookkeeping of the suffix sums (suffix[0] is never read) |
| 125:14 | <= -> < | `if (denom <= 1e-12 * sw) return 0;` | 0.0e+0 |  | guard against one study carrying all weight (1e-12 of sw): only the last digit of a threshold; ties |
| 138:26 | const 1 -> 2 | `var tau2 = alpha === 1 \|\| alpha === 0 ? _tau2_DL(yi, vi) : _tau2_weighted(yi, vi, ai);` | 6.5e-15 |  | alpha 0 and alpha 1 take the DL formula; the weighted formula with all weights 1 is the same number |
| 125:21 | const 12 -> 13 | `if (denom <= 1e-12 * sw) return 0;` | 0.0e+0 |  | guard against one study carrying all weight (1e-12 of sw): only the last digit of a threshold; ties |
| 54:32 | const 0 -> 1 | `for (var s2 = k - 1; s2 >= 0; s2--) suffix[s2] = suffix[s2 + 1] + w[s2];` | 0.0e+0 |  | array bookkeeping of the suffix sums (suffix[0] is never read) |
| 53:32 | const 1 -> 2 | `var suffix = new Array(k + 1); suffix[k] = 0;` | 0.0e+0 |  | array bookkeeping of the suffix sums (size, unused entry) |

## joint model page: 240 missed

| line:col | change | source | diff | flag | why |
|---|---|---|---|---|---|
| 329:28 | const 0 -> 1 | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 483:36 | const 0 -> 1 | `if (bestI === 0 && !(sc(0) > 0)) return 0;` | 0.0e+0 |  | boundary test at 0 |
| 174:60 | const 1 -> 2 | `for (k = 0; k < bySt[s].length; k++) z[bySt[s][k]] = 1;` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 265:21 | const 0 -> 1 | `for (var s2 = 0; s2 < studies.length; s2++) sumD2 += delta[s2] * delta[s2] + Vpost[s2];` | 0.0e+0 | yes | EM tau2 update |
| 485:31 | const 200 -> 201 | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 0.0e+0 |  | bisection of the one-outcome score |
| 499:30 | const 0 -> 1 | `if (O > 1) for (var so = 0; so < O; so++) [[0, mid0], [mid0, 0], [3 * R2, 0]].forEach(function (pair` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 351:106 | <= -> < | `} else if (bLo === 0 && pLo && best && best.tau2 > 0 && _score(rows, rowBias, bySt, col, pLo.beta, 0` | 0.0e+0 |  | check of the boundary at tau2 = 0 |
| 277:20 | const 1 -> 2 | `var w3 = 1 / r3.vi;` | 0.0e+0 |  | EM time update |
| 177:13 | > -> >= | `if (rz > 1e-8) return false;` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 325:19 | const 0 -> 1 | `for (var gg = 0; gg < grid.length; gg++) {` | 0.0e+0 |  | grid loop |
| 329:85 | + -> - | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 148:32 | > -> >= | `if (!(Math.abs(A[piv][c]) > tiny)) return null;` | 0.0e+0 |  | tie against the singularity tolerance |
| 330:16 | - -> + | `var x1 = hi - gr * (hi - lo), x2 = lo + gr * (hi - lo);` | 0.0e+0 |  | golden-section interior points |
| 257:20 | const 1 -> 2 | `denom += 1 / r2.vi;` | 0.0e+0 | yes | EM study update |
| 499:72 | * -> / | `if (O > 1) for (var so = 0; so < O; so++) [[0, mid0], [mid0, 0], [3 * R2, 0]].forEach(function (pair` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 165:18 | < -> <= | `for (a = 0; a < nPar; a++) {                       // modified Gram-Schmidt on the 0/1 design column` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 271:24 | < -> <= | `for (var t = 0; t < times.length; t++) {` | 0.0e+0 |  | EM time update |
| 239:44 | - -> + | `swM += w; swyM += w * (rows[i].yi - rowBias[i]);` | 0.0e+0 |  | EM initialisation (bias is 0 unless the user sets it; the exact solve follows) |
| 329:54 | Math.min( -> Math.max( | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 294:23 | const 0 -> 1 | `mu[o] = swO > 0 ? swyO / swO : 0;` | 0.0e+0 |  | EM outcome update |
| 324:63 | const 10 -> 11 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 1.3e-12 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 242:18 | > -> >= | `mu[k] = swM > 0 ? swyM / swM : 0;` | 0.0e+0 |  | EM start value of the outcome mean |
| 300:34 | - -> + | `if (iter > 0 && Math.abs(ll - prevLL) < tol) {` | 0.0e+0 | yes | EM stopping rule |
| 485:83 | > -> >= | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 0.0e+0 |  | bisection of the one-outcome score |
| 234:22 | < -> <= | `for (var k = 0; k < outcomes.length; k++) {` | 0.0e+0 |  | EM initialisation loops |
| 332:19 | const 0 -> 1 | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 342:29 | const 200 -> 201 | `for (var bi = 0; bi < 200; bi++) {` | 0.0e+0 |  | bisection loop on the score (200 steps) |
| 491:49 | - -> + | `rows.forEach(function (r, i) { var yb = r.yi - rowBias[i]; yLo = Math.min(yLo, yb); yHi = Math.max(y` | 3.9e-11 |  | range of the data for the search bound of the exact solve (bound is only an upper limit) |
| 352:25 | >= -> > | `&& pLo.ll >= best.ll - 1e-12 * (1 + Math.abs(best.ll))) {` | 0.0e+0 |  | acceptance of the boundary value (1e-12 tolerance) |
| 281:43 | const 0 -> 1 | `gamma[t] = swG > 0 ? swyG / swG : 0;` | 0.0e+0 |  | EM time update |
| 503:33 | const 0 -> 1 | `var cur = prof(t), iter = 0, conv = false;` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 300:18 | const 0 -> 1 | `if (iter > 0 && Math.abs(ll - prevLL) < tol) {` | 0.0e+0 |  | EM stopping rule |
| 343:38 | const 2 -> 3 | `var bm = bLo + (bHi - bLo) / 2;` | 1.3e-12 |  | bisection midpoint |
| 271:20 | const 0 -> 1 | `for (var t = 0; t < times.length; t++) {` | 0.0e+0 | yes | EM time update |
| 300:44 | < -> <= | `if (iter > 0 && Math.abs(ll - prevLL) < tol) {` | 0.0e+0 |  | EM stopping rule |
| 329:77 | const 1 -> 2 | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 377:49 | > -> >= | `function seOf(c) { return covB && covB[c][c] > 0 ? Math.sqrt(covB[c][c]) : NaN; }` | 0.0e+0 |  | covariance diagonal > 0: never 0 for finite data |
| 294:20 | > -> >= | `mu[o] = swO > 0 ? swyO / swO : 0;` | 0.0e+0 |  | EM outcome update |
| 492:13 | const 100 -> 101 | `var U = 100 * ((yHi - yLo) * (yHi - yLo) + Math.max.apply(null, rows.map(function (r) { return r.vi;` | 9.1e-15 |  | upper limit of the one-outcome search (factor 100 against 101) |
| 477:137 | const 0.5 -> 0.55 | `function ll(t) { var a = 0; mine.forEach(function (q) { a += Math.log1p(t * q.S) + q.r * q.r / (q.S ` | 0.0e+0 |  | half factor of the one-variance likelihood: constant factor does not move the maximum |
| 250:24 | < -> <= | `for (var s = 0; s < studies.length; s++) {` | 0.0e+0 |  | EM loop over studies (study step before the exact solve) |
| 511:16 | <= -> < | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 0.0e+0 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 222:65 | const 0 -> 1 | `for (var tb = 0; tb < times.length; tb++) if (gCol[tb] >= 0) bv[gCol[tb]] = gamma[tb];` | 0.0e+0 |  | same, and loop bounds one past the array |
| 362:78 | const 0 -> 1 | `for (var tb2 = 0; tb2 < times.length; tb2++) gamma[tb2] = gCol[tb2] >= 0 ? best.beta[gCol[tb2]] : 0;` | 0.0e+0 |  | copy of the final time effects (reference column is -1, never 0) |
| 151:27 | const 2 -> 3 | `for (var k = 0; k < 2 * n; k++) A[c][k] /= d;` | 0.0e+0 |  | normalisation loop of the inverse: the unnormalised column is never read again; extra columns are not read |
| 344:29 | < -> <= | `if (!(bm > bLo && bm < bHi)) break;` | 0.0e+0 |  | bisection stopping test |
| 483:31 | const 0 -> 1 | `if (bestI === 0 && !(sc(0) > 0)) return 0;` | 0.0e+0 |  | boundary test at 0 |
| 172:18 | const 0 -> 1 | `for (var s = 0; s < bySt.length; s++) {` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 505:26 | < -> <= | `for (iter = 0; iter < 20000; iter++) {` | 0.0e+0 |  | alternating-search loop and its cap (20000) |
| 486:39 | * -> / | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 347:58 | > -> >= | `if (_score(rows, rowBias, bySt, col, pm.beta, bm) > 0) bLo = bm; else bHi = bm;` | 8.3e-14 |  | bisection sign test |
| 252:23 | const 0 -> 1 | `for (var i2 = 0; i2 < rows.length; i2++) {` | 0.0e+0 | yes | EM study update |
| 334:59 | - -> + | `else { lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = _profile(rows, rowBias, bySt, col, ` | 0.0e+0 |  | golden-section update |
| 481:73 | > -> >= | `for (gi = 1; gi < grid.length; gi++) { var l = ll(grid[gi]); if (l > bestL) { bestL = l; bestI = gi;` | 0.0e+0 |  | grid maximum search |
| 483:33 | > -> >= | `if (bestI === 0 && !(sc(0) > 0)) return 0;` | 0.0e+0 |  | boundary test at 0 |
| 324:20 | const 120 -> 121 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 147:24 | const 1 -> 2 | `for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;` | 0.0e+0 |  | pivot choice among equal candidates (rounding-level) |
| 497:18 | - -> + | `var R2 = (yHi - yLo) * (yHi - yLo), mid0 = 0.05 * R2 + 1e-12;` | 6.6e-10 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 285:24 | < -> <= | `for (var o = 0; o < outcomes.length; o++) {` | 0.0e+0 |  | EM outcome update |
| 362:74 | >= -> > | `for (var tb2 = 0; tb2 < times.length; tb2++) gamma[tb2] = gCol[tb2] >= 0 ? best.beta[gCol[tb2]] : 0;` | 0.0e+0 |  | copy of the final time effects (reference column is -1, never 0) |
| 339:40 | const 1 -> 2 | `var bLo = grid[Math.max(0, gBest - 1)], bHi = grid[Math.min(grid.length - 1, gBest + 1)];` | 1.3e-12 |  | bracket for the score root |
| 486:37 | const 14 -> 15 | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 329:39 | const 1 -> 2 | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 476:32 | const 0 -> 1 | `if (!mine.length) return 0;` | 0.0e+0 |  | outcome without blocks (cannot occur: every outcome has a row) |
| 361:26 | < -> <= | `for (var ob = 0; ob < outcomes.length; ob++) mu[ob] = best.beta[ob];` | 0.0e+0 |  | copy of the final estimate (loop bound one past the array) |
| 151:20 | const 0 -> 1 | `for (var k = 0; k < 2 * n; k++) A[c][k] /= d;` | 0.0e+0 |  | normalisation loop of the inverse: the unnormalised column is never read again; extra columns are not read |
| 334:53 | * -> / | `else { lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = _profile(rows, rowBias, bySt, col, ` | 0.0e+0 |  | golden-section update |
| 300:15 | > -> >= | `if (iter > 0 && Math.abs(ll - prevLL) < tol) {` | 0.0e+0 |  | EM stopping rule |
| 281:26 | const 0 -> 1 | `gamma[t] = swG > 0 ? swyG / swG : 0;` | 0.0e+0 |  | EM time update |
| 516:105 | const 1 -> 2 | `starts.forEach(function (s0) { var c = climb(s0); if (c && (!run \|\| c.cur.ll > run.cur.ll + 1e-9 * (` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 235:17 | const 0 -> 1 | `var swM = 0, swyM = 0;` | 0.0e+0 |  | EM initialisation sums |
| 168:16 | const 0 -> 1 | `for (q = 0; q < Q.length; q++) { var d = 0; for (i = 0; i < n; i++) d += Q[q][i] * v[i]; for (i = 0;` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 251:19 | const 0 -> 1 | `var num = 0, denom = 1 / tau2;` | 0.0e+0 | yes | EM study update |
| 350:36 | >= -> > | `if (pRoot && best && pRoot.ll >= best.ll - 1e-9 * (1 + Math.abs(best.ll))) best = pRoot;` | 0.0e+0 |  | acceptance of the score root when its likelihood is within 1e-9 of the best |
| 247:16 | const 0 -> 1 | `var iter = 0;` | 0.0e+0 |  | EM iteration counter |
| 388:68 | >= -> > | `gammaSummary[times[tt]] = { estimate: gamma[tt], se: gCol[tt] >= 0 ? seOf(gCol[tt]) : 0, is_referenc` | 0.0e+0 |  | reference column is -1, never 0 |
| 482:30 | const 0 -> 1 | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 0.0e+0 |  | bracket around the best cell |
| 350:53 | const 9 -> 10 | `if (pRoot && best && pRoot.ll >= best.ll - 1e-9 * (1 + Math.abs(best.ll))) best = pRoot;` | 0.0e+0 |  | acceptance of the score root when its likelihood is within 1e-9 of the best |
| 526:75 | >= -> > | `times.forEach(function (name, ti) { gamma[name] = { estimate: gCol[ti] >= 0 ? cur.beta[gCol[ti]] : 0` | 0.0e+0 |  | reference column is -1, never 0 |
| 229:46 | const 0 -> 1 | `var gamma = new Array(times.length).fill(0);` | 1.3e-12 | yes | start value for EM |
| 290:20 | const 1 -> 2 | `var w4 = 1 / r4.vi;` | 0.0e+0 |  | EM outcome update |
| 498:84 | const 3 -> 4 | `var starts = [new Array(O).fill(mid0), new Array(O).fill(0), new Array(O).fill(3 * R2)];` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 236:20 | const 0 -> 1 | `for (var i = 0; i < rows.length; i++) {` | 0.0e+0 | yes | EM initialisation loop |
| 485:23 | const 0 -> 1 | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 0.0e+0 |  | bisection of the one-outcome score |
| 497:63 | const 12 -> 13 | `var R2 = (yHi - yLo) * (yHi - yLo), mid0 = 0.05 * R2 + 1e-12;` | 4.5e-13 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 242:21 | const 0 -> 1 | `mu[k] = swM > 0 ? swyM / swM : 0;` | 0.0e+0 |  | EM start value of the outcome mean |
| 152:89 | const 0 -> 1 | `for (r = 0; r < n; r++) if (r !== c && A[r][c] !== 0) { var f = A[r][c]; for (k = 0; k < 2 * n; k++)` | 0.0e+0 |  | elimination loop of the inverse: skip of zero entries, one extra column that is never read |
| 177:19 | const 8 -> 9 | `if (rz > 1e-8) return false;` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 170:58 | < -> <= | `if (nn > 1e-10) { nn = Math.sqrt(nn); for (i = 0; i < n; i++) v[i] /= nn; Q.push(v); }` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 322:22 | const 10 -> 11 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 1.7e-14 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 324:31 | const 0 -> 1 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 287:23 | const 0 -> 1 | `for (var i4 = 0; i4 < rows.length; i4++) {` | 0.0e+0 | yes | EM outcome update |
| 526:123 | const 0 -> 1 | `times.forEach(function (name, ti) { gamma[name] = { estimate: gCol[ti] >= 0 ? cur.beta[gCol[ti]] : 0` | 0.0e+0 |  | reference column is -1, never 0 |
| 222:21 | const 0 -> 1 | `for (var tb = 0; tb < times.length; tb++) if (gCol[tb] >= 0) bv[gCol[tb]] = gamma[tb];` | 0.0e+0 | yes | same, and loop bounds one past the array |
| 104:24 | < -> <= | `for (a = 0; a < cj.length; a++) xc[cj[a]] += 1;` | 0.0e+0 |  | same |
| 485:71 | const 2 -> 3 | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 1.9e-15 |  | bisection of the one-outcome score |
| 100:36 | < -> <= | `yBar /= sInv; for (a = 0; a < nPar; a++) xbar[a] /= sInv;` | 0.0e+0 |  | same |
| 278:29 | - -> + | `var resid3 = r3.yi - mu[oIdx[r3.outcome]] - delta[sIdx[r3.study]] - rowBias[i3];` | 0.0e+0 | yes | EM time update |
| 222:61 | >= -> > | `for (var tb = 0; tb < times.length; tb++) if (gCol[tb] >= 0) bv[gCol[tb]] = gamma[tb];` | 0.0e+0 |  | same, and loop bounds one past the array |
| 478:134 | const 0.5 -> 0.55 | `function sc(t) { var a = 0; mine.forEach(function (q) { var d = 1 + t * q.S; a += q.S / d - (q.r / d` | 0.0e+0 |  | half factor of the score: constant factor does not move the root |
| 230:48 | const 0 -> 1 | `var delta = new Array(studies.length).fill(0);` | 0.0e+0 |  | start value for EM |
| 332:27 | const 200 -> 201 | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 234:18 | const 0 -> 1 | `for (var k = 0; k < outcomes.length; k++) {` | 0.0e+0 | yes | EM initialisation loops |
| 511:65 | const 9 -> 10 | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 5.2e-10 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 341:128 | const 0 -> 1 | `if (pLo && pHi && _score(rows, rowBias, bySt, col, pLo.beta, bLo) > 0 && _score(rows, rowBias, bySt,` | 0.0e+0 |  | sign test on the score at the bracket ends |
| 332:59 | const 12 -> 13 | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 327:22 | > -> >= | `if (fg && fg.ll > gLL) { gLL = fg.ll; gBest = gg; }` | 0.0e+0 |  | tie in the grid search |
| 351:110 | const 0 -> 1 | `} else if (bLo === 0 && pLo && best && best.tau2 > 0 && _score(rows, rowBias, bySt, col, pLo.beta, 0` | 0.0e+0 |  | check of the boundary at tau2 = 0 |
| 266:34 | / -> * | `tau2 = Math.max(1e-8, sumD2 / studies.length);` | 1.4e-13 | yes | EM tau2 update (floor 1e-8) |
| 447:82 | const 1 -> 2 | `for (var tq = 0; tq < times.length; tq++) gCol.push(times[tq] === refTime ? -1 : nPar++);` | 0.0e+0 |  | column numbering of time effects (same indices) |
| 176:28 | const 0 -> 1 | `var rz = 0; for (i = 0; i < n; i++) rz += z[i] * z[i];` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 497:25 | * -> / | `var R2 = (yHi - yLo) * (yHi - yLo), mid0 = 0.05 * R2 + 1e-12;` | 3.2e-10 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 294:40 | const 0 -> 1 | `mu[o] = swO > 0 ? swyO / swO : 0;` | 0.0e+0 |  | EM outcome update |
| 485:28 | < -> <= | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 0.0e+0 |  | bisection of the one-outcome score |
| 482:41 | const 1 -> 2 | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 0.0e+0 |  | bracket around the best cell |
| 498:62 | const 0 -> 1 | `var starts = [new Array(O).fill(mid0), new Array(O).fill(0), new Array(O).fill(3 * R2)];` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 228:46 | const 0 -> 1 | `var mu = new Array(outcomes.length).fill(0);` | 0.0e+0 |  | start value for EM |
| 344:17 | > -> >= | `if (!(bm > bLo && bm < bHi)) break;` | 0.0e+0 |  | bisection stopping test |
| 475:39 | < -> <= | `var mine = []; for (var b = 0; b < blocks.length; b++) if (blockOutcome[b] === o) mine.push(st[b]);` | 0.0e+0 |  | loop bound one past the array of blocks (undefined is not equal to the outcome) |
| 484:17 | > -> >= | `if (sc(lo) > 0 && sc(hi) < 0) {` | 0.0e+0 |  | sign test at bracket ends |
| 332:24 | < -> <= | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 333:16 | >= -> > | `if (f1.ll >= f2.ll) { hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = _profile(rows, rowBi` | 0.0e+0 |  | golden-section update |
| 341:125 | < -> <= | `if (pLo && pHi && _score(rows, rowBias, bySt, col, pLo.beta, bLo) > 0 && _score(rows, rowBias, bySt,` | 0.0e+0 |  | sign test on the score at the bracket ends |
| 505:19 | const 0 -> 1 | `for (iter = 0; iter < 20000; iter++) {` | 0.0e+0 |  | alternating-search loop and its cap (20000) |
| 350:58 | const 1 -> 2 | `if (pRoot && best && pRoot.ll >= best.ll - 1e-9 * (1 + Math.abs(best.ll))) best = pRoot;` | 0.0e+0 |  | acceptance of the score root when its likelihood is within 1e-9 of the best |
| 227:16 | const 0.05 -> 0.055 | `var tau2 = 0.05;` | 0.0e+0 |  | start value of tau2 for EM |
| 484:34 | const 0 -> 1 | `if (sc(lo) > 0 && sc(hi) < 0) {` | 0.0e+0 |  | sign test at bracket ends |
| 144:33 | const 12 -> 13 | `var n = M.length, tiny = 1e-12 * Math.max.apply(null, M.map(function (r, i) { return Math.abs(r[i]);` | 0.0e+0 |  | singularity tolerance of the matrix inverse (1e-12 against 1e-13 of the largest diagonal) |
| 264:19 | const 0 -> 1 | `var sumD2 = 0;` | 6.3e-16 | yes | EM tau2 update |
| 486:31 | - -> + | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 251:30 | const 1 -> 2 | `var num = 0, denom = 1 / tau2;` | 0.0e+0 | yes | EM study update |
| 168:105 | const 0 -> 1 | `for (q = 0; q < Q.length; q++) { var d = 0; for (i = 0; i < n; i++) d += Q[q][i] * v[i]; for (i = 0;` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 459:96 | const 0 -> 1 | `var tv = tauVec(t), m = _marginal(rows, rowBias, blocks, col, nPar, new Array(nPar).fill(0), tv, tru` | 0.0e+0 |  | start vector of the first GLS call |
| 511:25 | * -> / | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 3.4e-10 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 117:76 | const 0 -> 1 | `var m = _marginal(rows, rowBias, bySt, col, nPar, new Array(nPar).fill(0), tau2, true);` | 0.0e+0 |  | start vector of the first GLS call; the GLS solution does not depend on it |
| 170:19 | const 10 -> 11 | `if (nn > 1e-10) { nn = Math.sqrt(nn); for (i = 0; i < n; i++) v[i] /= nn; Q.push(v); }` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 486:22 | >= -> > | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 325:24 | < -> <= | `for (var gg = 0; gg < grid.length; gg++) {` | 0.0e+0 |  | grid loop |
| 248:17 | const 0 -> 1 | `for (iter = 0; iter < maxIter; iter++) {` | 0.0e+0 |  | EM iteration loop |
| 324:27 | <= -> < | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 251:31 | / -> * | `var num = 0, denom = 1 / tau2;` | 0.0e+0 | yes | EM study update |
| 215:12 | >= -> > | `if (g >= 0) c.push(g);` | 0.0e+0 |  | index >= 0 against > 0: column 0 is always an outcome, never a time effect |
| 215:16 | const 0 -> 1 | `if (g >= 0) c.push(g);` | 0.0e+0 |  | index >= 0 against > 0: column 0 is always an outcome, never a time effect |
| 235:27 | const 0 -> 1 | `var swM = 0, swyM = 0;` | 0.0e+0 |  | EM initialisation sums |
| 324:72 | const 10 -> 11 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 1.3e-12 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 516:81 | > -> >= | `starts.forEach(function (s0) { var c = climb(s0); if (c && (!run \|\| c.cur.ll > run.cur.ll + 1e-9 * (` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 329:36 | - -> + | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 94:22 | < -> <= | `for (a = 0; a < nPar; a++) xbar[a] = 0;` | 0.0e+0 |  | loop bound one past the array in the covariance accumulation; the extra element is never read |
| 255:28 | - -> + | `var resid = r2.yi - mu[oIdx[r2.outcome]] - gamma[tIdx[r2.time]] - rowBias[i2];` | 5.6e-15 | yes | EM study update |
| 499:35 | < -> <= | `if (O > 1) for (var so = 0; so < O; so++) [[0, mid0], [mid0, 0], [3 * R2, 0]].forEach(function (pair` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 351:53 | > -> >= | `} else if (bLo === 0 && pLo && best && best.tau2 > 0 && _score(rows, rowBias, bySt, col, pLo.beta, 0` | 0.0e+0 |  | check of the boundary at tau2 = 0 |
| 103:24 | < -> <= | `for (a = 0; a < nPar; a++) xc[a] = -xbar[a];` | 0.0e+0 |  | same |
| 185:30 | const 7 -> 8 | `var tol = opts.tol \|\| 1e-7;` | 0.0e+0 | yes | tolerance of the EM stopping rule (flag and iteration count only; the estimates come from the exact solve that follows) |
| 285:20 | const 0 -> 1 | `for (var o = 0; o < outcomes.length; o++) {` | 0.0e+0 | yes | EM outcome update |
| 448:95 | >= -> > | `var col = rows.map(function (r) { var c = [oIdx[r.outcome]], g = gCol[tIdx[r.time]]; if (g >= 0) c.p` | 0.0e+0 |  | column test, never 0 for a time effect |
| 250:20 | const 0 -> 1 | `for (var s = 0; s < studies.length; s++) {` | 0.0e+0 | yes | EM loop over studies (study step before the exact solve) |
| 322:87 | const 1 -> 2 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 0.0e+0 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 332:53 | > -> >= | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 231:48 | const 0 -> 1 | `var Vpost = new Array(studies.length).fill(0);` | 0.0e+0 |  | start value for EM |
| 266:14 | Math.max( -> Math.min( | `tau2 = Math.max(1e-8, sumD2 / studies.length);` | 1.3e-12 | yes | EM tau2 update (floor 1e-8) |
| 351:104 | const 0 -> 1 | `} else if (bLo === 0 && pLo && best && best.tau2 > 0 && _score(rows, rowBias, bySt, col, pLo.beta, 0` | 0.0e+0 |  | check of the boundary at tau2 = 0 |
| 480:22 | const 120 -> 121 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 484:31 | < -> <= | `if (sc(lo) > 0 && sc(hi) < 0) {` | 0.0e+0 |  | sign test at bracket ends |
| 486:44 | + -> - | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 508:144 | const 300 -> 301 | `var dpar = 0; for (var o2 = 0; o2 < O; o2++) dpar = Math.max(dpar, Math.abs(tn[o2] - t[o2]) / (Math.` | 0.0e+0 |  | convergence measure of the alternating search |
| 303:17 | const 1 -> 2 | `iter += 1;` | 0.0e+0 |  | EM iteration count |
| 212:75 | const 1 -> 2 | `for (var tq = 0; tq < times.length; tq++) gCol.push(tq === refIdx0 ? -1 : nPar++);` | 0.0e+0 |  | column numbering of time effects (same indices) |
| 260:20 | const 1 -> 2 | `Vpost[s] = 1 / denom;` | 0.0e+0 | yes | EM study update |
| 323:29 | const 0 -> 1 | `var grid = [0], gBest = 0, gLL = -Infinity;` | 0.0e+0 |  | start of the grid search for tau2 |
| 480:65 | const 10 -> 11 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 265:81 | + -> - | `for (var s2 = 0; s2 < studies.length; s2++) sumD2 += delta[s2] * delta[s2] + Vpost[s2];` | 0.0e+0 | yes | EM tau2 update |
| 339:56 | Math.min( -> Math.max( | `var bLo = grid[Math.max(0, gBest - 1)], bHi = grid[Math.min(grid.length - 1, gBest + 1)];` | 1.3e-12 |  | bracket for the score root |
| 481:22 | < -> <= | `for (gi = 1; gi < grid.length; gi++) { var l = ll(grid[gi]); if (l > bestL) { bestL = l; bestI = gi;` | 0.0e+0 |  | grid maximum search |
| 480:29 | <= -> < | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 333:63 | - -> + | `if (f1.ll >= f2.ll) { hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = _profile(rows, rowBi` | 0.0e+0 |  | golden-section update |
| 342:26 | < -> <= | `for (var bi = 0; bi < 200; bi++) {` | 0.0e+0 |  | bisection loop on the score (200 steps) |
| 322:82 | const 5 -> 6 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 0.0e+0 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 286:29 | const 0 -> 1 | `var swO = 0, swyO = 0;` | 0.0e+0 | yes | EM outcome update |
| 105:54 | const 0 -> 1 | `for (a = 0; a < nPar; a++) { if (xc[a] === 0) continue; B[a] += wj * xc[a] * yc; for (b = 0; b < nPa` | 0.0e+0 |  | skip of zero terms is an optimisation |
| 286:19 | const 0 -> 1 | `var swO = 0, swyO = 0;` | 0.0e+0 | yes | EM outcome update |
| 174:20 | < -> <= | `for (k = 0; k < bySt[s].length; k++) z[bySt[s][k]] = 1;` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 352:42 | const 12 -> 13 | `&& pLo.ll >= best.ll - 1e-12 * (1 + Math.abs(best.ll))) {` | 0.0e+0 |  | acceptance of the boundary value (1e-12 tolerance) |
| 281:23 | > -> >= | `gamma[t] = swG > 0 ? swyG / swG : 0;` | 0.0e+0 |  | EM time update |
| 147:60 | > -> >= | `for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;` | 0.0e+0 |  | pivot choice among equal candidates (rounding-level) |
| 274:23 | const 0 -> 1 | `for (var i3 = 0; i3 < rows.length; i3++) {` | 0.0e+0 | yes | EM time update |
| 448:99 | const 0 -> 1 | `var col = rows.map(function (r) { var c = [oIdx[r.outcome]], g = gCol[tIdx[r.time]]; if (g >= 0) c.p` | 0.0e+0 |  | column test, never 0 for a time effect |
| 516:101 | * -> / | `starts.forEach(function (s0) { var c = climb(s0); if (c && (!run \|\| c.cur.ll > run.cur.ll + 1e-9 * (` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 480:33 | const 0 -> 1 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 483:21 | const 0 -> 1 | `if (bestI === 0 && !(sc(0) > 0)) return 0;` | 0.0e+0 |  | boundary test at 0 |
| 98:24 | < -> <= | `for (a = 0; a < ci.length; a++) xbar[ci[a]] += wi;` | 0.0e+0 |  | same |
| 329:88 | const 1 -> 2 | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 499:10 | > -> >= | `if (O > 1) for (var so = 0; so < O; so++) [[0, mid0], [mid0, 0], [3 * R2, 0]].forEach(function (pair` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 291:25 | - -> + | `var rr = r4.yi - gamma[tIdx[r4.time]] - delta[sIdx[r4.study]] - rowBias[i4];` | 1.3e-12 | yes | EM outcome update |
| 352:48 | const 1 -> 2 | `&& pLo.ll >= best.ll - 1e-12 * (1 + Math.abs(best.ll))) {` | 0.0e+0 |  | acceptance of the boundary value (1e-12 tolerance) |
| 151:24 | < -> <= | `for (var k = 0; k < 2 * n; k++) A[c][k] /= d;` | 0.0e+0 |  | normalisation loop of the inverse: the unnormalised column is never read again; extra columns are not read |
| 238:19 | const 1 -> 2 | `var w = 1 / rows[i].vi;` | 0.0e+0 |  | EM initialisation weights |
| 322:54 | const 10 -> 11 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 1.3e-12 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 341:70 | > -> >= | `if (pLo && pHi && _score(rows, rowBias, bySt, col, pLo.beta, bLo) > 0 && _score(rows, rowBias, bySt,` | 0.0e+0 |  | sign test on the score at the bracket ends |
| 339:90 | const 1 -> 2 | `var bLo = grid[Math.max(0, gBest - 1)], bHi = grid[Math.min(grid.length - 1, gBest + 1)];` | 1.3e-12 |  | bracket for the score root |
| 170:13 | > -> >= | `if (nn > 1e-10) { nn = Math.sqrt(nn); for (i = 0; i < n; i++) v[i] /= nn; Q.push(v); }` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 477:32 | const 0 -> 1 | `function ll(t) { var a = 0; mine.forEach(function (q) { a += Math.log1p(t * q.S) + q.r * q.r / (q.S ` | 0.0e+0 |  | half factor of the one-variance likelihood: constant factor does not move the maximum |
| 329:19 | Math.max( -> Math.min( | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 332:48 | - -> + | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 332:61 | * -> / | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 482:56 | Math.min( -> Math.max( | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 1.5e-14 |  | bracket around the best cell |
| 242:38 | const 0 -> 1 | `mu[k] = swM > 0 ? swyM / swM : 0;` | 0.0e+0 |  | EM start value of the outcome mean |
| 520:49 | > -> >= | `function seOf(c) { return covB && covB[c][c] > 0 ? Math.sqrt(covB[c][c]) : NaN; }` | 0.0e+0 |  | covariance diagonal > 0: never 0 for finite data |
| 516:94 | + -> - | `starts.forEach(function (s0) { var c = climb(s0); if (c && (!run \|\| c.cur.ll > run.cur.ll + 1e-9 * (` | 3.1e-10 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 480:74 | const 10 -> 11 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 9.1e-15 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 481:17 | const 1 -> 2 | `for (gi = 1; gi < grid.length; gi++) { var l = ll(grid[gi]); if (l > bestL) { bestL = l; bestI = gi;` | 0.0e+0 |  | grid maximum search |
| 342:21 | const 0 -> 1 | `for (var bi = 0; bi < 200; bi++) {` | 0.0e+0 |  | bisection loop on the score (200 steps) |
| 222:26 | < -> <= | `for (var tb = 0; tb < times.length; tb++) if (gCol[tb] >= 0) bv[gCol[tb]] = gamma[tb];` | 0.0e+0 |  | same, and loop bounds one past the array |
| 352:44 | * -> / | `&& pLo.ll >= best.ll - 1e-12 * (1 + Math.abs(best.ll))) {` | 0.0e+0 |  | acceptance of the boundary value (1e-12 tolerance) |
| 266:26 | const 8 -> 9 | `tau2 = Math.max(1e-8, sumD2 / studies.length);` | 1.3e-12 | yes | EM tau2 update (floor 1e-8) |
| 505:29 | const 20000 -> 20001 | `for (iter = 0; iter < 20000; iter++) {` | 0.0e+0 |  | alternating-search loop and its cap (20000) |
| 336:105 | > -> >= | `[f1, f2, _profile(rows, rowBias, bySt, col, nPar, 0)].forEach(function (f) { if (f && (!best \|\| f.ll` | 0.0e+0 |  | tie when keeping the best candidate |
| 498:85 | * -> / | `var starts = [new Array(O).fill(mid0), new Array(O).fill(0), new Array(O).fill(3 * R2)];` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 321:49 | - -> + | `rows.forEach(function (r, i) { var yb = r.yi - rowBias[i]; yLo = Math.min(yLo, yb); yHi = Math.max(y` | 0.0e+0 |  | range of the data for the search bound of the exact solve (bound is only an upper limit) |
| 138:13 | const 0.5 -> 0.55 | `return -0.5 * sc;` | 0.0e+0 |  | only the sign of the score is used (scale and factor do not matter) |
| 511:23 | const 14 -> 15 | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 0.0e+0 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 339:79 | const 1 -> 2 | `var bLo = grid[Math.max(0, gBest - 1)], bHi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket for the score root |
| 362:28 | < -> <= | `for (var tb2 = 0; tb2 < times.length; tb2++) gamma[tb2] = gCol[tb2] >= 0 ? best.beta[gCol[tb2]] : 0;` | 0.0e+0 |  | copy of the final time effects (reference column is -1, never 0) |
| 273:29 | const 0 -> 1 | `var swG = 0, swyG = 0;` | 0.0e+0 | yes | EM time update |
| 486:43 | const 1 -> 2 | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 516:100 | const 9 -> 10 | `starts.forEach(function (s0) { var c = climb(s0); if (c && (!run \|\| c.cur.ll > run.cur.ll + 1e-9 * (` | 0.0e+0 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 511:29 | const 1 -> 2 | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 0.0e+0 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 273:19 | const 0 -> 1 | `var swG = 0, swyG = 0;` | 0.0e+0 | yes | EM time update |
| 497:48 | const 0.05 -> 0.055 | `var R2 = (yHi - yLo) * (yHi - yLo), mid0 = 0.05 * R2 + 1e-12;` | 2.8e-11 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 526:79 | const 0 -> 1 | `times.forEach(function (name, ti) { gamma[name] = { estimate: gCol[ti] >= 0 ? cur.beta[gCol[ti]] : 0` | 0.0e+0 |  | reference column is -1, never 0 |
| 482:79 | const 1 -> 2 | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 0.0e+0 |  | bracket around the best cell |
| 168:60 | const 0 -> 1 | `for (q = 0; q < Q.length; q++) { var d = 0; for (i = 0; i < n; i++) d += Q[q][i] * v[i]; for (i = 0;` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 388:72 | const 0 -> 1 | `gammaSummary[times[tt]] = { estimate: gamma[tt], se: gCol[tt] >= 0 ? seOf(gCol[tt]) : 0, is_referenc` | 0.0e+0 |  | reference column is -1, never 0 |
| 497:57 | + -> - | `var R2 = (yHi - yLo) * (yHi - yLo), mid0 = 0.05 * R2 + 1e-12;` | 1.0e-12 |  | starting points and acceptance rule of the multi-start search added in #2195: no output change on the battery nor on the four global-maximum checks; that another start list could miss a maximum on other data is not excluded |
| 482:90 | const 1 -> 2 | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 1.6e-15 |  | bracket around the best cell |
| 322:92 | const 2 -> 3 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 0.0e+0 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 152:96 | const 2 -> 3 | `for (r = 0; r < n; r++) if (r !== c && A[r][c] !== 0) { var f = A[r][c]; for (k = 0; k < 2 * n; k++)` | 0.0e+0 |  | elimination loop of the inverse: skip of zero entries, one extra column that is never read |
| 272:40 | const 0 -> 1 | `if (t === refIdx) { gamma[t] = 0; continue; }` | 0.0e+0 | yes | EM time update |
| 167:66 | const 1 -> 2 | `for (i = 0; i < n; i++) if (col[i].indexOf(a) >= 0) v[i] = 1;` | 0.0e+0 |  | Gram-Schmidt test of whether study effects are absorbed (warning only): loop bounds, rank tolerance 1e-10 and residual tolerance 1e-8 separate exact structure from rounding noise; same warning on the battery |
| 138:16 | * -> / | `return -0.5 * sc;` | 0.0e+0 |  | only the sign of the score is used (scale and factor do not matter) |
| 238:20 | / -> * | `var w = 1 / rows[i].vi;` | 0.0e+0 | yes | EM initialisation weights |
