/* Notes for trim-and-fill results. The numbers of the engines are not changed here; these checks only say when a
 * result rests on something the data do not settle.
 *
 * orderCheck: studies with the same effect but different standard errors. Trim and fill sorts the studies by effect
 * with a stable sort (as metafor::trimfill and meta::trimfill do), so tied effects keep their input order, and that
 * order decides which of them are trimmed and whose mirror images are filled in. The check reruns the engine with
 * the tied rows in other orders (reversed; by SE ascending; by SE descending) and reports the range it finds.
 *   run(yi, vi) -> { k0, est }   (may throw: counted as "not calculated in that order")
 * tieCheck: see below.
 */
(function (g) {
  'use strict';
  // Groups of row indices that share an effect value and do not all share a variance.
  function tiedGroups(yi, vi) {
    var by = new Map(), out = [];
    for (var i = 0; i < yi.length; i++) { var a = by.get(yi[i]); if (a) a.push(i); else by.set(yi[i], [i]); }
    by.forEach(function (idx) { if (idx.length > 1 && idx.some(function (j) { return vi[j] !== vi[idx[0]]; })) out.push(idx); });
    return out;
  }
  // The same rows with each tied group rearranged inside the positions it already holds.
  function reorder(k, groups, arrange) {
    var perm = []; for (var i = 0; i < k; i++) perm.push(i);
    groups.forEach(function (idx) { var to = arrange(idx.slice()); idx.forEach(function (pos, j) { perm[pos] = to[j]; }); });
    return perm;
  }
  function orderCheck(yi, vi, run) {
    var groups = tiedGroups(yi, vi);
    if (!groups.length) return null;
    var k = yi.length, attempt = function (perm) {
      try { var r = run(perm.map(function (i) { return yi[i]; }), perm.map(function (i) { return vi[i]; }));
        return r && Number.isFinite(r.k0) && Number.isFinite(r.est) ? { k0: r.k0, est: r.est } : null; } catch (e) { return null; }
    };
    var identity = reorder(k, [], null), seen = [identity.join()], fits = [attempt(identity)];
    [function (a) { return a.reverse(); },
     function (a) { return a.sort(function (p, q) { return vi[p] - vi[q] || p - q; }); },
     function (a) { return a.sort(function (p, q) { return vi[q] - vi[p] || p - q; }); }].forEach(function (arrange) {
      var perm = reorder(k, groups, arrange), key = perm.join();
      if (seen.indexOf(key) < 0) { seen.push(key); fits.push(attempt(perm)); }
    });
    var ok = fits.filter(Boolean), refused = fits.length - ok.length;
    if (!ok.length) return null;
    var k0s = ok.map(function (f) { return f.k0; }), ests = ok.map(function (f) { return f.est; });
    var k0Min = Math.min.apply(null, k0s), k0Max = Math.max.apply(null, k0s), estMin = Math.min.apply(null, ests), estMax = Math.max.apply(null, ests);
    var scale = Math.max(Math.abs(estMin), Math.abs(estMax), 1e-300);
    if (k0Min === k0Max && estMax - estMin <= 1e-9 * scale && (refused === 0 || refused === fits.length)) return null;
    return { studies: groups.reduce(function (n, a) { return n + a.length; }, 0), orders: fits.length, refused: refused,
      k0Min: k0Min, k0Max: k0Max, estMin: estMin, estMax: estMax };
  }
  function num(x) { return Math.abs(x) >= 1e4 || (x !== 0 && Math.abs(x) < 1e-3) ? x.toExponential(3) : x.toFixed(4); }
  function orderText(c) {
    if (!c) return '';
    return 'Row order: ' + c.studies + ' studies share an effect value but have different standard errors. Trim and fill keeps equal effects ' +
      'in the order entered, as metafor and meta do, and here that order changes the result. Across the ' + c.orders + ' orders tried ' +
      '(as entered, tied rows reversed, tied rows sorted by standard error) k0 is ' + (c.k0Min === c.k0Max ? c.k0Min + ' in each' : c.k0Min + ' to ' + c.k0Max) +
      ' and the filled estimate is ' + num(c.estMin) + ' to ' + num(c.estMax) + (c.refused ? '; ' + c.refused + ' of them could not be calculated' : '') +
      '. The numbers shown are for the order entered.';
  }
  // tieCheck: distances from the trimmed mean that are equal within rounding. The rank-based estimators rank
  // |y_i - mean|; when two of these are equal in exact arithmetic they usually differ in the last bit in floating
  // point, and that bit then sets the ranks and k0. shown = { k0, est } as displayed; runTol() reruns the same engine
  // with such distances ranked as equal (its tieTol option) and returns { k0, est }.
  var TIE_TOL = 1e-9;
  function tieCheck(shown, runTol) {
    var alt;
    try { alt = runTol(); } catch (e) { return null; }
    if (!shown || !alt || !Number.isFinite(alt.k0) || !Number.isFinite(shown.k0) || alt.k0 === shown.k0) return null;
    return { k0: shown.k0, k0Alt: alt.k0, estAlt: alt.est };
  }
  function tieText(c) {
    if (!c) return '';
    return 'Tied distances: some studies are the same distance from the trimmed mean to within rounding error, and k0 turns on how they are ranked. ' +
      'Ranked as exactly equal, k0 would be ' + c.k0Alt + (Number.isFinite(c.estAlt) ? ' (filled estimate ' + num(c.estAlt) + ')' : '') +
      '; k0 = ' + c.k0 + ' is shown, as computed. metafor and meta are decided by rounding on such data too.';
  }
  var api = { tiedGroups: tiedGroups, orderCheck: orderCheck, orderText: orderText, TIE_TOL: TIE_TOL, tieCheck: tieCheck, tieText: tieText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlmTrimFillNotes = api;
})(typeof window !== 'undefined' ? window : globalThis);
