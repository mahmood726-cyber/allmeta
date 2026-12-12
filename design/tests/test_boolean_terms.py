"""The boolean search built from the PICO boxes must keep the reviewer's phrases intact.

The hint says synonyms are separated by commas, semicolons or new lines. The splitter also split on
" OR " case-insensitively, so ordinary English "or" inside a phrase cut it in two:
"adults with or without type 2 diabetes" became ("adults with" OR "without type 2 diabetes"),
a different (and far broader) search. A phrase typed with its own quotes, "heart failure",
came out double-quoted (""heart failure""), which PubMed does not read as a phrase.
Only the upper-case boolean operator OR separates synonyms; existing quotes are not doubled.

The page script runs in node against a minimal DOM stub and is driven through its test hook.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

INDEX = Path(__file__).resolve().parent.parent / "index.html"

HARNESS = r"""
const fs = require('fs'), vm = require('vm');
const html = fs.readFileSync(process.argv[1], 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const code = scripts.find(s => s.includes('__almDesign'));
const els = {};
const mk = id => els[id] || (els[id] = { id, value: id === 'f-framework' ? 'PICO' : '', textContent: '', innerHTML: '',
  style: {}, checked: false, addEventListener() {}, click() {} });
const store = {};
const ctx = { console, JSON, Math, String, Array, Object, Date, setTimeout, confirm: () => true,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem() {} },
  document: { getElementById: mk } };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const cases = JSON.parse(process.argv[2]);
process.stdout.write(JSON.stringify(cases.map(c => ctx.__almDesign.buildBoolean(c))));
"""


def _boolean(cases):
    node = shutil.which("node")
    if not node:
        pytest.skip("node not on PATH")
    r = subprocess.run([node, "-e", HARNESS, str(INDEX), json.dumps(cases)],
                       capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


BLANK = {"pop": "", "int": "", "comp": "", "out": ""}


def test_lowercase_or_inside_a_phrase_is_kept():
    out = _boolean([dict(BLANK, pop="adults with or without type 2 diabetes")])[0]
    assert out == '("adults with or without type 2 diabetes")'


def test_uppercase_or_still_separates_synonyms():
    out = _boolean([dict(BLANK, int="dapagliflozin OR empagliflozin, canagliflozin")])[0]
    assert out == "(dapagliflozin OR empagliflozin OR canagliflozin)"


def test_quoted_phrase_is_not_double_quoted():
    out = _boolean([dict(BLANK, pop='"heart failure", HFrEF')])[0]
    assert out == '("heart failure" OR HFrEF)'
    assert '""' not in out


def test_example_strategy_unchanged():
    out = _boolean([dict(BLANK, pop="adults with chronic heart failure",
                         int="SGLT2 inhibitors, dapagliflozin", out="cardiovascular death")])[0]
    assert out == '("adults with chronic heart failure")\nAND ("SGLT2 inhibitors" OR dapagliflozin)\nAND ("cardiovascular death")'


def test_lowercase_or_between_terms_still_separates_them():
    # The Comparator placeholder itself reads "placebo or standard care"; main split it, and
    # an exact phrase "placebo or standard care" ANDed onto the search would match almost nothing.
    out = _boolean([dict(BLANK, comp="placebo or standard care"),
                    dict(BLANK, int="dapagliflozin or empagliflozin")])
    assert out[0] == '(placebo OR "standard care")'
    assert out[1] == "(dapagliflozin OR empagliflozin)"


def test_quoted_single_word_keeps_its_quotes():
    # In PubMed a quoted single term switches off automatic term mapping; main kept the quotes.
    out = _boolean([dict(BLANK, pop='"HFrEF", heart failure')])[0]
    assert out == '("HFrEF" OR "heart failure")'


def test_or_inside_a_quoted_phrase_is_kept():
    out = _boolean([dict(BLANK, pop='"heart failure with or without diabetes", HFrEF')])[0]
    assert out == '("heart failure with or without diabetes" OR HFrEF)'


def test_quoted_phrase_with_field_tag_is_not_double_quoted():
    # "heart failure"[tiab] was wrapped again because the term ends in ] not ":
    # ""heart failure"[tiab]" is not a PubMed phrase search.
    out = _boolean([dict(BLANK, pop='"heart failure"[tiab], "cardiac failure"[Title/Abstract], HFrEF[tiab]'),
                    dict(BLANK, int='"sodium-glucose transporter 2 inhibitors"[MeSH Terms] OR dapagliflozin')])
    assert out[0] == '("heart failure"[tiab] OR "cardiac failure"[Title/Abstract] OR HFrEF[tiab])'
    assert out[1] == '("sodium-glucose transporter 2 inhibitors"[MeSH Terms] OR dapagliflozin)'
    assert all('""' not in o for o in out)


def test_unquoted_phrase_with_field_tag_quotes_the_phrase_only():
    out = _boolean([dict(BLANK, pop="heart failure[tiab], HFrEF")])[0]
    assert out == '("heart failure"[tiab] OR HFrEF)'
