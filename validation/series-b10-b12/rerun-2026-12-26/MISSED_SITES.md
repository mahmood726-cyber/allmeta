# Missed planted changes, one by one (26 Dec 2026)

Every site that no check catches after the new checks, with the change, the source and why it is left. `diff` is the largest difference divided by (1 + |value|) in any output field over the battery of datasets (`validation/series-b10-b12/rerun-2026-12-26/battery-*.mjs`); `flag` marks sites whose only visible effect is the EM `converged` flag or iteration count. The "why" column is a reading of the code; the measured difference is the evidence.

## snapshot page: 13 missed

| line:col | change | source | diff | flag | why |
|---|---|---|---|---|---|
| 287:44 | > -> >= | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 0.0e+0 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |
| 280:41 | <= -> < | `for (var si = 1, sc = 1 + step; sc <= maxScale + 1e-9; si++, sc = 1 + si * step) {` | 0.0e+0 |  | step grid of the tipping search (0.01 steps, 1e-9 rounding guard, loop test): the first bracket found for a single change of conclusion is the same |
| 339:59 | >= -> > | `l.crossed = l.alpha_exhausted ? null : Math.abs(l.z) >= r.alpha_boundary;   // null: all alpha is sp` | 0.0e+0 |  | tie |z| = boundary (float equal to a computed boundary: probability zero) |
| 287:23 | const 0 -> 1 | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 0.0e+0 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |
| 275:95 | < -> <= | `function excl(sc) { var s = at(sc); return isFinite(s.ci_lo) ? (s.ci_lo > nullV \|\| s.ci_hi < nullV) ` | 0.0e+0 |  | CI limit exactly equal to the null in the tipping search (tie; the table row of the same comparison is checked) |
| 324:14 | > -> >= | `if (!(I > lastI * (1 + 1e-12))) { skipped.push({ date: s.date, reason: "information did not increase` | 0.0e+0 |  | tie on information (equal information is skipped by both forms) |
| 280:21 | const 1 -> 2 | `for (var si = 1, sc = 1 + step; sc <= maxScale + 1e-9; si++, sc = 1 + si * step) {` | 0.0e+0 |  | step grid of the tipping search (0.01 steps, 1e-9 rounding guard, loop test): the first bracket found for a single change of conclusion is the same |
| 340:49 | >= -> > | `l.fixed_sample_significant = Math.abs(l.z) >= SM._qnorm(1 - alpha / 2);` | 0.0e+0 |  | tie |z| = z(1 - alpha/2) (probability zero) |
| 240:23 | <= -> < | `for (var t = lo; t <= hi; t += intervalDays * 24 * 3600 * 1000) {` | 0.0e+0 |  | snapshot grid loop test: the last date is appended when the grid misses it, so < and <= give the same list |
| 287:50 | const 9 -> 10 | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 2.6e-10 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |
| 280:59 | const 9 -> 10 | `for (var si = 1, sc = 1 + step; sc <= maxScale + 1e-9; si++, sc = 1 + si * step) {` | 0.0e+0 |  | step grid of the tipping search (0.01 steps, 1e-9 rounding guard, loop test): the first bracket found for a single change of conclusion is the same |
| 287:28 | < -> <= | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 0.0e+0 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |
| 287:31 | const 60 -> 61 | `for (var it = 0; it < 60 && hi - lo > 1e-9; it++) {` | 0.0e+0 |  | bisection of the tipping factor: iteration cap (60), start index, tolerance (1e-9 or 1e-10) and loop test; the 0.01 bracket is halved below 1e-9 after 24 steps, so the cap is never reached and the result changes by less than 1e-9 (stated precision 1e-6) |

## cross-design page: 17 missed

| line:col | change | source | diff | flag | why |
|---|---|---|---|---|---|
| 123:45 | > -> >= | `for (i = 0; i < yi.length; i++) if (w[i] > 0) Q += w[i] * (yi[i] - mu) * (yi[i] - mu);` | 0.0e+0 |  | weighted tau2: zero-weight study adds 0 to Q (> against >=, < against <=) |
| 138:41 | const 0 -> 1 | `var tau2 = alpha === 1 \|\| alpha === 0 ? _tau2_DL(yi, vi) : _tau2_weighted(yi, vi, ai);` | 1.8e-16 |  | alpha 0 and alpha 1 take the DL formula; the weighted formula with all weights 1 is the same number |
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
| 138:26 | const 1 -> 2 | `var tau2 = alpha === 1 \|\| alpha === 0 ? _tau2_DL(yi, vi) : _tau2_weighted(yi, vi, ai);` | 1.2e-16 |  | alpha 0 and alpha 1 take the DL formula; the weighted formula with all weights 1 is the same number |
| 125:21 | const 12 -> 13 | `if (denom <= 1e-12 * sw) return 0;` | 0.0e+0 |  | guard against one study carrying all weight (1e-12 of sw): only the last digit of a threshold; ties |
| 54:32 | const 0 -> 1 | `for (var s2 = k - 1; s2 >= 0; s2--) suffix[s2] = suffix[s2 + 1] + w[s2];` | 0.0e+0 |  | array bookkeeping of the suffix sums (suffix[0] is never read) |
| 53:32 | const 1 -> 2 | `var suffix = new Array(k + 1); suffix[k] = 0;` | 0.0e+0 |  | array bookkeeping of the suffix sums (size, unused entry) |

## joint model page: 219 missed

| line:col | change | source | diff | flag | why |
|---|---|---|---|---|---|
| 361:72 | const 0 -> 1 | `gammaSummary[times[tt]] = { estimate: gamma[tt], se: gCol[tt] >= 0 ? seOf(gCol[tt]) : 0, is_referenc` | 0.0e+0 |  | reference column is -1, never 0 |
| 448:31 | const 200 -> 201 | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 0.0e+0 |  | bisection of the one-outcome score |
| 238:81 | + -> - | `for (var s2 = 0; s2 < studies.length; s2++) sumD2 += delta[s2] * delta[s2] + Vpost[s2];` | 0.0e+0 | yes | EM tau2 update |
| 211:19 | const 1 -> 2 | `var w = 1 / rows[i].vi;` | 0.0e+0 |  | EM initialisation weights |
| 188:16 | const 0 -> 1 | `if (g >= 0) c.push(g);` | 0.0e+0 |  | index >= 0 against > 0: column 0 is always an outcome, never a time effect |
| 209:20 | const 0 -> 1 | `for (var i = 0; i < rows.length; i++) {` | 0.0e+0 | yes | EM initialisation loop |
| 325:44 | * -> / | `&& pLo.ll >= best.ll - 1e-12 * (1 + Math.abs(best.ll))) {` | 0.0e+0 |  | acceptance of the boundary value (1e-12 tolerance) |
| 448:23 | const 0 -> 1 | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 0.0e+0 |  | bisection of the one-outcome score |
| 260:23 | const 0 -> 1 | `for (var i4 = 0; i4 < rows.length; i4++) {` | 0.0e+0 | yes | EM outcome update |
| 247:23 | const 0 -> 1 | `for (var i3 = 0; i3 < rows.length; i3++) {` | 0.0e+0 | yes | EM time update |
| 224:31 | / -> * | `var num = 0, denom = 1 / tau2;` | 0.0e+0 | yes | EM study update |
| 99:24 | < -> <= | `for (a = 0; a < nPar; a++) xc[a] = -xbar[a];` | 0.0e+0 |  | same |
| 305:27 | const 200 -> 201 | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 302:36 | - -> + | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 273:18 | const 0 -> 1 | `if (iter > 0 && Math.abs(ll - prevLL) < tol) {` | 0.0e+0 |  | EM stopping rule |
| 148:89 | const 0 -> 1 | `for (r = 0; r < n; r++) if (r !== c && A[r][c] !== 0) { var f = A[r][c]; for (k = 0; k < 2 * n; k++)` | 0.0e+0 |  | elimination loop of the inverse: skip of zero entries, one extra column that is never read |
| 335:74 | >= -> > | `for (var tb2 = 0; tb2 < times.length; tb2++) gamma[tb2] = gCol[tb2] >= 0 ? best.beta[gCol[tb2]] : 0;` | 0.0e+0 |  | copy of the final time effects (reference column is -1, never 0) |
| 188:12 | >= -> > | `if (g >= 0) c.push(g);` | 0.0e+0 |  | index >= 0 against > 0: column 0 is always an outcome, never a time effect |
| 465:21 | const 14 -> 15 | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 0.0e+0 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 456:63 | + -> - | `var t = new Array(O).fill(0.05 * (yHi - yLo) * (yHi - yLo) + 1e-12), cur = prof(t);` | 2.0e-16 |  | start values of the alternating search |
| 305:61 | * -> / | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 312:40 | const 1 -> 2 | `var bLo = grid[Math.max(0, gBest - 1)], bHi = grid[Math.min(grid.length - 1, gBest + 1)];` | 3.2e-16 |  | bracket for the score root |
| 456:35 | * -> / | `var t = new Array(O).fill(0.05 * (yHi - yLo) * (yHi - yLo) + 1e-12), cur = prof(t);` | 1.6e-10 |  | start values of the alternating search |
| 250:20 | const 1 -> 2 | `var w3 = 1 / r3.vi;` | 0.0e+0 |  | EM time update |
| 195:21 | const 0 -> 1 | `for (var tb = 0; tb < times.length; tb++) if (gCol[tb] >= 0) bv[gCol[tb]] = gamma[tb];` | 0.0e+0 | yes | same, and loop bounds one past the array |
| 323:53 | const 9 -> 10 | `if (pRoot && best && pRoot.ll >= best.ll - 1e-9 * (1 + Math.abs(best.ll))) best = pRoot;` | 0.0e+0 |  | acceptance of the score root when its likelihood is within 1e-9 of the best |
| 263:21 | / -> * | `var w4 = 1 / r4.vi;` | 0.0e+0 | yes | EM outcome update |
| 445:21 | Math.max( -> Math.min( | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 1.8e-16 |  | bracket around the best cell |
| 254:26 | const 0 -> 1 | `gamma[t] = swG > 0 ? swyG / swG : 0;` | 0.0e+0 |  | EM time update |
| 297:63 | const 10 -> 11 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 2.1e-16 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 267:40 | const 0 -> 1 | `mu[o] = swO > 0 ? swyO / swO : 0;` | 0.0e+0 |  | EM outcome update |
| 295:54 | const 10 -> 11 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 3.4e-20 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 458:16 | const 0 -> 1 | `var iter = 0, conv = false;` | 0.0e+0 |  | iteration counter |
| 140:33 | const 12 -> 13 | `var n = M.length, tiny = 1e-12 * Math.max.apply(null, M.map(function (r, i) { return Math.abs(r[i]);` | 0.0e+0 |  | singularity tolerance of the matrix inverse (1e-12 against 1e-13 of the largest diagonal) |
| 134:16 | * -> / | `return -0.5 * sc;` | 0.0e+0 |  | only the sign of the score is used (scale and factor do not matter) |
| 474:123 | const 0 -> 1 | `times.forEach(function (name, ti) { gamma[name] = { estimate: gCol[ti] >= 0 ? cur.beta[gCol[ti]] : 0` | 0.0e+0 |  | reference column is -1, never 0 |
| 221:17 | const 0 -> 1 | `for (iter = 0; iter < maxIter; iter++) {` | 0.0e+0 |  | EM iteration loop |
| 237:19 | const 0 -> 1 | `var sumD2 = 0;` | 1.5e-16 | yes | EM tau2 update |
| 233:20 | const 1 -> 2 | `Vpost[s] = 1 / denom;` | 0.0e+0 | yes | EM study update |
| 239:26 | const 8 -> 9 | `tau2 = Math.max(1e-8, sumD2 / studies.length);` | 3.4e-20 | yes | EM tau2 update (floor 1e-8) |
| 307:53 | * -> / | `else { lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = _profile(rows, rowBias, bySt, col, ` | 0.0e+0 |  | golden-section update |
| 208:27 | const 0 -> 1 | `var swM = 0, swyM = 0;` | 0.0e+0 |  | EM initialisation sums |
| 446:21 | const 0 -> 1 | `if (bestI === 0 && !(sc(0) > 0)) return 0;` | 0.0e+0 |  | boundary test at 0 |
| 215:21 | const 0 -> 1 | `mu[k] = swM > 0 ? swyM / swM : 0;` | 0.0e+0 |  | EM start value of the outcome mean |
| 195:26 | < -> <= | `for (var tb = 0; tb < times.length; tb++) if (gCol[tb] >= 0) bv[gCol[tb]] = gamma[tb];` | 0.0e+0 |  | same, and loop bounds one past the array |
| 251:29 | - -> + | `var resid3 = r3.yi - mu[oIdx[r3.outcome]] - delta[sIdx[r3.study]] - rowBias[i3];` | 0.0e+0 | yes | EM time update |
| 273:15 | > -> >= | `if (iter > 0 && Math.abs(ll - prevLL) < tol) {` | 0.0e+0 |  | EM stopping rule |
| 302:19 | Math.max( -> Math.min( | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 267:23 | const 0 -> 1 | `mu[o] = swO > 0 ? swyO / swO : 0;` | 0.0e+0 |  | EM outcome update |
| 449:43 | const 1 -> 2 | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 90:22 | < -> <= | `for (a = 0; a < nPar; a++) xbar[a] = 0;` | 0.0e+0 |  | loop bound one past the array in the covariance accumulation; the extra element is never read |
| 244:20 | const 0 -> 1 | `for (var t = 0; t < times.length; t++) {` | 0.0e+0 | yes | EM time update |
| 202:46 | const 0 -> 1 | `var gamma = new Array(times.length).fill(0);` | 3.4e-20 | yes | start value for EM |
| 465:63 | const 9 -> 10 | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 3.9e-11 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 185:75 | const 1 -> 2 | `for (var tq = 0; tq < times.length; tq++) gCol.push(tq === refIdx0 ? -1 : nPar++);` | 0.0e+0 |  | column numbering of time effects (same indices) |
| 449:44 | + -> - | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 443:65 | const 10 -> 11 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid of the one-outcome variance search; refined afterwards |
| 334:26 | < -> <= | `for (var ob = 0; ob < outcomes.length; ob++) mu[ob] = best.beta[ob];` | 0.0e+0 |  | copy of the final estimate (loop bound one past the array) |
| 325:25 | >= -> > | `&& pLo.ll >= best.ll - 1e-12 * (1 + Math.abs(best.ll))) {` | 0.0e+0 |  | acceptance of the boundary value (1e-12 tolerance) |
| 238:21 | const 0 -> 1 | `for (var s2 = 0; s2 < studies.length; s2++) sumD2 += delta[s2] * delta[s2] + Vpost[s2];` | 0.0e+0 | yes | EM tau2 update |
| 410:82 | const 1 -> 2 | `for (var tq = 0; tq < times.length; tq++) gCol.push(times[tq] === refTime ? -1 : nPar++);` | 0.0e+0 |  | column numbering of time effects (same indices) |
| 440:32 | const 0 -> 1 | `function ll(t) { var a = 0; mine.forEach(function (q) { a += Math.log1p(t * q.S) + q.r * q.r / (q.S ` | 0.0e+0 |  | half factor of the one-variance likelihood: constant factor does not move the maximum |
| 307:59 | - -> + | `else { lo = x1; x1 = x2; f1 = f2; x2 = lo + gr * (hi - lo); f2 = _profile(rows, rowBias, bySt, col, ` | 0.0e+0 |  | golden-section update |
| 314:128 | const 0 -> 1 | `if (pLo && pHi && _score(rows, rowBias, bySt, col, pLo.beta, bLo) > 0 && _score(rows, rowBias, bySt,` | 0.0e+0 |  | sign test on the score at the bracket ends |
| 143:24 | const 1 -> 2 | `for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;` | 0.0e+0 |  | pivot choice among equal candidates (rounding-level) |
| 465:23 | * -> / | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 1.9e-12 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 230:20 | const 1 -> 2 | `denom += 1 / r2.vi;` | 0.0e+0 | yes | EM study update |
| 295:87 | const 1 -> 2 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 0.0e+0 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 446:31 | const 0 -> 1 | `if (bestI === 0 && !(sc(0) > 0)) return 0;` | 0.0e+0 |  | boundary test at 0 |
| 212:44 | - -> + | `swM += w; swyM += w * (rows[i].yi - rowBias[i]);` | 0.0e+0 |  | EM initialisation (bias is 0 unless the user sets it; the exact solve follows) |
| 148:96 | const 2 -> 3 | `for (r = 0; r < n; r++) if (r !== c && A[r][c] !== 0) { var f = A[r][c]; for (k = 0; k < 2 * n; k++)` | 0.0e+0 |  | elimination loop of the inverse: skip of zero entries, one extra column that is never read |
| 297:27 | <= -> < | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 411:99 | const 0 -> 1 | `var col = rows.map(function (r) { var c = [oIdx[r.outcome]], g = gCol[tIdx[r.time]]; if (g >= 0) c.p` | 0.0e+0 |  | column test, never 0 for a time effect |
| 439:32 | const 0 -> 1 | `if (!mine.length) return 0;` | 0.0e+0 |  | outcome without blocks (cannot occur: every outcome has a row) |
| 465:27 | const 1 -> 2 | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 0.0e+0 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 449:31 | - -> + | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 303:16 | - -> + | `var x1 = hi - gr * (hi - lo), x2 = lo + gr * (hi - lo);` | 0.0e+0 |  | golden-section interior points |
| 444:73 | > -> >= | `for (gi = 1; gi < grid.length; gi++) { var l = ll(grid[gi]); if (l > bestL) { bestL = l; bestI = gi;` | 0.0e+0 |  | grid maximum search |
| 438:39 | < -> <= | `var mine = []; for (var b = 0; b < blocks.length; b++) if (blockOutcome[b] === o) mine.push(st[b]);` | 0.0e+0 |  | loop bound one past the array of blocks (undefined is not equal to the outcome) |
| 462:142 | const 300 -> 301 | `var dpar = 0; for (var o2 = 0; o2 < O; o2++) dpar = Math.max(dpar, Math.abs(tn[o2] - t[o2]) / (Math.` | 0.0e+0 |  | convergence measure of the alternating search |
| 312:90 | const 1 -> 2 | `var bLo = grid[Math.max(0, gBest - 1)], bHi = grid[Math.min(grid.length - 1, gBest + 1)];` | 2.1e-16 |  | bracket for the score root |
| 96:36 | < -> <= | `yBar /= sInv; for (a = 0; a < nPar; a++) xbar[a] /= sInv;` | 0.0e+0 |  | same |
| 305:48 | - -> + | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 200:16 | const 0.05 -> 0.055 | `var tau2 = 0.05;` | 0.0e+0 |  | start value of tau2 for EM |
| 468:49 | > -> >= | `function seOf(c) { return covB && covB[c][c] > 0 ? Math.sqrt(covB[c][c]) : NaN; }` | 0.0e+0 |  | covariance diagonal > 0 |
| 300:22 | > -> >= | `if (fg && fg.ll > gLL) { gLL = fg.ll; gBest = gg; }` | 0.0e+0 |  | tie in the grid search |
| 444:17 | const 1 -> 2 | `for (gi = 1; gi < grid.length; gi++) { var l = ll(grid[gi]); if (l > bestL) { bestL = l; bestI = gi;` | 0.0e+0 |  | grid maximum search |
| 220:16 | const 0 -> 1 | `var iter = 0;` | 0.0e+0 |  | EM iteration counter |
| 246:29 | const 0 -> 1 | `var swG = 0, swyG = 0;` | 0.0e+0 | yes | EM time update |
| 225:23 | const 0 -> 1 | `for (var i2 = 0; i2 < rows.length; i2++) {` | 0.0e+0 | yes | EM study update |
| 411:95 | >= -> > | `var col = rows.map(function (r) { var c = [oIdx[r.outcome]], g = gCol[tIdx[r.time]]; if (g >= 0) c.p` | 0.0e+0 |  | column test, never 0 for a time effect |
| 294:49 | - -> + | `rows.forEach(function (r, i) { var yb = r.yi - rowBias[i]; yLo = Math.min(yLo, yb); yHi = Math.max(y` | 0.0e+0 |  | range of the data for the search bound of the exact solve (bound is only an upper limit) |
| 459:24 | < -> <= | `for (iter = 0; iter < 20000; iter++) {` | 0.0e+0 |  | alternating-search loop and its cap (20000) |
| 443:29 | <= -> < | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid of the one-outcome variance search; refined afterwards |
| 201:46 | const 0 -> 1 | `var mu = new Array(outcomes.length).fill(0);` | 0.0e+0 |  | start value for EM |
| 250:21 | / -> * | `var w3 = 1 / r3.vi;` | 0.0e+0 | yes | EM time update |
| 211:20 | / -> * | `var w = 1 / rows[i].vi;` | 0.0e+0 | yes | EM initialisation weights |
| 263:20 | const 1 -> 2 | `var w4 = 1 / r4.vi;` | 0.0e+0 |  | EM outcome update |
| 215:38 | const 0 -> 1 | `mu[k] = swM > 0 ? swyM / swM : 0;` | 0.0e+0 |  | EM start value of the outcome mean |
| 239:34 | / -> * | `tau2 = Math.max(1e-8, sumD2 / studies.length);` | 2.7e-16 | yes | EM tau2 update (floor 1e-8) |
| 302:39 | const 1 -> 2 | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 297:20 | const 120 -> 121 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 323:36 | >= -> > | `if (pRoot && best && pRoot.ll >= best.ll - 1e-9 * (1 + Math.abs(best.ll))) best = pRoot;` | 0.0e+0 |  | acceptance of the score root when its likelihood is within 1e-9 of the best |
| 335:28 | < -> <= | `for (var tb2 = 0; tb2 < times.length; tb2++) gamma[tb2] = gCol[tb2] >= 0 ? best.beta[gCol[tb2]] : 0;` | 0.0e+0 |  | copy of the final time effects (reference column is -1, never 0) |
| 215:18 | > -> >= | `mu[k] = swM > 0 ? swyM / swM : 0;` | 0.0e+0 |  | EM start value of the outcome mean |
| 422:96 | const 0 -> 1 | `var tv = tauVec(t), m = _marginal(rows, rowBias, blocks, col, nPar, new Array(nPar).fill(0), tv, tru` | 0.0e+0 |  | start vector of the first GLS call |
| 224:19 | const 0 -> 1 | `var num = 0, denom = 1 / tau2;` | 0.0e+0 | yes | EM study update |
| 474:75 | >= -> > | `times.forEach(function (name, ti) { gamma[name] = { estimate: gCol[ti] >= 0 ? cur.beta[gCol[ti]] : 0` | 0.0e+0 |  | reference column is -1, never 0 |
| 335:78 | const 0 -> 1 | `for (var tb2 = 0; tb2 < times.length; tb2++) gamma[tb2] = gCol[tb2] >= 0 ? best.beta[gCol[tb2]] : 0;` | 0.0e+0 |  | copy of the final time effects (reference column is -1, never 0) |
| 195:65 | const 0 -> 1 | `for (var tb = 0; tb < times.length; tb++) if (gCol[tb] >= 0) bv[gCol[tb]] = gamma[tb];` | 0.0e+0 |  | same, and loop bounds one past the array |
| 147:20 | const 0 -> 1 | `for (var k = 0; k < 2 * n; k++) A[c][k] /= d;` | 0.0e+0 |  | normalisation loop of the inverse: the unnormalised column is never read again; extra columns are not read |
| 295:22 | const 10 -> 11 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 2.7e-16 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 223:20 | const 0 -> 1 | `for (var s = 0; s < studies.length; s++) {` | 0.0e+0 | yes | EM loop over studies (study step before the exact solve) |
| 324:106 | <= -> < | `} else if (bLo === 0 && pLo && best && best.tau2 > 0 && _score(rows, rowBias, bySt, col, pLo.beta, 0` | 0.0e+0 |  | check of the boundary at tau2 = 0 |
| 297:72 | const 10 -> 11 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 2.0e-16 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 459:17 | const 0 -> 1 | `for (iter = 0; iter < 20000; iter++) {` | 0.0e+0 |  | alternating-search loop and its cap (20000) |
| 298:24 | < -> <= | `for (var gg = 0; gg < grid.length; gg++) {` | 0.0e+0 |  | grid loop |
| 444:22 | < -> <= | `for (gi = 1; gi < grid.length; gi++) { var l = ll(grid[gi]); if (l > bestL) { bestL = l; bestI = gi;` | 0.0e+0 |  | grid maximum search |
| 267:20 | > -> >= | `mu[o] = swO > 0 ? swyO / swO : 0;` | 0.0e+0 |  | EM outcome update |
| 306:63 | - -> + | `if (f1.ll >= f2.ll) { hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = _profile(rows, rowBi` | 0.0e+0 |  | golden-section update |
| 223:24 | < -> <= | `for (var s = 0; s < studies.length; s++) {` | 0.0e+0 |  | EM loop over studies (study step before the exact solve) |
| 448:71 | const 2 -> 3 | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 1.4e-20 |  | bisection of the one-outcome score |
| 324:104 | const 0 -> 1 | `} else if (bLo === 0 && pLo && best && best.tau2 > 0 && _score(rows, rowBias, bySt, col, pLo.beta, 0` | 0.0e+0 |  | check of the boundary at tau2 = 0 |
| 449:39 | * -> / | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 305:59 | const 12 -> 13 | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 445:90 | const 1 -> 2 | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 1.4e-20 |  | bracket around the best cell |
| 445:41 | const 1 -> 2 | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 0.0e+0 |  | bracket around the best cell |
| 446:36 | const 0 -> 1 | `if (bestI === 0 && !(sc(0) > 0)) return 0;` | 0.0e+0 |  | boundary test at 0 |
| 317:29 | < -> <= | `if (!(bm > bLo && bm < bHi)) break;` | 0.0e+0 |  | bisection stopping test |
| 302:85 | + -> - | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 447:17 | > -> >= | `if (sc(lo) > 0 && sc(hi) < 0) {` | 0.0e+0 |  | sign test at bracket ends |
| 445:79 | const 1 -> 2 | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 0.0e+0 |  | bracket around the best cell |
| 449:22 | >= -> > | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 305:24 | < -> <= | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 258:24 | < -> <= | `for (var o = 0; o < outcomes.length; o++) {` | 0.0e+0 |  | EM outcome update |
| 325:42 | const 12 -> 13 | `&& pLo.ll >= best.ll - 1e-12 * (1 + Math.abs(best.ll))) {` | 0.0e+0 |  | acceptance of the boundary value (1e-12 tolerance) |
| 228:28 | - -> + | `var resid = r2.yi - mu[oIdx[r2.outcome]] - gamma[tIdx[r2.time]] - rowBias[i2];` | 1.3e-16 | yes | EM study update |
| 143:60 | > -> >= | `for (var r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;` | 0.0e+0 |  | pivot choice among equal candidates (rounding-level) |
| 302:77 | const 1 -> 2 | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 245:40 | const 0 -> 1 | `if (t === refIdx) { gamma[t] = 0; continue; }` | 0.0e+0 | yes | EM time update |
| 316:38 | const 2 -> 3 | `var bm = bLo + (bHi - bLo) / 2;` | 4.8e-16 |  | bisection midpoint |
| 302:28 | const 0 -> 1 | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 440:137 | const 0.5 -> 0.55 | `function ll(t) { var a = 0; mine.forEach(function (q) { a += Math.log1p(t * q.S) + q.r * q.r / (q.S ` | 0.0e+0 |  | half factor of the one-variance likelihood: constant factor does not move the maximum |
| 350:49 | > -> >= | `function seOf(c) { return covB && covB[c][c] > 0 ? Math.sqrt(covB[c][c]) : NaN; }` | 0.0e+0 |  | covariance diagonal > 0: never 0 for finite data |
| 315:26 | < -> <= | `for (var bi = 0; bi < 200; bi++) {` | 0.0e+0 |  | bisection loop on the score (200 steps) |
| 443:22 | const 120 -> 121 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid of the one-outcome variance search; refined afterwards |
| 207:22 | < -> <= | `for (var k = 0; k < outcomes.length; k++) {` | 0.0e+0 |  | EM initialisation loops |
| 445:30 | const 0 -> 1 | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 0.0e+0 |  | bracket around the best cell |
| 207:18 | const 0 -> 1 | `for (var k = 0; k < outcomes.length; k++) {` | 0.0e+0 | yes | EM initialisation loops |
| 239:14 | Math.max( -> Math.min( | `tau2 = Math.max(1e-8, sumD2 / studies.length);` | 3.4e-20 | yes | EM tau2 update (floor 1e-8) |
| 244:24 | < -> <= | `for (var t = 0; t < times.length; t++) {` | 0.0e+0 |  | EM time update |
| 306:16 | >= -> > | `if (f1.ll >= f2.ll) { hi = x2; x2 = x1; f2 = f1; x1 = hi - gr * (hi - lo); f1 = _profile(rows, rowBi` | 0.0e+0 |  | golden-section update |
| 443:74 | const 10 -> 11 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 2.0e-16 |  | log grid of the one-outcome variance search; refined afterwards |
| 147:24 | < -> <= | `for (var k = 0; k < 2 * n; k++) A[c][k] /= d;` | 0.0e+0 |  | normalisation loop of the inverse: the unnormalised column is never read again; extra columns are not read |
| 447:34 | const 0 -> 1 | `if (sc(lo) > 0 && sc(hi) < 0) {` | 0.0e+0 |  | sign test at bracket ends |
| 443:33 | const 0 -> 1 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid of the one-outcome variance search; refined afterwards |
| 208:17 | const 0 -> 1 | `var swM = 0, swyM = 0;` | 0.0e+0 |  | EM initialisation sums |
| 204:48 | const 0 -> 1 | `var Vpost = new Array(studies.length).fill(0);` | 0.0e+0 |  | start value for EM |
| 459:27 | const 20000 -> 20001 | `for (iter = 0; iter < 20000; iter++) {` | 0.0e+0 |  | alternating-search loop and its cap (20000) |
| 224:30 | const 1 -> 2 | `var num = 0, denom = 1 / tau2;` | 0.0e+0 | yes | EM study update |
| 246:19 | const 0 -> 1 | `var swG = 0, swyG = 0;` | 0.0e+0 | yes | EM time update |
| 446:33 | > -> >= | `if (bestI === 0 && !(sc(0) > 0)) return 0;` | 0.0e+0 |  | boundary test at 0 |
| 447:31 | < -> <= | `if (sc(lo) > 0 && sc(hi) < 0) {` | 0.0e+0 |  | sign test at bracket ends |
| 144:32 | > -> >= | `if (!(Math.abs(A[piv][c]) > tiny)) return null;` | 0.0e+0 |  | tie against the singularity tolerance |
| 465:14 | <= -> < | `if (dll <= 1e-14 * (1 + Math.abs(prevll)) && dpar <= 1e-9) { conv = true; iter++; break; }` | 0.0e+0 |  | convergence rule of the alternating search (1e-14 on the log-likelihood, 1e-9 on the variances) |
| 309:105 | > -> >= | `[f1, f2, _profile(rows, rowBias, bySt, col, nPar, 0)].forEach(function (f) { if (f && (!best \|\| f.ll` | 0.0e+0 |  | tie when keeping the best candidate |
| 448:83 | > -> >= | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 0.0e+0 |  | bisection of the one-outcome score |
| 264:25 | - -> + | `var rr = r4.yi - gamma[tIdx[r4.time]] - delta[sIdx[r4.study]] - rowBias[i4];` | 3.4e-20 | yes | EM outcome update |
| 324:53 | > -> >= | `} else if (bLo === 0 && pLo && best && best.tau2 > 0 && _score(rows, rowBias, bySt, col, pLo.beta, 0` | 0.0e+0 |  | check of the boundary at tau2 = 0 |
| 254:43 | const 0 -> 1 | `gamma[t] = swG > 0 ? swyG / swG : 0;` | 0.0e+0 |  | EM time update |
| 325:48 | const 1 -> 2 | `&& pLo.ll >= best.ll - 1e-12 * (1 + Math.abs(best.ll))) {` | 0.0e+0 |  | acceptance of the boundary value (1e-12 tolerance) |
| 273:34 | - -> + | `if (iter > 0 && Math.abs(ll - prevLL) < tol) {` | 0.0e+0 | yes | EM stopping rule |
| 134:13 | const 0.5 -> 0.55 | `return -0.5 * sc;` | 0.0e+0 |  | only the sign of the score is used (scale and factor do not matter) |
| 203:48 | const 0 -> 1 | `var delta = new Array(studies.length).fill(0);` | 0.0e+0 |  | start value for EM |
| 315:21 | const 0 -> 1 | `for (var bi = 0; bi < 200; bi++) {` | 0.0e+0 |  | bisection loop on the score (200 steps) |
| 320:58 | > -> >= | `if (_score(rows, rowBias, bySt, col, pm.beta, bm) > 0) bLo = bm; else bHi = bm;` | 2.6e-16 |  | bisection sign test |
| 297:31 | const 0 -> 1 | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 0.0e+0 |  | log grid for tau2 (spacing 1e-1 decades, 120 steps): the golden-section and score-root steps that follow refine the best cell |
| 273:44 | < -> <= | `if (iter > 0 && Math.abs(ll - prevLL) < tol) {` | 0.0e+0 |  | EM stopping rule |
| 324:110 | const 0 -> 1 | `} else if (bLo === 0 && pLo && best && best.tau2 > 0 && _score(rows, rowBias, bySt, col, pLo.beta, 0` | 0.0e+0 |  | check of the boundary at tau2 = 0 |
| 296:29 | const 0 -> 1 | `var grid = [0], gBest = 0, gLL = -Infinity;` | 0.0e+0 |  | start of the grid search for tau2 |
| 314:125 | < -> <= | `if (pLo && pHi && _score(rows, rowBias, bySt, col, pLo.beta, bLo) > 0 && _score(rows, rowBias, bySt,` | 0.0e+0 |  | sign test on the score at the bracket ends |
| 312:79 | const 1 -> 2 | `var bLo = grid[Math.max(0, gBest - 1)], bHi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket for the score root |
| 158:30 | const 7 -> 8 | `var tol = opts.tol \|\| 1e-7;` | 0.0e+0 | yes | tolerance of the EM stopping rule (flag and iteration count only; the estimates come from the exact solve that follows) |
| 100:24 | < -> <= | `for (a = 0; a < cj.length; a++) xc[cj[a]] += 1;` | 0.0e+0 |  | same |
| 323:58 | const 1 -> 2 | `if (pRoot && best && pRoot.ll >= best.ll - 1e-9 * (1 + Math.abs(best.ll))) best = pRoot;` | 0.0e+0 |  | acceptance of the score root when its likelihood is within 1e-9 of the best |
| 302:88 | const 1 -> 2 | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
| 305:53 | > -> >= | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 305:19 | const 0 -> 1 | `for (var gi = 0; gi < 200 && f1 && f2 && hi - lo > 1e-12 * hi; gi++) {` | 0.0e+0 |  | golden-section loop and its stopping rule (200 steps, 1e-12 relative width) |
| 443:71 | / -> * | `for (var ge = -120; ge <= 0; ge++) grid.push(U * Math.pow(10, ge / 10));` | 4.3e-14 |  | log grid of the one-outcome variance search; refined afterwards |
| 455:13 | const 100 -> 101 | `var U = 100 * ((yHi - yLo) * (yHi - yLo) + Math.max.apply(null, rows.map(function (r) { return r.vi;` | 2.0e-16 |  | upper limit of the one-outcome search (factor 100 against 101) |
| 258:20 | const 0 -> 1 | `for (var o = 0; o < outcomes.length; o++) {` | 0.0e+0 | yes | EM outcome update |
| 441:134 | const 0.5 -> 0.55 | `function sc(t) { var a = 0; mine.forEach(function (q) { var d = 1 + t * q.S; a += q.S / d - (q.r / d` | 0.0e+0 |  | half factor of the score: constant factor does not move the root |
| 315:29 | const 200 -> 201 | `for (var bi = 0; bi < 200; bi++) {` | 0.0e+0 |  | bisection loop on the score (200 steps) |
| 254:23 | > -> >= | `gamma[t] = swG > 0 ? swyG / swG : 0;` | 0.0e+0 |  | EM time update |
| 456:31 | const 0.05 -> 0.055 | `var t = new Array(O).fill(0.05 * (yHi - yLo) * (yHi - yLo) + 1e-12), cur = prof(t);` | 6.1e-12 |  | start values of the alternating search |
| 312:56 | Math.min( -> Math.max( | `var bLo = grid[Math.max(0, gBest - 1)], bHi = grid[Math.min(grid.length - 1, gBest + 1)];` | 2.1e-15 |  | bracket for the score root |
| 295:82 | const 5 -> 6 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 0.0e+0 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 195:61 | >= -> > | `for (var tb = 0; tb < times.length; tb++) if (gCol[tb] >= 0) bv[gCol[tb]] = gamma[tb];` | 0.0e+0 |  | same, and loop bounds one past the array |
| 456:42 | - -> + | `var t = new Array(O).fill(0.05 * (yHi - yLo) * (yHi - yLo) + 1e-12), cur = prof(t);` | 6.6e-11 |  | start values of the alternating search |
| 314:70 | > -> >= | `if (pLo && pHi && _score(rows, rowBias, bySt, col, pLo.beta, bLo) > 0 && _score(rows, rowBias, bySt,` | 0.0e+0 |  | sign test on the score at the bracket ends |
| 456:69 | const 12 -> 13 | `var t = new Array(O).fill(0.05 * (yHi - yLo) * (yHi - yLo) + 1e-12), cur = prof(t);` | 2.0e-16 |  | start values of the alternating search |
| 474:79 | const 0 -> 1 | `times.forEach(function (name, ti) { gamma[name] = { estimate: gCol[ti] >= 0 ? cur.beta[gCol[ti]] : 0` | 0.0e+0 |  | reference column is -1, never 0 |
| 448:28 | < -> <= | `for (var it = 0; it < 200; it++) { var mid = lo + (hi - lo) / 2; if (!(mid > lo && mid < hi)) break;` | 0.0e+0 |  | bisection of the one-outcome score |
| 317:17 | > -> >= | `if (!(bm > bLo && bm < bHi)) break;` | 0.0e+0 |  | bisection stopping test |
| 94:24 | < -> <= | `for (a = 0; a < ci.length; a++) xbar[ci[a]] += wi;` | 0.0e+0 |  | same |
| 276:17 | const 1 -> 2 | `iter += 1;` | 0.0e+0 |  | EM iteration count |
| 454:49 | - -> + | `rows.forEach(function (r, i) { var yb = r.yi - rowBias[i]; yLo = Math.min(yLo, yb); yHi = Math.max(y` | 8.4e-13 |  | data range for the upper limit |
| 259:19 | const 0 -> 1 | `var swO = 0, swyO = 0;` | 0.0e+0 | yes | EM outcome update |
| 361:68 | >= -> > | `gammaSummary[times[tt]] = { estimate: gamma[tt], se: gCol[tt] >= 0 ? seOf(gCol[tt]) : 0, is_referenc` | 0.0e+0 |  | reference column is -1, never 0 |
| 148:58 | const 0 -> 1 | `for (r = 0; r < n; r++) if (r !== c && A[r][c] !== 0) { var f = A[r][c]; for (k = 0; k < 2 * n; k++)` | 0.0e+0 |  | elimination loop of the inverse: skip of zero entries, one extra column that is never read |
| 113:76 | const 0 -> 1 | `var m = _marginal(rows, rowBias, bySt, col, nPar, new Array(nPar).fill(0), tau2, true);` | 0.0e+0 |  | start vector of the first GLS call; the GLS solution does not depend on it |
| 295:92 | const 2 -> 3 | `var U = Math.max(10 * (yHi - yLo) * (yHi - yLo), 10 * tau2), gr = (Math.sqrt(5) - 1) / 2;` | 0.0e+0 |  | upper limit of the grid for the exact solve (10 times the data range squared) |
| 101:54 | const 0 -> 1 | `for (a = 0; a < nPar; a++) { if (xc[a] === 0) continue; B[a] += wj * xc[a] * yc; for (b = 0; b < nPa` | 0.0e+0 |  | skip of zero terms is an optimisation |
| 449:37 | const 14 -> 15 | `return ll(lo) >= bestL - 1e-14 * (1 + Math.abs(bestL)) ? lo : grid[bestI];` | 0.0e+0 |  | choice between the root and the best grid point (1e-14 tolerance) |
| 445:56 | Math.min( -> Math.max( | `var lo = grid[Math.max(0, bestI - 1)], hi = grid[Math.min(grid.length - 1, bestI + 1)];` | 3.3e-16 |  | bracket around the best cell |
| 298:19 | const 0 -> 1 | `for (var gg = 0; gg < grid.length; gg++) {` | 0.0e+0 |  | grid loop |
| 259:29 | const 0 -> 1 | `var swO = 0, swyO = 0;` | 0.0e+0 | yes | EM outcome update |
| 147:27 | const 2 -> 3 | `for (var k = 0; k < 2 * n; k++) A[c][k] /= d;` | 0.0e+0 |  | normalisation loop of the inverse: the unnormalised column is never read again; extra columns are not read |
| 302:54 | Math.min( -> Math.max( | `var lo = grid[Math.max(0, gBest - 1)], hi = grid[Math.min(grid.length - 1, gBest + 1)];` | 0.0e+0 |  | bracket around the best grid cell (neighbour cells): a wider or shifted bracket contains the same maximum |
