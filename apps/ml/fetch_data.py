"""Downloads the labelled photos and the label table from the production API into data/.

ECO_API=https://ecoplus-api.vercel.app ECO_EMAIL=... ECO_PASSWORD=... python fetch_data.py
Add ECO_TOTP=123456 if the admin has two-factor sign-in. Only scans with consent and a human label are kept.
"""
import csv
import io
import os
import sys
from pathlib import Path

import requests

api = os.environ.get("ECO_API", "https://ecoplus-api.vercel.app").rstrip("/")
body = {"identifier": os.environ["ECO_EMAIL"], "password": os.environ["ECO_PASSWORD"]}
if os.environ.get("ECO_TOTP"):
    body["totpCode"] = os.environ["ECO_TOTP"]

login = requests.post(f"{api}/auth/login", json=body, timeout=30)
login.raise_for_status()
token = login.json().get("accessToken") or login.json()["tokens"]["accessToken"]
auth = {"Authorization": f"Bearer {token}"}

out = Path("data")
(out / "photos").mkdir(parents=True, exist_ok=True)
res = requests.get(f"{api}/admin/reports/training-data.csv", headers=auth, timeout=120)
res.raise_for_status()
rows = [r for r in csv.DictReader(io.StringIO(res.text)) if r["label_content_type"] and r["dataset_split"]]

kept, failed = [], 0
for r in rows:
    name = Path(r["photo_url"]).name
    dest = out / "photos" / name
    if not dest.exists():
        p = requests.get(f"{api}{r['photo_url']}", headers=auth, timeout=60)
        if p.status_code != 200:
            failed += 1
            continue
        dest.write_bytes(p.content)
    kept.append(r)

if not kept:
    sys.exit("No labelled photos yet. Collect scans with consent and label them in the admin app first.")
with open(out / "labels.csv", "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(kept[0].keys()))
    w.writeheader()
    w.writerows(kept)

counts = {}
for r in kept:
    key = (r["label_content_type"], r["dataset_split"])
    counts[key] = counts.get(key, 0) + 1
print(f"{len(kept)} labelled photos saved to data/ ({failed} could not be downloaded)")
for (cls, split), n in sorted(counts.items()):
    print(f"  {cls:10s} {split:5s} {n}")
