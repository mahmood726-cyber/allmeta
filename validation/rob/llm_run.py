"""Optional local-LLM baseline (never part of the page). Talks to a llama.cpp server on localhost.
  llama-server -m qwen2.5-3b-instruct-q4_k_m.gguf -t 2 -c 4096 --port 8177   then   python -I llm_run.py"""
import json, os, random, time, urllib.request
W = os.environ["ROB_WORK"]; DOMS = ["sequence", "allocation", "performance", "detection", "attrition", "reporting"]
Q = {"sequence": ("random sequence generation (selection bias)", "low = a random method is described (computer, random number table, coin, minimisation); high = a non-random method (alternation, date of birth, record number); unclear = method not described"),
 "allocation": ("allocation concealment (selection bias)", "low = central allocation, numbered identical containers, or sequentially numbered opaque sealed envelopes; high = staff could foresee assignments; unclear = not described"),
 "performance": ("blinding of participants and personnel (performance bias)", "low = participants and personnel blinded, or lack of blinding unlikely to matter; high = not blinded and the outcome could be influenced; unclear = not described"),
 "detection": ("blinding of outcome assessment (detection bias)", "low = assessors blinded, or the outcome is unlikely to be influenced; high = not blinded and the measurement could be influenced; unclear = not described"),
 "attrition": ("incomplete outcome data (attrition bias)", "low = no or few missing data, balanced between groups with similar reasons, or handled properly; high = many or unbalanced missing data that could bias the result; unclear = not described"),
 "reporting": ("selective reporting (reporting bias)", "low = protocol available or all expected outcomes reported; high = pre-specified or key outcomes missing or incompletely reported; unclear = insufficient information")}
PROMPT = "You assess risk of bias in a randomised trial with the Cochrane risk of bias tool.\nDomain: {0}\nCriteria: {1}.\n\nSentences found in the trial report:\n{2}\n\nUsing only these sentences, answer with exactly one word: low, high or unclear."
def sample():
    R = json.load(open(f"{W}/data/nc_held.page.json", encoding="utf-8")); rng = random.Random(20261223); out = []
    for d in DOMS: out += rng.sample(sorted((r for r in R if r["dom"] == d), key=lambda r: r["id"]), 20)
    return [out[d * 20 + i] for i in range(20) for d in range(6)]  # round-robin, so a time-capped run stays balanced
def ask(r):
    ev = "\n".join("- " + s[:500] for s in r["ev"][:12]) or "- (none found)"
    body = dict(messages=[dict(role="user", content=PROMPT.format(*Q[r["dom"]], ev))], temperature=0, seed=1, max_tokens=8)
    q = urllib.request.Request("http://127.0.0.1:8177/v1/chat/completions", json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(q, timeout=900))["choices"][0]["message"]["content"]
if __name__ == "__main__":
    p = f"{W}/llm_raw.json"; raw = json.load(open(p)) if os.path.exists(p) else {}
    S = sample(); T0 = time.time(); CAP = 60 * float(os.environ.get("LLM_CAP_MIN", "75"))
    for i, r in enumerate(S):
        if r["id"] in raw: continue
        if i % 6 == 0 and time.time() - T0 > CAP: print("time cap reached after", i, "records"); S = S[:i]; break
        t = time.time(); a = ask(r); raw[r["id"]] = dict(answer=a, sec=round(time.time() - t, 1)); json.dump(raw, open(p, "w"))
        if i % 10 == 9: print(i + 1, "/", len(S), "last %.1fs" % raw[r["id"]]["sec"], flush=True)
    out, bad = {}, 0
    for r in S:
        w = raw[r["id"]]["answer"].strip().lower().strip(".*\"' "); ok = w in ("low", "high", "unclear"); bad += not ok; out[r["id"]] = w if ok else "unclear"
    json.dump(out, open(f"{W}/llm_preds.json", "w")); sec = sorted(x["sec"] for x in raw.values())
    print("records", len(out), "unparseable", bad, "median sec", sec[len(sec) // 2])
