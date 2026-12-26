// Aggregate validation discrepancies only after checking each value. NaN must
// never become a temporary maximum that a later finite comparison overwrites.
export function finiteMaximum(entries) {
  let mx = 0, at = '';
  for (const [value, label] of entries) {
    if (!Number.isFinite(value)) throw new TypeError(`non-finite discrepancy at ${label}: ${value}`);
    if (value > mx) { mx = value; at = label; }
  }
  return { mx, at };
}
