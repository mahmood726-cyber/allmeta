# Missed changes, 28 Dec 2026

Each line is one planted change that no unit test of the page caught. See `README.md` for what the kinds mean.

## bucher (`bucher/contrast-engine.js`)

| Line:column | Change | Kind | Code |
|---|---|---|---|
| 9:32 | `+ -> -` | message or drawing | `throw new RangeError(name + ' is missing');` |
| 13:32 | `+ -> -` | message or drawing | `throw new RangeError(name + ' must be a decimal number');` |
| 16:55 | `+ -> -` | message or drawing | `if (!Number.isFinite(n)) throw new RangeError(name + ' must be a finite number');` |
| 24:14 | `> -> >=` | input | `if (!(v > 0 && Number.isFinite(w) && Number.isFinite(r.te * w))) {` |
| 24:64 | `* -> /` | input | `if (!(v > 0 && Number.isFinite(w) && Number.isFinite(r.te * w))) {` |
| 25:34 | `+ -> -` | message or drawing | `throw new RangeError(name + ': invalid or unrepresentable variance');` |
| 31:59 | `> -> >=` | input | `if (!(Number.isFinite(mu) && Number.isFinite(se) && se > 0)) {` |
| 32:32 | `+ -> -` | message or drawing | `throw new RangeError(name + ': fixed-effect pooling is numerically undefined');` |
| 49:22 | `const 0 -> 1` | input | `let missingIds = 0;` |
| 51:40 | `+ -> -` | message or drawing | `const prefix = 'CSV/network row ' + (i + 1);` |
| 51:48 | `const 1 -> 2` | message or drawing | `const prefix = 'CSV/network row ' + (i + 1);` |
| 52:67 | `+ -> -` | message or drawing | `if (!r &#124;&#124; typeof r !== 'object') throw new RangeError(prefix + ': invalid record');` |
| 55:63 | `+ -> -` | message or drawing | `if (!t1 &#124;&#124; !t2 &#124;&#124; t1 === t2) throw new RangeError(prefix + ': two distinct treatments required');` |
| 57:36 | `+ -> -` | message or drawing | `throw new RangeError(prefix + ': treatment outside chosen A/B/C comparison');` |
| 59:90 | `+ -> -` | message or drawing | `const te = requireNumber(r.TE != null ? r.TE : (r.te != null ? r.te : r.yi), prefix + ' TE');` |
| 60:95 | `+ -> -` | message or drawing | `const se = requireNumber(r.seTE != null ? r.seTE : (r.se != null ? r.se : r.sei), prefix + ' SE');` |
| 61:15 | `> -> >=` | input | `if (!(se > 0 && Number.isFinite(se * se) && Number.isFinite(1 / (se * se)))) {` |
| 61:41 | `* -> /` | input | `if (!(se > 0 && Number.isFinite(se * se) && Number.isFinite(1 / (se * se)))) {` |
| 61:67 | `const 1 -> 2` | input | `if (!(se > 0 && Number.isFinite(se * se) && Number.isFinite(1 / (se * se)))) {` |
| 61:68 | `/ -> *` | input | `if (!(se > 0 && Number.isFinite(se * se) && Number.isFinite(1 / (se * se)))) {` |
| 62:36 | `+ -> -` | message or drawing | `throw new RangeError(prefix + ': SE must be strictly positive and its variance representable');` |
| 67:38 | `+ -> -` | message or drawing | `throw new RangeError(prefix + ': study ' + study + ' appears in multiple contrasts (possible multi-arm depende` |
| 77:36 | `+ -> -` | message or drawing | `const ac = summary(byPair.AC, A + ' vs ' + C);` |
| 78:36 | `+ -> -` | message or drawing | `const bc = summary(byPair.BC, B + ' vs ' + C);` |
| 81:59 | `> -> >=` | input | `if (!(Number.isFinite(mu) && Number.isFinite(se) && se > 0)) {` |
| 87:48 | `> -> >=` | input | `independentStudyIdsUnverified: missingIds > 0,` |
| 87:51 | `const 0 -> 1` | input | `independentStudyIdsUnverified: missingIds > 0,` |
| 88:31 | `+ -> -` | result | `contributingTrials: ac.n + bc.n,` |
| 97:20 | `const 0 -> 1` | input | `for (let i = 0; i < text.length; i++) {` |
| 97:24 | `< -> <=` | input | `for (let i = 0; i < text.length; i++) {` |
| 117:24 | `< -> <=` | input | `if (matrix.length < 3) throw new RangeError('At least two CSV records are required');` |
| 117:27 | `const 3 -> 4` | input | `if (matrix.length < 3) throw new RangeError('At least two CSV records are required');` |
| 126:77 | `+ -> -` | message or drawing | `if (cells.length !== headers.length) throw new RangeError('CSV row ' + (i + 2) + ': column count differs from ` |
| 126:85 | `const 2 -> 3` | message or drawing | `if (cells.length !== headers.length) throw new RangeError('CSV row ' + (i + 2) + ': column count differs from ` |
| 137:58 | `< -> <=` | input | `!Array.isArray(env.studies) &#124;&#124; env.studies.length < 2) {` |
| 137:61 | `const 2 -> 3` | input | `!Array.isArray(env.studies) &#124;&#124; env.studies.length < 2) {` |
| 146:55 | `const 2 -> 3` | input | `if (!Array.isArray(s.arms) &#124;&#124; s.arms.length !== 2) {` |
| 152:46 | `<= -> <` | input | `if (!Number.isSafeInteger(a.n) &#124;&#124; a.n <= 0 &#124;&#124; !Number.isSafeInteger(a.events) &#124;&#124;` |
| 152:50 | `const 0 -> 1` | input | `if (!Number.isSafeInteger(a.n) &#124;&#124; a.n <= 0 &#124;&#124; !Number.isSafeInteger(a.events) &#124;&#124;` |
| 153:21 | `< -> <=` | input | `a.events < 0 &#124;&#124; a.events > a.n) throw new RangeError('Network events and totals must be valid integer counts')` |
| 153:24 | `const 0 -> 1` | input | `a.events < 0 &#124;&#124; a.events > a.n) throw new RangeError('Network events and totals must be valid integer counts')` |
| 153:37 | `> -> >=` | input | `a.events < 0 &#124;&#124; a.events > a.n) throw new RangeError('Network events and totals must be valid integer counts')` |

## nma-global-inconsistency (`nma-global-inconsistency/index.html`)

| Line:column | Change | Kind | Code |
|---|---|---|---|
| 133:18 | `>= -> >` | input | `if (i >= line.length) return null;` |
| 141:50 | `< -> <=` | input | `const j = line.indexOf(",", i), end = j < 0 ? line.length : j;` |
| 141:53 | `const 0 -> 1` | input | `const j = line.indexOf(",", i), end = j < 0 ? line.length : j;` |
| 166:57 | `> -> >=` | input | `if (!parts &#124;&#124; parts.length < 4 &#124;&#124; parts.length > 5 &#124;&#124; !parts[0] &#124;&#124; !parts[1] &#124;&#124; parts[0] === parts[1] &#124;&#124; !Numb` |
| 166:60 | `const 5 -> 6` | input | `if (!parts &#124;&#124; parts.length < 4 &#124;&#124; parts.length > 5 &#124;&#124; !parts[0] &#124;&#124; !parts[1] &#124;&#124; parts[0] === parts[1] &#124;&#124; !Numb` |
| 174:48 | `const 5 -> 6` | input | `if (parts.length < 4 &#124;&#124; parts.length > 5) return bad('expected treatment 1, treatment 2, effect, SE and an opt` |
| 178:30 | `const 5 -> 6` | input | `if (parts.length === 5 && /^[+-]?\d+$/.test(parts[2]) && /^\d+$/.test(parts[3]) && strictNum(parts[4]) > 0)` |
| 178:111 | `> -> >=` | input | `if (parts.length === 5 && /^[+-]?\d+$/.test(parts[2]) && /^\d+$/.test(parts[3]) && strictNum(parts[4]) > 0)` |
| 178:114 | `const 0 -> 1` | input | `if (parts.length === 5 && /^[+-]?\d+$/.test(parts[2]) && /^\d+$/.test(parts[3]) && strictNum(parts[4]) > 0)` |
| 219:70 | `+ -> -` | result | `function matVec(A, v) { return A.map(r => r.reduce((s, x, j) => s + x * v[j], 0)); }` |
| 227:20 | `const 0 -> 1` | limit or setting | `for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) big = Math.max(big, Math.abs(M[i][j]));` |
| 227:48 | `const 0 -> 1` | limit or setting | `for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) big = Math.max(big, Math.abs(M[i][j]));` |
| 227:69 | `Math.max( -> Math.min(` | limit or setting | `for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) big = Math.max(big, Math.abs(M[i][j]));` |
| 228:23 | `const 12 -> 13` | limit or setting | `const tiny = 1e-12 * big;` |
| 231:26 | `const 1 -> 2` | limit or setting | `for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[pr][i])) pr = k;` |
| 231:62 | `> -> >=` | limit or setting | `for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[pr][i])) pr = k;` |
| 234:28 | `> -> >=` | limit or setting | `if (!(Math.abs(piv) > tiny)) return null;` |
| 235:22 | `const 0 -> 1` | limit or setting | `for (let j = 0; j < 2 * n; j++) A[i][j] /= piv;` |
| 237:43 | `const 0 -> 1` | limit or setting | `const f = A[k][i]; for (let j = 0; j < 2 * n; j++) A[k][j] -= f * A[i][j];` |
| 265:17 | `> -> >=` | limit or setting | `if (iA > 0) X[i][iA - 1] = 1;` |
| 266:17 | `> -> >=` | limit or setting | `if (iB > 0) X[i][iB - 1] = -1;` |
| 272:36 | `const 1 -> 2` | limit or setting | `const sign = r.A === a ? 1 : -1;` |
| 272:41 | `const 1 -> 2` | limit or setting | `const sign = r.A === a ? 1 : -1;` |
| 295:23 | `> -> >=` | limit or setting | `const tau2 = (df > 0 && trP > 0) ? Math.max(0, (Q - df) / trP) : 0;` |
| 322:43 | `/ -> *` | limit or setting | `if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - _lngamma(1 - z);` |
| 322:62 | `* -> /` | limit or setting | `if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - _lngamma(1 - z);` |
| 322:68 | `- -> +` | limit or setting | `if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - _lngamma(1 - z);` |
| 322:80 | `const 1 -> 2` | limit or setting | `if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - _lngamma(1 - z);` |
| 329:12 | `<= -> <` | limit or setting | `if (x <= 0) return 0;` |
| 329:26 | `const 0 -> 1` | limit or setting | `if (x <= 0) return 0;` |
| 330:12 | `< -> <=` | limit or setting | `if (x < s + 1) {` |
| 330:19 | `const 1 -> 2` | limit or setting | `if (x < s + 1) {` |
| 332:22 | `const 0 -> 1` | limit or setting | `for (let n = 0; n < 300; n++) {` |
| 332:26 | `< -> <=` | limit or setting | `for (let n = 0; n < 300; n++) {` |
| 332:29 | `const 300 -> 301` | limit or setting | `for (let n = 0; n < 300; n++) {` |
| 334:28 | `< -> <=` | limit or setting | `if (Math.abs(del) < Math.abs(sum) * 1e-15) break;` |
| 334:50 | `const 15 -> 16` | limit or setting | `if (Math.abs(del) < Math.abs(sum) * 1e-15) break;` |
| 338:14 | `const 1 -> 2` | limit or setting | `return 1 - _gammqCF(s, x);` |
| 338:15 | `- -> +` | limit or setting | `return 1 - _gammqCF(s, x);` |
| 344:24 | `< -> <=` | limit or setting | `for (let i = 1; i < 300; i++) {` |
| 344:27 | `const 300 -> 301` | limit or setting | `for (let i = 1; i < 300; i++) {` |
| 346:48 | `< -> <=` | limit or setting | `b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;` |
| 346:54 | `const 300 -> 301` | limit or setting | `b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;` |
| 346:66 | `const 300 -> 301` | limit or setting | `b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;` |
| 347:40 | `< -> <=` | limit or setting | `c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;` |
| 347:46 | `const 300 -> 301` | limit or setting | `c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;` |
| 347:58 | `const 300 -> 301` | limit or setting | `c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;` |
| 349:25 | `- -> +` | limit or setting | `if (Math.abs(del - 1) < 1e-15) break;` |
| 349:28 | `const 1 -> 2` | limit or setting | `if (Math.abs(del - 1) < 1e-15) break;` |
| 349:30 | `< -> <=` | limit or setting | `if (Math.abs(del - 1) < 1e-15) break;` |
| 349:36 | `const 15 -> 16` | limit or setting | `if (Math.abs(del - 1) < 1e-15) break;` |
| 354:12 | `<= -> <` | limit or setting | `if (k <= 0 &#124;&#124; x < 0) return NaN;` |
| 354:22 | `< -> <=` | limit or setting | `if (k <= 0 &#124;&#124; x < 0) return NaN;` |
| 355:17 | `const 0 -> 1` | limit or setting | `if (x === 0) return 0;` |
| 355:27 | `const 0 -> 1` | limit or setting | `if (x === 0) return 0;` |
| 360:12 | `<= -> <` | limit or setting | `if (k <= 0 &#124;&#124; x < 0) return NaN;` |
| 360:22 | `< -> <=` | limit or setting | `if (k <= 0 &#124;&#124; x < 0) return NaN;` |
| 361:17 | `const 0 -> 1` | limit or setting | `if (x === 0) return 1;` |
| 361:27 | `const 1 -> 2` | limit or setting | `if (x === 0) return 1;` |
| 363:15 | `< -> <=` | limit or setting | `return y < s + 1 ? 1 - pchi(x, k) : _gammqCF(s, y);   // series branch: P is not near 1 there` |
| 363:22 | `const 1 -> 2` | limit or setting | `return y < s + 1 ? 1 - pchi(x, k) : _gammqCF(s, y);   // series branch: P is not near 1 there` |
| 368:16 | `const 0 -> 1` | limit or setting | `let MORE = 0;` |
| 371:30 | `< -> <=` | limit or setting | `return isFinite(e) && e < -2 ? Math.min(-1 - e, 90) : 0;` |
| 371:34 | `const 2 -> 3` | limit or setting | `return isFinite(e) && e < -2 ? Math.min(-1 - e, 90) : 0;` |
| 371:38 | `Math.min( -> Math.max(` | limit or setting | `return isFinite(e) && e < -2 ? Math.min(-1 - e, 90) : 0;` |
| 371:48 | `const 1 -> 2` | limit or setting | `return isFinite(e) && e < -2 ? Math.min(-1 - e, 90) : 0;` |
| 371:55 | `const 90 -> 91` | limit or setting | `return isFinite(e) && e < -2 ? Math.min(-1 - e, 90) : 0;` |
| 371:61 | `const 0 -> 1` | limit or setting | `return isFinite(e) && e < -2 ? Math.min(-1 - e, 90) : 0;` |
| 374:25 | `const 3 -> 4` | limit or setting | `function fmt(x, d = 3 + MORE) {` |
| 402:20 | `> -> >=` | limit or setting | `const p = dDf > 0 ? pchiSF(dQ, dDf) : NaN;` |
| 410:21 | `< -> <=` | result | `const flag = p < 0.05 ? "incon" : "cons";` |
| 410:24 | `const 0.05 -> 0.055` | result | `const flag = p < 0.05 ? "incon" : "cons";` |
| 411:22 | `< -> <=` | result | `const label = p < 0.05 ? "evidence of inconsistency" : "no evidence of inconsistency";` |
| 411:25 | `const 0.05 -> 0.055` | result | `const label = p < 0.05 ? "evidence of inconsistency" : "no evidence of inconsistency";` |
| 427:52 | `+ -> -` | result | `const meanPred = predArr.reduce((a, b) => a + b, 0) / predArr.length;` |
| 427:58 | `const 0 -> 1` | result | `const meanPred = predArr.reduce((a, b) => a + b, 0) / predArr.length;` |
| 427:60 | `/ -> *` | result | `const meanPred = predArr.reduce((a, b) => a + b, 0) / predArr.length;` |
| 434:48 | `const 0 -> 1` | result | `const diff = ind ? meanObs - ind.est : 0, v = ind ? vDir + ind.v : NaN;` |
| 465:17 | `const 600 -> 601` | message or drawing | `const W = 600, H = 260, padL = 80, padR = 70, padT = 20, padB = 50;` |
| 465:26 | `const 260 -> 261` | message or drawing | `const W = 600, H = 260, padL = 80, padR = 70, padT = 20, padB = 50;` |
| 465:38 | `const 80 -> 81` | message or drawing | `const W = 600, H = 260, padL = 80, padR = 70, padT = 20, padB = 50;` |
| 465:49 | `const 70 -> 71` | message or drawing | `const W = 600, H = 260, padL = 80, padR = 70, padT = 20, padB = 50;` |
| 465:60 | `const 20 -> 21` | message or drawing | `const W = 600, H = 260, padL = 80, padR = 70, padT = 20, padB = 50;` |
| 465:71 | `const 50 -> 51` | message or drawing | `const W = 600, H = 260, padL = 80, padR = 70, padT = 20, padB = 50;` |
| 471:106 | `const 1.96 -> 2.156` | message or drawing | `const maxAbs = Math.max(0, ...res.map(Math.abs), ...residuals.map(r => (Number.isFinite(r.seRes) ? 1.96 * r.se` |
| 471:123 | `const 0 -> 1` | message or drawing | `const maxAbs = Math.max(0, ...res.map(Math.abs), ...residuals.map(r => (Number.isFinite(r.seRes) ? 1.96 * r.se` |
| 471:131 | `const 1 -> 2` | message or drawing | `const maxAbs = Math.max(0, ...res.map(Math.abs), ...residuals.map(r => (Number.isFinite(r.seRes) ? 1.96 * r.se` |
| 472:45 | `const 2 -> 3` | message or drawing | `const X = v => padL + (v + maxAbs) / (2 * maxAbs) * plotW;` |
| 475:23 | `+ -> -` | message or drawing | `const y = padT + 10 + i * ((plotH - 20) / Math.max(residuals.length - 1, 1));` |
| 475:26 | `const 10 -> 11` | message or drawing | `const y = padT + 10 + i * ((plotH - 20) / Math.max(residuals.length - 1, 1));` |
| 475:32 | `* -> /` | message or drawing | `const y = padT + 10 + i * ((plotH - 20) / Math.max(residuals.length - 1, 1));` |
| 475:42 | `- -> +` | message or drawing | `const y = padT + 10 + i * ((plotH - 20) / Math.max(residuals.length - 1, 1));` |
| 475:45 | `const 20 -> 21` | message or drawing | `const y = padT + 10 + i * ((plotH - 20) / Math.max(residuals.length - 1, 1));` |
| 475:48 | `/ -> *` | message or drawing | `const y = padT + 10 + i * ((plotH - 20) / Math.max(residuals.length - 1, 1));` |
| 475:51 | `Math.max( -> Math.min(` | message or drawing | `const y = padT + 10 + i * ((plotH - 20) / Math.max(residuals.length - 1, 1));` |
| 475:79 | `const 1 -> 2` | message or drawing | `const y = padT + 10 + i * ((plotH - 20) / Math.max(residuals.length - 1, 1));` |
| 475:82 | `const 1 -> 2` | message or drawing | `const y = padT + 10 + i * ((plotH - 20) / Math.max(residuals.length - 1, 1));` |

## bayesian-nma (`bayesian-nma/index.html`)

| Line:column | Change | Kind | Code |
|---|---|---|---|
| 123:16 | `const 1.959963984540054 -> 2.15596` | result | `var Z975 = 1.959963984540054;` |
| 143:22 | `const 0 -> 1` | input | `if (t.charAt(0) !== "#") {` |
| 152:22 | `const 2 -> 3` | input | `for (let j = 2; raw.length > 4 && j + 1 < raw.length && !reason; j++) {` |
| 152:35 | `> -> >=` | input | `for (let j = 2; raw.length > 4 && j + 1 < raw.length && !reason; j++) {` |
| 152:38 | `const 4 -> 5` | input | `for (let j = 2; raw.length > 4 && j + 1 < raw.length && !reason; j++) {` |
| 152:44 | `+ -> -` | input | `for (let j = 2; raw.length > 4 && j + 1 < raw.length && !reason; j++) {` |
| 152:47 | `const 1 -> 2` | input | `for (let j = 2; raw.length > 4 && j + 1 < raw.length && !reason; j++) {` |
| 152:48 | `< -> <=` | input | `for (let j = 2; raw.length > 4 && j + 1 < raw.length && !reason; j++) {` |
| 153:68 | `+ -> -` | input | `if (/^\s*[+-]?\d+$/.test(raw[j]) && /^\d+\s*$/.test(raw[j + 1]))` |
| 169:39 | `>= -> >` | input | `if (reason && !(parts.length >= 4 && numberish(parts[2]) && numberish(parts[3]))) { hashed.push({ line: i + 1,` |
| 169:43 | `const 4 -> 5` | input | `if (reason && !(parts.length >= 4 && numberish(parts[2]) && numberish(parts[3]))) { hashed.push({ line: i + 1,` |
| 169:116 | `+ -> -` | input | `if (reason && !(parts.length >= 4 && numberish(parts[2]) && numberish(parts[3]))) { hashed.push({ line: i + 1,` |
| 169:119 | `const 1 -> 2` | input | `if (reason && !(parts.length >= 4 && numberish(parts[2]) && numberish(parts[3]))) { hashed.push({ line: i + 1,` |
| 170:46 | `+ -> -` | input | `if (reason) { errors.push({ line: i + 1, reason }); return; }` |
| 170:49 | `const 1 -> 2` | input | `if (reason) { errors.push({ line: i + 1, reason }); return; }` |
| 173:47 | `const 1 -> 2` | input | `if (reason) { errors.push({ line: i + 1, reason }); return; }` |
| 183:35 | `- -> +` | input | `errors.sort((x, y) => x.line - y.line);` |
| 197:48 | `+ -> -` | result | `return A.map(r => r.reduce((s, x, j) => s + x * v[j], 0));` |
| 199:49 | `const 1 -> 2` | result | `function diagInv(vec) { return vec.map(v => 1 / v); }` |
| 199:50 | `/ -> *` | result | `function diagInv(vec) { return vec.map(v => 1 / v); }` |
| 200:64 | `const 0 -> 1` | limit or setting | `function identity(n) { const I = zeros(n, n); for (let i = 0; i < n; i++) I[i][i] = 1; return I; }` |
| 200:68 | `< -> <=` | limit or setting | `function identity(n) { const I = zeros(n, n); for (let i = 0; i < n; i++) I[i][i] = 1; return I; }` |
| 200:89 | `const 1 -> 2` | limit or setting | `function identity(n) { const I = zeros(n, n); for (let i = 0; i < n; i++) I[i][i] = 1; return I; }` |
| 209:20 | `const 0 -> 1` | limit or setting | `for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) big = Math.max(big, Math.abs(M[i][j]));` |
| 209:48 | `const 0 -> 1` | limit or setting | `for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) big = Math.max(big, Math.abs(M[i][j]));` |
| 209:69 | `Math.max( -> Math.min(` | limit or setting | `for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) big = Math.max(big, Math.abs(M[i][j]));` |
| 210:23 | `const 12 -> 13` | limit or setting | `const tiny = 1e-12 * big;` |
| 213:26 | `const 1 -> 2` | limit or setting | `for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[pr][i])) pr = k;` |
| 213:62 | `> -> >=` | limit or setting | `for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[pr][i])) pr = k;` |
| 216:28 | `> -> >=` | limit or setting | `if (!(Math.abs(piv) > tiny)) throw new Error("singular matrix");` |
| 217:22 | `const 0 -> 1` | limit or setting | `for (let j = 0; j < 2 * n; j++) A[i][j] /= piv;` |
| 220:24 | `const 0 -> 1` | limit or setting | `for (let j = 0; j < 2 * n; j++) A[k][j] -= f * A[i][j];` |
| 248:15 | `> -> >=` | limit or setting | `if (iA > 0) X[i][iA - 1] = +1;` |
| 249:15 | `> -> >=` | limit or setting | `if (iB > 0) X[i][iB - 1] = -1;` |
| 267:27 | `const 0 -> 1` | limit or setting | `const df = Math.max(0, n - nBasic);` |
| 280:22 | `> -> >=` | limit or setting | `const tau2 = df > 0 && denomDL > 0 ? Math.max(0, (Q - df) / denomDL) : 0;` |
| 284:74 | `> -> >=` | result | `return { beta: res2.beta, cov: res2.cov, trts, refTrt, tau2, I2: df > 0 && Q > df ? 100 * (Q - df) / Q : 0 }; ` |
| 313:27 | `> -> >=` | limit or setting | `pBetter[i][j] = sd > 0 ? pUpper((direction === "negative" ? diff : -diff) / sd) : (diff === 0 ? 0.5 : ((direct` |
| 313:101 | `const 0 -> 1` | limit or setting | `pBetter[i][j] = sd > 0 ? pUpper((direction === "negative" ? diff : -diff) / sd) : (diff === 0 ? 0.5 : ((direct` |
| 313:105 | `const 0.5 -> 0.55` | limit or setting | `pBetter[i][j] = sd > 0 ? pUpper((direction === "negative" ? diff : -diff) / sd) : (diff === 0 ? 0.5 : ((direct` |
| 313:144 | `< -> <=` | limit or setting | `pBetter[i][j] = sd > 0 ? pUpper((direction === "negative" ? diff : -diff) / sd) : (diff === 0 ? 0.5 : ((direct` |
| 313:147 | `const 0 -> 1` | limit or setting | `pBetter[i][j] = sd > 0 ? pUpper((direction === "negative" ? diff : -diff) / sd) : (diff === 0 ? 0.5 : ((direct` |
| 313:158 | `const 0 -> 1` | limit or setting | `pBetter[i][j] = sd > 0 ? pUpper((direction === "negative" ? diff : -diff) / sd) : (diff === 0 ? 0.5 : ((direct` |
| 313:163 | `const 1 -> 2` | limit or setting | `pBetter[i][j] = sd > 0 ? pUpper((direction === "negative" ? diff : -diff) / sd) : (diff === 0 ? 0.5 : ((direct` |
| 313:167 | `const 0 -> 1` | limit or setting | `pBetter[i][j] = sd > 0 ? pUpper((direction === "negative" ? diff : -diff) / sd) : (diff === 0 ? 0.5 : ((direct` |
| 344:24 | `< -> <=` | message or drawing | `if (rows.length < 10 && rows.length >= 2) {` |
| 344:27 | `const 10 -> 11` | message or drawing | `if (rows.length < 10 && rows.length >= 2) {` |
| 344:44 | `>= -> >` | message or drawing | `if (rows.length < 10 && rows.length >= 2) {` |
| 344:48 | `const 2 -> 3` | message or drawing | `if (rows.length < 10 && rows.length >= 2) {` |
| 405:23 | `- -> +` | result | `const lo = est - Z975 * se, hi = est + Z975 * se;` |
| 405:30 | `* -> /` | result | `const lo = est - Z975 * se, hi = est + Z975 * se;` |
| 405:45 | `+ -> -` | result | `const lo = est - Z975 * se, hi = est + Z975 * se;` |
| 413:99 | `- -> +` | result | `const ranked = fit.trts.map((t, i) => ({ t, sucra: sucraScores[i] })).sort((a, b) => b.sucra - a.sucra);` |
| 422:32 | `<= -> <` | message or drawing | `const noHet = rows.length <= fit.trts.length - 1;` |
| 422:51 | `- -> +` | message or drawing | `const noHet = rows.length <= fit.trts.length - 1;` |
| 422:54 | `const 1 -> 2` | message or drawing | `const noHet = rows.length <= fit.trts.length - 1;` |
| 428:66 | `+ -> -` | result | `effects: fit.beta.map((est, i) => ({ contrast: fit.trts[i + 1] + " vs " + fit.refTrt,` |
| 430:80 | `* -> /` | result | `sucra: ranked.map(r => ({ treatment: r.t, sucra_pct: Math.round(r.sucra * 1000) / 10 })) };` |
| 430:83 | `const 1000 -> 1001` | result | `sucra: ranked.map(r => ({ treatment: r.t, sucra_pct: Math.round(r.sucra * 1000) / 10 })) };` |
| 430:88 | `/ -> *` | result | `sucra: ranked.map(r => ({ treatment: r.t, sucra_pct: Math.round(r.sucra * 1000) / 10 })) };` |
| 430:91 | `const 10 -> 11` | result | `sucra: ranked.map(r => ({ treatment: r.t, sucra_pct: Math.round(r.sucra * 1000) / 10 })) };` |
| 437:17 | `const 600 -> 601` | message or drawing | `const W = 600, H = Math.max(150, 30 + ranked.length * 32);` |
| 437:26 | `Math.max( -> Math.min(` | message or drawing | `const W = 600, H = Math.max(150, 30 + ranked.length * 32);` |
| 437:35 | `const 150 -> 151` | message or drawing | `const W = 600, H = Math.max(150, 30 + ranked.length * 32);` |
| 437:40 | `const 30 -> 31` | message or drawing | `const W = 600, H = Math.max(150, 30 + ranked.length * 32);` |
| 437:42 | `+ -> -` | message or drawing | `const W = 600, H = Math.max(150, 30 + ranked.length * 32);` |
| 437:58 | `* -> /` | message or drawing | `const W = 600, H = Math.max(150, 30 + ranked.length * 32);` |
| 437:61 | `const 32 -> 33` | message or drawing | `const W = 600, H = Math.max(150, 30 + ranked.length * 32);` |
| 440:20 | `const 100 -> 101` | message or drawing | `const padL = 100, padR = 50;` |
| 440:32 | `const 50 -> 51` | message or drawing | `const padL = 100, padR = 50;` |
| 441:22 | `- -> +` | message or drawing | `const plotW = W - padL - padR;` |
| 443:19 | `const 20 -> 21` | message or drawing | `const y = 20 + i * 30;` |
| 443:21 | `+ -> -` | message or drawing | `const y = 20 + i * 30;` |
| 443:25 | `* -> /` | message or drawing | `const y = 20 + i * 30;` |
| 443:28 | `const 30 -> 31` | message or drawing | `const y = 20 + i * 30;` |
| 444:26 | `* -> /` | message or drawing | `const w = r.sucra * plotW;` |
| 455:17 | `const 600 -> 601` | message or drawing | `const W = 600, H = 340;` |
| 455:26 | `const 340 -> 341` | message or drawing | `const W = 600, H = 340;` |
| 456:19 | `/ -> *` | message or drawing | `const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.35;` |
| 456:22 | `const 2 -> 3` | message or drawing | `const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.35;` |
| 456:34 | `const 2 -> 3` | message or drawing | `const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.35;` |
| 456:41 | `Math.min( -> Math.max(` | message or drawing | `const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.35;` |
| 456:55 | `* -> /` | message or drawing | `const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.35;` |
| 456:58 | `const 0.35 -> 0.385` | message or drawing | `const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.35;` |
| 459:23 | `/ -> *` | message or drawing | `const ang = (i / trts.length) * 2 * Math.PI - Math.PI / 2;` |
| 459:38 | `* -> /` | message or drawing | `const ang = (i / trts.length) * 2 * Math.PI - Math.PI / 2;` |
| 459:41 | `const 2 -> 3` | message or drawing | `const ang = (i / trts.length) * 2 * Math.PI - Math.PI / 2;` |
| 459:52 | `- -> +` | message or drawing | `const ang = (i / trts.length) * 2 * Math.PI - Math.PI / 2;` |
| 459:65 | `const 2 -> 3` | message or drawing | `const ang = (i / trts.length) * 2 * Math.PI - Math.PI / 2;` |
| 460:26 | `+ -> -` | message or drawing | `return { t, x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) };` |
| 460:30 | `* -> /` | message or drawing | `return { t, x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) };` |
| 468:43 | `const 0 -> 1` | message or drawing | `tally.set(key, (tally.get(key) &#124;&#124; 0) + 1);` |
| 468:45 | `+ -> -` | message or drawing | `tally.set(key, (tally.get(key) &#124;&#124; 0) + 1);` |
| 468:48 | `const 1 -> 2` | message or drawing | `tally.set(key, (tally.get(key) &#124;&#124; 0) + 1);` |
| 475:19 | `const 1 -> 2` | message or drawing | `const w = 1 + Math.log2(count + 1) * 1.2;` |
| 475:20 | `+ -> -` | message or drawing | `const w = 1 + Math.log2(count + 1) * 1.2;` |
| 475:41 | `const 1 -> 2` | message or drawing | `const w = 1 + Math.log2(count + 1) * 1.2;` |
| 475:43 | `* -> /` | message or drawing | `const w = 1 + Math.log2(count + 1) * 1.2;` |
| 475:46 | `const 1.2 -> 1.32` | message or drawing | `const w = 1 + Math.log2(count + 1) * 1.2;` |
| 497:35 | `const 0 -> 1` | result | `est[t] = i === 0 ? { est: 0, se: 0 }` |
| 497:42 | `const 0 -> 1` | result | `est[t] = i === 0 ? { est: 0, se: 0 }` |

## transitivity (`shared/transitivity-v1.js`)

| Line:column | Change | Kind | Code |
|---|---|---|---|
| 21:30 | `const 0 -> 1` | limit or setting | `if (a.length < 2) return 0;` |
| 23:62 | `- -> +` | result | `return Math.sqrt(a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (a.length - 1));` |
| 25:59 | `const 4 -> 5` | result | `function _short(v) { return String(Number(v.toPrecision(4))); }` |
| 61:36 | `> -> >=` | limit or setting | `status: positiveScale ? (cv > thr ? "flag" : "ok") : "na",` |
| 69:88 | `const 0 -> 1` | result | `var notScreened = rows.filter(function (r) { return r.status === "na" && r.range > 0; });` |
| 77:17 | `+ -> -` | message or drawing | `? (flags + " modifier" + (flags === 1 ? "" : "s") + " vary substantially across the network — transitivity is ` |
| 77:45 | `const 1 -> 2` | message or drawing | `? (flags + " modifier" + (flags === 1 ? "" : "s") + " vary substantially across the network — transitivity is ` |
| 90:49 | `const 0.5 -> 0.55` | limit or setting | `var z = input.flagZ != null ? input.flagZ : 0.5;` |
| 91:55 | `const 0.15 -> 0.165` | limit or setting | `var rel = input.flagRel != null ? input.flagRel : 0.15;` |
| 96:40 | `> -> >=` | limit or setting | `var sdRef = isNum(gv.sd) && gv.sd > 0 ? gv.sd : (isNum(tv.sd) && tv.sd > 0 ? tv.sd : null);` |
| 96:43 | `const 0 -> 1` | limit or setting | `var sdRef = isNum(gv.sd) && gv.sd > 0 ? gv.sd : (isNum(tv.sd) && tv.sd > 0 ? tv.sd : null);` |
| 96:80 | `const 0 -> 1` | limit or setting | `var sdRef = isNum(gv.sd) && gv.sd > 0 ? gv.sd : (isNum(tv.sd) && tv.sd > 0 ? tv.sd : null);` |
| 100:52 | `> -> >=` | limit or setting | `var big = stdDiff != null ? Math.abs(stdDiff) > z : (relDiff != null ? Math.abs(relDiff) > rel : false);` |
| 103:42 | `const 0 -> 1` | result | `var status = !scalable ? (diff !== 0 ? "na" : "ok") : (big ? "flag" : "ok");` |
| 106:60 | `> -> >=` | result | `stdDiff: stdDiff, relDiff: relDiff, direction: diff > 0 ? "over" : "under", status: status,` |
| 106:63 | `const 0 -> 1` | result | `stdDiff: stdDiff, relDiff: relDiff, direction: diff > 0 ? "over" : "under", status: status,` |
| 107:38 | `const 0 -> 1` | message or drawing | `note: (!scalable && diff !== 0) ? "difference present but no SD/relative scale to assess" : undefined` |
| 120:17 | `+ -> -` | message or drawing | `? (flags + " modifier" + (flags === 1 ? "" : "s") + " differ substantially from the target — the evidence may ` |
| 120:45 | `const 1 -> 2` | message or drawing | `? (flags + " modifier" + (flags === 1 ? "" : "s") + " differ substantially from the target — the evidence may ` |
