/* shared/nma-multiarm-v1.js — contrast-level NMA with the multi-arm /
 * shared-control correction the simple WLS in nma/ was missing.
 *
 * The pre-existing nma/index.html fitNMA() treated every pairwise contrast as
 * independent. For a multi-arm trial that is a UNIT-OF-ANALYSIS ERROR
 * (Cochrane Handbook §23.3.4): the contrasts of an m-arm study share a common
 * comparator arm, so they are CORRELATED. Ignoring that correlation
 * double-counts the shared arm and understates the variance.
 *
 * This module does the generalised-least-squares (GLS) fit netmeta() does:
 *   - group contrasts by study (a multi-arm study = >2 treatments / >1 row);
 *   - within each multi-arm study, recover the arm variances from the full set
 *     of pairwise contrast SEs, project ALL supplied effects onto (m-1)
 *     baseline coordinates using the covariance's adjusted edge weights,
 *     and build the within-study covariance block
 *         Var(y_{x,base}) = v_x + v_base ,  Cov(y_{x,base}, y_{x',base}) = v_base;
 *   - assemble a block-diagonal covariance V, GLS d = (XᵀV⁻¹X)⁻¹XᵀV⁻¹y;
 *   - random effects: generalised DerSimonian-Laird τ² (Jackson-White-Riley
 *     2012, the netmeta default), then V_RE = V + τ²·R where R adds τ² on the
 *     diagonal and τ²/2 on the within-multi-arm-study off-diagonals.
 *
 * Verified vs netmeta::netmeta() to ≤1e-6 (FE point/SE; RE τ², point, SE) on a
 * multi-arm fixture — see shared/tests/nma-multiarm-v1.spec.mjs.
 *
 * Pure / dependency-free. Browser (window.AlmNmaMultiarm) and Node.
 *
 * Reference: Rücker 2012 (Res Synth Methods 3:312-324); Jackson, White, Riley
 * 2012 (Stat Med 31:3805-3820); Cochrane Handbook v6.5 §23.3.4.
 */
(function (global) {
  "use strict";

  function numericalRange(where) {
    var error = new RangeError("NMA numerical range exceeded: " + where + ". No analysis was fitted.");
    error.code = "NMA_NUMERICAL_RANGE";
    return error;
  }
  function finite(value, where) {
    if (!Number.isFinite(value)) throw numericalRange(where);
    return value;
  }
  // Only numerical refusals become public failure results; programming errors still surface.
  function refuseRange(compute) {
    try { return compute(); }
    catch (error) {
      if (error.code !== "NMA_NUMERICAL_RANGE") throw error;
      return { ok: false, error: error.message };
    }
  }

  // ---- small dense linear algebra (networks are small, ≤ ~30 nodes) -------
  function zeros(r, c) { var M = new Array(r); for (var i = 0; i < r; i++) M[i] = new Array(c).fill(0); return M; }
  function matmul(A, B) {
    var m = A.length, n = A[0].length, p = B[0].length, C = zeros(m, p);
    for (var i = 0; i < m; i++) for (var j = 0; j < p; j++) { var s = 0; for (var k = 0; k < n; k++) s += A[i][k] * B[k][j]; C[i][j] = finite(s, "GLS matrix product"); }
    return C;
  }
  function transpose(A) { var m = A.length, n = A[0].length, B = zeros(n, m); for (var i = 0; i < m; i++) for (var j = 0; j < n; j++) B[j][i] = A[i][j]; return B; }
  // Singularity is judged relative to each column's own magnitude (largest |A_ri|), never against an
  // absolute 1e-13: variances of 1e-14 (SE 1e-7, a small outcome unit) or weights of 1e-14 (SE 1e7) are
  // ordinary data, and an absolute floor refused them as a "disconnected network".
  function invert(A) {
    var n = A.length, M = zeros(n, 2 * n), colScale = new Array(n).fill(0), i, j, r;
    for (i = 0; i < n; i++) { for (j = 0; j < n; j++) { M[i][j] = finite(A[i][j], "GLS covariance/design matrix"); colScale[j] = Math.max(colScale[j], Math.abs(M[i][j])); } M[i][n + i] = 1; }
    for (i = 0; i < n; i++) {
      var pivot = M[i][i], pr = i;
      for (r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(pivot)) { pivot = M[r][i]; pr = r; }
      if (!(Math.abs(pivot) > 1e-13 * colScale[i])) return null;
      if (pr !== i) { var tmp = M[i]; M[i] = M[pr]; M[pr] = tmp; }
      var inv = 1 / M[i][i];
      for (j = 0; j < 2 * n; j++) M[i][j] = finite(M[i][j] * inv, "GLS matrix inversion");
      for (r = 0; r < n; r++) if (r !== i) { var f = M[r][i]; if (f !== 0) for (j = 0; j < 2 * n; j++) M[r][j] = finite(M[r][j] - f * M[i][j], "GLS matrix inversion"); }
    }
    var Inv = zeros(n, n);
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) Inv[i][j] = M[i][n + j];
    // A nonzero pivot does not guarantee usable precision. Inverting a nearly
    // singular multi-arm covariance, then its information matrix, can silently
    // change a supplied SE. Estimate conditioning after diagonal equilibration:
    // B = D^-1 A D^-1, B^-1 = D Inv D, D_ii = sqrt(|A_ii|).
    // This guards correlation, not outcome units or unequal diagonal variances.
    // 8*n*epsilon*kappa_inf is a conservative roundoff screen, not an error
    // certificate. Refuse above a 1e-6 relative precision budget; never ridge,
    // cap, or substitute a different covariance or effect estimate.
    var scales = A.map(function (row, k) { return Math.sqrt(Math.abs(row[k])); });
    if (scales.every(function (s) { return s > 0; })) {
      var norm = 0, invNorm = 0;
      for (i = 0; i < n; i++) {
        var rowNorm = 0, invRowNorm = 0;
        for (j = 0; j < n; j++) {
          rowNorm += Math.abs(A[i][j] / scales[i] / scales[j]);
          invRowNorm += Math.abs(Inv[i][j] * scales[i] * scales[j]);
        }
        norm = Math.max(norm, rowNorm); invNorm = Math.max(invNorm, invRowNorm);
      }
      if (!(8 * n * Number.EPSILON * norm * invNorm <= 1e-6))
        throw numericalRange("ill-conditioned covariance/design matrix; insufficient numerical precision");
    }
    return Inv;
  }
  function trace(A) { var s = 0; for (var i = 0; i < A.length; i++) s += A[i][i]; return s; }

  // Residual contrasts Z (X'Z = 0): every row is compared with the K most precise linearly independent rows.
  // Working with residual contrasts avoids subtracting nearly equal inverse variances in W - WX(X'WX)^-1X'W when
  // one study has overwhelming precision. Taking the most precise rows as the reference also keeps the variance
  // of a contrast between two very precise studies apart from the much larger variance of an ordinary study; a
  // basis that ignores V mixes them, and rounding then loses the small one.
  function residualBasis(X, V) {
    var N = X.length, K = X[0].length, A = X.map(function (r) { return r.slice(); }), i, j, k;
    var order = X.map(function (r, n) { return n; }).sort(function (p, q) { return V[p][p] - V[q][q] || p - q; });
    // Column operations bring X to A with A[pivot rows] = I, so row i of X is A[i] times the pivot rows.
    var pivots = [];
    for (var o = 0; o < N && pivots.length < K; o++) {
      var row = order[o], c = -1, best = 1e-9;
      for (j = pivots.length; j < K; j++) if (Math.abs(A[row][j]) > best) { best = Math.abs(A[row][j]); c = j; }
      if (c < 0) continue;
      k = pivots.length;
      for (i = 0; i < N; i++) { var t = A[i][c]; A[i][c] = A[i][k]; A[i][k] = t; }
      var piv = A[row][k], rowValues = A[row].slice();
      for (i = 0; i < N; i++) {
        A[i][k] /= piv;
        for (j = 0; j < K; j++) if (j !== k) A[i][j] -= rowValues[j] * A[i][k];
      }
      pivots.push(row);
    }
    if (pivots.length < K) throw numericalRange("DL residual basis");
    var rest = order.filter(function (r) { return pivots.indexOf(r) < 0; }), Z = zeros(N, N - K);
    rest.forEach(function (r, col) { Z[r][col] = 1; pivots.forEach(function (p, m) { Z[p][col] = -A[r][m]; }); });
    return Z;
  }

  // Key of an unordered pair of treatments. Joining the two names with "|" gave "A" + "B|C" and "A|B" + "C" one key,
  // so a four-arm study with such names was refused as holding a duplicated comparison. The maps keyed by a label
  // have no prototype: a treatment called "__proto__" was otherwise not counted as an arm.
  function pairId(a, b) { return JSON.stringify([a, b].sort()); }

  // ---- group rows into studies; build independent baseline contrasts ------
  // rows: [{study, t1, t2, est, se}] where est is (t2 - t1) on the analysis scale.
  // Returns { studies:[{id, arms:[...], contrasts:[{to,from,est,armIdxTo,armIdxFrom}],
  //   v:{arm→var}, multiArm}], errors:[] }.
  function buildStudies(rows) {
    var byStudy = Object.create(null), order = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var id = String(r.study);
      if (!byStudy[id]) { byStudy[id] = []; order.push(id); }
      byStudy[id].push(r);
    }
    var studies = [], errors = [];
    for (var s = 0; s < order.length; s++) {
      var id2 = order[s], rs = byStudy[id2];
      var armSet = Object.create(null);
      for (var a = 0; a < rs.length; a++) { armSet[rs[a].t1] = true; armSet[rs[a].t2] = true; }
      var arms = Object.keys(armSet).sort();
      var m = arms.length;
      if (m < 2) { errors.push("study " + id2 + ": <2 arms"); continue; }

      if (m === 2) {
        // 2-arm: a single independent contrast (to - from), from = arms[0].
        var row = rs[0];
        var to = row.t2, from = row.t1, est = row.est;
        // orient to (arms[1] - arms[0]) for a stable baseline convention
        if (from !== arms[0]) { var t = to; to = from; from = t; est = -est; }
        studies.push({
          id: id2, arms: arms, multiArm: false,
          contrasts: [{ to: to, from: from, est: est, se: row.se }],
          v: null,
        });
        continue;
      }

      // m>=3: need the FULL pairwise clique to recover arm variances.
      var need = m * (m - 1) / 2;
      var pairKey = Object.create(null);
      for (var p2 = 0; p2 < rs.length; p2++) {
        var k = pairId(rs[p2].t1, rs[p2].t2);
        pairKey[k] = rs[p2];
      }
      if (Object.keys(pairKey).length < need) {
        errors.push("study " + id2 + ": multi-arm (" + m + " arms) but only " +
          Object.keys(pairKey).length + "/" + need + " pairwise contrasts present — cannot recover arm covariance");
        continue;
      }
      // s2[i][j] = se^2 of contrast between arms[i], arms[j]
      var s2 = zeros(m, m);
      var T = 0;
      for (var ii = 0; ii < m; ii++) for (var jj = ii + 1; jj < m; jj++) {
        var pr = pairKey[pairId(arms[ii], arms[jj])];
        var v = finite(pr.se * pr.se, "study variance");
        s2[ii][jj] = v; s2[jj][ii] = v; T += v;
      }
      var S = T / (m - 1);                       // Σ arm variances
      var varArm = Object.create(null);
      for (var x = 0; x < m; x++) {
        var rowsum = 0; for (var y = 0; y < m; y++) if (y !== x) rowsum += s2[x][y];
        varArm[arms[x]] = (rowsum - S) / (m - 2);
      }
      // Reduce to (m-1) baseline contrasts vs arms[0]; recover est from rows.
      var base = arms[0];
      // Covariance of the baseline contrasts implied by the SUPPLIED pairwise variances:
      //   Cov(y_{a,base}, y_{b,base}) = (s2[base][a] + s2[base][b] - s2[a][b]) / 2.
      // This is exactly what netmeta's multiarm() fits (its Laplacian pseudo-inverse
      // Lt = -C R C / 2 reproduces every supplied variance), and for variances that
      // ARE sums of arm variances it equals v_base (+ v_a on the diagonal), i.e. the
      // independent-arm block. Using it means no supplied SE is ever re-projected.
      // checkStudies() refuses any study whose variances are incompatible with
      // independent arms beyond what rounding of the supplied SEs can explain.
      var cov = zeros(m - 1, m - 1);
      for (var ca = 1; ca < m; ca++) for (var cb = 1; cb < m; cb++) {
        cov[ca - 1][cb - 1] = (s2[0][ca] + s2[0][cb] - (ca === cb ? 0 : s2[ca][cb])) / 2;
      }
      var contrasts = [];
      for (var z = 1; z < m; z++) {
        var toArm = arms[z];
        var prow = pairKey[pairId(base, toArm)];
        var estVal = prow.est;                   // est = t2 - t1
        // want (toArm - base):
        if (prow.t1 === toArm && prow.t2 === base) estVal = -estVal;       // row is (base - toArm) ⇒ flip
        else if (prow.t1 === base && prow.t2 === toArm) { /* already toArm-base */ }
        else estVal = (prow.t2 === toArm) ? estVal : -estVal;             // generic fallback
        contrasts.push({ to: toArm, from: base, est: estVal });
      }
      // Keep every accepted effect: rounded cliques need not lie exactly in
      // the baseline-contrast space. Selecting only baseline rows loses data.
      // Index -1 denotes the implicit zero baseline coordinate.
      var effects = rs.map(function (r) {
        return { from: arms.indexOf(r.t1) - 1, to: arms.indexOf(r.t2) - 1, est: r.est };
      });
      studies.push({ id: id2, arms: arms, multiArm: true, contrasts: contrasts, effects: effects, v: varArm, cov: cov, base: base });
    }
    return { studies: studies, errors: errors };
  }

  // Build the stacked design/observation/covariance for the network.
  // nonref = treatments excluding ref (column order). Returns {X,y,V,rowStudy,N,blocks}.
  function assemble(studies, treatments, ref) {
    var nonref = treatments.filter(function (t) { return t !== ref; });
    var idx = Object.create(null); nonref.forEach(function (t, k) { idx[t] = k; });
    var K = nonref.length;
    // total independent contrasts
    var N = 0; studies.forEach(function (st) { N += st.contrasts.length; });
    var X = zeros(N, K), y = new Array(N), V = zeros(N, N);
    var rowStudy = new Array(N);
    var blocks = [];          // [{start,len,multiArm}]
    var ri = 0;
    for (var s = 0; s < studies.length; s++) {
      var st = studies[s], start = ri, len = st.contrasts.length;
      for (var c = 0; c < len; c++) {
        var ct = st.contrasts[c];
        y[ri] = ct.est;
        if (ct.to !== ref) X[ri][idx[ct.to]] += 1;
        if (ct.from !== ref) X[ri][idx[ct.from]] -= 1;
        rowStudy[ri] = st.id;
        ri++;
      }
      // covariance block
      if (!st.multiArm) {
        var se = st.contrasts[0].se;
        V[start][start] = finite(se * se, "study variance");
      } else {
        for (var a = 0; a < len; a++) for (var b = 0; b < len; b++) V[start + a][start + b] = st.cov[a][b];
      }
      blocks.push({ start: start, len: len, multiArm: st.multiArm, effects: st.effects });
    }
    return { X: X, y: y, V: V, nonref: nonref, K: K, N: N, rowStudy: rowStudy, blocks: blocks };
  }

  // Compress the all-edge weighted fit into baseline coordinates without
  // discarding rounded effects. If C is the baseline covariance, C^-1 is
  // the reduced study Laplacian: edge weights are -C^-1_ij (nonbaseline
  // pairs) and its row sums (baseline pairs), as in netmeta::multiarm.
  // The projected observations are C B' W y; retain the orthogonal residual
  // contribution to Q as well. Recompute for V + tau2 R in random effects.
  function projectObservations(asm, V) {
    var y = asm.y.slice(), extraQ = 0;
    asm.blocks.forEach(function (bl) {
      if (!bl.multiArm) return;
      var C = zeros(bl.len, bl.len);
      for (var a = 0; a < bl.len; a++) for (var b = 0; b < bl.len; b++) C[a][b] = V[bl.start + a][bl.start + b];
      var W = invert(C);
      if (!W) return; // gls subsequently reports the singular covariance
      var score = new Array(bl.len).fill(0), weights = [];
      function effect(e, obs) {
        return (e.to < 0 ? 0 : obs[bl.start + e.to]) - (e.from < 0 ? 0 : obs[bl.start + e.from]);
      }
      bl.effects.forEach(function (e) {
        var w = e.from < 0 || e.to < 0 ? W[Math.max(e.from, e.to)].reduce(function (s, v) { return s + v; }, 0) : -W[e.from][e.to];
        weights.push(w);
        var r = e.est - effect(e, asm.y);
        if (e.to >= 0) score[e.to] += w * r;
        if (e.from >= 0) score[e.from] -= w * r;
      });
      // Apply a correction to the original coordinates to avoid cancellation
      // when a clique is already consistent to floating-point precision.
      for (a = 0; a < bl.len; a++) for (b = 0; b < bl.len; b++) y[bl.start + a] = finite(y[bl.start + a] + C[a][b] * score[b], "multi-arm projected effect");
      bl.effects.forEach(function (e, i) {
        var r = e.est - effect(e, y);
        extraQ = finite(extraQ + weights[i] * r * r, "multi-arm residual Q");
      });
    });
    return { y: y, extraQ: extraQ };
  }

  // GLS solve given covariance V. Returns {d, cov, Vinv}.
  function gls(X, y, V) {
    var Vinv = invert(V);
    if (!Vinv) return null;
    var Xt = transpose(X);
    var XtVi = matmul(Xt, Vinv);              // K×N
    var XtViX = matmul(XtVi, X);              // K×K
    var inv = invert(XtViX);
    if (!inv) return null;
    // Centre on a spanning tree of observed contrasts before multiplying by
    // precision weights. An exact fit then has a zero right-hand side even
    // when effects are much larger than their SEs. X is an incidence matrix.
    var offset = new Array(X[0].length).fill(null), remaining = offset.length;
    while (remaining) {
      var progress = false;
      for (var i = 0; i < X.length; i++) {
        var unknown = -1, count = 0, value = y[i];
        for (var j = 0; j < offset.length; j++) if (X[i][j]) {
          if (offset[j] === null) { unknown = j; count++; }
          else value -= X[i][j] * offset[j];
        }
        if (count === 1) {
          offset[unknown] = finite(value / X[i][unknown], "GLS centring");
          remaining--; progress = true;
        }
      }
      // Other callers use general design matrices. Any offset is valid;
      // leave coordinates not determined by these rows uncentred.
      if (!progress) { offset = offset.map(function (v) { return v === null ? 0 : v; }); break; }
    }
    var yCol = y.map(function (v, i) {
      var fitted = 0;
      for (var j = 0; j < offset.length; j++) fitted += X[i][j] * offset[j];
      return [finite(v - fitted, "centred GLS effect")];
    });
    var XtViy = matmul(XtVi, yCol);           // K×1
    var dCol = matmul(inv, XtViy);            // K×1
    var d = dCol.map(function (r, j) {
      var value = finite(offset[j] + r[0], "GLS effect");
      // Do not silently round away a correction material relative to its SE.
      if (Math.abs((value - offset[j]) - r[0]) > 1e-6 * Math.sqrt(inv[j][j]))
        throw numericalRange("numerically unresolved contrast; insufficient precision after centring");
      return value;
    });
    var residual = yCol.map(function (r, i) {
      var v = r[0];
      for (var j = 0; j < dCol.length; j++) v -= X[i][j] * dCol[j][0];
      return finite(v, "GLS residual");
    });
    return { d: d, residual: residual, cov: inv, Vinv: Vinv, XtViX: XtViX };
  }

  // Generalised DerSimonian-Laird τ² for a variance component with a known
  // within-study correlation structure R (Jackson-White-Riley 2012): a single
  // variance component tau2 added with the
  // multi-arm compound-symmetric correlation (1 on the diagonal, ρ=0.5 within
  // a multi-arm study's contrasts).
  //   Q  = (y-Xβ_FE)ᵀ W (y-Xβ_FE),  W = V_FE⁻¹
  //   P  = W − W X (XᵀWX)⁻¹ Xᵀ W       (the residual/projection weight)
  //   E[Q] = df + τ²·tr(P R)  ⇒  τ² = max(0, (Q − df)/tr(P R))
  // R = I for a network with no multi-arm trials, so tr(P R)=tr(P) and this
  // reduces to the ordinary generalised DL. For rounded multi-arm effects,
  // add the all-edge projection residual to Q; df and tr(P R) still use the
  // independent contrast space, matching netmeta's default DL estimator.
  function generalisedDL(X, y, V, feFit, blocks, extraQ) {
    var W = feFit.Vinv;                        // N×N
    var N = X.length, K = X[0].length, i, j;
    // residual
    var resid = feFit.residual;
    // Q = residᵀ W resid
    var Q = extraQ == null ? 0 : finite(extraQ, "multi-arm residual Q");
    for (var a = 0; a < N; a++) { var wr = 0; for (var b = 0; b < N; b++) wr += W[a][b] * resid[b]; Q = finite(Q + resid[a] * wr, "residual Q"); }
    var df = N - K;
    // R: 1 on diagonal, 0.5 on within-multi-arm-study off-diagonals.
    var R = zeros(N, N);
    for (i = 0; i < N; i++) R[i][i] = 1;
    if (Array.isArray(blocks)) {
      for (var bl = 0; bl < blocks.length; bl++) {
        var bk = blocks[bl];
        if (!bk.multiArm) continue;
        for (var p = 0; p < bk.len; p++) for (var q = 0; q < bk.len; q++) {
          if (p !== q) R[bk.start + p][bk.start + q] = 0.5;
        }
      }
    }
    // P = Z (Z' V Z)^-1 Z', where X'Z=0. Cyclic trace gives the same
    // generalised DL denominator without cancellation of large weights.
    var C = 0;
    if (df > 0) {
      var Z = residualBasis(X, V), Zt = transpose(Z), S = matmul(matmul(Zt, V), Z), T = matmul(matmul(Zt, R), Z);
      // Scale to unit diagonal first, so that contrasts of very different variance are inverted accurately.
      var scale = S.map(function (r, m) { return 1 / Math.sqrt(finite(r[m], "DL residual covariance")); });
      var unit = function (r, m) { return r.map(function (x, n) { return x * scale[m] * scale[n]; }); };
      var Si = invert(S.map(unit));
      if (!Si) throw numericalRange("DL residual covariance");
      C = trace(matmul(Si, T.map(unit)));
      if (!(C > 0)) throw numericalRange("DL variance denominator");
    }
    finite(C, "DL variance denominator");
    var tau2 = finite(C > 0 ? Math.max(0, (Q - df) / C) : 0, "DL tau2");
    return { tau2: tau2, Q: Q, df: df, C: C };
  }

  // Build the RE covariance: V + τ²·R, R = within-study correlation
  // (1 on diagonal, 0.5 on within-multi-arm-study off-diagonals; netmeta).
  function reCovariance(asm, tau2) {
    var N = asm.N, V = asm.V;
    var Vr = zeros(N, N);
    for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) Vr[i][j] = V[i][j];
    for (var b = 0; b < asm.blocks.length; b++) {
      var bl = asm.blocks[b];
      for (var a = 0; a < bl.len; a++) {
        Vr[bl.start + a][bl.start + a] = finite(Vr[bl.start + a][bl.start + a] + tau2, "random-effects covariance");
        if (bl.multiArm) {
          for (var c = a + 1; c < bl.len; c++) {
            Vr[bl.start + a][bl.start + c] = finite(Vr[bl.start + a][bl.start + c] + tau2 / 2, "random-effects covariance");
            Vr[bl.start + c][bl.start + a] = finite(Vr[bl.start + c][bl.start + a] + tau2 / 2, "random-effects covariance");
          }
        }
      }
    }
    return Vr;
  }

  // log|A| for a symmetric positive-definite A by Cholesky; null if A is not positive definite.
  function logDetSPD(A) {
    var n = A.length, L = zeros(n, n), ld = 0;
    for (var i = 0; i < n; i++) {
      for (var j = 0; j <= i; j++) {
        var s = A[i][j];
        for (var k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); ld += Math.log(s); }
        else L[i][j] = s / L[j][j];
      }
    }
    return ld;
  }

  // (Restricted) log-likelihood of the consistency model with covariance V + tau2*R (R as in
  // reCovariance): each study's basic contrasts with their full sampling covariance (from the arm
  // variances), as metafor rma.mv(yi, V, random = ~ comparison | study, rho = 0.5) with the exact V.
  // netmeta's own REML/ML step differs for multi-arm studies (see contrastLogLik).
  function profileLogLik(asm, tau2, restricted) {
    var Vr = reCovariance(asm, tau2);
    var proj = projectObservations(asm, Vr);
    var f = gls(asm.X, proj.y, Vr);
    if (!f) return -Infinity;
    var ldV = logDetSPD(Vr);
    if (ldV === null) return -Infinity;
    var N = asm.N, K = asm.K, rss = proj.extraQ || 0, r = new Array(N);
    for (var a = 0; a < N; a++) { r[a] = proj.y[a]; for (var k = 0; k < K; k++) r[a] -= asm.X[a][k] * f.d[k]; }
    for (a = 0; a < N; a++) for (var b = 0; b < N; b++) rss += r[a] * f.Vinv[a][b] * r[b];
    var ll = -0.5 * (ldV + rss);
    if (restricted) {
      var ldX = logDetSPD(f.XtViX);
      if (ldX === null) return -Infinity;
      ll -= 0.5 * ldX;
    }
    return ll;
  }

  // netmeta's REML/ML step for contrast data (TE, seTE only; netmeta 3.x): each study keeps only its
  // contrasts against one arm (the reference treatment when the study has it, otherwise its last
  // treatment in sorted order), and metafor rma.mv is fitted to those with V = diag(seTE^2) (the
  // covariance a multi-arm study's contrasts share through that arm is left out), mods = treatment
  // design, random = ~ factor(comparison) | studlab, rho = 0.5. So, as in netmeta, the estimate can
  // depend on the reference treatment when a multi-arm study lacks it. Sorting uses English collation,
  // as R's sort() in an English locale.
  var collate = typeof Intl !== "undefined" ? new Intl.Collator("en").compare : function (a, b) { return a < b ? -1 : a > b ? 1 : 0; };
  function contrastModel(rows, treatments, ref) {
    var nonref = treatments.filter(function (t) { return t !== ref; }), ix = Object.create(null);
    nonref.forEach(function (t, k) { ix[t] = k; });
    var byStudy = Object.create(null), order = [];
    rows.forEach(function (r) { var id = String(r.study); if (!byStudy[id]) { byStudy[id] = []; order.push(id); } byStudy[id].push(r); });
    var X = [], y = [], v = [], study = [];
    order.forEach(function (id) {
      var rs = byStudy[id], arms = Object.create(null);
      rs.forEach(function (r) { arms[r.t1] = true; arms[r.t2] = true; });
      var sorted = Object.keys(arms).sort(collate), base = arms[ref] ? ref : sorted[sorted.length - 1];
      rs.forEach(function (r) {
        if (r.t1 !== base && r.t2 !== base) return;
        var other = r.t1 === base ? r.t2 : r.t1, x = new Array(nonref.length).fill(0);
        if (ix[other] !== undefined) x[ix[other]] += 1;
        if (ix[base] !== undefined) x[ix[base]] -= 1;
        X.push(x); y.push(r.t2 === other ? r.est : -r.est); v.push(r.se * r.se); study.push(id);   // other minus base
      });
    });
    return { X: X, y: y, v: v, study: study, N: y.length, K: nonref.length };
  }
  function contrastLogLik(cm, tau2, restricted) {
    var N = cm.N, M = zeros(N, N);
    for (var i = 0; i < N; i++) for (var j = 0; j < N; j++) {
      if (i === j) M[i][i] = finite(cm.v[i] + tau2, "random-effects covariance");
      else if (cm.study[i] === cm.study[j]) M[i][j] = finite(tau2 / 2, "random-effects covariance");
    }
    var f = gls(cm.X, cm.y, M);
    if (!f) return -Infinity;
    var ldV = logDetSPD(M);
    if (ldV === null) return -Infinity;
    var r = new Array(N), rss = 0;
    for (var a = 0; a < N; a++) { r[a] = cm.y[a]; for (var k = 0; k < cm.K; k++) r[a] -= cm.X[a][k] * f.d[k]; }
    for (a = 0; a < N; a++) for (var b = 0; b < N; b++) rss += r[a] * f.Vinv[a][b] * r[b];
    var ll = -0.5 * (ldV + rss);
    if (restricted) {
      var ldX = logDetSPD(f.XtViX);
      if (ldX === null) return -Infinity;
      ll -= 0.5 * ldX;
    }
    return ll;
  }

  // REML/ML tau2: maximise the (restricted) likelihood over tau2 >= 0. A log-spaced scan brackets the
  // maximum, golden-section search refines it; tau2 = 0 is returned when the boundary is the maximum.
  function likelihoodTau2(asm, restricted, dlTau2, logLik) {
    // No degrees of freedom left: the restricted likelihood is the same for every tau2 (the search would
    // maximise rounding noise), so tau2 is 0, as DL gives.
    if (asm.N <= asm.K) return 0;
    var maxV = 0;
    for (var i = 0; i < asm.N; i++) maxV = Math.max(maxV, logLik ? asm.v[i] : asm.V[i][i]);
    // Bracket relative to the largest within-study variance only (no absolute 1 or 1e-8 floor: with SEs
    // of 1e-9 such a floor put the whole scan above the maximum and returned tau2 = 1e-18 for 6.5e-19).
    var hi = Math.max(100 * dlTau2, 100 * maxV), lo = 1e-10 * maxV;
    var ll = logLik || profileLogLik;
    var f = function (u) { return ll(asm, Math.exp(u), restricted); };
    var G = 80, ulo = Math.log(lo), uhi, best, bestV, us;
    // Scan; if the maximum sits at the upper end, raise the ceiling (x1e4) and rescan, so it never caps tau2.
    for (var expand = 0; expand < 20; expand++) {
      uhi = Math.log(hi); best = -1; bestV = -Infinity; us = [];
      for (var g = 0; g <= G; g++) {
        var u = ulo + (uhi - ulo) * g / G, v = f(u); us.push(u);
        if (v > bestV) { bestV = v; best = g; }
      }
      if (best < G) break;
      hi *= 1e4;
    }
    if (best === G) throw numericalRange((restricted ? "REML" : "ML") + " tau2 has no finite maximum");
    var f0 = ll(asm, 0, restricted);
    if (best <= 0 && f0 >= bestV) return 0;
    var a = us[Math.max(0, best - 1)], b = us[Math.min(G, best + 1)];
    var gr = (Math.sqrt(5) - 1) / 2, c = b - gr * (b - a), d = a + gr * (b - a), fc = f(c), fd = f(d);
    for (var it = 0; it < 200 && b - a > 1e-12; it++) {
      if (fc > fd) { b = d; d = c; fd = fc; c = b - gr * (b - a); fc = f(c); }
      else { a = c; c = d; fc = fd; d = a + gr * (b - a); fd = f(d); }
    }
    var uOpt = (a + b) / 2;
    if (f0 >= f(uOpt)) return 0;
    return finite(Math.exp(uOpt), (restricted ? "REML" : "ML") + " tau2");
  }

  /**
   * fit(rows, opts) — contrast-level NMA with multi-arm correction.
   *   rows: [{study, t1, t2, est, se}]   (est = t2 - t1, analysis scale)
   *   opts: { ref, model: "fe"|"re", method: "DL"|"REML"|"ML" (tau2 estimator, default "DL" as netmeta), seDecimals,
   *     likelihood: "exact" (default: each multi-arm study's full sampling covariance) | "netmeta" (REML/ML
   *     as netmeta computes them from TE/seTE: every contrast, independent sampling errors; see contrastLogLik).
   *     The two agree when no study has more than two arms. Either way the pooled estimates use the chosen
   *     tau2 with the full multi-arm covariance, as netmeta does for a given tau. }
   *   (seDecimals: decimal places the SEs were reported
   *   to; per-row r.seDecimals overrides; default inferred per study, see auditStudies)
   * Returns { ok, nonref, refTreat, d, cov, tau2, Q, df, multiArmStudies, varianceDisclosures, error }.
   * d[k]/cov are relative to refTreat (ref implicit zero), in nonref order.
   */
  function fit(rows, opts) {
    return refuseRange(function () { return fitFinite(rows, opts); });
  }
  function fitFinite(rows, opts) {
    opts = opts || {};
    if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "no contrasts" };
    // Refuse, as netmeta's chkmultiarm() does, rather than fitting a network with a study left out
    // or mis-specified: every study must supply each of its m(m-1)/2 comparisons exactly once, a
    // multi-arm study's estimates must be internally consistent (A-C = (A-B) + (B-C), tolerance 0.001,
    // netmeta's tol.multiarm). The independent-arm model additionally requires nonnegative arm
    // variances that reproduce every supplied pairwise variance up to the rounding of the supplied
    // SEs (auditStudies); within that bound the supplied SEs are used unchanged and disclosed.
    var audit = auditStudies(rows, opts), problems = audit.problems;
    if (problems.length) return { ok: false, error: "Problem" + (problems.length > 1 ? "s" : "") + " in multi-arm or duplicated studies: " + problems.join("; ") };
    var built = buildStudies(rows);
    if (built.errors.length) {
      return { ok: false, error: built.errors.join("; ") };
    }
    var treatSet = Object.create(null);
    rows.forEach(function (r) { treatSet[r.t1] = true; treatSet[r.t2] = true; });
    var treatments = Object.keys(treatSet).sort();
    var ref = opts.ref && treatSet[opts.ref] ? opts.ref : treatments[0];
    var asm = assemble(built.studies, treatments, ref);
    if (asm.N < asm.K) return { ok: false, error: "insufficient contrasts (N=" + asm.N + " < K=" + asm.K + ")" };

    var obs = projectObservations(asm, asm.V);
    var feFit = gls(asm.X, obs.y, asm.V);
    if (!feFit) return { ok: false, error: "singular design (disconnected network?)", warnings: built.errors };

    var model = (opts.model || "fe").toLowerCase();
    var method = String(opts.method || "DL").toUpperCase();
    if (method !== "DL" && method !== "REML" && method !== "ML") return { ok: false, error: "unknown tau2 method " + opts.method + " (DL, REML or ML)" };
    var tau2 = 0, Qinfo = null;
    var fitUse = feFit;
    if (model === "re" || model === "random") {
      Qinfo = generalisedDL(asm.X, obs.y, asm.V, feFit, asm.blocks, obs.extraQ);
      var likelihood = String(opts.likelihood || "exact").toLowerCase();
      if (likelihood !== "exact" && likelihood !== "netmeta") return { ok: false, error: "unknown likelihood " + opts.likelihood + " (exact or netmeta)" };
      tau2 = method === "DL" ? Qinfo.tau2
        : likelihood === "netmeta" ? likelihoodTau2(contrastModel(rows, treatments, ref), method === "REML", Qinfo.tau2, contrastLogLik)
        : likelihoodTau2(asm, method === "REML", Qinfo.tau2);
      if (tau2 > 0) {
        var Vr = reCovariance(asm, tau2);
        var reObs = projectObservations(asm, Vr);
        var reFit = gls(asm.X, reObs.y, Vr);
        if (!reFit) throw numericalRange("random-effects GLS could not be solved");
        fitUse = reFit;
      }
    } else {
      // still expose Q/df for reporting
      Qinfo = generalisedDL(asm.X, obs.y, asm.V, feFit, asm.blocks, obs.extraQ);
    }

    var multiArmStudies = built.studies.filter(function (s) { return s.multiArm; }).map(function (s) { return s.id; });
    var result = {
      ok: true,
      nonref: asm.nonref,
      refTreat: ref,
      treatments: treatments,
      d: fitUse.d,
      cov: fitUse.cov,
      tau2: tau2,
      Q: Qinfo ? Qinfo.Q : null,
      df: Qinfo ? Qinfo.df : null,
      multiArmStudies: multiArmStudies,
      warnings: built.errors,
      varianceDisclosures: audit.disclosures,
      toleranceNotes: audit.toleranceNotes,
    };
    if (opts.method != null && (model === "re" || model === "random")) result.method = method;  // only when requested
    if (opts.likelihood != null && method !== "DL" && (model === "re" || model === "random")) result.likelihood = String(opts.likelihood).toLowerCase();
    return result;
  }

  // ---- precision of a supplied SE ----------------------------------------
  // Decimal places in the shortest round-trip representation of x (JS drops trailing zeros, so
  // 0.150 reads as 2 places; auditStudies() therefore uses the largest count within a study).
  function decimalsOf(x) {
    var m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(Math.abs(x)));
    if (!m) return null;
    return Math.max(0, (m[2] ? m[2].length : 0) - (m[3] ? parseInt(m[3], 10) : 0));
  }
  function explicitDecimals(v) { return typeof v === "number" && isFinite(v) && v >= 0 && Math.floor(v) === v ? v : null; }

  // ---- netmeta chkmultiarm(): incomplete / duplicated / inconsistent studies ----
  // plus the independent-arm variance audit. Returns { problems:[string], disclosures:[{...}],
  // varianceAudit:{study: {decimals, worstRatio (largest |residual| / allowance), refused}} }.
  //
  // Variance audit for an m-arm study (m >= 4; with 3 arms v_ij = v_i + v_j is exactly
  // determined). The independent-arm model says every supplied contrast variance s2_k
  // (pair k = arms i,j) equals v_i + v_j. The recovered arm variances are the least-squares
  // solution, so the residual vector is r = (I - H) s2, H the hat matrix of the arm-incidence
  // design (closed form: H_kl = (|k n l| - 2/(m-1)) / (m-2), |k n l| = arms shared by pairs k, l).
  // A truly compatible structure has (I - H) s2_true = 0, hence r = (I - H)(s2 - s2_true).
  // An SE reported to d decimal places is within delta = 0.5 * 10^-d of the true SE, so its
  // variance is within b = 2 * se * delta + delta^2 of the true variance, and therefore
  //     |r_k| <= sum_l |(I - H)_kl| * b_l   (+ 1e-8 * max variance, the numerical allowance).
  // A residual above that bound CANNOT be explained by rounding of the supplied SEs and the study
  // is refused (it asserts a correlated-arm covariance this engine does not model). Within the
  // bound the study is fitted with its supplied SEs unchanged -- exactly what netmeta's
  // multiarm() does -- and, if the residual is nonzero, a disclosure records by how much an
  // independent-arm projection would have moved each SE (the pre-guard engine applied it silently).
  // The bound is necessary for rounding to explain the residual, not sufficient: it never refuses
  // data that rounding could explain; a study it accepts is fitted exactly as netmeta would.
  // Precision: row.seDecimals, else opts.seDecimals, else the maximum decimal places among the
  // study's SEs (one table, one reporting precision; trailing zeros are lost in parsing).
  // opts.given: the caller has checked the effects and SEs itself and wants them fitted as they are (netmeta with a large
  // tol.multiarm). Duplicated, missing, negative-variance and non-positive-definite studies are still refused.
  // Share of a multi-arm study's smallest SE above which a disagreement between its contrasts is material
  // whatever the unit (used only for notes; the accept/refuse rule is netmeta's absolute 0.001).
  var UNIT_FREE_SHARE = 0.05;
  function auditStudies(rows, opts) {
    opts = opts || {};
    var byStudy = Object.create(null), order = [], problems = [], disclosures = [], varianceAudit = Object.create(null), toleranceNotes = [];
    rows.forEach(function (r) { var id = String(r.study); if (!byStudy[id]) { byStudy[id] = []; order.push(id); } byStudy[id].push(r); });
    order.forEach(function (id) {
      var rs = byStudy[id], armSet = Object.create(null);
      rs.forEach(function (r) { armSet[r.t1] = true; armSet[r.t2] = true; });
      var arms = Object.keys(armSet).sort(), m = arms.length, seen = Object.create(null), dup = false;
      rs.forEach(function (r) { var k = pairId(r.t1, r.t2); if (seen[k]) dup = true; seen[k] = r; });
      if (dup) { problems.push("study '" + id + "' has a duplicated comparison"); return; }
      if (rs.length !== m * (m - 1) / 2) { problems.push("study '" + id + "' has an incomplete set of comparisons (" + rs.length + " of " + (m * (m - 1) / 2) + " for " + m + " arms)"); return; }
      if (m < 3) return;
      // least-squares arm means (sum zero) from the observed differences d[x][y] = arm x - arm y
      var d = zeros(m, m), s2 = zeros(m, m), rowOf = zeros(m, m), ix = Object.create(null);
      arms.forEach(function (a, i) { ix[a] = i; });
      rs.forEach(function (r) { var i = ix[r.t2], j = ix[r.t1]; d[i][j] = r.est; d[j][i] = -r.est; s2[i][j] = s2[j][i] = r.se * r.se; rowOf[i][j] = rowOf[j][i] = r; });
      var mu = arms.map(function (_, i) { var s = 0; for (var j = 0; j < m; j++) s += d[i][j]; return s / m; }), worst = 0;
      for (var i = 0; i < m; i++) for (var j = i + 1; j < m; j++) worst = Math.max(worst, Math.abs(d[i][j] - (mu[i] - mu[j])));
      // The rule is netmeta's tol.multiarm: 0.001 in OUTCOME UNITS, so the verdict depends on the unit the
      // outcome is written in. The rule is kept (it is what netmeta does); when the verdict would differ under
      // a tolerance relative to the study's own standard errors (UNIT_FREE_SHARE of its smallest SE), say so:
      // in the refusal when the study is refused, as a toleranceNote when it is fitted.
      var minSe = Infinity; rs.forEach(function (r) { minSe = Math.min(minSe, Math.abs(r.se)); });
      var share = minSe > 0 && isFinite(minSe) ? worst / minSe : NaN, pct = (100 * share).toPrecision(3);
      if (worst > 0.001 && !opts.given) {
        problems.push("study '" + id + "' has inconsistent treatment effects (A-C differs from (A-B) + (B-C) by " + worst.toPrecision(3) + ")" +
          (share <= UNIT_FREE_SHARE ? ". That is " + pct + "% of the study's smallest standard error (" + minSe.toPrecision(3) + "): the study is refused because the tolerance is 0.001 in outcome units (netmeta's tol.multiarm), and it would pass if the outcome were written in a unit with smaller numbers. Check the effects, or supply them to more decimal places" : ""));
        return;
      }
      if (share > UNIT_FREE_SHARE) toleranceNotes.push({
        study: id, verdict: "accepted", deviation: worst, smallestSe: minSe, percentOfSmallestSe: 100 * share,
        message: "Multi-arm study '" + id + "': its contrasts disagree (A-C differs from (A-B) + (B-C) by " + worst.toPrecision(3) + ", " + pct + "% of its smallest standard error, " + minSe.toPrecision(3) + "). It is accepted only because the consistency tolerance is 0.001 in outcome units (netmeta's tol.multiarm); the same study written in a unit with larger numbers would be refused. Check its effects.",
      });
      var T = 0; for (i = 0; i < m; i++) for (j = i + 1; j < m; j++) T += s2[i][j];
      var armV = new Array(m), varianceScale = 0;
      for (i = 0; i < m; i++) {
        var rsum = 0;
        for (j = 0; j < m; j++) { rsum += s2[i][j]; varianceScale = Math.max(varianceScale, s2[i][j]); }
        armV[i] = (rsum - T / (m - 1)) / (m - 2);
        if (armV[i] < 0) { problems.push("study '" + id + "': its standard errors imply a negative variance for arm '" + arms[i] + "'"); return; }
      }
      if (m === 3) return;
      // pairs, residuals, rounding allowances
      var studyDec = explicitDecimals(opts.seDecimals), inferred = 0;
      if (studyDec === null) rs.forEach(function (r) { var dd = decimalsOf(r.se); if (dd !== null) inferred = Math.max(inferred, dd); });
      var pairs = [];
      for (i = 0; i < m; i++) for (j = i + 1; j < m; j++) {
        var row = rowOf[i][j], dec = explicitDecimals(row.seDecimals);
        if (dec === null) dec = studyDec !== null ? studyDec : inferred;
        var delta = 0.5 * Math.pow(10, -dec), se = Math.abs(row.se);
        pairs.push({ i: i, j: j, dec: dec, se: row.se, s2: s2[i][j], b: 2 * se * delta + delta * delta, resid: s2[i][j] - (armV[i] + armV[j]) });
      }
      var numerical = 1e-8 * varianceScale, worstRatio = 0, worstPair = null, anyNonzero = false;
      pairs.forEach(function (pk) {
        var bound = 0;
        pairs.forEach(function (pl) {
          var overlap = (pk.i === pl.i || pk.i === pl.j ? 1 : 0) + (pk.j === pl.i || pk.j === pl.j ? 1 : 0);
          bound += Math.abs((pk === pl ? 1 : 0) - (overlap - 2 / (m - 1)) / (m - 2)) * pl.b;
        });
        pk.allowance = bound + numerical;
        if (Math.abs(pk.resid) > numerical) anyNonzero = true;
        var ratio = Math.abs(pk.resid) / pk.allowance;
        if (ratio > worstRatio) { worstRatio = ratio; worstPair = pk; }
      });
      var decs = pairs.map(function (pk) { return pk.dec; }), dMin = Math.min.apply(null, decs), dMax = Math.max.apply(null, decs);
      var stated = studyDec !== null || pairs.some(function (pk) { return explicitDecimals(rowOf[pk.i][pk.j].seDecimals) !== null; });
      var decText = (dMin === dMax ? String(dMin) : dMin + "-" + dMax);
      varianceAudit[id] = { decimals: decText, worstRatio: worstRatio, refused: worstRatio > 1 };
      if (worstRatio > 1 && !opts.given) {
        var wp = worstPair;
        problems.push("study '" + id + "': supplied variances do not fit the independent-arm covariance model beyond what rounding of the supplied SEs can explain (" +
          arms[wp.i] + " / " + arms[wp.j] + ": supplied " + wp.s2.toPrecision(6) + ", reconstructed " + (wp.s2 - wp.resid).toPrecision(6) +
          ", discrepancy " + Math.abs(wp.resid).toPrecision(3) + " exceeds the rounding allowance " + wp.allowance.toPrecision(3) +
          " for SEs reported to " + decText + " decimal place(s), " + (stated ? "as stated" : "inferred from the values") + "). Check SE precision (or state it with seDecimals) or use a correlated-arm model; no network has been fitted.");
        return;
      }
      if (!anyNonzero) return;
      // Within rounding: fitted with the supplied SEs (as netmeta multiarm()); the covariance they imply must be usable.
      var C = zeros(m - 1, m - 1);
      for (var a = 1; a < m; a++) for (var b = 1; b < m; b++) C[a - 1][b - 1] = (s2[0][a] + s2[0][b] - (a === b ? 0 : s2[a][b])) / 2;
      for (var c = 0; c < m - 1; c++) { // Cholesky positive-definiteness check
        for (var e = 0; e <= c; e++) {
          var sum = C[c][e]; for (var f = 0; f < e; f++) sum -= C[c][f] * C[e][f];
          if (c === e) {
            if (!(sum > 1e-14 * varianceScale)) { problems.push("study '" + id + "': its rounded standard errors imply a within-study covariance that is not positive definite; no network has been fitted."); return; }
            C[c][c] = Math.sqrt(sum);
          } else C[c][e] = sum / C[e][e];
        }
      }
      var changes = pairs.map(function (pk) {
        var seInd = Math.sqrt(Math.max(0, pk.s2 - pk.resid));
        return { t1: arms[pk.i], t2: arms[pk.j], se: pk.se, seIndependentArm: seInd, sePercentChange: 100 * (seInd - Math.abs(pk.se)) / Math.abs(pk.se),
          varianceDiscrepancy: pk.resid, roundingAllowance: pk.allowance, decimals: pk.dec };
      });
      var big = changes.reduce(function (x, y) { return Math.abs(y.sePercentChange) > Math.abs(x.sePercentChange) ? y : x; });
      disclosures.push({
        study: id, decimals: decText, worstRatio: worstRatio, changes: changes,
        message: "Study '" + id + "': its SEs (reported to " + decText + " decimal place(s), " + (stated ? "as stated" : "inferred from the values") + ") are not exactly compatible with independent arms, but every discrepancy is within what that rounding can explain (largest = " +
          (100 * worstRatio).toFixed(1) + "% of its rounding allowance). Fitted with the supplied SEs unchanged, as netmeta's multiarm() does; an independent-arm projection would have changed them by up to " +
          Math.abs(big.sePercentChange).toPrecision(2) + "% (" + big.t1 + " / " + big.t2 + ": SE " + big.se + " to " + big.seIndependentArm.toPrecision(6) + ").",
      });
    });
    return { problems: problems, disclosures: disclosures, varianceAudit: varianceAudit, toleranceNotes: toleranceNotes };
  }
  function checkStudies(rows, opts) { return auditStudies(rows, opts).problems; }

  // ---- distribution functions (double precision) ----
  function lgam(x) { // Lanczos (g = 7, n = 9)
    var c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgam(1 - x);
    x -= 1; var a = c[0], t = x + 7.5; for (var i = 1; i < 9; i++) a += c[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function pnormUpper(z) { // upper tail of N(0,1): erf series below 2*sqrt(2), erfc continued fraction above
    if (z < 0) return 1 - pnormUpper(-z);
    var x = z / Math.SQRT2;
    if (x < 2) { var sum = x, term = x, n = 0; do { n++; term *= -x * x / n; sum += term / (2 * n + 1); } while (Math.abs(term / (2 * n + 1)) > 1e-17 * Math.abs(sum)); return 0.5 * (1 - 2 / Math.sqrt(Math.PI) * sum); }
    var f = 0; for (var k = 80; k >= 1; k--) f = k / 2 / (x + f);
    return 0.5 * Math.exp(-x * x) / Math.sqrt(Math.PI) / (x + f);
  }
  function betacf(a, b, x) { // regularised incomplete beta continued fraction (modified Lentz)
    var TINY = 1e-300, c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < TINY) d = TINY; d = 1 / d; var h = d;
    for (var m = 1; m <= 1000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((a - 1 + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d; h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2));
      d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d;
      var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function ibeta(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgam(a + b) - lgam(a) - lgam(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function ptUpper(t, df) { // P(T > t)
    var tail = 0.5 * ibeta(df / 2, 0.5, df / (df + t * t));
    return t >= 0 ? tail : 1 - tail;
  }
  function qtUpper(p, df) { // t with P(T > t) = p, 0 < p < 0.5 (Newton on the density, bisection-safeguarded)
    var lo = 0, hi = 1, t;
    while (ptUpper(hi, df) > p) { lo = hi; hi *= 2; }
    t = (lo + hi) / 2;
    for (var it = 0; it < 200; it++) {
      var f = ptUpper(t, df) - p;
      if (f > 0) lo = t; else hi = t;
      var dens = Math.exp(lgam((df + 1) / 2) - lgam(df / 2) - 0.5 * Math.log(df * Math.PI) - (df + 1) / 2 * Math.log(1 + t * t / df));
      var tn = t + f / dens;
      if (!(tn > lo && tn < hi)) tn = (lo + hi) / 2;
      if (Math.abs(tn - t) < 1e-15 * Math.max(1, t)) { t = tn; break; }
      t = tn;
    }
    return t;
  }
  function pchisqUpper(x, df) { // regularised upper incomplete gamma Q(df/2, x/2)
    if (!(x > 0)) return 1;
    var a = df / 2, z = x / 2, gln = lgam(a), n, del, sum;
    if (z < a + 1) { var ap = a; sum = 1 / a; del = sum; for (n = 0; n < 10000; n++) { ap++; del *= z / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; } return 1 - sum * Math.exp(-z + a * Math.log(z) - gln); }
    var b = z + 1 - a, c = 1 / 1e-300, dd = 1 / b, h = dd;
    for (var i = 1; i < 10000; i++) { var an = -i * (i - a); b += 2; dd = an * dd + b; if (Math.abs(dd) < 1e-300) dd = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; dd = 1 / dd; var dl = dd * c; h *= dl; if (Math.abs(dl - 1) < 1e-17) break; }
    return Math.exp(-z + a * Math.log(z) - gln) * h;
  }
  var Z975 = 1.959963984540054;

  // I² with the Higgins–Thompson CI through H (meta::calcH / isquared), as netmeta
  function isquared(Q, df) {
    if (!(df > 0)) return { I2: null, lower: null, upper: null };
    var k = df + 1, H = Math.sqrt(Q / df), se;
    if (Q > k) se = 0.5 * (Math.log(Q) - Math.log(k - 1)) / (Math.sqrt(2 * Q) - Math.sqrt(2 * k - 3));
    else se = k > 2 ? Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) * (k - 2)))) : NaN;
    var lh = Math.log(Math.max(H, 1)), f = function (h) { return (h * h - 1) / (h * h); };
    return { I2: f(Math.exp(lh)), lower: isFinite(se) ? f(Math.max(Math.exp(lh - Z975 * se), 1)) : null, upper: isFinite(se) ? f(Math.max(Math.exp(lh + Z975 * se), 1)) : null };
  }

  // Design-based decomposition of Q (netmeta decomp.design): within designs = common-effect Q of the studies
  // of each design about that design's own (multivariate) estimate; between designs = total - within.
  function decompDesign(built, Q, df, nTreat) {
    if (nTreat <= 2) return null;
    var designs = {}, keys = [];
    // Arms are sorted; serialize the array so punctuation in names cannot merge distinct designs.
    built.studies.forEach(function (st) { var k = JSON.stringify(st.arms); if (!designs[k]) { designs[k] = []; keys.push(k); } designs[k].push(st); });
    var Qw = 0, dfw = 0;
    keys.forEach(function (k) {
      var sts = designs[k], p = sts[0].arms.length - 1;
      var blocks = sts.map(function (st) {
        var V = zeros(p, p);
        if (!st.multiArm) V[0][0] = st.contrasts[0].se * st.contrasts[0].se;
        else for (var a = 0; a < p; a++) for (var b = 0; b < p; b++) V[a][b] = st.cov[a][b];
        return { W: invert(V), y: st.contrasts.map(function (c) { return c.est; }) };
      });
      var SW = zeros(p, p), Sy = new Array(p).fill(0);
      blocks.forEach(function (bk) { for (var a = 0; a < p; a++) for (var b = 0; b < p; b++) { SW[a][b] += bk.W[a][b]; Sy[a] += bk.W[a][b] * bk.y[b]; } });
      var iSW = invert(SW), th = iSW.map(function (row) { return row.reduce(function (s, v, b) { return s + v * Sy[b]; }, 0); });
      blocks.forEach(function (bk) { var r = bk.y.map(function (v, a) { return v - th[a]; }); for (var a = 0; a < p; a++) for (var b = 0; b < p; b++) Qw += r[a] * bk.W[a][b] * r[b]; });
      dfw += (sts.length - 1) * p;
    });
    var Qb = Q - Qw, dfb = df - dfw, pv = function (q, d) { return d > 0 ? pchisqUpper(q, d) : null; };
    return { Q: [Q, Qw, Qb], df: [df, dfw, dfb], pval: [pv(Q, df), pv(Qw, dfw), pv(Qb, dfb)] };
  }

  /**
   * analyse(rows, opts) — everything netmeta::netmeta() reports for a contrast-level network (its default
   * DerSimonian–Laird τ²), as matrices indexed [i][j] = treatment i versus treatment j (i minus j), over
   * the alphabetically sorted treatments:
   *   common / random: {TE, seTE, lower, upper, pval}; predict: {lower, upper} (random effects; t with
   *   df = Q's degrees of freedom; only when df >= 2); Q, df, pvalQ, tau2, tau, I2 with CI (null when df = 0);
   *   decomp: design-based Q (total, within designs, between designs); pscore: {common, random}
   *   (netrank P-scores).
   *   opts: { randomCi: "classic" (normal, default) | "t-dist" (t with df), smallValues: "desirable" |
   *   "undesirable" (direction of benefit for P-scores; netmeta's default is "desirable"),
   *   method: "DL" (default) | "REML" | "ML" (tau2 estimator, netmeta's method.tau), likelihood: "exact" (default)
   *   | "netmeta" (REML/ML only; see fit), ref: reference treatment (netmeta's reference.group; default the first
   *   treatment; it changes nothing but likelihood "netmeta" when a multi-arm study lacks it) }.
   *   Q, I2 and the decomposition of Q do not depend on the tau2 estimator (as in netmeta).
   */
  function analyse(rows, opts) {
    return refuseRange(function () { return analyseFinite(rows, opts); });
  }
  function analyseFinite(rows, opts) {
    opts = opts || {};
    // An option this function does not know was silently read as the default: smallValues "Undesirable", "bad" or -1
    // ranked the treatments with small values desirable, the wrong way round. Unknown values are refused, as
    // netmeta's setsv() does.
    if (opts.smallValues != null && opts.smallValues !== "desirable" && opts.smallValues !== "undesirable")
      return { ok: false, error: "unknown smallValues " + JSON.stringify(opts.smallValues) + " (desirable or undesirable)" };
    var fe = fit(rows, { model: "fe", ref: opts.ref, seDecimals: opts.seDecimals, given: opts.given });   // ref matters only to netmeta's REML/ML
    if (!fe.ok) return fe;
    var method = String(opts.method || "DL").toUpperCase();
    var likelihood = method === "DL" ? null : String(opts.likelihood || "exact").toLowerCase();
    var re = fit(rows, { model: "re", ref: fe.refTreat, seDecimals: opts.seDecimals, given: opts.given, method: method, likelihood: likelihood || undefined }), df = fe.df, Q = fe.Q, tr = fe.treatments, n = tr.length;
    if (!re.ok) return re;
    var tDist = opts.randomCi === "t-dist" && df > 0, desirable = opts.smallValues !== "undesirable";
    var tq = tDist ? qtUpper(0.025, df) : Z975, tau2 = df > 0 ? re.tau2 : null;
    function league(f, isRandom) {
      var ix = Object.create(null); f.nonref.forEach(function (t, k) { ix[t] = k; });
      var M = function () { return tr.map(function () { return new Array(n).fill(null); }); };
      var o = { TE: M(), seTE: M(), lower: M(), upper: M(), pval: M() };
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
        var a = ix[tr[i]], b = ix[tr[j]], di = a === undefined ? 0 : f.d[a], dj = b === undefined ? 0 : f.d[b], v = 0;
        if (a !== undefined) v += f.cov[a][a]; if (b !== undefined) v += f.cov[b][b]; if (a !== undefined && b !== undefined) v -= 2 * f.cov[a][b];
        var te = finite(di - dj, "league effect"), se = Math.sqrt(Math.max(0, finite(v, "league variance"))), crit = isRandom && tDist ? tq : Z975;
        o.TE[i][j] = te; o.seTE[i][j] = se;
        if (i === j) continue;
        o.lower[i][j] = finite(te - crit * se, "league confidence limit"); o.upper[i][j] = finite(te + crit * se, "league confidence limit");
        o.pval[i][j] = finite(isRandom && tDist ? 2 * ptUpper(Math.abs(te / se), df) : 2 * pnormUpper(Math.abs(te / se)), "league p-value");
      }
      return o;
    }
    var common = league(fe, false), random = league(df > 0 ? re : fe, true), predict = null;
    if (df >= 2) {
      var tp = qtUpper(0.025, df);
      predict = { lower: random.TE.map(function (row) { return row.slice(); }), upper: random.TE.map(function (row) { return row.slice(); }) };
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
        if (i === j) { predict.lower[i][j] = predict.upper[i][j] = null; continue; }
        var sp = Math.sqrt(finite(random.seTE[i][j] * random.seTE[i][j] + tau2, "prediction variance"));
        predict.lower[i][j] = finite(random.TE[i][j] - tp * sp, "prediction limit"); predict.upper[i][j] = finite(random.TE[i][j] + tp * sp, "prediction limit");
      }
    }
    function pscores(L) { // netrank: mean over j != i of P(i better than j), from the two-sided p-values
      return tr.map(function (_, i) {
        var s = 0, c = 0;
        for (var j = 0; j < n; j++) {
          if (i === j || L.pval[i][j] === null || !isFinite(L.pval[i][j])) continue;
          var w = (1 + Math.sign(L.TE[i][j])) / 2, p = L.pval[i][j];
          s += desirable ? w * p / 2 + (1 - w) * (1 - p / 2) : w * (1 - p / 2) + (1 - w) * p / 2; c++;
        }
        return c ? s / c : null;
      });
    }
    var I = isquared(Q, df), built = buildStudies(rows);
    // netmeta::decomp.design uses independent baseline contrasts. With
    // rounded effects its total can differ from netmeta()'s all-edge Q.
    // Preserve that diagnostic's existing convention and compute its own Q.
    var designAsm = assemble(built.studies, tr, fe.refTreat);
    var designFit = gls(designAsm.X, designAsm.y, designAsm.V);
    var designQ = generalisedDL(designAsm.X, designAsm.y, designAsm.V, designFit, designAsm.blocks).Q;
    return {
      ok: true, treatments: tr, k: built.studies.length, m: rows.length, n: n, df: df, Q: Q,
      pvalQ: df > 0 ? pchisqUpper(Q, df) : null, tau2: tau2, tau: tau2 === null ? null : Math.sqrt(tau2), method: method, likelihood: likelihood,
      I2: I.I2, lowerI2: I.lower, upperI2: I.upper, randomCi: tDist ? "t-dist" : "classic", smallValues: desirable ? "desirable" : "undesirable",
      common: common, random: random, predict: predict, decomp: decompDesign(built, designQ, df, n),
      pscore: { common: pscores(common), random: pscores(random) }, multiArmStudies: fe.multiArmStudies,
      varianceDisclosures: fe.varianceDisclosures,
      toleranceNotes: fe.toleranceNotes || [],
    };
  }

  var api = {
    fit: fit,
    analyse: analyse,
    checkStudies: checkStudies,
    auditStudies: auditStudies,
    _decimalsOf: decimalsOf,
    buildStudies: buildStudies,
    assemble: assemble,
    gls: gls,
    generalisedDL: generalisedDL,
    _invert: invert,
    _dist: { pnormUpper: pnormUpper, ptUpper: ptUpper, qtUpper: qtUpper, pchisqUpper: pchisqUpper, isquared: isquared },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNmaMultiarm = api;
})(typeof window !== "undefined" ? window : globalThis);
