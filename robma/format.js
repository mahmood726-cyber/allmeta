(function(g){
    function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d == null ? 3 : d) : "—"; }
    // a marginal likelihood given on the log scale, written like toExponential(3) (works beyond the double range)
    function fmtExpLog(l) {
      if (typeof l !== "number" || !isFinite(l)) return "—";
      var l10 = l / Math.LN10, e = Math.floor(l10), m = Math.pow(10, l10 - e), s = m.toFixed(3);
      if (s === "10.000") { e += 1; s = (m / 10).toFixed(3); }
      return s + "e" + (e >= 0 ? "+" : "-") + Math.abs(e);
    }
    // a Bayes factor: preserve ordinary 2-dp display; abbreviate values from 1e5 up. A BF that
    // large is written from its log in the toExponential(3) form above (the value itself is unchanged)
    // A BF whose 2-dp form would carry no information is written from its log instead: one that overflowed
    // to Inf (finite log BF) and one below 0.005 (which toFixed(2) shows as "0.00"). Only a non-finite log BF is "-".
    function fmtBF(bf, logBf) {
      if (typeof logBf === "number" && isFinite(logBf) && !(typeof bf === "number" && isFinite(bf) && bf < 1e5 && fmt(bf, 2) !== "0.00")) return fmtExpLog(logBf);
      return fmt(bf, 2);
    }
    // a posterior probability to 3 decimals. With four models of positive prior weight none is exactly 0 or 1, so a
    // value that rounds there is written as a bound ("> 0.999", "< 0.001"), never as "1.000" or "0.000".
    // rel: the relation and the value, for "P(effect) = 0.871" / "P(effect) > 0.999".
    function fmtProb(p, rel) {
      var s = fmt(p, 3), op = "=";
      if (s === "1.000") { s = "0.999"; op = ">"; } else if (s === "0.000") { s = "0.001"; op = "<"; }
      return rel ? op + " " + s : (op === "=" ? s : op + " " + s);
    }
g.RobmaFormat={fmt:fmt,fmtExpLog:fmtExpLog,fmtBF:fmtBF,fmtProb:fmtProb};
if(typeof module!=="undefined") module.exports=g.RobmaFormat;
})(typeof window!=="undefined"?window:globalThis);
