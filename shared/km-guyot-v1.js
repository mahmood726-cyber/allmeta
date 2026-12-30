/* SPDX-License-Identifier: GPL-2.0-only
 *
 * km-guyot-v1.js - part of Ahmadmeta (https://github.com/mahmood726-cyber/allmeta).
 *
 * LICENCE: THIS FILE IS LICENSED UNDER THE GNU GENERAL PUBLIC LICENSE, VERSION 2 (GPL-2.0-only), NOT under the
 * MIT licence that covers the rest of Ahmadmeta. It is a derivative work of the R package IPDfromKM:
 *
 *   IPDfromKM: Map Digitized Survival Curves Back to Individual Patient Data, version 0.1.10 (2020-10-20),
 *   by Na Liu [aut, cre], J. Jack Lee [aut, ths] and Yanhong Zhou [ctb]; https://CRAN.R-project.org/package=IPDfromKM
 *   Copyright (C) 2020 the IPDfromKM authors (Na Liu, J. Jack Lee, Yanhong Zhou). Licensed under GPL-2.
 *
 * The functions preprocess() and getIPD() below are a line-by-line JavaScript translation of IPDfromKM's
 * preprocess() and getIPD(). Translation and modifications (JavaScript port, input validation, refusals that
 * clear the previous result): Copyright (C) 2026 Mahmood Ahmad and Ahmadmeta contributors.
 *
 * This program is free software; you can redistribute it and/or modify it under the terms of the GNU General
 * Public License version 2 as published by the Free Software Foundation. This program is distributed in the hope
 * that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
 * FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details. A copy of the licence is
 * in shared/LICENSE-GPL-2.0-km-guyot (next to this file); see also NOTICE at the repository root. This file is its
 * own complete source: it is served to browsers unminified, exactly as it appears in the repository.
 */
/* km-guyot-v1.js - Guyot et al. (2012) IPD reconstruction from digitised Kaplan-Meier coordinates and an
 * at-risk table, ported line by line from R IPDfromKM 0.1.10 (preprocess() + getIPD(); GPL-2), so that the
 * browser and the R package give the same pseudo-IPD for the same inputs. Reconstructed data are pseudo-IPD:
 * always check events / median / HR against the published trial; never claim IPD-level accuracy.
 *
 * R semantics reproduced on purpose: round() is round-half-to-even; 1:ncen with a fractional ncen; quantile type 7;
 * dplyr lag/lead defaults; group_by(time) + arrange(desc(surv)) + slice(c(1, n())); a missing value in an if()
 * condition is an error (thrown here as in R). */
(function (root) {
  'use strict';

  function rRound(x) {                       // R round(x): IEC 60559 round half to even
    if (!Number.isFinite(x)) return x;
    const r = Math.round(x);
    return (Math.abs(x % 1) === 0.5) ? 2 * Math.round(x / 2) : r;
  }
  function need(v, what) {                   // R: if (NA) -> "missing value where TRUE/FALSE needed"
    if (Number.isNaN(v)) throw new Error('missing value where TRUE/FALSE needed (' + what + ')');
    return v;
  }
  function quantile7(x, p) {                 // stats::quantile(type = 7)
    const s = x.slice().sort((a, b) => a - b), n = s.length;
    const index = 1 + (n - 1) * p, lo = Math.floor(index), hi = Math.ceil(index);
    let q = s[lo - 1];
    const h = index - lo;
    if (index > lo && s[hi - 1] !== q) q = (1 - h) * q + h * s[hi - 1];
    return q;
  }

  // IPDfromKM::preprocess(dat, trisk, nrisk, totalpts, maxy)
  function preprocess(points, trisk, nrisk, totalpts, maxy) {
    if (points.length < 5) throw new Error('Not enough read in points');
    let dat = points.map(p => ({ time: p.time, surv: maxy === 100 ? p.surv / 100 : p.surv }))
      .filter(p => !Number.isNaN(p.time) && !Number.isNaN(p.surv));
    dat = dat.map((p, i) => ({ p, i })).sort((a, b) => (a.p.time - b.p.time) || (a.i - b.i)).map(o => o.p);
    const n = dat.length;
    const span = dat.map((p, i) => Math.abs(p.surv - (i === 0 ? dat[0].surv : dat[i - 1].surv)));
    const Q1 = quantile7(span, 0.25), Q3 = quantile7(span, 0.75), iqr = Q3 - Q1, k = 0.5;
    const out = span.map(x => (x <= Q1 - k * iqr) || (x >= Q3 + k * iqr));
    const take = out.map((o, i) => o && ((i === 0 ? false : out[i - 1]) === false) && (i === n - 1 ? true : out[i + 1]));
    let sub = dat.filter((p, i) => !take[i]).map(p => ({ time: p.time, surv: p.surv }));
    for (let i = 1; i < sub.length; i++) if (sub[i].surv > sub[i - 1].surv) sub[i].surv = sub[i - 1].surv;
    const distinct = (rows) => { const seen = new Set(); return rows.filter(r => { const key = r.time + '|' + r.surv; if (seen.has(key)) return false; seen.add(key); return true; }); };
    sub = distinct(sub);
    // group_by(time) %>% arrange(desc(surv), .by_group = TRUE) %>% slice(c(1, n())) %>% distinct()
    const groups = new Map();
    sub.forEach((r, i) => { if (!groups.has(r.time)) groups.set(r.time, []); groups.get(r.time).push({ r, i }); });
    let g = [];
    [...groups.keys()].sort((a, b) => a - b).forEach(t => {
      const rows = groups.get(t).sort((a, b) => (b.r.surv - a.r.surv) || (a.i - b.i)).map(o => o.r);
      g.push(rows[0], rows[rows.length - 1]);
    });
    g = distinct(g);
    g = g.filter(r => r.surv >= 0 && r.surv <= 1 && r.time >= 0);          // already in time order (stable)
    // R: if (subdat[1, 1] != 0 | subdat[1, 2] != 1) on an empty data frame is NA -> error, so IPDfromKM refuses.
    if (!g.length) need(NaN, 'no curve point inside the 0-1 survival scale');
    if (g[0].time !== 0 || g[0].surv !== 1) g.unshift({ time: 0, surv: 1 });
    g.forEach((r, i) => { r.id = i + 1; });
    let tr, nr;
    if (nrisk != null && trisk != null) {
      let nint = nrisk.length;
      while (nint > 1 && nrisk[nint - 1] === 0 && nrisk[nint - 2] === 0) nint--;
      nr = nrisk.slice(0, nint); tr = trisk.slice(0, nint);
    } else if (totalpts == null) {
      throw new Error("If there is no nrisk vector availabel, at least need to know the total patients' at the beginning.");
    } else { nr = [totalpts]; tr = [0]; }
    const locate = (x) => { let interval = 1; for (let i = 2; i <= tr.length; i++) if (x >= tr[i - 1]) interval = i; return interval; };
    g.forEach(r => { r.interval = locate(r.time); });
    const rm = [];
    g.forEach(r => {
      let row = rm.find(m => m.interval === r.interval);
      if (!row) { row = { interval: r.interval, lower: r.id, upper: r.id, trisk: tr[r.interval - 1], nrisk: nr[r.interval - 1] }; rm.push(row); }
      row.upper = r.id;
    });
    rm.sort((a, b) => a.interval - b.interval);
    const endpts = Math.max(...rm.map(m => m.trisk)) < Math.max(...tr) ? Math.min(...nr) : null;
    return { dat: g, riskmat: rm, endpts };
  }

  // IPDfromKM::getIPD(prep, armID, tot.events); arrays are 1-based (index 0 unused) to mirror the R code
  function getIPD(prep, totEvents, maxIter) {
    const cap = maxIter || 1e6;
    const dat = prep.dat, rm = prep.riskmat, endpts = prep.endpts;
    const total = dat.length, ninterval = rm.length;
    const TT = [NaN, ...dat.map(r => r.time)], SS = [NaN, ...dat.map(r => r.surv)];
    const trk = [NaN, ...rm.map(m => m.trisk)], lower = [NaN, ...rm.map(m => m.lower)], upper = [NaN, ...rm.map(m => m.upper)];
    const nrk = [NaN, ...rm.map(m => m.nrisk)];
    const ncensor = new Array(ninterval + 1).fill(0), lasti = new Array(ninterval + 1).fill(1);
    const cen = new Array(total + 1).fill(0), d = new Array(total + 1).fill(0), KM = new Array(total + 1).fill(1);
    const nhat = new Array(total + 2).fill(nrk[1] + 1);

    function estCen(ncen, i) {
      const k = upper[i] - lower[i] + 1;
      let c = new Array(k).fill(0);
      if (ncen > 0) {
        // R: 1:ncen. R's colon has floor(|to - from| + 1 + FLT_EPSILON) elements (so 1:5.999999999999999 has 6)
        // and counts DOWN from 1 when ncen < 1 (1:1e-9 is c(1, 0)).
        const FLT_EPSILON = 1.1920928955078125e-7;
        const cnt = Math.floor(Math.abs(ncen - 1) + 1 + FLT_EPSILON);
        const step = ncen >= 1 ? 1 : -1;
        const ct = [];
        // IPDfromKM assigns cen.t[j]; in R an index of 0 or below assigns nothing, so only j >= 1 adds a censoring
        for (let m = 0; m < cnt; m++) { const j = 1 + step * m; if (j < 1) continue; ct.push(TT[lower[i]] + j * (TT[upper[i]] - TT[lower[i]]) / (ncen + 1)); }
        let m = 0;
        for (let j = lower[i]; j <= upper[i]; j++) {
          if (j + 1 > total) c[m] = ct.filter(x => TT[j] <= x).length;
          else c[m] = ct.filter(x => TT[j] <= x && x < TT[j + 1]).length;
          m++;
        }
      }
      return { cen: c, ncen: c.reduce((a, b) => a + b, 0) };
    }
    function sweep(i, finalPass) {
      let las = lasti[i];
      for (let k = lower[i]; k <= upper[i]; k++) {
        if (k === 1) { d[k] = 0; KM[k] = 1; } else {
          if (need(KM[las], 'KM.hat') !== 0) d[k] = rRound(nhat[k] * (1 - (SS[k] / KM[las]))); else d[k] = 0;
          KM[k] = KM[las] * (1 - (d[k] / nhat[k]));
        }
        nhat[k + 1] = nhat[k] - d[k] - cen[k];
        if (finalPass) {
          if (need(nhat[k + 1], 'nhat') < 0) { nhat[k + 1] = 0; cen[k] = nhat[k] - d[k]; }
          if (need(d[k], 'd') !== 0) las = k;
        } else {
          if (need(d[k], 'd') !== 0) las = k;
          if (need(nhat[k + 1], 'nhat') < 0) nhat[k + 1] = 0;
        }
      }
      return las;
    }
    if (ninterval > 1) {
      let lasG;                                                // R's function-scope `las` (persists across intervals)
      for (let i = 1; i <= ninterval - 1; i++) {
        ncensor[i] = rRound(nrk[i] * SS[lower[i + 1]] / SS[lower[i]] - nrk[i + 1]);
        let iter = 0;
        while (((need(nhat[lower[i + 1]], 'nhat') > nrk[i + 1]) && (ncensor[i] < (nrk[i] - nrk[i + 1] + 1))) ||
               ((nhat[lower[i + 1]] < nrk[i + 1]) && (ncensor[i] > 0))) {
          if (++iter > cap) throw new Error('getIPD: censoring loop did not terminate in interval ' + i);
          const ec = estCen(ncensor[i], i);
          for (let j = 0; j < ec.cen.length; j++) cen[lower[i] + j] = ec.cen[j];
          ncensor[i] = ec.ncen;
          nhat[lower[i]] = nrk[i];
          lasG = sweep(i, false);
          ncensor[i] = ncensor[i] + (nhat[lower[i + 1]] - nrk[i + 1]);
        }
        nrk[i + 1] = nhat[lower[i + 1]];
        if (lasG === undefined) throw new Error("object 'las' not found");   // as R when the loop never ran
        lasti[i + 1] = lasG;
      }
    }
    if (ninterval > 1) {
      let leftd;
      if (totEvents == null) leftd = 0;
      else {
        let temp = 0; for (let k = 1; k <= upper[ninterval - 1]; k++) temp += d[k];
        leftd = totEvents - temp; leftd = leftd <= 0 ? 0 : leftd;
      }
      const mm = endpts == null ? 0 : endpts;
      let s = 0; for (let i = 1; i <= ninterval - 1; i++) s += ncensor[i];
      const mean = s / (ninterval - 1);
      const a = mean * (TT[total] - trk[ninterval]) / (trk[ninterval] - trk[ninterval - 1]);
      const b = nrk[ninterval] - mm - leftd;
      ncensor[ninterval] = (Number.isNaN(a) || Number.isNaN(b)) ? NaN : Math.min(a, b);
    } else {
      ncensor[ninterval] = totEvents == null ? 0 : nrk[ninterval] - totEvents;
    }
    const ec = estCen(need(ncensor[ninterval], 'ncensor'), ninterval);
    for (let j = 0; j < ec.cen.length; j++) cen[lower[ninterval] + j] = ec.cen[j];
    ncensor[ninterval] = ec.ncen;
    nhat[lower[ninterval]] = nrk[ninterval];
    sweep(ninterval, true);

    const ipd = [];
    for (let i = 1; i <= total; i++) {
      for (let j = 0; j < d[i]; j++) ipd.push({ time: TT[i], event: 1 });
      if (cen[i] > 0) {
        const t = i < total ? (TT[i] + TT[i + 1]) / 2 : TT[i];
        for (let j = 0; j < cen[i]; j++) ipd.push({ time: t, event: 0 });
      }
    }
    for (let j = 0; j < nhat[total + 1]; j++) ipd.push({ time: TT[total], event: 0 });
    const per = rm.map(m => {
      let ev = 0, ce = 0; for (let k = m.lower; k <= m.upper; k++) { ev += d[k]; ce += cen[k]; }
      return { trisk: m.trisk, nrisk: m.nrisk, nrisk_hat: nhat[m.lower], events: ev, censored: ce };
    });
    return { ipd, perInterval: per, points: dat.map((r, i) => ({ time: r.time, surv: r.surv, d: d[i + 1], cen: cen[i + 1] })) };
  }

  // Convenience: points [{t, s}] (s on the original scale), risk [{t, n}], totEvents (number or NaN), maxy (1 or 100)
  function reconstruct(points, risk, totEvents, maxy) {
    const pts = points.map(p => ({ time: p.t, surv: p.s }));
    const prep = risk.length > 1 ? preprocess(pts, risk.map(r => r.t), risk.map(r => r.n), null, maxy)
                                 : preprocess(pts, null, null, risk[0].n, maxy);
    return getIPD(prep, Number.isFinite(totEvents) ? totEvents : null);
  }

  // survival::survfit median (print/summary convention): first time with S < 0.5 + tol; if S equals 0.5 there
  // (within tol) and the curve later drops below it, the midpoint of that time and the next drop time.
  function medianKM(km) {
    const tol = Math.pow(2, -26);
    const keep = km.filter(p => p.s < 0.5 + tol);
    if (!keep.length) return NaN;
    if (Math.abs(keep[0].s - 0.5) < tol) {
      const j = keep.findIndex(p => p.s < keep[0].s);
      if (j >= 0) return (keep[0].t + keep[j].t) / 2;
    }
    return keep[0].t;
  }

  root.AlmKmGuyot = { preprocess, getIPD, reconstruct, medianKM, rRound };
})(typeof window !== 'undefined' ? window : globalThis);
