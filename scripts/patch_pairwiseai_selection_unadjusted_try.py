"""One-shot patch for veveaHedgesSelection() in the seven shipped copies of Pairwise Pro / Truthcert1 (PR #1662,
second review, reviewer B) and in the older page "pairwise-pro-v2_2_evalue (5).html" (which first needs this
PR's engine and function: the frozen copies under _archive/ and e156-submission/ are not touched).

The unadjusted fit, PwFixedWeights.unadjusted(e, t, {}), stood outside the try that turns the engine's refusals
into { available: false, reason }. A study with variance 0 (or a missing effect) therefore made the function
THROW; in the Bias-tab caller (onTabActivate) the throw skipped petPeese and the rendering of the Bias panel.
The call is moved inside the try. The function text is the same in every copy apart from its indentation, so
this is a text replacement, line by line; each must match exactly once per file, otherwise the script stops.
Idempotent.

PR #1652 edits other functions on the same very long lines of app.min.js, -dist.html and -min.html, so the two
PRs conflict there as text although the edits do not overlap.

Re-applying after a merge (--from-rev). The three minified files conflict with any other change on the same long
line. When this PR is the second to merge: merge main into the PR branch, take MAIN's version of the three files
(git checkout --theirs -- Pairwiseai/app.min.js Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html
Pairwiseai/TruthCert-PairwisePro-v1.0-min.html), then run
    python3 scripts/patch_pairwiseai_selection_unadjusted_try.py --from-rev HEAD
which replaces the old veveaHedgesSelection() in those files by this PR's engine and function, copied from the
branch head. Then run the test above, git add the three files and commit the merge.
"""
from __future__ import annotations

import re
import subprocess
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


# ---- minimal JavaScript scanning, to find a whole function in a file that is one long line ----
def end_of_block(src, i):
    """src[i] == '{' : index of the matching '}', skipping strings, template literals and comments."""
    depth = 0; n = len(src); stack = []   # stack of template-literal brace depths
    while i < n:
        c = src[i]
        if c in '"\'':
            j = i + 1
            while src[j] != c:
                j += 2 if src[j] == '\\' else 1
            i = j
        elif c == '`':
            i = _template(src, i)
        elif c == '/' and src[i + 1] == '/':
            i = src.find('\n', i)
            if i < 0: return -1
        elif c == '/' and src[i + 1] == '*':
            i = src.index('*/', i) + 1
        elif c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0: return i
        i += 1
    return -1
def _template(src, i):
    """src[i] == '`': index of the closing backtick."""
    j = i + 1
    while src[j] != '`':
        if src[j] == '\\': j += 2; continue
        if src[j] == '$' and src[j + 1] == '{':
            j = end_of_block(src, j + 1)
        j += 1
    return j
def find_function(src, name):
    """(start, end) of 'function name(...) {...}' (end exclusive); None when absent; error when defined twice."""
    hits = [m.start() for m in re.finditer(r'function\s+' + re.escape(name) + r'\s*\(', src)]
    if not hits: return None
    if len(hits) > 1: raise SystemExit(f'{name}: defined {len(hits)} times')
    at = hits[0]; p = src.index('(', at); d = 0
    while True:
        if src[p] == '(': d += 1
        elif src[p] == ')':
            d -= 1
            if d == 0: break
        p += 1
    b = src.index('{', p)
    return at, end_of_block(src, b) + 1


CONFLICT_FILES = ["Pairwiseai/app.min.js", "Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html", "Pairwiseai/TruthCert-PairwisePro-v1.0-min.html"]
BLOCK_START = "// ---- Fixed-weight step-function selection model"


def transplant(rev: str) -> None:
    """Replace veveaHedgesSelection() in the working copies of the three one-line files by the engine and function of `rev`."""
    for name in CONFLICT_FILES:
        donor = subprocess.run(["git", "show", f"{rev}:{name}"], capture_output=True, check=True, cwd=ROOT).stdout.decode("utf-8")
        a, d = donor.find(BLOCK_START), find_function(donor, "veveaHedgesSelection")
        if a < 0 or d is None or d[0] < a or donor.count(BLOCK_START) != 1:
            raise SystemExit(f"{name}: the engine and function are not in {rev}")
        path = ROOT / name
        src = path.read_bytes().decode("utf-8")
        if "PwFixedWeights" in src:
            print(name, "-> the engine is already in the file; nothing copied")
            continue
        here = find_function(src, "veveaHedgesSelection")
        if here is None:
            raise SystemExit(f"{name}: veveaHedgesSelection not found")
        src = src[:here[0]] + "\n" + donor[a:d[1]] + src[here[1]:]
        path.write_bytes(src.encode("utf-8"))
        print(name, "-> engine and function copied from", rev)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--from-rev":
        transplant(sys.argv[2])
        sys.exit(0)
    for f in FILES:
        print(f, "->", patch(f))
    sys.exit(0)
