/* lnM: log magnitude of a two-group mean difference.
 * Method: Nakagawa S, et al. (2026) A New Effect Size for Meta-Analysis of Magnitude: lnM. Ecology Letters.
 * https://doi.org/10.1111/ele.70428. Equation numbers below are those of the paper.
 * Written from the paper's equations; no code from the authors' repository or orchaRd is included.
 * No DOM access: works as a browser script (window.AlmLnM) and with require() in node. */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AlmLnM = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const Z975 = 1.959963984540054;
  const DEFAULTS = { draws: 10000, seed: 20260428, maxTried: 2000000, minValid: 1000, point: "paper" };
  const MAX_ROWS = 500;

  // ---------- seeded random numbers: sfc32, polar normal, Marsaglia-Tsang gamma ----------
  function hash32(text, seed) {                       // FNV-1a, then an avalanche step
    let h = (2166136261 ^ (seed >>> 0)) >>> 0;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }
  function makeRng(key, seed) {
    let a = hash32(key, seed), b = hash32(key + "|b", seed), c = hash32(key + "|c", seed), d = 1;
    function uniform() {                              // in (0, 1), never 0 or 1
      const t = (((a + b) | 0) + d) | 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = ((c << 21) | (c >>> 11));
      c = (c + t) | 0;
      return ((t >>> 0) + 0.5) / 4294967296;
    }
    for (let i = 0; i < 16; i++) uniform();
    let spare = 0, have = false;
    function normal() {
      if (have) { have = false; return spare; }
      let u, v, s;
      do { u = 2 * uniform() - 1; v = 2 * uniform() - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
      const f = Math.sqrt(-2 * Math.log(s) / s);
      spare = v * f; have = true;
      return u * f;
    }
    function chisq(df) {
      const k = df / 2, small = k < 1, d0 = (small ? k + 1 : k) - 1 / 3, c0 = 1 / Math.sqrt(9 * d0);
      let g;
      for (;;) {
        const x = normal(), t = 1 + c0 * x;
        if (t <= 0) continue;
        const v = t * t * t, u = uniform();
        if (Math.log(u) < 0.5 * x * x + d0 - d0 * v + d0 * Math.log(v)) { g = d0 * v; break; }
      }
      if (small) g *= Math.pow(uniform(), 1 / k);
      return 2 * g;
    }
    return { uniform, normal, chisq };
  }

  // ---------- inputs ----------
  function check(input) {
    const design = input.design === "paired" ? "paired" : input.design === "independent" ? "independent" : null;
    if (!design) throw new RangeError("Choose the design: independent groups or paired.");
    const need = (k, label) => {
      if (typeof input[k] !== "number" || !Number.isFinite(input[k])) throw new RangeError(label + " is missing or not a number.");
      return input[k];
    };
    const m1 = need("m1", "Mean 1"), m2 = need("m2", "Mean 2"), sd1 = need("sd1", "SD 1"), sd2 = need("sd2", "SD 2");
    if (!(sd1 > 0) || !(sd2 > 0)) throw new RangeError("Both SDs must be greater than 0.");
    const n1 = need("n1", design === "paired" ? "Number of pairs" : "n1");
    const n2 = design === "paired" ? n1 : need("n2", "n2");
    for (const n of [n1, n2]) if (!Number.isSafeInteger(n) || n < 2 || n > 1e7)
      throw new RangeError((design === "paired" ? "The number of pairs" : "Each group size") + " must be a whole number from 2 to 10,000,000.");
    if (design === "paired" && input.n2 !== undefined && input.n2 !== null && input.n2 !== n1)
      throw new RangeError("Paired data need the same n in both columns (the number of complete pairs).");
    let r = null;
    if (design === "paired") {
      r = need("r", "The within-pair correlation r");
      if (!(r > -1 && r < 1)) throw new RangeError("The within-pair correlation r must be between -1 and 1 (not equal to either).");
    }
    return { design, m1, sd1, n1, m2, sd2, n2, r };
  }

  /* Everything below works in units of the within-group SD, sW = sqrt(MSW): lnM and its variance do not
   * depend on the measurement unit, and standardising first avoids overflow. */
  function standardise(x) {
    const big = Math.max(x.sd1, x.sd2), a = x.sd1 / big, b = x.sd2 / big;
    const msw = x.design === "paired" ? (a * a + b * b) / 2                                      // A14
      : ((x.n1 - 1) * a * a + (x.n2 - 1) * b * b) / (x.n1 + x.n2 - 2);                           // eq 2
    const sw = Math.sqrt(msw), d = Math.abs(x.m1 - x.m2) / big / sw;
    const out = { n0: 2 * x.n1 * x.n2 / (x.n1 + x.n2), sWithin: sw * big, d, u1: a / sw, u2: b / sw };
    if (!Number.isFinite(d) || !(out.sWithin > 0) || !Number.isFinite(out.sWithin) || d > 1e100)
      throw new RangeError("These numbers are outside the range that can be computed; rescale the measurement unit.");
    return out;
  }

  // ---------- plug-in estimate and delta-method variance ----------
  function plugIn(input) {
    const x = check(input), s = standardise(x), { n0, d, u1, u2 } = s, N = x.n1 + x.n2;
    const F = n0 / 2 * d * d;                                    // eq 1 over eq 2: MSB / MSW (MSW = 1 here)
    const gap = F - 1;                                           // Delta = MSB - MSW
    // Sampling variance of the mean difference (s_D^2 of eq 5; s_D^2 / n of eq 6).
    const varDiff = x.design === "paired" ? (u1 * u1 + u2 * u2 - 2 * x.r * u1 * u2) / x.n1 : u1 * u1 / x.n1 + u2 * u2 / x.n2;
    const defined = gap > 0;
    let lnM = null, varDelta = null;
    if (defined) {
      lnM = 0.5 * (Math.log(gap) - Math.log(n0));                // eq 3 and 4
      const varMSB = (n0 / 2) ** 2 * (2 * varDiff * varDiff + 4 * varDiff * d * d);
      const varMSW = x.design === "paired"
        ? (u1 ** 4 + u2 ** 4 + 2 * x.r * x.r * u1 * u1 * u2 * u2) / (2 * (x.n1 - 1))              // eq 6
        : 2 / (N - 2);                                                                             // eq 5
      varDelta = (varMSB + F * F * varMSW) / (4 * gap * gap);    // eq 5 / eq 6
    }
    return { x, n0, d, sWithin: s.sWithin, MSB: F * s.sWithin * s.sWithin, MSW: s.sWithin * s.sWithin, F, defined, lnM, varDelta, varDiff, u1, u2 };
  }

  /* MSW* is a weighted sum of two chi-squares in both designs. Independent: (n_g - 1) s_g^2* ~ s_g^2 chi2(n_g - 1), eq 7.
   * Paired: only the trace of the Wishart matrix of eq 9 is used, and trace W_2(Sigma, n-1) = l1 chi2(n-1) + l2 chi2(n-1)
   * with l1, l2 the eigenvalues of Sigma, so the 2 x 2 matrix need not be drawn. */
  function withinWeights(p) {
    const { x, u1, u2 } = p, a = u1 * u1, b = u2 * u2;
    if (x.design === "independent") return [[a / (x.n1 + x.n2 - 2), x.n1 - 1], [b / (x.n1 + x.n2 - 2), x.n2 - 1]];
    const mid = (a + b) / 2, half = Math.hypot((a - b) / 2, x.r * u1 * u2);
    return [[(mid + half) / (2 * (x.n1 - 1)), x.n1 - 1], [Math.max(0, mid - half) / (2 * (x.n1 - 1)), x.n1 - 1]];
  }

  // The stream depends on the seed and on this comparison only: not on row order, arm order, label or unit.
  function streamKey(p) {
    const q = v => v.toPrecision(9);
    const arms = [p.x.n1 + ":" + q(p.u1), p.x.n2 + ":" + q(p.u2)].sort();
    return [p.x.design, arms[0], arms[1], q(p.d), p.x.r === null ? "" : q(p.x.r)].join("|");
  }
  function orderedWeights(p) {
    // Arm swap must give the same draws: the first chi-square goes to a fixed arm.
    const w = withinWeights(p);
    if (w[0][1] > w[1][1] || (w[0][1] === w[1][1] && w[0][0] > w[1][0])) w.reverse();
    return w;
  }

  function optionsOf(options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    if (!Number.isSafeInteger(o.draws) || o.draws < 1000 || o.draws > 1000000) throw new RangeError("Valid bootstrap draws must be a whole number from 1,000 to 1,000,000.");
    if (!Number.isSafeInteger(o.seed) || o.seed < 0 || o.seed > 4294967295) throw new RangeError("The seed must be a whole number from 0 to 4,294,967,295.");
    if (o.point !== "paper" && o.point !== "mean") throw new RangeError("Unknown point-estimate rule.");
    return o;
  }

  // ---------- SAFE: single-fit parametric bootstrap (steps 1-4, eq 7-13) ----------
  function safe(input, options) {
    const o = optionsOf(options), p = plugIn(input), { n0, d } = p;
    const [[w1, df1], [w2, df2]] = orderedWeights(p), se = Math.sqrt(p.varDiff), half = n0 / 2, ln0 = Math.log(n0);
    const rng = makeRng(streamKey(p), o.seed), kept = new Float64Array(o.draws);
    let valid = 0, tried = 0;
    // Draw until `draws` valid values are kept (the paper kept a fixed number of valid draws), up to a limit.
    const limit = Math.max(o.maxTried, 2 * o.draws);
    while (valid < o.draws && tried < limit) {
      tried++;
      const D = d + se * rng.normal();
      const ratio = half * D * D / (w1 * rng.chisq(df1) + w2 * rng.chisq(df2));   // MSB* / MSW*
      if (ratio > 1) kept[valid++] = 0.5 * (Math.log(ratio - 1) - ln0);          // step 3: keep MSB* > MSW* only
    }
    const out = Object.assign({}, p, { seed: o.seed, tried, valid, undefinedShare: 1 - valid / tried, point: o.point });
    if (valid < o.minValid)
      return Object.assign(out, { ok: false, reason: "Only " + valid + " of " + tried + " bootstrap draws gave a defined lnM (at least " + o.minValid + " are needed), so no SAFE estimate is given." });
    let mean = 0;
    for (let i = 0; i < valid; i++) mean += kept[i];
    mean /= valid;
    let s2 = 0, s4 = 0;
    for (let i = 0; i < valid; i++) { const e = (kept[i] - mean) ** 2; s2 += e; s4 += e * e; }
    const vi = s2 / (valid - 1);                                                 // eq 10
    const corrected = p.defined ? 2 * p.lnM - mean : null;                       // eq 11 and 12
    const yi = o.point === "paper" && p.defined ? corrected : mean;              // eq 13 when MSB <= MSW
    const sei = Math.sqrt(vi);
    return Object.assign(out, {
      ok: true, bootMean: mean, corrected, yi, vi, sei, lb: yi - Z975 * sei, ub: yi + Z975 * sei,
      mcseYi: Math.sqrt(vi / valid), mcseVi: Math.sqrt(Math.max(0, s4 / valid - vi * vi) / valid),
      dEq: dEquivalent(yi, n0), dEqLarge: Math.SQRT2 * Math.exp(yi),
      rule: p.defined ? (o.point === "paper" ? "eq 12" : "mean of valid draws") : "eq 13",
      nearBoundary: p.defined && Math.abs(p.lnM - mean) > sei
    });
  }

  // eq 21: the |SMD| of a study of this size whose lnM is y. eq 22 is the same without the 2/n0 term.
  function dEquivalent(y, n0) { return Math.sqrt(2 * Math.exp(2 * y) + 2 / n0); }

  // ---------- pasted rows ----------
  const COLS = { independent: ["m1", "sd1", "n1", "m2", "sd2", "n2"], paired: ["m1", "sd1", "m2", "sd2", "n1", "r"] };
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  function parseRows(text, design) {
    if (!COLS[design]) throw new RangeError("Choose the design: independent groups or paired.");
    const cols = COLS[design], rows = [], shown = cols.map(c => design === "paired" && c === "n1" ? "pairs" : c).join(", ");
    const lines = String(text).split(/\r\n|\r|\n/);
    let first = true;
    lines.forEach((raw, i) => {
      if (raw.trim() === "") return;
      const cells = (raw.includes("\t") ? raw.split("\t") : raw.split(/[,;]/)).map(c => c.trim());
      const isFirst = first; first = false;
      const namedHeader = /^(study|label)$/i.test(cells[0]) && cells.slice(1).every((c, j) =>
        c.toLowerCase() === cols[j] || (design === "paired" && cols[j] === "n1" && c.toLowerCase() === "pairs"));
      if (isFirst && cells.length === cols.length + 1 && (namedHeader ||
          cells.slice(1).every(c => !NUM.test(c) && !/^(na|nan)$/i.test(c)))) return;
      const row = { line: i + 1, label: cells[0] || "Row " + (i + 1) };
      if (cells.length !== cols.length + 1) row.error = "expected " + (cols.length + 1) + " columns (study, " + shown + "), found " + cells.length + ".";
      else {
        const bad = cols.findIndex((c, j) => !NUM.test(cells[j + 1]));
        if (bad >= 0) row.error = "column " + shown.split(", ")[bad] + (cells[bad + 1] === "" ? " is blank." : " is not a number.");
        else { row.input = { design }; cols.forEach((c, j) => { row.input[c] = Number(cells[j + 1]); }); }
      }
      rows.push(row);
    });
    if (!rows.length) throw new RangeError("Paste at least one row: study, " + shown + ".");
    if (rows.length > MAX_ROWS) throw new RangeError("At most " + MAX_ROWS + " rows can be computed at once; " + rows.length + " were pasted.");
    return rows;
  }

  return { DEFAULTS, MAX_ROWS, COLS, plugIn, safe, dEquivalent, parseRows, checkOptions: optionsOf, withinWeights, makeRng };
});
