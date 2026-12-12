/* Full input/results bundle; no rounding or top-list truncation in the export. */
(function (global) {
  "use strict";
  function serialize(text) {
    var engine = global.AlmUmbrellaOverlap;
    var reviews = engine.parseReviews(text), result = engine.overlap(reviews);
    if (!result.ok) throw new Error(result.error);
    return JSON.stringify({ input: text, reviews: reviews, result: result }, null, 2);
  }
  global.AlmUmbrellaExport = { serialize: serialize };
})(typeof window !== "undefined" ? window : globalThis);
