/* Multiplicative consistency NMA, implemented from the supplied method description.
 * Requires nma-multiarm-v1.js (load first in browsers). No data or network access.
 * est = t2 - t1. All coefficient arrays/matrices include the zero reference,
 * in treatments order. Multi-arm studies require a complete, coherent clique.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./nma-multiarm-v1.js'));
  } else {
    root.AlmNmaMultiplicative = factory(root.AlmNmaMultiarm);
  }
}(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';
  function finite(x) { return typeof x === 'number' && isFinite(x); }
  function checked(x) {
    if (!finite(x)) throw new RangeError('Numerical range exceeded; no fit returned');
    return x;
  }
  function dispersion(Q, df, floor) {
    if (!finite(Q) || Q < 0) throw new RangeError('Q must be finite and nonnegative');
    if (!finite(df) || df <= 0) throw new RangeError('No residual degrees of freedom; phi cannot be estimated');
    if (floor !== undefined && typeof floor !== 'boolean') throw new RangeError('floor must be boolean');
    var raw = checked(Q / df);
    return { phiRaw: raw, phi: floor === false ? raw : Math.max(1, raw),
      I2: Q > df ? Math.min(1 - 2.220446049250313e-16, (Q - df) / Q) : 0 };
  }
  function compareAic(delta) {
    if (!finite(delta)) throw new RangeError('AIC difference must be finite');
    var a = Math.abs(delta);
    return { preferred: a <= 3 ? 'comparable' : (delta < 0 ? 'ME' : 'RE'),
      strength: a <= 3 ? 'comparable' : (a <= 9 ? 'clear' : 'extreme') };
  }
  // Acklam inverse-normal approximation, refined centrally using a convergent
  // normal-CDF series. Normal intervals, never Student t intervals.
  function normalQuantile(p) {
    if (!finite(p) || p <= 0 || p >= 1) throw new RangeError('Normal probability must lie strictly between zero and one');
    var q, r, x;
    if (p < 0.02425 || p > 0.97575) {
      q = Math.sqrt(-2 * Math.log(p < 0.5 ? p : 1 - p));
      x = (((((-0.007784894002430293*q-0.3223964580411365)*q-2.400758277161838)*q-2.549732539343734)*q+4.374664141464968)*q+2.938163982698783) /
        ((((0.007784695709041462*q+0.3224671290700398)*q+2.445134137142996)*q+3.754408661907416)*q+1);
      if (p > 0.5) x = -x;
    } else {
      q = p - 0.5; r = q*q;
      x = (((((-39.69683028665376*r+220.9460984245205)*r-275.9285104469687)*r+138.3577518672690)*r-30.66479806614716)*r+2.506628277459239)*q /
        (((((-54.47609879822406*r+161.5858368580409)*r-155.6989798598866)*r+66.80131188771972)*r-13.28068155288572)*r+1);
    }
    if (Math.abs(x) < 5) {
      var term = x, sum = x, i;
      for (i = 3; i < 301; i += 2) {
        term *= x*x/i; sum += term;
        if (Math.abs(term) < Math.abs(sum)*1e-17) break;
      }
      var density = Math.exp(-x*x/2) / Math.sqrt(2*Math.PI);
      x -= (0.5 + sum*density - p)/density;
    }
    return checked(x);
  }
  function logdet(A) {
    var L = [], out = 0, i, j, k, s;
    for (i = 0; i < A.length; i++) {
      L[i] = [];
      for (j = 0; j <= i; j++) {
        s = A[i][j];
        for (k = 0; k < j; k++) s -= L[i][k]*L[j][k];
        if (i === j) {
          if (!(s > 0) || !finite(s)) throw new RangeError('Covariance must be positive definite');
          L[i][j] = Math.sqrt(s); out += Math.log(s);
        } else L[i][j] = checked(s/L[j][j]);
      }
    }
    return checked(out);
  }
  function residualQ(X, y, f) {
    var r = y.map(function (v, i) {
      X[i].forEach(function (x, j) { v -= x*f.d[j]; }); return checked(v);
    });
    var q = 0;
    r.forEach(function (a, i) { var wr = 0;
      r.forEach(function (b, j) { wr += f.Vinv[i][j]*b; }); q += a*wr;
    });
    if (q < 0) throw new RangeError('Numerical error in residual quadratic form');
    return checked(q);
  }
  function covarianceRE(asm, tau2) {
    var V = asm.V.map(function (r) { return r.slice(); });
    asm.blocks.forEach(function (b) {
      for (var i = 0; i < b.len; i++) for (var j = 0; j < b.len; j++) {
        V[b.start+i][b.start+j] = checked(V[b.start+i][b.start+j] + tau2*(i === j ? 1 : 0.5));
      }
    });
    return V;
  }
  function summarize(f, treatments, ref, nonref, scale, z) {
    var d = treatments.map(function (t) { return t === ref ? 0 : checked(f.d[nonref.indexOf(t)]); });
    var cov = treatments.map(function (a) { return treatments.map(function (b) {
      return a === ref || b === ref ? 0 : checked(scale*f.cov[nonref.indexOf(a)][nonref.indexOf(b)]);
    }); });
    var se = cov.map(function (r, i) { if (r[i] < 0) throw new RangeError('Negative fitted variance'); return Math.sqrt(r[i]); });
    var ci = d.map(function (v, i) { return [checked(v-z*se[i]), checked(v+z*se[i])]; });
    var contrasts = [];
    treatments.forEach(function (a, i) { treatments.forEach(function (b, j) {
      if (j <= i) return;
      var v = cov[i][i]+cov[j][j]-2*cov[i][j];
      if (v < 0) throw new RangeError('Negative contrast variance');
      var s = Math.sqrt(v), est = checked(d[j]-d[i]);
      contrasts.push({ t1:a, t2:b, est:est, se:s, ci:[checked(est-z*s),checked(est+z*s)] });
    }); });
    return { treatments:treatments.slice(), ref:ref, d:d, se:se, ci:ci, cov:cov, contrasts:contrasts };
  }
  function fit(rows, opts) {
    if (!core) throw new RangeError('Load nma-multiarm-v1.js before nma-multiplicative.js');
    opts = opts || {};
    if (!Array.isArray(rows) || !rows.length) throw new RangeError('At least one contrast is required');
    var level = opts.level === undefined ? 0.95 : opts.level;
    if (!finite(level) || level <= 0 || level >= 1) throw new RangeError('level must lie strictly between zero and one');
    var method = opts.tauMethod === undefined ? 'DL' : opts.tauMethod;
    if (method !== 'DL' && method !== 'REML') throw new RangeError('tauMethod must be DL or REML');
    if (opts.floor !== undefined && typeof opts.floor !== 'boolean') throw new RangeError('floor must be boolean');
    var ts = Object.create(null), seen = Object.create(null);
    for (var hole = 0; hole < rows.length; hole++) if (!(hole in rows) || !rows[hole] || typeof rows[hole] !== 'object') throw new RangeError('Row ' + (hole + 1) + ' is missing or not an object');
    rows = rows.map(function (r) {
      if (!r || !finite(r.est)) throw new RangeError('est must be finite');
      if (!finite(r.se) || r.se <= 0) throw new RangeError('se must be finite and greater than zero');
      if (typeof r.t1 !== 'string' || !r.t1 || typeof r.t2 !== 'string' || !r.t2 || r.t1 === r.t2)
        throw new RangeError('Treatments must be distinct nonempty strings');
      if ((typeof r.study !== 'string' && typeof r.study !== 'number') || r.study === '' || (typeof r.study === 'number' && !finite(r.study)))
        throw new RangeError('Each contrast needs a study identifier');
      ts[r.t1] = true; ts[r.t2] = true;
      return { study:String(r.study), t1:r.t1, t2:r.t2, est:r.est, se:r.se };
    });
    // Canonical input order makes accumulation deterministic under row permutations.
    rows.forEach(function (r) { if (r.t1 > r.t2) { var t=r.t1; r.t1=r.t2; r.t2=t; r.est=-r.est; } });
    rows.sort(function (a,b) {
      var x=JSON.stringify([a.study,a.t1,a.t2]), y=JSON.stringify([b.study,b.t1,b.t2]); return x<y ? -1 : (x>y ? 1 : 0);
    });
    var treatments = Object.keys(ts).sort(), ref = opts.ref === undefined ? treatments[0] : opts.ref;
    if (typeof ref !== 'string' || !ts[ref]) throw new RangeError('Unknown reference treatment');
    seen[ref] = true;
    for (var pass=0; pass<treatments.length; pass++) rows.forEach(function (r) {
      if (seen[r.t1] || seen[r.t2]) { seen[r.t1]=true; seen[r.t2]=true; }
    });
    if (Object.keys(seen).length !== treatments.length) throw new RangeError('Disconnected treatment network');
    var audit = core.auditStudies(rows);
    if (audit.problems.length) throw new RangeError(audit.problems.join('; '));
    var built = core.buildStudies(rows);
    if (built.errors.length) throw new RangeError(built.errors.join('; '));
    // The specified likelihood is on a fixed vector of independent contrasts.
    // Refuse incoherent cliques instead of introducing tau-dependent projections.
    built.studies.forEach(function (s) {
      if (!s.multiArm) return;
      var means = [0].concat(s.contrasts.map(function (c) { return c.est; }));
      var scale = Math.max.apply(null, s.effects.map(function (e) { return Math.abs(e.est); }));
      s.effects.forEach(function (e) {
        if (Math.abs(e.est-(means[e.to+1]-means[e.from+1])) > 1e-10*Math.max(scale, 1e-100))
          throw new RangeError('Multi-arm effects must form a coherent complete clique; rounded inconsistent effects are not supported');
      });
    });
    var asm = core.assemble(built.studies,treatments,ref), df = asm.N-asm.K;
    if (df <= 0) throw new RangeError('No residual degrees of freedom; phi cannot be estimated');
    logdet(asm.V);
    var fe = core.gls(asm.X,asm.y,asm.V);
    if (!fe) throw new RangeError('Singular or ill-conditioned network');
    var Q = residualQ(asm.X,asm.y,fe), disp = dispersion(Q,df,opts.floor);
    if (disp.phi === 0) throw new RangeError('Untruncated phi is zero; Gaussian likelihood is singular');
    var dl = core.generalisedDL(asm.X,asm.y,asm.V,fe,asm.blocks);
    if (!(dl.C > 0)) throw new RangeError('DL variance denominator must be positive');
    // Use the same residual Q for dispersion and DL. The dependency sums
    // fitted values in a different order; its Q can straddle df by one ulp.
    var tau2 = checked(Math.max(0, (Q-df)/dl.C));
    if (method === 'REML') {
      var rf = core.fit(rows,{ref:ref,model:'re',method:'REML',likelihood:'exact'});
      if (!rf.ok) throw new RangeError(rf.error);
      tau2 = rf.tau2;
    }
    var Vr = covarianceRE(asm,tau2), reFit = tau2 === 0 ? fe : core.gls(asm.X,asm.y,Vr);
    if (!reFit) throw new RangeError('Random-effects GLS could not be solved');
    var z = -normalQuantile((1-level)/2), out = summarize(fe,treatments,ref,asm.nonref,disp.phi,z);
    var ld = logdet(asm.V), ceTerm = ld+Q;
    var meTerm = checked(ld+asm.N*Math.log(disp.phi)+Q/disp.phi);
    var reTerm = tau2 === 0 ? ceTerm : checked(logdet(Vr)+residualQ(asm.X,asm.y,reFit));
    var delta = checked(meTerm-reTerm), labels = compareAic(delta), constant = asm.N*Math.log(2*Math.PI);
    out.ce = summarize(fe,treatments,ref,asm.nonref,1,z);
    out.re = summarize(reFit,treatments,ref,asm.nonref,1,z);
    out.phi = disp.phi; out.phiRaw = disp.phiRaw; out.I2 = disp.I2; out.Q = Q; out.df = df; out.tau2 = tau2;
    out.aic = { me:checked(2*(asm.K+1)+constant+meTerm), re:checked(2*(asm.K+1)+constant+reTerm),
      ce:checked(2*asm.K+constant+ceTerm), delta:delta, preferred:labels.preferred, strength:labels.strength };
    out.nContrasts = asm.N; out.nStudies = built.studies.length; out.level = level; out.tauMethod = method;
    out.warnings = [];
    if (opts.floor === false) out.warnings.push('Exploratory untruncated Q/df: variances may be deflated; I2 remains truncated at zero.');
    if (method === 'REML') out.warnings.push('REML uses the existing exact-covariance estimator; AIC uses the ordinary Gaussian likelihood at that estimate.');
    (audit.toleranceNotes || []).forEach(function (n) { out.warnings.push(n.message); });
    if (audit.disclosures.length) out.warnings.push('Multi-arm variance rounding accepted by the existing audit; supplied covariances retained.');
    return out;
  }
  return { fit:fit, dispersion:dispersion, compareAic:compareAic, normalQuantile:normalQuantile };
}));
