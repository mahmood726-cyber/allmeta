/* shared/nma-meta-regression.js -- network meta-regression.
 * netmeta 3.7-0 netmetareg(consistency=TRUE, assumption="independent"):
 * REML (default), ML, or FE. Paule-Mandel is removed: it is not a
 * netmetareg estimator.
 *
 * yi = beta[B] - beta[A] + (x-xMean) * (gamma[B] - gamma[A]).
 * Keep only study-baseline contrasts (reference if present, otherwise
 * last label in code-unit order after replacing spaces with underscores).
 * Orient retained contrasts away from that baseline, as netmetareg does.
 * Sampling V is diagonal; random effects have variance tau2 and within-
 * study correlation 0.5 in this baseline orientation.
 *
 * loglik = -0.5 * (log|Sigma| + residual' Sigma^-1 residual), with
 * -0.5 * log|X' Sigma^-1 X| added for REML. Constants independent of
 * tau2, including normal-density constants and REML's log|X'X|, are
 * omitted. FE reports the ordinary log-likelihood at tau2 = 0.
 * Coefficients and cov use the original centred design, not a scaled one.
 */
(function (global) {
  "use strict";

  function zeros(n, m) {
    var a = [], i, j;
    for (i = 0; i < n; i++) {
      a[i] = [];
      for (j = 0; j < m; j++) a[i][j] = 0;
    }
    return a;
  }
  function unit(n) {
    var a = zeros(n, n);
    for (var i = 0; i < n; i++) a[i][i] = 1;
    return a;
  }
  function finite(x) { return typeof x === "number" && isFinite(x); }
  function dot(a, b) {
    var s = 0;
    for (var i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }
  function multiply(a, b) {
    var c = zeros(a.length, b[0].length), i, j, k;
    for (i = 0; i < a.length; i++)
      for (k = 0; k < b.length; k++)
        for (j = 0; j < b[0].length; j++) c[i][j] += a[i][k] * b[k][j];
    return c;
  }
  function cross(a, b) {
    var c = zeros(a[0].length, b[0].length), i, j, k;
    for (i = 0; i < a.length; i++)
      for (j = 0; j < a[0].length; j++)
        for (k = 0; k < b[0].length; k++) c[j][k] += a[i][j] * b[i][k];
    return c;
  }
  function traceProduct(a, b) {
    var s = 0;
    for (var i = 0; i < a.length; i++)
      for (var j = 0; j < a.length; j++) s += a[i][j] * b[j][i];
    return s;
  }
  function cholesky(a) {
    var l = zeros(a.length, a.length), logdet = 0, i, j, k, s;
    for (i = 0; i < a.length; i++) {
      for (j = 0; j <= i; j++) {
        s = a[i][j];
        for (k = 0; k < j; k++) s -= l[i][k] * l[j][k];
        if (i === j) {
          if (!(s > 0) || !finite(s)) throw new Error("numerically unstable GLS covariance");
          l[i][j] = Math.sqrt(s);
          logdet += Math.log(s);
        } else l[i][j] = s / l[j][j];
      }
    }
    return { l: l, logdet: logdet };
  }
  function solve(chol, b) {
    var l = chol.l, n = l.length, x = zeros(n, b[0].length), i, j, k, s;
    for (j = 0; j < b[0].length; j++) {
      for (i = 0; i < n; i++) {
        s = b[i][j];
        for (k = 0; k < i; k++) s -= l[i][k] * x[k][j];
        x[i][j] = s / l[i][i];
      }
      for (i = n - 1; i >= 0; i--) {
        s = x[i][j];
        for (k = i + 1; k < n; k++) s -= l[k][i] * x[k][j];
        x[i][j] = s / l[i][i];
      }
    }
    return x;
  }

  // Symmetric complete-pivot elimination of X'X, with relative tolerance, on the column-equilibrated matrix
  // D^-1/2 X'X D^-1/2 (unit diagonal). Without equilibration the 1e-10 test compared the slope columns (in
  // covariate units) with the effect columns (+-1), so a covariate x 1e-6 or x 1e6 made an identifiable slope
  // (or effect) "not identifiable" [B4 C15]. noise[j] is the norm column j would have if every entry were the
  // magnitude it was computed from (|covariate| + |centre| for a slope column, 0 for an effect column): a column
  // within 1e-14 (~45 ulp) of that is rounding (a covariate constant up to 1 ulp) and counts as zero, because
  // equilibration would otherwise scale the rounding to unit norm and pass it as identifiable.
  // A design is refused only when BOTH eliminations refuse: the equilibrated one can only rescue a design the
  // unequilibrated one refused for units, never refuse one it fitted (no ulp-ratio guard separates representable
  // variation such as 1e14 -+ 1 from rounding at every offset, so the guard may only ever act on a design that was
  // already refused). The refusal names the column the unequilibrated elimination found, so every refusal keeps
  // the text it had (P28 archive: 279/279 refusal messages unchanged).
  // Test: hub/shared/tests/unit/nma-meta-regression-scale.test.mjs.
  // names(j) labels column j in the refusal (default: the independent-slope layout, d's then slopes per treatment).
  function firstDependent(a) {   // complete-pivot elimination in place; index of the first dependent column, or -1
    var d = a.length, order = [], maxDiag = 0, i, j, k, pivot, tmp;
    for (i = 0; i < d; i++) {
      order[i] = i;
      maxDiag = Math.max(maxDiag, a[i][i]);
    }
    for (k = 0; k < d; k++) {
      pivot = k;
      for (i = k + 1; i < d; i++) if (a[i][i] > a[pivot][pivot]) pivot = i;
      if (!(a[pivot][pivot] > 1e-10 * maxDiag)) return order[pivot];
      tmp = a[k]; a[k] = a[pivot]; a[pivot] = tmp;
      for (i = 0; i < d; i++) {
        tmp = a[i][k]; a[i][k] = a[i][pivot]; a[i][pivot] = tmp;
      }
      tmp = order[k]; order[k] = order[pivot]; order[pivot] = tmp;
      for (i = k + 1; i < d; i++)
        for (j = i; j < d; j++) {
          a[j][i] -= a[i][k] * a[j][k] / a[k][k];
          a[i][j] = a[j][i];
        }
    }
    return -1;
  }
  function checkRank(x, treatments, names, noise) {
    names = names || function (j) { return treatments[1 + j % (treatments.length - 1)]; };
    var raw = cross(x, x), d = raw.length, eq = zeros(d, d), s = [], i, j;
    for (i = 0; i < d; i++)
      s[i] = raw[i][i] > 0 && Math.sqrt(raw[i][i]) > 1e-14 * (noise ? noise[i] : 0) ? Math.sqrt(raw[i][i]) : 0;
    for (i = 0; i < d; i++)
      for (j = 0; j < d; j++) eq[i][j] = s[i] > 0 && s[j] > 0 ? raw[i][j] / (s[i] * s[j]) : 0;
    var former = firstDependent(raw);   // the unequilibrated check (main's); raw is consumed here, eq is a copy
    if (former < 0) return;             // nothing main fitted is refused (#829 review: 1e14 -+ 1 is 64 ulp)
    if (firstDependent(eq) < 0) return;
    throw new Error("interaction (or effect) for " + names(former) + " not identifiable from these data");
  }

  // spec: { umie: bool, common: bool }. Defaults (consistency, independent) keep the original code path.
  var NOT_ESTIMABLE = "not estimable (no events, or all events, in both arms)";
  function prepare(rows, treatments, spec) {
    spec = spec || {};
    var umie = !!spec.umie, common = !!spec.common;
    if (!Array.isArray(rows) || !rows.length) throw new Error("no rows");
    if (!Array.isArray(treatments) || treatments.length < 2) throw new Error("need >= 2 treatments");
    var index = Object.create(null), normalized = Object.create(null);
    var groups = [], groupIndex = Object.create(null), accepted = [], dropped = [];
    var parent = [], i, j, r, a, b, reason, key, g, noOutcome = [];
    for (i = 0; i < treatments.length; i++) {
      if (typeof treatments[i] !== "string" || index[treatments[i]] !== undefined)
        throw new Error("treatments must be distinct string labels");
      index[treatments[i]] = i;
      parent[i] = i;
    }
    function root(t) {
      while (parent[t] !== t) { parent[t] = parent[parent[t]]; t = parent[t]; }
      return t;
    }
    function drop(row, why) {
      dropped.push({ studyId: row.studyId, trtA: row.trtA, trtB: row.trtB, reason: why });
    }
    for (i = 0; i < rows.length; i++) {
      r = rows[i] || {};
      a = index[r.trtA]; b = index[r.trtB]; reason = "";
      if (r.notEstimable) reason = NOT_ESTIMABLE;
      else if (!finite(r.yi) || !finite(r.sei) || !finite(r.covariate))
        reason = "non-finite yi, sei, or covariate";
      else if (r.sei <= 0) reason = "sei must be positive";
      else if (a === undefined || b === undefined) reason = "unknown treatment";
      else if (a === b) reason = "trtA equals trtB";
      if (reason) {
        drop(r, reason);
        if (umie && a !== undefined && b !== undefined && a !== b && finite(r.covariate) && (!finite(r.yi) || !finite(r.sei)))
          noOutcome.push(r);
        continue;
      }
      accepted.push(r);
      parent[root(a)] = root(b);
    }
    var components = 0;
    for (i = 0; i < treatments.length; i++) if (root(i) === i) components++;
    if (components > 1) throw new Error("network is disconnected: " + components + " sub-networks");
    var refValue, varies = false;
    for (i = 0; i < accepted.length; i++) {
      r = accepted[i];
      if (r.trtA === treatments[0] || r.trtB === treatments[0]) {
        if (refValue === undefined) refValue = r.covariate;
        else if (refValue !== r.covariate) varies = true;
      }
    }
    if (umie) for (i = 0; i < treatments.length; i++) if (treatments[i].indexOf(" vs ") >= 0)
      throw new Error("treatment label '" + treatments[i] + "' contains ' vs ', which the UMIE comparison names use; rename it");
    // netmetareg applies this check to consistency models only.
    if (!umie && !varies) throw new Error("Invalid reference treatment for interaction. " +
      "Insufficient variation in observed covariate values for reference treatment.");
    for (i = 0; i < treatments.length; i++) {
      key = treatments[i].replace(/ /g, "_");
      if (normalized[key] !== undefined)
        throw new Error("Number of treatments changes after replacing whitespaces with '_'.");
      normalized[key] = i;
    }
    for (i = 0; i < accepted.length; i++) {
      r = accepted[i];
      // Missing study IDs retain the old API's independent-row behaviour.
      key = r.studyId == null ? "row:" + i : "study:" + String(r.studyId);
      if (groupIndex[key] === undefined) {
        groupIndex[key] = groups.length;
        groups.push({ rows: [], labels: [] });
      }
      g = groups[groupIndex[key]];
      g.rows.push(r);
      if (g.labels.indexOf(r.trtA) < 0) g.labels.push(r.trtA);
      if (g.labels.indexOf(r.trtB) < 0) g.labels.push(r.trtB);
    }
    // netmeta requires every study with m treatments to supply all m(m-1)/2 contrasts
    // (it refuses "Study ... has a wrong number of comparisons"); do the same.
    for (i = 0; i < groups.length; i++) {
      g = groups[i];
      var mArms = g.labels.length;
      if (g.rows.length !== mArms * (mArms - 1) / 2) {
        throw new Error("Study '" + g.rows[0].studyId + "' has a wrong number of comparisons: " + mArms +
          " treatments need " + (mArms * (mArms - 1) / 2) + " contrasts, " + g.rows.length + " supplied");
      }
      // The right COUNT is not enough: a duplicated pair can stand in for a missing one (A-B, A-B, A-C for a
      // three-arm study). (No covariate-equality rule: netmetareg fits contrasts with differing covariate
      // values, e.g. a dropped non-baseline contrast carrying another value - hub/shared/tests engine test.)
      var seenPair = Object.create(null);
      for (j = 0; j < g.rows.length; j++) {
        r = g.rows[j];
        var pk = r.trtA < r.trtB ? r.trtA + "\u0000" + r.trtB : r.trtB + "\u0000" + r.trtA;
        if (seenPair[pk]) throw new Error("Study '" + r.studyId + "' must supply each pair once: " + r.trtA + " vs " + r.trtB +
          " is given twice, so another of its " + (mArms * (mArms - 1) / 2) + " contrasts is missing");
        seenPair[pk] = true;
      }
      // netmeta (chkmultiarm, tol.multiarm = 0.001) refuses a multi-arm study whose contrasts are not consistent:
      // residual of the unweighted least-squares fit yi = theta[trtB] - theta[trtA] over the study's pairs. Without
      // this the fit used only the baseline contrasts and so depended on the reference.
      if (mArms > 2) {
        var li = Object.create(null), q = mArms - 1, M = zeros(q, q), rhs2 = zeros(q, 1), rowsX = [];
        for (j = 0; j < mArms; j++) li[g.labels[j]] = j - 1;   // first label fixed at 0
        for (j = 0; j < g.rows.length; j++) {
          r = g.rows[j];
          var xr = []; for (var c2 = 0; c2 < q; c2++) xr[c2] = 0;
          if (li[r.trtB] >= 0) xr[li[r.trtB]] += 1;
          if (li[r.trtA] >= 0) xr[li[r.trtA]] -= 1;
          rowsX.push(xr);
          for (var u2 = 0; u2 < q; u2++) {
            rhs2[u2][0] += xr[u2] * r.yi;
            for (var v2 = 0; v2 < q; v2++) M[u2][v2] += xr[u2] * xr[v2];
          }
        }
        var th = solve(cholesky(M), rhs2), worst = 0;
        for (j = 0; j < g.rows.length; j++) {
          var fitted = 0;
          for (var w2 = 0; w2 < q; w2++) fitted += rowsX[j][w2] * th[w2][0];
          worst = Math.max(worst, Math.abs(g.rows[j].yi - fitted));
        }
        if (worst > 0.001) throw new Error("Study '" + g.rows[0].studyId + "' has inconsistent treatment estimates: its " +
          mArms + " arms' contrasts do not add up (largest discrepancy " + worst.toPrecision(3) +
          "; netmeta refuses above 0.001). Check the multi-arm input.");
      }
    }
    var kept = [], blocks = [], offDiag = [], xMean = 0, xMin = Infinity, xMax = -Infinity;
    // Multi-arm studies entered as contrast rows (no arm variances): by default their retained contrasts are
    // treated as independent, as netmetareg does, and the fit then depends on the reference (the retained
    // contrasts change with it). spec.derive: take the covariance of two retained contrasts from the study's own
    // SEs, cov(y_bi, y_bj) = (v_bi + v_bj - v_ij) / 2 (= the baseline arm's variance), which removes that dependence.
    var contrastMulti = [];
    for (i = 0; i < groups.length; i++) {
      g = groups[i];
      g.labels.sort(function (u, v) {
        u = u.replace(/ /g, "_"); v = v.replace(/ /g, "_");
        return u < v ? -1 : u > v ? 1 : 0;
      });
      // UMIE (netmetareg mkIval, default directions): the study's first label has direction 0, so only its
      // contrasts have a nonzero direction difference and are kept, oriented away from it.
      var baseline = umie ? g.labels[0] :
        g.labels.indexOf(treatments[0]) >= 0 ? treatments[0] : g.labels[g.labels.length - 1];
      var block = [];
      for (j = 0; j < g.rows.length; j++) {
        r = g.rows[j];
        if (r.trtA !== baseline && r.trtB !== baseline) {
          drop(r, "multi-arm contrast not involving study baseline");
        } else {
          block.push(kept.length);
          kept.push({ row: r, sign: r.trtA === baseline ? 1 : -1 });
          xMean += r.covariate;
          xMin = Math.min(xMin, r.covariate); xMax = Math.max(xMax, r.covariate);
        }
      }
      if (block.length) {
        blocks.push(block);
        // Arm-level input: contrasts that share the baseline arm covary by that arm's sampling variance
        // (netmetareg's calcV). Contrast-level rows carry no armVar: covariance 0, as before.
        var off = 0, withVar = 0;
        for (j = 0; j < block.length; j++) if (kept[block[j]].row.armVar) withVar++;
        if (withVar && withVar !== block.length) throw new Error("Study '" + g.rows[0].studyId + "' mixes arm-level and contrast-level rows");
        if (withVar && block.length > 1) {
          off = kept[block[0]].row.armVar[baseline];
          if (!finite(off) || off < 0) throw new Error("Study '" + g.rows[0].studyId + "': no sampling variance for its baseline arm " + baseline);
        }
        if (!withVar && block.length > 1) {
          contrastMulti.push(String(g.rows[0].studyId));
          if (spec.derive) {
            var other = block.map(function (id) { var rw = kept[id].row; return rw.trtA === baseline ? rw.trtB : rw.trtA; });
            var vOf = block.map(function (id) { return kept[id].row.sei * kept[id].row.sei; });
            off = zeros(block.length, block.length);
            for (j = 0; j < block.length; j++) for (var j2 = j + 1; j2 < block.length; j2++) {
              var vij = NaN;
              for (var j3 = 0; j3 < g.rows.length; j3++) {
                var rq = g.rows[j3];
                if ((rq.trtA === other[j] && rq.trtB === other[j2]) || (rq.trtA === other[j2] && rq.trtB === other[j])) vij = rq.sei * rq.sei;
              }
              var cv = (vOf[j] + vOf[j2] - vij) / 2;
              // cv is the variance of the baseline arm; vOf - cv are the variances of the two other arms
              if (!finite(cv) || !(cv > 0) || !(vOf[j] - cv > 0) || !(vOf[j2] - cv > 0))
                throw new Error("Study '" + g.rows[0].studyId + "': its contrast standard errors are not those of one multi-arm study (" +
                  other[j] + " vs " + other[j2] + ", " + other[j] + " vs " + baseline + " and " + other[j2] + " vs " + baseline +
                  " imply an arm variance that is not positive), so the within-study covariance cannot be derived from them");
              off[j][j2] = off[j2][j] = cv;
            }
          }
        }
        offDiag.push(off);
      }
    }
    xMean /= kept.length;
    var p = treatments.length - 1, x, y = [], v = [], names, slopeKeys = null, noSlope = [], noise = [];
    // noise: see checkRank (sum of squared magnitudes per column; square-rooted before the check)
    function noiseNorms() { return noise.map(Math.sqrt); }
    if (!umie && !common) {
      x = zeros(kept.length, 2 * p);
      for (i = 0; i < 2 * p; i++) noise[i] = 0;
      for (i = 0; i < kept.length; i++) {
        r = kept[i].row; a = index[r.trtA]; b = index[r.trtB];
        var sign = kept[i].sign, xc = r.covariate - xMean, mag = Math.abs(r.covariate) + Math.abs(xMean);
        if (a > 0) { x[i][a - 1] = -sign; x[i][p + a - 1] = -sign * xc; noise[p + a - 1] += mag * mag; }
        if (b > 0) { x[i][b - 1] = sign; x[i][p + b - 1] = sign * xc; noise[p + b - 1] += mag * mag; }
        y.push(sign * r.yi); v.push(r.sei * r.sei);
      }
      checkRank(x, treatments, null, noiseNorms());
      return { x: x, y: y, v: v, blocks: blocks, offDiag: offDiag, xMean: xMean, centre: xMean, droppedRows: dropped,
        covariateObserved: { min: xMin, max: xMax }, contrastMulti: contrastMulti };
    }
    // Common slope (consistency): one interaction column, nonzero on contrasts with the reference (netmetareg
    // nonref:covar). UMIE: covariate NOT centred (the model is not invariant to its origin); independent = one
    // slope per comparison with >= 2 retained contrasts (max.ia = FALSE), common = one slope on every contrast.
    var centre = umie ? 0 : xMean;
    function compKey(k) {
      var rr = kept[k].row;
      return kept[k].sign === 1 ? rr.trtB + " vs " + rr.trtA : rr.trtA + " vs " + rr.trtB;
    }
    if (umie && !common) {
      var count = Object.create(null), allComps = [];
      for (i = 0; i < kept.length; i++) {
        key = compKey(i);
        if (count[key] === undefined) { count[key] = 0; allComps.push(key); }
        count[key]++;
      }
      // Rows without an outcome still count (netmetareg counts its data rows before rma.mv drops NA outcomes).
      var naLabels = Object.create(null);   // labels of a study's rows without an outcome (mkIval sees all its arms)
      for (i = 0; i < noOutcome.length; i++) {
        r = noOutcome[i];
        if (r.studyId == null) continue;
        key = "study:" + String(r.studyId);
        naLabels[key] = (naLabels[key] || []).concat([r.trtA, r.trtB]);
      }
      for (i = 0; i < noOutcome.length; i++) {
        r = noOutcome[i];
        var sl = [r.trtA, r.trtB], sk = r.studyId == null ? null : "study:" + String(r.studyId);
        if (sk !== null && groupIndex[sk] !== undefined) sl = sl.concat(groups[groupIndex[sk]].labels);
        if (sk !== null && naLabels[sk]) sl = sl.concat(naLabels[sk]);
        sl.sort(function (u, v) { u = u.replace(/ /g, "_"); v = v.replace(/ /g, "_"); return u < v ? -1 : u > v ? 1 : 0; });
        if (r.trtA !== sl[0] && r.trtB !== sl[0]) continue;
        key = r.trtA === sl[0] ? r.trtB + " vs " + r.trtA : r.trtA + " vs " + r.trtB;
        if (count[key] !== undefined) count[key]++;
      }
      allComps.sort();
      slopeKeys = allComps.filter(function (c) { return count[c] >= 2; });
      noSlope = allComps.filter(function (c) { return count[c] < 2; });
    } else slopeKeys = ["common"];
    var q = slopeKeys.length, slopeIndex = Object.create(null);
    for (i = 0; i < q; i++) slopeIndex[slopeKeys[i]] = i;
    x = zeros(kept.length, p + q);
    for (i = 0; i < p + q; i++) noise[i] = 0;
    for (i = 0; i < kept.length; i++) {
      r = kept[i].row; a = index[r.trtA]; b = index[r.trtB];
      var sgn = kept[i].sign, xc2 = r.covariate - centre, col, mag2 = Math.abs(r.covariate) + Math.abs(centre);
      if (a > 0) x[i][a - 1] = -sgn;
      if (b > 0) x[i][b - 1] = sgn;
      if (umie) col = common ? 0 : slopeIndex[compKey(i)];
      else col = (a === 0 || b === 0) ? 0 : undefined;
      if (col !== undefined) { x[i][p + col] = xc2; noise[p + col] += mag2 * mag2; }
      y.push(sgn * r.yi); v.push(r.sei * r.sei);
    }
    names = function (j) {
      if (j < p) return treatments[j + 1];
      return slopeKeys[j - p] === "common" ? "the common slope" : slopeKeys[j - p];
    };
    checkRank(x, treatments, names, noiseNorms());
    var comparisons = [], compPairs = Object.create(null);
    for (i = 0; i < kept.length; i++) {
      key = compKey(i);
      if (compPairs[key] === undefined) {
        comparisons.push(key);
        r = kept[i].row;
        compPairs[key] = kept[i].sign === 1 ? [r.trtB, r.trtA] : [r.trtA, r.trtB];
      }
    }
    comparisons.sort();
    return { x: x, y: y, v: v, blocks: blocks, offDiag: offDiag, xMean: xMean, centre: centre, droppedRows: dropped,
      covariateObserved: { min: xMin, max: xMax }, contrastMulti: contrastMulti,
      slopeKeys: slopeKeys, noSlope: noSlope, comparisons: comparisons, compPairs: compPairs };
  }

  // Block Cholesky solves; no full n-by-n covariance or projection inverse.
  function evaluate(x, y, v, tau2, blocks, method, offDiag) {
    var n = y.length, d = x[0].length, wx = zeros(n, d), wy = [];
    var factors = [], logdet = 0, trWC = 0, trWCWC = 0, i, j, k, h, ids;
    for (h = 0; h < blocks.length; h++) {
      ids = blocks[h];
      var m = ids.length, sigma = zeros(m, m), c = zeros(m, m), rhs = zeros(m, d + 1);
      for (i = 0; i < m; i++) {
        for (j = 0; j < m; j++) {
          c[i][j] = i === j ? 1 : 0.5;
          sigma[i][j] = tau2 * c[i][j] + (i === j ? v[ids[i]] : (offDiag ? (Array.isArray(offDiag[h]) ? offDiag[h][i][j] : offDiag[h]) : 0));
        }
        for (j = 0; j < d; j++) rhs[i][j] = x[ids[i]][j];
        rhs[i][d] = y[ids[i]];
      }
      var chol = cholesky(sigma), solved = solve(chol, rhs), wc = solve(chol, c);
      logdet += chol.logdet;
      for (i = 0; i < m; i++) {
        for (j = 0; j < d; j++) wx[ids[i]][j] = solved[i][j];
        wy[ids[i]] = solved[i][d];
        trWC += wc[i][i];
      }
      trWCWC += traceProduct(wc, wc);
      factors.push({ chol: chol, c: c });
    }
    var normal = cross(x, wx), xy = zeros(d, 1);
    for (i = 0; i < n; i++) for (j = 0; j < d; j++) xy[j][0] += x[i][j] * wy[i];
    var normalChol = cholesky(normal), coeff = solve(normalChol, xy), cov = solve(normalChol, unit(d));
    var beta = [], q = [], residual = [], Q = 0;
    for (j = 0; j < d; j++) beta[j] = coeff[j][0];
    // Solve the residual directly to avoid cancellation in Wy - WX beta.
    for (i = 0; i < n; i++) residual[i] = y[i] - dot(x[i], beta);
    for (h = 0; h < blocks.length; h++) {
      ids = blocks[h];
      var rr = ids.map(function (id) { return [residual[id]]; });
      var wrr = solve(factors[h].chol, rr);
      for (i = 0; i < ids.length; i++) {
        q[ids[i]] = wrr[i][0]; Q += residual[ids[i]] * wrr[i][0];
      }
    }
    var aMat = zeros(d, d), bMat = zeros(d, d), u = zeros(d, 1);
    var qCq = 0, zWz = 0;
    for (h = 0; h < blocks.length; h++) {
      ids = blocks[h];
      var localWX = ids.map(function (id) { return wx[id]; });
      var cwx = multiply(factors[h].c, localWX);
      var wcwx = solve(factors[h].chol, cwx);
      var aa = cross(localWX, cwx), bb = cross(cwx, wcwx);
      var qq = ids.map(function (id) { return [q[id]]; });
      var z = multiply(factors[h].c, qq), wz = solve(factors[h].chol, z);
      for (i = 0; i < ids.length; i++) {
        qCq += qq[i][0] * z[i][0]; zWz += z[i][0] * wz[i][0];
        for (j = 0; j < d; j++) u[j][0] += localWX[i][j] * z[i][0];
      }
      for (j = 0; j < d; j++) for (k = 0; k < d; k++) {
        aMat[j][k] += aa[j][k]; bMat[j][k] += bb[j][k];
      }
    }
    var ha = multiply(cov, aMat), hu = solve(normalChol, u), uHu = 0;
    for (j = 0; j < d; j++) uHu += u[j][0] * hu[j][0];
    var reml = method === "REML";
    // With a square full-rank design REML is constant in tau2.
    var saturated = reml && n === d;
    var trPC = trWC - (reml ? traceProduct(cov, aMat) : 0);
    var trPCPC = trWCWC - (reml ? 2 * traceProduct(cov, bMat) - traceProduct(ha, ha) : 0);
    return {
      beta: beta, cov: cov, Q: Q, n: n, p: d, tau2: tau2,
      loglik: -0.5 * (logdet + Q + (reml ? normalChol.logdet : 0)),
      score: saturated ? 0 : 0.5 * (qCq - trPC),
      information: saturated ? 0 : Math.max(0, 0.5 * trPCPC),
      hessian: saturated ? 0 : 0.5 * trPCPC - (zWz - uHu)
    };
  }

  // Retain the old conditional-GLS helper; optional blocks/method permit
  // direct likelihood diagnostics without adding a fixed-tau fit option.
  function _fitGLS(x, y, v, tau2, blocks, method) {
    if (!finite(tau2) || tau2 < 0) throw new Error("tau2 must be nonnegative and finite");
    blocks = blocks || y.map(function (_, i) { return [i]; });
    return evaluate(x, y, v, tau2, blocks, method || "REML");
  }

  function optimize(at, initial, v) {
    var best = initial, scale = 0, minVariance = Infinity, i, trial, iterations = 0;
    for (i = 0; i < v.length; i++) {
      scale += v[i];
      minVariance = Math.min(minVariance, v[i]);
    }
    scale /= v.length;
    // Floor of the stop rule, in the data's own variance units and never above the former absolute floor of 1.
    // The SMALLEST sampling variance, not the mean: one practically unweighted study (sei 1e8) would raise the
    // mean, and with it the tolerance, until REML/ML "converged" at tau2 = 0 (review of #583, XREV-1).
    var relScale = Math.min(1, minVariance);
    // Include zero and a broad coarse log grid before starting scoring.
    // Extend the upper tail if it is still climbing.
    for (i = -24; i <= 24; i += 2) {
      trial = at(scale * Math.pow(2, i));
      if (trial.loglik > best.loglik) best = trial;
    }
    var upper = scale * Math.pow(2, 24);
    for (i = 0; i < 30 && trial.score > 0; i++) {
      upper *= 4; trial = at(upper);
      if (trial.loglik > best.loglik) best = trial;
    }
    // Nonpositive score at zero: keep the exact boundary unless the grid found
    // a strictly higher likelihood elsewhere (guards against multimodality).
    if (initial.score <= 0 && !(best.loglik > initial.loglik + 1e-12 * Math.max(1, Math.abs(initial.loglik))))
      return { fit: initial, converged: true, iterations: 0 };
    if (best.tau2 === 0) best = initial;
    var converged = false;
    for (iterations = 1; iterations <= 200; iterations++) {
      // Relative to the data's own variance scale for every model [B4 C15]: the former absolute floor
      // 1e-14 * max(1, tau2) exceeded tau2 itself for effects in units of 1e-6, so the default REML model stopped
      // at the coarse grid and reported convergence with tau2 70% off and slope SEs 7% off.
      // Test: hub/shared/tests/unit/nma-meta-regression-scale.test.mjs.
      var tolerance = 1e-14 * Math.max(relScale, best.tau2);
      // Fisher scoring first, then observed-Newton polishing.
      var curvature = iterations > 8 && best.hessian < 0 ? -best.hessian : best.information;
      if (!(curvature > 0)) break;
      var step = best.score / curvature;
      if (Math.abs(step) <= tolerance) { converged = true; break; }
      var nextTau = Math.max(0, best.tau2 + step), accepted = false;
      for (var half = 0; half < 60; half++) {
        trial = at(nextTau);
        var gain = trial.loglik - best.loglik;
        // Near machine precision, integrate the analytic score to avoid
        // subtracting almost equal log likelihoods. This still requires
        // a nonnegative likelihood gain for every accepted step.
        if (Math.abs(gain) <= 1e-12 * Math.max(1, Math.abs(best.loglik))) {
          var mid = at((nextTau + best.tau2) / 2);
          gain = (nextTau - best.tau2) * (best.score + 4 * mid.score + trial.score) / 6;
        }
        if (gain >= 0) { accepted = true; break; }
        nextTau = (nextTau + best.tau2) / 2;
      }
      if (!accepted) break;
      var delta = Math.abs(trial.tau2 - best.tau2);
      best = trial;
      if (best.tau2 === 0 && best.score <= 0) { converged = true; break; }
      if (delta <= tolerance && Math.abs(best.score / curvature) <= tolerance) {
        converged = true; break;
      }
    }
    return { fit: best, converged: converged, iterations: Math.min(iterations, 200) };
  }

  function summary(estimate, variance) {
    var se = Math.sqrt(Math.max(0, variance)), z = 1.959963984540054;
    return { estimate: estimate, se: se, ci_lo: estimate - z * se, ci_hi: estimate + z * se };
  }
  function fit(rows, treatments, opts) {
    opts = opts || {};
    var method = opts.method == null ? "REML" : opts.method;
    if (method !== "REML" && method !== "ML" && method !== "FE")
      throw new Error("method must be REML, ML, or FE");
    var model = opts.model == null ? "consistency" : opts.model;
    var assumption = opts.assumption == null ? "independent" : opts.assumption;
    if (model !== "consistency" && model !== "umie") throw new Error("model must be consistency or umie");
    if (assumption !== "independent" && assumption !== "common") throw new Error("assumption must be independent or common");
    var umie = model === "umie", common = assumption === "common";
    var multiArmCovariance = opts.multiArmCovariance == null ? "none" : opts.multiArmCovariance;
    if (multiArmCovariance !== "none" && multiArmCovariance !== "derived") throw new Error("multiArmCovariance must be none or derived");
    var data = prepare(rows, treatments, { umie: umie, common: common, derive: multiArmCovariance === "derived" }), p = treatments.length - 1;
    // Reported only when the data hold a multi-arm study entered as contrast rows, so other fit objects are unchanged.
    function noteMultiArm(o) {
      if (data.contrastMulti.length) o.multiArmContrast = { studies: data.contrastMulti, covariance: multiArmCovariance,
        referenceDependent: multiArmCovariance === "none" };
      return o;
    }
    function at(tau2) { return evaluate(data.x, data.y, data.v, tau2, data.blocks, method, data.offDiag); }
    var fit0 = at(0);
    var result = method === "FE" ? { fit: fit0, converged: true, iterations: 0 } :
      optimize(at, fit0, data.v);
    var f = result.fit, betaSummary = Object.create(null), gammaSummary = Object.create(null);
    var predAt = Array.isArray(opts.predictAt) ? opts.predictAt : [data.xMean];
    if (!umie && !common) {
      for (var k = 0; k < p; k++) {
        betaSummary[treatments[k + 1]] = summary(f.beta[k], f.cov[k][k]);
        gammaSummary[treatments[k + 1]] = summary(f.beta[p + k], f.cov[p + k][p + k]);
      }
      var predictions = predAt.map(function (x) {
        if (!finite(x)) throw new Error("prediction covariates must be finite");
        var xc = x - data.xMean, perTreatment = Object.create(null);
        perTreatment[treatments[0]] = summary(0, 0);
        for (var j = 0; j < p; j++) {
          perTreatment[treatments[j + 1]] = summary(f.beta[j] + xc * f.beta[p + j],
            f.cov[j][j] + xc * xc * f.cov[p + j][p + j] + 2 * xc * f.cov[j][p + j]);
        }
        return { x: x, perTreatment: perTreatment };
      });
      return noteMultiArm({
        ok: true, treatments: treatments, reference: treatments[0], method: method,
        xMean: data.xMean, xRange: { min: Math.min.apply(null, predAt), max: Math.max.apply(null, predAt) },
        covariateObserved: data.covariateObserved,
        beta_at_mean: betaSummary, gamma: gammaSummary, predictions: predictions, cov: f.cov,
        tau2: f.tau2, Q: f.Q, QE: fit0.Q, QEdf: data.y.length - 2 * p,
        n: data.y.length, p: 2 * p, studies: data.blocks.length, droppedRows: data.droppedRows,
        loglik: f.loglik, converged: result.converged, iterations: result.iterations
      });
    }
    // Linear combination c'b with variance c'Vc (c sparse: index -> weight).
    function combo(c) {
      var e = 0, s2 = 0, i, j, keys = Object.keys(c).map(Number);
      for (i = 0; i < keys.length; i++) {
        e += c[keys[i]] * f.beta[keys[i]];
        for (j = 0; j < keys.length; j++) s2 += c[keys[i]] * c[keys[j]] * f.cov[keys[i]][keys[j]];
      }
      return summary(e, s2);
    }
    var tIndex = Object.create(null), q = data.slopeKeys.length, out, i2;
    for (i2 = 0; i2 < treatments.length; i2++) tIndex[treatments[i2]] = i2;
    for (i2 = 0; i2 < q; i2++) gammaSummary[data.slopeKeys[i2]] = summary(f.beta[p + i2], f.cov[p + i2][p + i2]);
    var dSummary = Object.create(null);
    for (i2 = 0; i2 < p; i2++) dSummary[treatments[i2 + 1]] = summary(f.beta[i2], f.cov[i2][i2]);
    var preds = predAt.map(function (x) {
      if (!finite(x)) throw new Error("prediction covariates must be finite");
      var xc = x - data.centre, res = { x: x }, c, j;
      if (!umie) {   // common slope: every treatment vs reference shares the slope
        res.perTreatment = Object.create(null);
        res.perTreatment[treatments[0]] = summary(0, 0);
        for (j = 0; j < p; j++) { c = {}; c[j] = 1; c[p] = xc; res.perTreatment[treatments[j + 1]] = combo(c); }
      } else {        // UMIE: effect of each slope-bearing comparison "t1 vs t2" at x
        res.perComparison = Object.create(null);
        (common ? data.comparisons : data.slopeKeys).forEach(function (key) {
          var tt = data.compPairs[key], a1 = tIndex[tt[0]], a2 = tIndex[tt[1]];
          c = {};
          if (a1 > 0) c[a1 - 1] = 1;
          if (a2 > 0) c[a2 - 1] = (c[a2 - 1] || 0) - 1;
          c[p + (common ? 0 : data.slopeKeys.indexOf(key))] = xc;
          res.perComparison[key] = combo(c);
        });
      }
      return res;
    });
    out = {
      ok: true, treatments: treatments, reference: treatments[0], method: method, model: model, assumption: assumption,
      xMean: data.xMean, xCentre: data.centre,
      covariateObserved: data.covariateObserved,
      xRange: { min: Math.min.apply(null, predAt), max: Math.max.apply(null, predAt) },
      gamma: gammaSummary, predictions: preds, cov: f.cov,
      tau2: f.tau2, Q: f.Q, QE: fit0.Q, QEdf: data.y.length - (p + q),
      n: data.y.length, p: p + q, studies: data.blocks.length, droppedRows: data.droppedRows,
      loglik: f.loglik, converged: result.converged, iterations: result.iterations
    };
    if (umie) { out.d0 = dSummary; out.noSlope = data.noSlope; out.comparisons = data.comparisons; out.comparisonPairs = data.compPairs; }
    else {
      for (i2 = 0; i2 < p; i2++) { var cm = {}; cm[i2] = 1; betaSummary[treatments[i2 + 1]] = combo(cm); }
      out.beta_at_mean = betaSummary;
    }
    return noteMultiArm(out);
  }

  // Arm-level rows -> all within-study pairwise contrasts, as meta 8.5-0 pairwise() with its defaults
  // (incr = 0.5, method.incr = "only0" applied to every arm of a study with any zero cell, allstudies = FALSE;
  // SMD as pairwise gives it: SD pooled over all arms of the study, var 1/n1 + 1/n2 + d^2 / (2 N_study)).
  // Each row also carries armVar: the per-arm sampling variance netmetareg's calcV puts off the diagonal for
  // contrasts sharing that arm. Arm i vs arm j (i before j in the study's input order) is R's treat1 = i,
  // treat2 = j, TE = f(i) - f(j); here trtB = arm i, trtA = arm j, yi = TE.
  function armsToContrasts(arms, opts) {
    opts = opts || {};
    var type = opts.type, sm = opts.sm;
    var SMS = { binary: ["OR", "RR", "RD"], continuous: ["MD", "SMD"] };
    if (!SMS[type] || SMS[type].indexOf(sm) < 0) throw new Error("summary measure " + sm + " is not available for " + type + " arm data");
    if (!Array.isArray(arms) || !arms.length) throw new Error("no arm rows");
    var studies = [], byStudy = Object.create(null), i, j, a, s;
    for (i = 0; i < arms.length; i++) {
      a = arms[i] || {};
      var sid = String(a.studyId);
      if (typeof a.treatment !== "string" || !a.treatment) throw new Error("arm " + (i + 1) + ": empty treatment label");
      if (!finite(a.covariate)) throw new Error("study '" + sid + "': covariate is missing or not a number");
      if (type === "binary") {
        if (!finite(a.n) || a.n <= 0 || Math.floor(a.n) !== a.n) throw new Error("study '" + sid + "', " + a.treatment + ": n must be a positive whole number");
        if (!finite(a.events) || a.events < 0 || a.events > a.n || Math.floor(a.events) !== a.events)
          throw new Error("study '" + sid + "', " + a.treatment + ": events must be a whole number from 0 to n");
      } else {
        if (!finite(a.n) || a.n < 2 || Math.floor(a.n) !== a.n) throw new Error("study '" + sid + "', " + a.treatment + ": n must be a whole number >= 2");
        if (!finite(a.mean)) throw new Error("study '" + sid + "', " + a.treatment + ": mean is missing or not a number");
        if (!finite(a.sd) || a.sd <= 0) throw new Error("study '" + sid + "', " + a.treatment + ": sd must be positive");
      }
      if (byStudy[sid] === undefined) { byStudy[sid] = studies.length; studies.push({ id: a.studyId, arms: [] }); }
      s = studies[byStudy[sid]];
      for (j = 0; j < s.arms.length; j++) if (s.arms[j].treatment === a.treatment)
        throw new Error("study '" + sid + "' gives treatment " + a.treatment + " twice");
      if (s.arms.length && s.arms[0].covariate !== a.covariate)
        throw new Error("study '" + sid + "': the covariate must be the same in every arm of a study (" + s.arms[0].covariate + " vs " + a.covariate + ")");
      s.arms.push(a);
    }
    var rows = [], excluded = [];
    for (i = 0; i < studies.length; i++) {
      s = studies[i];
      var m = s.arms.length;
      if (m < 2) { excluded.push({ studyId: s.id, reason: "study has a single arm" }); continue; }
      var armVar = Object.create(null), incr = 0, sp = 0, N = 0, df = 0, k;
      if (type === "binary") {
        for (k = 0; k < m; k++) if (s.arms[k].events === 0 || s.arms[k].events === s.arms[k].n) incr = 0.5;
        for (k = 0; k < m; k++) {
          var e = s.arms[k].events, n = s.arms[k].n, pk = (e + incr) / (n + 2 * incr), nk = n + 2 * incr;
          armVar[s.arms[k].treatment] = sm === "OR" ? 1 / (e + incr) + 1 / (n - e + incr) :
            sm === "RR" ? (1 - pk) / (nk * pk) : pk * (1 - pk) / nk;
        }
      } else {
        for (k = 0; k < m; k++) {
          N += s.arms[k].n; df += s.arms[k].n - 1; sp += (s.arms[k].n - 1) * s.arms[k].sd * s.arms[k].sd;
          armVar[s.arms[k].treatment] = sm === "MD" ? s.arms[k].sd * s.arms[k].sd / s.arms[k].n : 1 / s.arms[k].n;
        }
        sp = Math.sqrt(sp / df);
      }
      var studyRows = [], bad = [];
      for (j = 0; j < m; j++) for (k = j + 1; k < m; k++) {
        var A1 = s.arms[j], A2 = s.arms[k], te, var2;
        if (type === "binary") {
          var e1 = A1.events, n1 = A1.n, e2 = A2.events, n2 = A2.n;
          // OR: no events or all events in both arms is not estimable; RR only the former (metabin keeps all events);
          // RD keeps both (allstudies = FALSE in meta 8.5-0 pairwise()).
          var allev = e1 === n1 && e2 === n2;
          if ((sm !== "RD" && e1 === 0 && e2 === 0) || (sm === "OR" && allev)) { bad.push(A1.treatment + " vs " + A2.treatment); continue; }
          if (sm === "OR") {
            te = Math.log((e1 + incr) * (n2 - e2 + incr) / ((n1 - e1 + incr) * (e2 + incr)));
            var2 = 1 / (e1 + incr) + 1 / (n1 - e1 + incr) + 1 / (e2 + incr) + 1 / (n2 - e2 + incr);
          } else if (sm === "RR") {
            te = Math.log(((e1 + incr) / (n1 + incr)) / ((e2 + incr) / (n2 + incr)));
            // metabin: events are not incremented in the variance when both arms have all events
            var2 = 1 / (e1 + (allev ? 0 : incr)) - 1 / (n1 + incr) + 1 / (e2 + (allev ? 0 : incr)) - 1 / (n2 + incr);
          } else {
            var q1 = (e1 + incr) / (n1 + 2 * incr), q2 = (e2 + incr) / (n2 + 2 * incr);
            te = e1 / n1 - e2 / n2;
            var2 = q1 * (1 - q1) / (n1 + 2 * incr) + q2 * (1 - q2) / (n2 + 2 * incr);
          }
        } else if (sm === "MD") {
          te = A1.mean - A2.mean;
          var2 = A1.sd * A1.sd / A1.n + A2.sd * A2.sd / A2.n;
        } else {
          te = (A1.mean - A2.mean) / sp;
          var2 = 1 / A1.n + 1 / A2.n + te * te / (2 * N);
        }
        if (!finite(te) || !(var2 > 0) || !finite(var2)) { bad.push(A1.treatment + " vs " + A2.treatment); continue; }
        studyRows.push({ studyId: s.id, trtA: A2.treatment, trtB: A1.treatment, yi: te, sei: Math.sqrt(var2),
          covariate: A1.covariate, armVar: armVar });
      }
      if (bad.length && m > 2 && bad.length < m * (m - 1) / 2)
        throw new Error("study '" + s.id + "': " + bad.join(", ") + " cannot be estimated with " + sm +
          " (no events, or all events, in both arms); a multi-arm study needs every pair, so it is refused");
      if (bad.length) {
        // Kept as a row without an outcome: netmetareg's data keep it (NA TE), and UMIE counts it per comparison.
        excluded.push({ studyId: s.id, reason: "both arms have no events (or all events): " + sm + " not estimable" });
        // (a multi-arm study is here only when EVERY pair is non-estimable: netmeta then drops all of them)
        for (j = 0; j < m; j++) for (k = j + 1; k < m; k++)
          rows.push({ studyId: s.id, trtA: s.arms[k].treatment, trtB: s.arms[j].treatment, yi: NaN, sei: NaN,
            covariate: s.arms[0].covariate, notEstimable: true });
        continue;
      }
      for (j = 0; j < studyRows.length; j++) rows.push(studyRows[j]);
    }
    if (!rows.some(function (r) { return !r.notEstimable; })) throw new Error("no estimable contrasts in the arm data");
    return { rows: rows, excluded: excluded };
  }

  var api = { fit: fit, _fitGLS: _fitGLS, armsToContrasts: armsToContrasts };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNmaMetaReg = api;
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
