(function(root) {
  // RFC 4180: quote a field only when it contains a comma, a double quote, CR or LF (a quote inside is doubled).
  // Plain fields stay unquoted, so the bus CSV of ordinary labels is byte-identical to before (P61 F07 review;
  // hub/shared/tests/nma-dose-response-bus.spec.mjs reads it as plain comma-separated text).
  function csvField(value) {
    const s = String(value == null ? "" : value);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csvRecord(values) { return values.map(csvField).join(","); }
  if (typeof module === "object" && module.exports) module.exports = csvRecord;
  root.nmaCsvRecord = csvRecord;
})(typeof globalThis !== "undefined" ? globalThis : this);
