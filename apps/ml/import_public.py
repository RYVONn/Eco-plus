"""Adds a public waste photo dataset (one folder per class) to data/ so the model has a starting point.

python import_public.py --src ~/Downloads/trashnet --source trashnet --license MIT
python import_public.py --src ~/Downloads/garbage --source kunwar-gd --license "CC BY 4.0" --map biological=skip --map trash=other

Public photos go to the train and val splits only. The test split stays reserved for real bag photos from the app,
so the final accuracy is never measured on public images. Photos are copied as pub-<source>-<name> and every import
is recorded in data/SOURCES.md.
"""
import argparse
import csv
import hashlib
import shutil
from pathlib import Path

from common import CLASSES

DEFAULT_MAP = {
    "plastic": "plastic",
    "paper": "paper",
    "cardboard": "cardboard",
    "glass": "glass",
    "metal": "metal",
    "trash": "other",
    "miscellaneous trash": "other",
    "mixed": "mixed",
}
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png"}
FIELDS = ["photo_url", "label_content_type", "label_fill_level", "label_contamination", "dataset_split"]

ap = argparse.ArgumentParser()
ap.add_argument("--src", required=True, help="folder with one sub-folder per class")
ap.add_argument("--source", required=True, help="short dataset name, used in file names and SOURCES.md")
ap.add_argument("--license", required=True)
ap.add_argument("--url", default="")
ap.add_argument("--map", action="append", default=[], help="folder=class or folder=skip (repeatable)")
ap.add_argument("--val-percent", type=int, default=15)
ap.add_argument("--out", default="data")
args = ap.parse_args()

mapping = dict(DEFAULT_MAP)
for item in args.map:
    folder, _, target = item.partition("=")
    mapping[folder.strip().lower()] = target.strip().lower()
for target in mapping.values():
    if target != "skip" and target not in CLASSES:
        raise SystemExit(f"Unknown class '{target}'. Classes: {', '.join(CLASSES)} or skip")

out = Path(args.out)
(out / "photos").mkdir(parents=True, exist_ok=True)
labels_path = out / "labels.csv"
existing = []
if labels_path.exists():
    with open(labels_path, newline="", encoding="utf-8") as f:
        existing = list(csv.DictReader(f))
known = {r["photo_url"] for r in existing}

added, skipped, counts = [], {}, {}
for folder in sorted(p for p in Path(args.src).iterdir() if p.is_dir()):
    target = mapping.get(folder.name.lower())
    if target is None or target == "skip":
        skipped[folder.name] = sum(1 for f in folder.rglob("*") if f.suffix.lower() in IMAGE_SUFFIXES)
        continue
    for img in sorted(f for f in folder.rglob("*") if f.suffix.lower() in IMAGE_SUFFIXES):
        name = f"pub-{args.source}-{folder.name.lower().replace(' ', '_')}-{img.name}"
        url = f"/uploads/{name}"
        if url in known:
            continue
        bucket = int(hashlib.sha1(name.encode()).hexdigest(), 16) % 100
        split = "val" if bucket < args.val_percent else "train"
        shutil.copyfile(img, out / "photos" / name)
        added.append({"photo_url": url, "label_content_type": target, "label_fill_level": "", "label_contamination": "", "dataset_split": split})
        counts[(target, split)] = counts.get((target, split), 0) + 1

if not added:
    raise SystemExit("Nothing imported. Check that --src has one sub-folder per class (names like plastic, paper, glass).")

with open(labels_path, "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=FIELDS)
    w.writeheader()
    for r in existing + added:
        w.writerow({k: r.get(k, "") for k in FIELDS})

with open(out / "SOURCES.md", "a", encoding="utf-8") as f:
    f.write(f"- {args.source}: license {args.license}{', ' + args.url if args.url else ''}; {len(added)} photos; skipped folders: {skipped or 'none'}\n")

print(f"{len(added)} public photos added to data/ (train and val only)")
for (cls, split), n in sorted(counts.items()):
    print(f"  {cls:10s} {split:5s} {n}")
if skipped:
    print("Skipped (no matching class): " + ", ".join(f"{k} ({n})" for k, n in skipped.items()))
