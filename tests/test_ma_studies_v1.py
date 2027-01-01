"""Pytest harness for `shared/ma-studies-v1.js`.

Runs the JS module under Node and asserts the formal contract documented in
`shared/ma-studies-v1.md`. Skipped if Node is not installed.

Covers:
- Envelope validation (good payload, bad _schema, malformed studies)
- Round-trip: read → write → read → equality on canonical fixture
- Poisoned-row drop (NaN, Infinity, non-positive SE)
- fromCI() for ratio + linear scales matches the analytic formula
- parseCSV / toCSV round-trip

The Node script is built inline so the tests directory stays self-contained.
"""
from __future__ import annotations

import csv
import io
import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MODULE = ROOT / "shared" / "ma-studies-v1.js"
FIXTURES = ROOT / "tests" / "fixtures" / "ma-studies-v1"

NODE = shutil.which("node")

pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


def _run_node(script: str) -> dict:
    """Execute a Node script that prints a single JSON line to stdout."""
    result = subprocess.run(
        [NODE, "-e", script],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
        cwd=str(ROOT),
    )
    if result.returncode != 0:
        raise AssertionError(
            f"node exited {result.returncode}\nSTDOUT:\n{result.stdout}\nSTDERR:\n{result.stderr}"
        )
    # The script may print multiple lines (e.g. console.log debug). The LAST
    # line must be the JSON payload.
    lines = [ln for ln in result.stdout.strip().splitlines() if ln.strip()]
    assert lines, f"node printed nothing.\nSTDERR:\n{result.stderr}"
    return json.loads(lines[-1])


# --- Validation ---------------------------------------------------------------


def test_validate_accepts_canonical_envelope():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const env = require({json.dumps(str(FIXTURES / "roundtrip.json"))});
        console.log(JSON.stringify(M.validate(env)));
    """)
    assert out == {"ok": True, "errors": []}


def test_validate_rejects_wrong_schema():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const env = {{ _schema: "wrong-version", _savedAt: "x", studies: [] }};
        console.log(JSON.stringify(M.validate(env)));
    """)
    assert out["ok"] is False
    assert any("_schema" in e for e in out["errors"])


def test_validate_flags_negative_se():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const env = {{
            _schema: "ma-studies-v1",
            _savedAt: new Date().toISOString(),
            studies: [{{ label: "bad", est: 0.1, se: -0.01 }}]
        }};
        console.log(JSON.stringify(M.validate(env)));
    """)
    assert out["ok"] is False
    assert any("se" in e for e in out["errors"])


# --- Poisoned-row drop --------------------------------------------------------


def test_write_drops_nan_and_nonpositive_se():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const env = M.buildEnvelope([
            {{ label: "good", est: 0.1, se: 0.05 }},
            {{ label: "nan-est", est: Number.NaN, se: 0.05 }},
            {{ label: "inf-est", est: Number.POSITIVE_INFINITY, se: 0.05 }},
            {{ label: "zero-se", est: 0.1, se: 0 }},
            {{ label: "neg-se", est: 0.1, se: -1 }},
        ]);
        console.log(JSON.stringify(env));
    """)
    labels = [s["label"] for s in out["studies"]]
    assert labels == ["good"], f"expected only 'good' to survive, got {labels}"


# --- fromCI -------------------------------------------------------------------


def test_fromCI_ratio_matches_log_formula():
    # OR=1.5, CI=[1.1, 2.1] → est=ln(1.5), se=(ln(2.1)-ln(1.1))/(2*1.95996)
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify(M.fromCI(1.5, 1.1, 2.1, "ratio")));
    """)
    import math
    expected_est = math.log(1.5)
    expected_se = (math.log(2.1) - math.log(1.1)) / (2 * 1.959963984540054)
    assert abs(out["est"] - expected_est) < 1e-12
    assert abs(out["se"] - expected_se) < 1e-12


def test_fromCI_linear_identity():
    # MD=0.5, CI=[0.1, 0.9] → est=0.5, se=0.4/(2*1.95996)
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify(M.fromCI(0.5, 0.1, 0.9, "linear")));
    """)
    expected_se = 0.8 / (2 * 1.959963984540054)
    assert abs(out["est"] - 0.5) < 1e-12
    assert abs(out["se"] - expected_se) < 1e-12


def test_fromCI_ratio_rejects_nonpositive_point():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify({{ a: M.fromCI(0, 0.1, 1.0, "ratio"),
                                       b: M.fromCI(-1, 0.1, 1.0, "ratio") }}));
    """)
    assert out["a"] is None
    assert out["b"] is None


# --- CSV interop --------------------------------------------------------------


def test_parseCSV_roundtrip_through_toCSV():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const src = [
          "# header comment",
          "Trial A 2018, -0.22, 0.11, 2018",
          "Trial B 2019, -0.31, 0.14, 2019, sglt2",
          "",
          "Trial C 2020, 0.04, 0.19"
        ].join("\\n");
        const parsed = M.parseCSV(src);
        const reser = M.toCSV(parsed);
        const reparsed = M.parseCSV(reser);
        console.log(JSON.stringify({{ first: parsed, second: reparsed }}));
    """)
    first = out["first"]
    second = out["second"]
    assert len(first) == 3
    assert len(second) == 3
    for a, b in zip(first, second):
        assert a["label"] == b["label"]
        assert abs(a["est"] - b["est"]) < 1e-12
        assert abs(a["se"] - b["se"]) < 1e-12


@pytest.mark.parametrize("label", [
    "Smith, 2020", 'Smith "quoted"', '  Smith, "quoted"  ',
    "  Smith", "Smith  ", "  Smith  ",
])
def test_parseCSV_roundtrip_quoted_labels(label):
    # Synthetic decimal inputs: independent values are numerator / 10**scale.
    expected_est = 2 / 10**1
    expected_se = 1 / 10**1
    study = {"label": label, "est": expected_est, "se": expected_se,
             "year": None, "group": '  Group, "A"  ', "moderator": None}
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const text = M.toCSV([{json.dumps(study)}]);
        console.log(JSON.stringify({{ text, rows: M.parseCSV(text) }}));
    """)
    # Cross-check serialization with an independent standard-library reader.
    reference = list(csv.reader(io.StringIO(out["text"])))[1]
    assert reference[0] == label
    assert float(reference[1]) == expected_est
    assert float(reference[2]) == expected_se
    assert out["rows"] == [study]


@pytest.mark.parametrize("column", [1, 2], ids=["est", "se"])
@pytest.mark.parametrize("token", [
    "2020abc", "0.1junk", "1e", "1e+", "0x10", "NaN", "Infinity",
    "1e309", "", "   ", '"0,2"',
])
def test_parseCSV_requires_complete_numeric_tokens(column, token):
    bad = ["invalid", "0.2", "0.1"]
    bad[column] = token
    src = '\r\n'.join([
        "# synthetic numeric fixtures",
        'valid, +2e-1, .1',
        '"quoted", " +2e-1 ", " .1 "',
        ",".join(bad),
    ])
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify(M.parseCSV({json.dumps(src)})));
    """)
    # Scientific/decimal notation evaluated directly, independently of JS parsing.
    expected_est = 2 * 10**-1
    expected_se = 1 / 10
    assert "invalid" not in [row["label"] for row in out]
    assert out == [{"label": label, "est": expected_est, "se": expected_se,
                    "year": None, "group": None, "moderator": None}
                   for label in ["valid", "quoted"]]


@pytest.mark.parametrize("line,label", [
    ('Smith "Tom" 2020,0.2,0.1', 'Smith "Tom" 2020'), ('5" tube,0.2,0.1', '5" tube'),
    ('"Smith" 2020 ,0.2,0.1', 'Smith 2020'),
])
def test_parseCSV_keeps_studies_with_a_quote_inside_the_name(line, label):
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify([M.parseCSV({json.dumps(line)}), M.parseCSV('"never closed, 0.2,0.1')]));
    """)
    assert [(r["label"], r["est"], r["se"]) for r in out[0]] == [(label, 0.2, 0.1)]
    assert out[1] == []


@pytest.mark.parametrize("label,back", [("#3 trial", "#3 trial"), ("two\nlines", "two lines")])
def test_toCSV_never_loses_a_study_through_its_name(label, back):
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        console.log(JSON.stringify(M.parseCSV(M.toCSV([{{label: {json.dumps(label)}, est: 0.2, se: 0.1}}]))));
    """)
    assert [r["label"] for r in out] == [back]


def test_parseCSV_drops_bad_rows():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const src = [
          "good, 0.1, 0.05",
          "bad-se, 0.1, abc",
          "neg-se, 0.1, -0.01",
          "missing-col, 0.1",
          "blank-label, 0.1, 0.05"
        ].join("\\n");
        console.log(JSON.stringify(M.parseCSV(src).map(r => r.label)));
    """)
    # bad-se, neg-se, missing-col dropped; "blank-label" gets the placeholder.
    assert "good" in out
    assert "bad-se" not in out
    assert "neg-se" not in out
    assert "missing-col" not in out


# --- Round-trip ---------------------------------------------------------------


def test_envelope_roundtrip_preserves_canonical_studies():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const seed = require({json.dumps(str(FIXTURES / "roundtrip.json"))});
        const env = M.buildEnvelope(seed.studies);
        console.log(JSON.stringify(env.studies));
    """)
    seed = json.loads((FIXTURES / "roundtrip.json").read_text(encoding="utf-8"))
    seed_studies = seed["studies"]
    assert len(out) == len(seed_studies)
    for a, b in zip(out, seed_studies):
        assert a["label"] == b["label"]
        assert abs(a["est"] - b["est"]) < 1e-12
        assert abs(a["se"] - b["se"]) < 1e-12


# --- Textarea helpers (added 2026-05-24 for moat C-2) -------------------------


def test_studiesFromTextarea_label_est_se_default():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const src = "Trial A, -0.22, 0.11\\nTrial B, -0.31, 0.14, 2019, sglt2";
        console.log(JSON.stringify(M.studiesFromTextarea(src, "label-est-se")));
    """)
    assert len(out) == 2
    assert out[0]["label"] == "Trial A"
    assert abs(out[0]["est"] + 0.22) < 1e-12
    assert out[1]["year"] == 2019
    assert out[1]["group"] == "sglt2"


def test_studiesFromTextarea_est_se_label_inverse_format():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const src = "0.25, 0.08, Smith\\n0.18, 0.10, Jones";
        console.log(JSON.stringify(M.studiesFromTextarea(src, "est-se-label")));
    """)
    assert len(out) == 2
    assert out[0]["label"] == "Smith"
    assert abs(out[0]["est"] - 0.25) < 1e-12
    assert abs(out[0]["se"] - 0.08) < 1e-12


def test_studiesFromTextarea_est_se_label_mod():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const src = "0.25, 0.08, Smith, 45";
        console.log(JSON.stringify(M.studiesFromTextarea(src, "est-se-label-mod")));
    """)
    assert out[0]["moderator"] == 45


def test_studiesFromTextarea_drops_blank_and_comments():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const src = ["# header", "", "Trial A, 0.1, 0.05", "# c", "Trial B, 0.2, 0.07"].join("\\n");
        console.log(JSON.stringify(M.studiesFromTextarea(src, "label-est-se").map(r => r.label)));
    """)
    assert out == ["Trial A", "Trial B"]


def test_textareaFromStudies_roundtrip_est_se_label():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const seed = [
          {{ label: "Smith", est: 0.25, se: 0.08, moderator: null, group: null, year: null }},
          {{ label: "Jones", est: 0.18, se: 0.10, moderator: null, group: null, year: null }}
        ];
        const text = M.textareaFromStudies(seed, "est-se-label");
        const parsed = M.studiesFromTextarea(text, "est-se-label");
        console.log(JSON.stringify(parsed));
    """)
    assert len(out) == 2
    assert out[0]["label"] == "Smith"
    assert abs(out[0]["est"] - 0.25) < 1e-12


# --- TruthCert receipt (added 2026-05-24 for moat C-3) ------------------------
@pytest.mark.parametrize("fmt", ["label-est-se", "est-se-label", "est-se-label-mod"])
def test_bus_textarea_lossless_labels(fmt):
    labels = ['Smith, 2020', '#3 trial', '  # padded  ', 'Smith "Tom"',
              'first\n#still label, not a record\nlast']
    seed = [dict(label=label, est=.2, se=.1) for label in labels]
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const text = M.textareaFromStudies({json.dumps(seed)}, {json.dumps(fmt)});
        console.log(JSON.stringify(M.studiesFromTextarea('  # comment\\n' + text, {json.dumps(fmt)})));
    """)
    assert [dict(label=r['label'], est=r['est'], se=r['se']) for r in out] == seed


@pytest.mark.parametrize("fmt", ["label-est-se", "est-se-label", "est-se-label-mod"])
def test_bus_textarea_preserves_measure(fmt):
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        const rows = ['OR', 'RR'].map(measure => ({{label:'A', est:.2, se:.1, measure}}));
        console.log(JSON.stringify(M.studiesFromTextarea(M.textareaFromStudies(rows, {json.dumps(fmt)}), {json.dumps(fmt)})));
    """)
    assert [r.get('measure') for r in out] == ['OR', 'RR']


STORAGE_STUB = """
    let stored = null;
    global.localStorage = {getItem: () => stored, setItem: (k, v) => {stored = v;}};
    const warnings = [];
    console.warn = msg => warnings.push(msg);
"""


@pytest.mark.parametrize("measures", [['OR', 'RR'], ['HR', 'IRR'], ['OR', 'MD']])
def test_bus_write_keeps_mixed_measures_with_a_warning(measures):
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        {STORAGE_STUB}
        M.write([{{label:'saved', est:.2, se:.1}}]);
        const before = stored;
        const ok = M.write({json.dumps(measures)}.map(measure => ({{label:'A', est:.2, se:.1, measure}})));
        console.log(JSON.stringify({{ok, unchanged:stored === before, warnings}}));
    """)
    # refused, the earlier studies would stay on the bus and the next page would open those instead
    assert out['ok'] is True
    assert out['unchanged'] is False
    assert any('different measures' in w.lower() for w in out['warnings'])


def test_bus_damaged_text_is_reported_and_can_be_replaced():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        {STORAGE_STUB}
        stored = '{{not json';
        const before = M.read().length, said = warnings.slice();
        const ok = M.write([{{label:'A', est:.2, se:.1}}]);
        console.log(JSON.stringify({{before, said, ok, n:M.read().length}}));
    """)
    assert out['before'] == 0 and out['said'] and out['ok'] is True and out['n'] == 1


def test_bus_merge_deduplicates_exact_key_only():
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        {STORAGE_STUB}
        const a = {{label:'A', est:.2, se:.1}};
        M.write([a]);
        const n = M.merge([a, {{...a, year:2020}}, {{...a, est:.3}},
            {{...a, se:.2}}, {{...a, label:'B'}}, {{...a, measure:'OR'}}]);
        console.log(JSON.stringify({{n, rows:M.read()}}));
    """)
    assert out['n'] == 5  # original + four distinct key changes
    assert len(out['rows']) == 5


@pytest.mark.parametrize("operation", ['write', 'merge'])
def test_bus_unsupported_schema_requires_explicit_overwrite(operation):
    out = _run_node(f"""
        const M = require({json.dumps(str(MODULE))});
        {STORAGE_STUB}
        stored = JSON.stringify({{_schema:'ma-studies-v2', studies:[{{label:'future', est:.3, se:.2}}]}});
        const before = stored;
        M.read();
        const readWarnings = warnings.slice();
        const blocked = M.{operation}([{{label:'A', est:.2, se:.1}}]);
        const unchanged = before === stored;
        const allowed = M.{operation}([{{label:'A', est:.2, se:.1}}], {{overwrite:true}});
        console.log(JSON.stringify({{blocked, unchanged, allowed, readWarnings, rows:M.read()}}));
    """)
    assert out['blocked'] is False
    assert out['unchanged'] is True
    assert any('schema' in w.lower() for w in out['readWarnings'])
    assert out['allowed']
    assert [r['label'] for r in out['rows']] == ['A']


# Node 20+ exposes globalThis.crypto with SubtleCrypto. These tests use a
# canned key passed via opts (not localStorage, which Node lacks). The
# placeholder-signature lesson is enforced via test_toTruthCert_fails_closed_without_key.


def test_toTruthCert_signs_canonical_envelope():
    out = _run_node(f"""
        (async () => {{
          const M = require({json.dumps(str(MODULE))});
          const studies = [
            {{ label: "Trial A", est: -0.22, se: 0.11 }},
            {{ label: "Trial B", est: -0.31, se: 0.14 }}
          ];
          const r = await M.toTruthCert(studies, {{ key: "test-key-32-bytes-of-entropy-min" }});
          console.log(JSON.stringify(r));
        }})();
    """)
    assert out["ok"] is True
    assert out["receipt"]["_schema"] == "ma-studies-v1"
    assert out["receipt"]["alg"] == "HMAC-SHA-256"
    assert len(out["receipt"]["signature"]) == 64   # SHA-256 hex
    assert len(out["receipt"]["keyHint"]) == 8


def test_toTruthCert_fails_closed_without_key():
    # P0 from lessons.md crypto rule: "Placeholder signatures are a security
    # bug". If no key is available, the receipt MUST NOT be emitted.
    out = _run_node(f"""
        (async () => {{
          const M = require({json.dumps(str(MODULE))});
          const r = await M.toTruthCert([{{ label: "x", est: 0.1, se: 0.05 }}]);
          console.log(JSON.stringify(r));
        }})();
    """)
    assert out["ok"] is False
    assert "no HMAC key" in out["error"]


def test_verifyTruthCert_accepts_own_signature():
    out = _run_node(f"""
        (async () => {{
          const M = require({json.dumps(str(MODULE))});
          const studies = [
            {{ label: "A", est: 0.10, se: 0.05 }},
            {{ label: "B", est: 0.22, se: 0.08 }}
          ];
          const key = "consistent-test-key-do-not-leak";
          const made = await M.toTruthCert(studies, {{ key }});
          const checked = await M.verifyTruthCert(made.receipt, {{ key }});
          console.log(JSON.stringify({{ made, checked }}));
        }})();
    """)
    assert out["made"]["ok"] is True
    assert out["checked"]["ok"] is True
    assert out["checked"]["valid"] is True


def test_verifyTruthCert_rejects_wrong_key():
    out = _run_node(f"""
        (async () => {{
          const M = require({json.dumps(str(MODULE))});
          const made = await M.toTruthCert(
            [{{ label: "A", est: 0.1, se: 0.05 }}],
            {{ key: "real-key" }}
          );
          const checked = await M.verifyTruthCert(made.receipt, {{ key: "wrong-key" }});
          console.log(JSON.stringify(checked));
        }})();
    """)
    assert out["ok"] is True
    assert out["valid"] is False


def test_verifyTruthCert_rejects_tampered_study():
    # Swap one study's est after signing — MAC must catch it.
    out = _run_node(f"""
        (async () => {{
          const M = require({json.dumps(str(MODULE))});
          const studies = [{{ label: "A", est: 0.10, se: 0.05 }}];
          const key = "tamper-key";
          const made = await M.toTruthCert(studies, {{ key }});
          // Tamper.
          made.receipt.studies[0].est = 999;
          const checked = await M.verifyTruthCert(made.receipt, {{ key }});
          console.log(JSON.stringify(checked));
        }})();
    """)
    assert out["ok"] is True
    assert out["valid"] is False


# --- producedBy provenance (added 2026-05-25 for polish item 11) --------------


def test_toTruthCert_embeds_producedBy_when_buildInfo_loaded():
    # When AlmBuildInfo is set on the global, toTruthCert should embed it in
    # the receipt's producedBy field so reviewers know which code produced
    # the numbers. Required for cross-version reproducibility.
    out = _run_node(f"""
        (async () => {{
          globalThis.AlmBuildInfo = {{
            app: "allmeta", version: "v11.7", sha: "deadbeefdeadbeef",
            shortSha: "deadbee", builtAt: "2026-05-25T00:00:00Z"
          }};
          const M = require({json.dumps(str(MODULE))});
          const r = await M.toTruthCert(
            [{{ label: "A", est: 0.1, se: 0.05 }}],
            {{ key: "k" }}
          );
          console.log(JSON.stringify(r.receipt.producedBy));
        }})();
    """)
    assert out["app"] == "allmeta"
    assert out["version"] == "v11.7"
    assert out["sha"] == "deadbeefdeadbeef"
    assert out["builtAt"] == "2026-05-25T00:00:00Z"


def test_toTruthCert_falls_back_when_buildInfo_missing():
    # If AlmBuildInfo isn't loaded (e.g. an older app that doesn't include
    # the script), the receipt still emits a sentinel "unknown" rather than
    # crashing or omitting the field — verification must work regardless.
    out = _run_node(f"""
        (async () => {{
          delete globalThis.AlmBuildInfo;
          const M = require({json.dumps(str(MODULE))});
          const r = await M.toTruthCert(
            [{{ label: "A", est: 0.1, se: 0.05 }}],
            {{ key: "k" }}
          );
          console.log(JSON.stringify(r.receipt.producedBy));
        }})();
    """)
    assert out["version"] == "unknown"
    assert out["sha"] == "unknown"


def test_verifyTruthCert_rejects_tampered_producedBy():
    # producedBy is in the SIGNED payload — swapping the SHA after signing
    # must break the MAC. This is the whole point of putting it in the
    # signed message, not as an attached side-band.
    out = _run_node(f"""
        (async () => {{
          globalThis.AlmBuildInfo = {{
            app: "allmeta", version: "v11", sha: "real-sha-aaaa",
            shortSha: "real", builtAt: "2026-05-25T00:00:00Z"
          }};
          const M = require({json.dumps(str(MODULE))});
          const made = await M.toTruthCert(
            [{{ label: "A", est: 0.1, se: 0.05 }}],
            {{ key: "k" }}
          );
          // Attacker swaps version to claim it came from a different build.
          made.receipt.producedBy.sha = "forged-sha-zzzz";
          const checked = await M.verifyTruthCert(made.receipt, {{ key: "k" }});
          console.log(JSON.stringify(checked));
        }})();
    """)
    assert out["ok"] is True
    assert out["valid"] is False, "tampering producedBy must invalidate the receipt"


def test_verifyTruthCert_backward_compat_with_old_receipts_without_producedBy():
    # Receipts signed BEFORE 2026-05-25 (when producedBy was added) had no
    # producedBy field in their canonical payload. They must still verify
    # after the upgrade. We simulate the old signing path by computing the
    # HMAC ourselves over the old-format canonical message, then handing the
    # synthetic receipt to verifyTruthCert.
    out = _run_node(f"""
        (async () => {{
          const M = require({json.dumps(str(MODULE))});
          const key = "k";
          const studies = [{{ label: "A", est: 0.1, se: 0.05 }}];
          // Build the OLD canonical payload (no producedBy), sign it directly.
          const env = M.buildEnvelope(studies);
          const oldPayload = {{
            _schema: env._schema,
            _signedAt: "2026-05-20T00:00:00.000Z",
            studies: env.studies,
          }};
          // Manual canonicalize (deep-sort keys) — same algorithm as ma-studies.
          function canon(o) {{
            if (o === null || typeof o !== "object") return o;
            if (Array.isArray(o)) return o.map(canon);
            const ks = Object.keys(o).sort();
            const out = {{}};
            for (const k of ks) out[k] = canon(o[k]);
            return out;
          }}
          const msg = JSON.stringify(canon(oldPayload));
          const enc = new TextEncoder();
          const keyObj = await crypto.subtle.importKey(
            "raw", enc.encode(key),
            {{ name: "HMAC", hash: "SHA-256" }}, false, ["sign"]
          );
          const sigBuf = await crypto.subtle.sign("HMAC", keyObj, enc.encode(msg));
          const sig = Array.from(new Uint8Array(sigBuf)).map(b => b.toString(16).padStart(2,"0")).join("");
          const khBuf = await crypto.subtle.digest("SHA-256", enc.encode(key));
          const keyHint = Array.from(new Uint8Array(khBuf)).map(b => b.toString(16).padStart(2,"0")).join("").slice(0,8);
          const oldReceipt = {{
            _schema: oldPayload._schema,
            _signedAt: oldPayload._signedAt,
            // NO producedBy — this is the old format.
            studies: oldPayload.studies,
            alg: "HMAC-SHA-256",
            keyHint,
            signature: sig,
          }};
          const checked = await M.verifyTruthCert(oldReceipt, {{ key }});
          console.log(JSON.stringify(checked));
        }})();
    """)
    assert out["ok"] is True
    assert out["valid"] is True, "old receipts without producedBy must still verify"


# --- signed `extra` block (dual-engine concordance) — added 2026-06-02 --------


def test_toTruthCert_signs_and_carries_extra():
    out = _run_node(f"""
        (async () => {{
          const M = require({json.dumps(str(MODULE))});
          const conc = {{ engine: "metafor", maxAbsDelta: 3e-7, tol: 1e-4, withinTol: true }};
          const r = await M.toTruthCert([{{ label: "A", est: 0.1, se: 0.05 }}], {{ key: "k", extra: conc }});
          const chk = await M.verifyTruthCert(r.receipt, {{ key: "k" }});
          console.log(JSON.stringify({{
            hasExtra: !!r.receipt.extra,
            within: r.receipt.extra && r.receipt.extra.withinTol,
            valid: chk.valid
          }}));
        }})();
    """)
    assert out["hasExtra"] is True
    assert out["within"] is True
    assert out["valid"] is True


def test_verifyTruthCert_rejects_tampered_extra():
    # The concordance block is in the SIGNED payload — flipping its verdict
    # after signing must break the MAC.
    out = _run_node(f"""
        (async () => {{
          const M = require({json.dumps(str(MODULE))});
          const r = await M.toTruthCert(
            [{{ label: "A", est: 0.1, se: 0.05 }}],
            {{ key: "k", extra: {{ engine: "metafor", withinTol: true, maxAbsDelta: 1e-9 }} }});
          r.receipt.extra.withinTol = false;   // tamper
          const chk = await M.verifyTruthCert(r.receipt, {{ key: "k" }});
          console.log(JSON.stringify(chk));
        }})();
    """)
    assert out["ok"] is True
    assert out["valid"] is False


def test_receipt_without_extra_still_verifies():
    # Backward-compat: no extra block -> verifies fine (no spurious field).
    out = _run_node(f"""
        (async () => {{
          const M = require({json.dumps(str(MODULE))});
          const r = await M.toTruthCert([{{ label: "A", est: 0.1, se: 0.05 }}], {{ key: "k" }});
          const chk = await M.verifyTruthCert(r.receipt, {{ key: "k" }});
          console.log(JSON.stringify({{ hasExtra: "extra" in r.receipt, valid: chk.valid }}));
        }})();
    """)
    assert out["hasExtra"] is False
    assert out["valid"] is True
