/* Full input/results bundle; no rounding or top-list truncation in the export. */
(function (global) {
  "use strict";
  function serialize(text) {
    var engine = global.AlmUmbrellaOverlap;
    var reviews = engine.parseReviews(text), result = engine.overlap(reviews);
    if (!result.ok) throw new Error(result.error);
    reviews = reviews.map(function (review) {
      return { label: review.label, study_ids: Array.from(new Set(review.study_ids)) };
    });
    var warnings = engine.duplicateLabels(reviews);
    return JSON.stringify({ input: text, reviews: reviews, result: result, warnings: warnings }, null, 2);
  }
  global.AlmUmbrellaExport = { serialize: serialize };
})(typeof window !== "undefined" ? window : globalThis);
