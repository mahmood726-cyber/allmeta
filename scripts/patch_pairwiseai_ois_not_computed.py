"""One-shot patch for the five older Pairwise Pro builds (PR #1652, second review, reviewer B).

The builds have no MCID input. With the built-in target 0.1054 = -log(0.9) they computed an optimal information
size (OIS) for every measure and then lowered GRADE certainty and added a severity point with it. Decision:

- a measure that is not a ratio (MD, SMD, RD, proportions, generic, unknown) and no target passed in:
  OIS "not computed: needs an MCID", ledger status "na" with weight 0, no severity point, GRADE imprecision
  "Not assessed" (no downgrade), gate "OIS Met" shown as "-" (not assessed);
- a ratio measure (OR, RR, HR) keeps the default target with its note;
- an OIS that is not computed for want of arm sizes is no longer reported as "OIS not met" in GRADE.

The files are minified (app.min.js and the -dist / -min HTML hold the code on one very long line), so the same
replacements are made by text. Whitespace between tokens is ignored when matching; every replacement must match
exactly once per file, otherwise the script stops without writing. Idempotent: a patched file is skipped.

PR #1662 edits other functions on the same long lines of app.min.js, -dist.html and -min.html, so the two PRs
conflict there as text although the edits do not overlap.

Re-applying after a merge (--from-rev). The three minified files conflict with any other change on the same long
line. When this PR is the second to merge: merge main into the PR branch, take MAIN's version of the three files
(git checkout --theirs -- Pairwiseai/app.min.js Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html
Pairwiseai/TruthCert-PairwisePro-v1.0-min.html), then run
    python3 scripts/patch_pairwiseai_ois_not_computed.py --from-rev HEAD
which copies this PR's functions (calcOIS, oisDetailText, oisPanelHTML, buildThreatLedger, determineSeverity,
assessGRADE, renderVerdictPanel) from the branch head into those files, whole function by whole function. Then run
the test above, git add the three files and commit the merge.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "Pairwiseai"
MINIFIED = ["app.js", "app.min.js", "TruthCert-PairwisePro-v1.0-dist.html", "TruthCert-PairwisePro-v1.0-min.html"]
OPTIMIZED = "TruthCert-PairwisePro-v1.0-optimized.html"

TOKEN = re.compile(r'"[^"]*"|\'[^\']*\'|[A-Za-z_$][\w$]*|\d*\.?\d+|\S')


def tolerant(snippet: str) -> re.Pattern:
    """The snippet as a pattern that allows any whitespace between its tokens."""
    return re.compile(r"\s*".join(re.escape(t) for t in TOKEN.findall(snippet)))


NOTE_NO_MCID = ("this build has no MCID input, and its built-in default target (0.1054 = -log 0.9, a ratio of 0.90) "
                "is for ratio measures only; nothing is downgraded for it")
GRADE_NO_MCID = ("Not assessed: needs an MCID on the scale of the measure (OIS and CI vs MCID); this build has no MCID "
                 "input and its built-in default target is for ratio measures only.")
RATIO_NOTE = ("; for an odds or risk ratio the variance comes from the observed risks in both arms, not the control "
              "risk alone, so the size can exceed the usual two-proportion calculation")

# calcOIS (same source text in all five files): the note, and the new "needs an MCID" return
CALC_OLD = ('N="target difference "+r+" on the "+S+" scale"+(D?"OR"===M||"RR"===M||"HR"===M?" (built-in default: a ratio of 0.90)":'
            '" (built-in default, log 0.9, chosen for ratio measures; it is not an MCID for this measure, so read the OIS with care)":"");'
            'if(!(r>0))return{')
CALC_NEW = ('isRatio = "OR" === M || "RR" === M || "HR" === M, '
            'N = "target difference " + r + " on the " + S + " scale" + (D ? " (built-in default: a ratio of 0.90)" : "") + ("OR" === M || "RR" === M ? "' + RATIO_NOTE + '" : ""); '
            'if (D && !isRatio) return { ok: !1, notComputed: !0, needsMCID: !0, metOIS: !1, '
            'reason: "OIS not computed: needs an MCID (a target difference) on the " + S + " scale", note: "' + NOTE_NO_MCID + '" }; '
            'if (!(r > 0)) return {')

MIN_TOLERANT = [
    # threat ledger
    ('status:w.metOIS?"green":"amber"', 'status: w.notComputed ? "na" : w.metOIS ? "green" : "amber"'),
    ('weight:w.metOIS?0:1', 'weight: w.notComputed || w.metOIS ? 0 : 1'),
    # severity
    ('o("OIS not met",a.oisNotMet||1,!e.ois?.metOIS)', 'o("OIS not met", a.oisNotMet || 1, !e.ois?.notComputed && !e.ois?.metOIS)'),
    # GRADE imprecision
    ('if(e.ois?.metOIS){',
     'const oisQ = e.ois || {}; if (oisQ.notComputed && oisQ.needsMCID) a.imprecision = { rating: "Not assessed", reason: "' + GRADE_NO_MCID + '", downgrade: 0 }; '
     'else if (oisQ.metOIS || oisQ.notComputed) {'),
    ('}else a.imprecision={rating:"Serious",reason:"OIS not met",downgrade:1};',
     'oisQ.notComputed && (a.imprecision.reason = (a.imprecision.reason ? a.imprecision.reason + "; " : "") + "OIS not computed (needs both arm sizes of every study)") '
     '} else a.imprecision = { rating: "Serious", reason: "OIS not met", downgrade: 1 };'),
    # gate
    ('pass:e.results.ois.metOIS', 'pass: e.results.ois.notComputed ? null : e.results.ois.metOIS'),
]
# inside template literals: exact text
MIN_EXACT = [
    ('<div class="gate-status ${e.pass?"pass":"fail"}">${e.pass?"✓":"✗"}</div>\\n          <span>${e.name}</span>',
     '<div class="gate-status ${null===e.pass?"na":e.pass?"pass":"fail"}">${null===e.pass?"–":e.pass?"✓":"✗"}</div>\\n          <span>${e.name}${null===e.pass?" (not assessed)":""}</span>'),
    ('<div class="threat-status ${e.status}">${"green"===e.status?"✓":"amber"===e.status?"!":"✗"}</div>',
     '<div class="threat-status ${e.status}">${"green"===e.status?"✓":"amber"===e.status?"!":"na"===e.status?"–":"✗"}</div>'),
]
OPT_EXACT = [
    ("status: ois.metOIS ? 'green' : 'amber',", "status: ois.notComputed ? 'na' : ois.metOIS ? 'green' : 'amber',"),
    ("weight: !ois.metOIS ? 1 : 0", "weight: ois.notComputed || ois.metOIS ? 0 : 1"),
    ("        !results.ois?.metOIS);", "        !results.ois?.notComputed && !results.ois?.metOIS);"),
    ("      if (!results.ois?.metOIS) {\n        domains.imprecision = { rating: 'Serious', reason: 'OIS not met', downgrade: 1 };\n      } else if (results.ci_upper !== undefined && results.ci_lower !== undefined) {",
     "      const oisQ = results.ois || {};\n      if (oisQ.notComputed && oisQ.needsMCID) {\n        domains.imprecision = { rating: 'Not assessed', reason: '" + GRADE_NO_MCID + "', downgrade: 0 };\n"
     "      } else if (!oisQ.metOIS && !oisQ.notComputed) {\n        domains.imprecision = { rating: 'Serious', reason: 'OIS not met', downgrade: 1 };\n"
     "      } else if (results.ci_upper !== undefined && results.ci_lower !== undefined) {"),
    ("        }\n      }\n\n      // Publication Bias\n",
     "        }\n      }\n      if (oisQ.notComputed && !oisQ.needsMCID) {\n        domains.imprecision.reason = (domains.imprecision.reason ? domains.imprecision.reason + '; ' : '') + 'OIS not computed (needs both arm sizes of every study)';\n      }\n\n      // Publication Bias\n"),
    ("{ name: 'OIS Met', pass: tc.results.ois.metOIS },", "{ name: 'OIS Met', pass: tc.results.ois.notComputed ? null : tc.results.ois.metOIS },"),
    ("<div class=\"gate-status ${g.pass ? 'pass' : 'fail'}\">${g.pass ? '✓' : '✗'}</div>\n          <span>${g.name}</span>",
     "<div class=\"gate-status ${null === g.pass ? 'na' : g.pass ? 'pass' : 'fail'}\">${null === g.pass ? '–' : g.pass ? '✓' : '✗'}</div>\n          <span>${g.name}${null === g.pass ? ' (not assessed)' : ''}</span>"),
    ("${t.status === 'green' ? '✓' : t.status === 'amber' ? '!' : '✗'}", "${t.status === 'green' ? '✓' : t.status === 'amber' ? '!' : 'na' === t.status ? '–' : '✗'}"),
]


def patch(name: str) -> str:
    path = ROOT / name
    raw = path.read_bytes()
    src = raw.decode("utf-8")
    crlf = "\r\n" in src
    if "needsMCID" in src:
        return "already patched"
    edits = [(tolerant(CALC_OLD), CALC_NEW)]
    if name == OPTIMIZED:
        edits += [(re.compile(re.escape(a.replace("\n", "\r\n") if crlf else a)), b.replace("\n", "\r\n") if crlf else b) for a, b in OPT_EXACT]
    else:
        edits += [(tolerant(a), b) for a, b in MIN_TOLERANT] + [(re.compile(re.escape(a)), b) for a, b in MIN_EXACT]
    for pat, new in edits:
        found = pat.findall(src)
        if len(found) != 1:
            raise SystemExit(f"{name}: expected exactly one match, found {len(found)}, for: {pat.pattern[:90]}")
        src = pat.sub(lambda m: new, src, count=1)
    path.write_bytes(src.encode("utf-8"))
    return f"{len(edits)} replacements"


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
FUNCTIONS = ["calcOIS", "oisDetailText", "oisPanelHTML", "buildThreatLedger", "determineSeverity", "assessGRADE", "renderVerdictPanel"]


def transplant(rev: str) -> None:
    """Copy this PR's functions from `rev` into the working copies of the three one-line files."""
    for name in CONFLICT_FILES:
        donor = subprocess.run(["git", "show", f"{rev}:{name}"], capture_output=True, check=True, cwd=ROOT.parent).stdout.decode("utf-8")
        path = ROOT.parent / name
        src = path.read_bytes().decode("utf-8")
        after = None
        for fn in FUNCTIONS:
            d = find_function(donor, fn)
            if d is None:
                raise SystemExit(f"{name}: {fn} is not in {rev}")
            text = donor[d[0]:d[1]]
            here = find_function(src, fn)
            if here is not None:
                src = src[:here[0]] + text + src[here[1]:]
                after = here[0] + len(text)
            else:                       # the two new helpers follow calcOIS
                src = src[:after] + "\n" + text + src[after:]
                after += 1 + len(text)
        path.write_bytes(src.encode("utf-8"))
        print(name, "->", len(FUNCTIONS), "functions copied from", rev)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--from-rev":
        transplant(sys.argv[2])
        sys.exit(0)
    for f in MINIFIED + [OPTIMIZED]:
        print(f, "->", patch(f))
    sys.exit(0)
