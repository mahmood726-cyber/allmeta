"""One-shot patch for veveaHedgesSelection() in the seven shipped copies of Pairwise Pro / Truthcert1 (PR #1662,
second review, reviewer B) and in the older page "pairwise-pro-v2_2_evalue (5).html" (which first needs this
PR's engine and function: the frozen copies under _archive/ and e156-submission/ are not touched).

The unadjusted fit, PwFixedWeights.unadjusted(e, t, {}), stood outside the try that turns the engine's refusals
into { available: false, reason }. A study with variance 0 (or a missing effect) therefore made the function
THROW; in the Bias-tab caller (onTabActivate) the throw skipped petPeese and the rendering of the Bias panel.
The call is moved inside the try. The function text is the same in every copy apart from its indentation, so
this is a text replacement, line by line; each must match exactly once per file, otherwise the script stops.
Idempotent.

PR #1652 edits other functions on the same very long lines of app.min.js, -dist.html and -min.html. Whichever of
the two PRs is merged second shows a textual conflict there. The edits do not overlap: take the merged file,
make sure it has this PR's veveaHedgesSelection / PwFixedWeights block, and run this script again
(python3 scripts/patch_pairwiseai_selection_unadjusted_try.py), then
node --test hub/shared/tests/unit/relpkg-sel-pairwiseai-selection-direction.test.mjs
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = [
    "Pairwiseai/app.js", "Pairwiseai/app.min.js", "Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html",
    "Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html", "Pairwiseai/TruthCert-PairwisePro-v1.0-min.html",
    "Pairwiseai/TruthCert-PairwisePro-v1.0-optimized.html", "Truthcert1/app.min.js",
    "Pairwiseai/pairwise-pro-v2_2_evalue (5).html",
]

EDITS = [
    ("""  const base = PwFixedWeights.unadjusted(e, t, {}),
    one = "one_tailed" === n,""",
     """  const one = "one_tailed" === n,"""),
    ("""    alt = one ? base.mu < 0 ? "less" : "greater" : "two.sided",
    i = one ? {""",
     """    i = one ? {"""),
    ("""  let f;
  try {
    f = PwFixedWeights.fit(e, t, {""",
     """  // The unadjusted fit is inside the try as well: a study with variance 0 or a missing effect is refused by the
  // engine, and that must come back as { available: false, reason }, not as a throw that stops the Bias panel.
  let f, base, alt;
  try {
    base = PwFixedWeights.unadjusted(e, t, {});
    alt = one ? base.mu < 0 ? "less" : "greater" : "two.sided";
    f = PwFixedWeights.fit(e, t, {"""),
]


def patch(name: str) -> str:
    path = ROOT / name
    if not path.exists():
        return "not present"
    src = path.read_bytes().decode("utf-8")
    if "let f, base, alt;" in src:
        return "already patched"
    if "PwFixedWeights" not in src:
        return "skipped: the fixed-weight engine of this PR is not in the file"
    eol = "\r\n" if "\r\n" in src else "\n"
    for old, new in EDITS:
        # the function is indented differently in the -optimized build and the V2.2 page: match the lines whatever
        # their common indentation, and give the new lines the same one
        lines = old.split("\n")
        base = len(lines[0]) - len(lines[0].lstrip(" "))
        pat = re.compile(r"(?m)^(?P<ind>[ \t]*)" + r"\r?\n[ \t]*".join(re.escape(l.strip()) for l in lines))
        found = list(pat.finditer(src))
        if len(found) != 1:
            raise SystemExit(f"{name}: expected exactly one match, found {len(found)}, for: {old[:60]!r}")
        ind = found[0].group("ind")
        text = eol.join(ind + l[base:] for l in new.split("\n"))
        src = src[:found[0].start()] + text + src[found[0].end():]
    path.write_bytes(src.encode("utf-8"))
    return f"{len(EDITS)} replacements"


if __name__ == "__main__":
    for f in FILES:
        print(f, "->", patch(f))
    sys.exit(0)
