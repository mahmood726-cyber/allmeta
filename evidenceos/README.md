# EvidenceOS

EvidenceOS is a serverless living-evidence watch that turns open trial and
publication metadata into a public update gate for a living meta-analysis.

This MVP ships one source-backed demo topic (finerenone in cardiorenal and
heart-failure populations) and builds a report for any other topic from its query (see "Any topic"). It uses ClinicalTrials.gov for trial records and
OpenAlex for publication candidates, then publishes a static browser dashboard
under the Ahmadmeta GitHub Pages site.

## Build

```bash
python3 evidenceos/scripts/build_report.py
```

Use the cached source payload for deterministic local rebuilds when
`data/source-cache.json` is present:

```bash
python3 evidenceos/scripts/build_report.py --offline
```

## Any topic

The finerenone topic is the built-in demo. Any other topic is built from its query strings:

```bash
python3 evidenceos/scripts/build_report.py \
  --title "Empagliflozin in heart failure" \
  --ctgov-query "empagliflozin AND heart failure" \
  --condition-term "heart failure" --anchor 2025-01-01
```

This writes `data/report-empagliflozin-in-heart-failure.json` (and its source cache) and the page opens it with
`?report=empagliflozin-in-heart-failure`. The build also writes `data/report-<slug>-data.js`, the same report as a
script, which the page reads when it is opened from a local copy (`file://`). `--openalex-query` sets a different OpenAlex search (default: the same text),
`--condition-term` (repeatable) names the condition words that make a trial core (none: everything the registry query
returns is core), `--min-meta-ready` and `--topic-file topic.json` do what they say. The query is recorded in the report
and in its receipt, and the disclosure table calls it user-supplied. The summary rules are the ones the 80 synthetic
registers check against R; they do not depend on the topic. The engine tests for a second topic use payloads in the shape
of the two registries' responses, because the registries could not be reached from the build environment.

## Static vs Dynamic Disclosure

| Item | Status | Reason |
| --- | --- | --- |
| Topic query | Static for the demo, user-supplied for any other | The demo topic is locked so changes in evidence state are auditable; another topic's query is recorded in its report and receipt. |
| Trial and publication records | Dynamic source-derived | Generated from ClinicalTrials.gov and OpenAlex JSON payloads. |
| Clinical effect estimates | Not inferred | No pooled effect is generated until source-backed effect extraction is connected. |
| Dashboard | Static | GitHub Pages serves the generated report without a backend. |

## Validation

```bash
pytest -q -p no:cacheprovider evidenceos/tests
node --check evidenceos/app.js
```

## Limits

EvidenceOS currently detects evidence-update signals. It does not change a
clinical pooled estimate until effect extraction is connected to the existing
Ahmadmeta/WebR analysis engines and source-backed extraction review passes.
