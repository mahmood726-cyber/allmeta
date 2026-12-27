"""Download ASySD's five labelled sets (OSF 2b8uq, duplicates_labelled/) and check their sha256.
    python download_osf.py <output dir>
Uses files.osf.io directly, which kept answering while api.osf.io was in maintenance mode on 23 Dec 2026."""
import hashlib, json, os, sys, urllib.request

BASE = "https://files.osf.io/v1/resources/2b8uq/providers/osfstorage/"
SHA256 = {
    "Depression_duplicates_labelled.csv": "85392814cb4bbba2bad155e8a25c24b1bb223f5f17c0439285fcc162a72d7cea",
    "NeuroImaging_duplicates_labelled.csv": "46ef8c7d8149acc522c0d3f82725c2b8d55cd234938a063d6e6be4395a0e37bc",
    "Diabetes_duplicates_labelled.csv": "55abf08312b6da338d7f5c57466573604aa32da0c1a224fa25b031b17dd3aef7",
    "Cardiac_duplicates_labelled.csv": "037f06b3cd7b457a08b29e721ebdfbf73ac17b16a6230c5810430bd9004ea2eb",
    "SRSR_duplicates_labelled.csv": "93ccc1007c9ad7c3793db03473aab4a4fbbfb292fcabbd981be8c98a97ab8e36",
}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "python-client"}), timeout=300).read()


def main(out):
    os.makedirs(out, exist_ok=True)
    folder = next(x["attributes"]["path"] for x in json.loads(get(BASE))["data"] if x["attributes"]["name"] == "duplicates_labelled")
    files = {x["attributes"]["name"]: x["attributes"]["path"] for x in json.loads(get(BASE + folder.strip("/") + "/"))["data"]}
    bad = 0
    for name, want in SHA256.items():
        path = os.path.join(out, name)
        if not os.path.exists(path):
            data = get(BASE + files[name].strip("/"))
            with open(path, "wb") as f:
                f.write(data)
        with open(path, "rb") as f:
            ok = hashlib.sha256(f.read()).hexdigest() == want
        bad += not ok
        print(name, os.path.getsize(path), "sha256 ok" if ok else "SHA256 MISMATCH")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main(sys.argv[1])
