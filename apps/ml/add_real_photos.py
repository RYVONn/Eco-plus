"""Adds real bag photos (one folder per class) to data/ and labels.csv.

python add_real_photos.py --src ~/Desktop/bags            # all go to the test split (the honest accuracy set)
python add_real_photos.py --src ~/Desktop/bags2 --split train   # later, to teach the model the real look

--src has sub-folders named like the classes: plastic, paper, cardboard, glass, metal, mixed, other.
Photos are copied as real-<class>-<hash>.jpg, so adding the same photo twice does nothing.
The same photo is never allowed in two splits: a photo already in labels.csv is skipped.
"""
import argparse
import csv
import hashlib
from pathlib import Path

from PIL import Image, ImageOps

from common import CLASSES

try:
    from pillow_heif import register_heif_opener

    register_heif_opener()
except ImportError:
    pass

IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".heic", ".webp"}
FIELDS = ["photo_url", "label_content_type", "label_fill_level", "label_contamination", "dataset_split"]

ap = argparse.ArgumentParser()
ap.add_argument("--src", required=True)
ap.add_argument("--split", choices=["test", "train", "val"], default="test")
ap.add_argument("--out", default="data")
args = ap.parse_args()

out = Path(args.out)
(out / "photos").mkdir(parents=True, exist_ok=True)
labels_path = out / "labels.csv"
rows = []
if labels_path.exists():
    with open(labels_path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
known = {r["photo_url"] for r in rows}

added, dup, bad_folders, failed = {}, 0, [], 0
for folder in sorted(p for p in Path(args.src).iterdir() if p.is_dir()):
    cls = folder.name.lower()
    if cls not in CLASSES:
        bad_folders.append(folder.name)
        continue
    for img in sorted(f for f in folder.rglob("*") if f.suffix.lower() in IMAGE_SUFFIXES):
        digest = hashlib.sha1(img.read_bytes()).hexdigest()[:16]
        url = f"/uploads/real-{digest}.jpg"
        if url in known:
            dup += 1
            continue
        try:
            with Image.open(img) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((640, 640))
                im.save(out / "photos" / f"real-{digest}.jpg", quality=90)
        except Exception:
            failed += 1
            continue
        rows.append({"photo_url": url, "label_content_type": cls, "label_fill_level": "", "label_contamination": "", "dataset_split": args.split})
        known.add(url)
        added[cls] = added.get(cls, 0) + 1

if bad_folders:
    print("Skipped folders (not a class name): " + ", ".join(bad_folders))
if not added:
    raise SystemExit(f"Nothing added ({dup} already there, {failed} unreadable). Classes: {', '.join(CLASSES)}")

with open(labels_path, "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=FIELDS)
    w.writeheader()
    for r in rows:
        w.writerow({k: r.get(k, "") for k in FIELDS})

if failed:
    print(f"{failed} photos could not be read. iPhone HEIC files need: pip install pillow-heif (or share them as JPEG)")
print(f"{sum(added.values())} real photos added to the {args.split} split ({dup} already there, {failed} unreadable)")
for cls in CLASSES:
    n = sum(1 for r in rows if r["label_content_type"] == cls and r["dataset_split"] == args.split and r["photo_url"].startswith("/uploads/real-"))
    flag = "  <- add more (aim for 15+)" if args.split == "test" and n < 15 else ""
    print(f"  {cls:10s} {args.split} total {n}{flag}")
