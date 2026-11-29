(function(root) {
  function csvRecord(values) { return values.map(value => '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"').join(","); }
  if (typeof module === "object" && module.exports) module.exports = csvRecord;
  root.nmaCsvRecord = csvRecord;
})(typeof globalThis !== "undefined" ? globalThis : this);
