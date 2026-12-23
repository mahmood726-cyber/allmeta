"""Markdown tables for RESULTS.md from analyse.py / stopping.mjs JSON files. No number in those tables is typed by hand.

    python validation/screen/tables.py perset  a.json[,b.json...]     per-dataset WSS@95 and loss, one column pair per competitor
    python validation/screen/tables.py summary a.json[,b.json...]     means, paired difference, CI, win/tie/lose, p
    python validation/screen/tables.py stop    stop.json
"""
import json
import sys

kind, files = sys.argv[1], sys.argv[2].split(",")
D = [json.load(open(f)) for f in files]
LABEL = {"wss95": "WSS@95", "loss": "Loss (lower is better)", "atd": "ATD (lower is better)", "r10": "Recall at 10%", "r20": "Recall at 20%",
         "r50": "Recall at 50%", "tnr95": "TNR@95", "prec95": "Precision at 95% recall", "f1_95": "F1 at 95% recall"}
if kind == "perset":
    for d in D:
        comps = list(d["vs"])
        rows = {}
        for c in comps:
            for r in d["vs"][c]["rows"]:
                rows.setdefault(r["dataset"], {"r": r})[c] = r
        print(f"| Dataset | Split | Records | Relevant | Prior sets | {d['page']} | " + " | ".join(comps) + " |")
        print("|---" * (6 + len(comps)) + "|")
        for n, v in sorted(rows.items(), key=lambda kv: (kv[1]["r"]["split"] != "test", kv[1]["r"]["N"])):
            r = v["r"]
            cells = [f"{v[c]['comp_wss95']:.3f} / {v[c]['comp_loss']:.3f}" if c in v else "NOT RUN" for c in comps]
            print(f"| {n} | {r['split']} | {r['N']} | {r['relevant']} | {r['priors']} | {r['page_wss95']:.3f} / {r['page_loss']:.3f} | " + " | ".join(cells) + " |")
        print()
elif kind == "summary":
    print("| Split | Page model | Competitor | Sets | Metric | Page | Competitor value | Difference in page's favour (95% CI) | Win/tie/lose | p |")
    print("|---" * 10 + "|")
    for d in D:
        for c, v in d["vs"].items():
            for q, s in v["summary"].items():
                print(f"| {d['split']} | {d['page']} | {c} | {v['covered_sets']}/{d['expected_sets']} | {LABEL[q]} | {s['page']:.4f} | {s['comp']:.4f} | "
                      f"{s['diff_page_better']:+.4f} ({s['ci95'][0]:+.4f} to {s['ci95'][1]:+.4f}) | {s['win']}/{s['tie']}/{s['lose']} | {s['p']:.3f} |")
elif kind == "stop":
    print("| Split | Ranking | Rule | Sets | Mean recall | Lowest run | Missed per set | Runs with recall >= 95% | Work saved |")
    print("|---" * 9 + "|")
    for d in D:
        for run, v in d["out"].items():
            for rule, s in v.items():
                if isinstance(s, dict):
                    print(f"| {d['split']} | {run} | {rule} | {v['covered']}/{v['expected']} | {s['recall']:.3f} | {s['minRecall']:.3f} | {s['missed']:.1f} | {100 * s['reach95']:.0f}% | {100 * s['saved']:.1f}% |")
