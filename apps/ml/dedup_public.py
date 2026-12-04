"""Removes duplicate and near-duplicate public photos from data/labels.csv.

python dedup_public.py            # default data/
python dedup_public.py --dry-run  # only report

Public sets overlap (some collections reuse TrashNet photos, resized or recompressed). If one photo sits in train
and a copy in val, the validation accuracy looks better than it is. Photos are compared by a 64-bit difference hash
(Hamming distance <= --distance), also against their mirrored and 90/180/270 degree rotated versions. In every group of look-alikes one photo is kept. A group whose copies carry
different labels is dropped completely. Only rows from import_public.py (pub-*) are touched; real app photos are
never removed. The old table is saved as labels.csv.bak, the photo files stay on disk.
"""
import argparse
import csv
import shutil
from pathlib import Path

from PIL import Image

FIELDS = ["photo_url", "label_content_type", "label_fill_level", "label_contamination", "dataset_split"]

ap = argparse.ArgumentParser()
ap.add_argument("--data", default="data")
ap.add_argument("--distance", type=int, default=3)
ap.add_argument("--dry-run", action="store_true")
ap.add_argument("--no-variants", action="store_true", help="do not look for flipped or rotated copies")
args = ap.parse_args()

data = Path(args.data)
with open(data / "labels.csv", newline="", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))


def is_public(r):
    return Path(r["photo_url"]).name.startswith("pub-")


def dhash_img(img: Image.Image) -> int:
    small = img.convert("L").resize((9, 8))
    px = list(small.get_flattened_data() if hasattr(small, "get_flattened_data") else small.getdata())
    bits = 0
    for y in range(8):
        for x in range(8):
            bits = (bits << 1) | (px[y * 9 + x] > px[y * 9 + x + 1])
    return bits


def variants(img: Image.Image):
    """The photo as is, then its mirror and 90/180/270 degree turns (all 8 orientations)."""
    out = []
    for base in (img, img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)):
        for turn in (None, Image.Transpose.ROTATE_90, Image.Transpose.ROTATE_180, Image.Transpose.ROTATE_270):
            out.append(dhash_img(base if turn is None else base.transpose(turn)))
    return out


def dhash(path: Path):
    with Image.open(path) as img:
        return variants(img)[:1] if args.no_variants else variants(img)


public = [i for i, r in enumerate(rows) if is_public(r)]
hashes = {}
for n, i in enumerate(public, 1):
    try:
        hashes[i] = dhash(data / "photos" / Path(rows[i]["photo_url"]).name)
    except OSError:
        pass
    if n % 2000 == 0:
        print(f"  hashed {n}/{len(public)}")

parent = {i: i for i in hashes}


def find(i):
    while parent[i] != i:
        parent[i] = parent[parent[i]]
        i = parent[i]
    return i


# Pigeonhole: two hashes within distance <= 3 share at least one of 4 equal 16-bit bands.
buckets = {}
for i, hs in hashes.items():
    for band in range(4):
        buckets.setdefault((band, (hs[0] >> (16 * band)) & 0xFFFF), []).append(i)
for i, hs in hashes.items():
    for h in hs:
        for band in range(4):
            for j in buckets.get((band, (h >> (16 * band)) & 0xFFFF), []):
                if j != i and find(i) != find(j) and (hashes[j][0] ^ h).bit_count() <= args.distance:
                    parent[find(j)] = find(i)

groups = {}
for i in hashes:
    groups.setdefault(find(i), []).append(i)

drop, conflict_groups, cross_split = set(), 0, 0
for members in groups.values():
    if len(members) < 2:
        continue
    members.sort()
    if len({rows[i]["label_content_type"] for i in members}) > 1:
        conflict_groups += 1
        drop.update(members)
        continue
    if len({rows[i]["dataset_split"] for i in members}) > 1:
        cross_split += 1
    drop.update(members[1:])

kept = [r for i, r in enumerate(rows) if i not in drop]
print(f"public photos checked: {len(hashes)}")
print(f"rows removed: {len(drop)} (copies, plus every photo in {conflict_groups} groups with conflicting labels)")
print(f"groups that had copies in both train and val: {cross_split}")
print(f"rows: {len(rows)} -> {len(kept)}")

if not args.dry_run and drop:
    shutil.copyfile(data / "labels.csv", data / "labels.csv.bak")
    with open(data / "labels.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        for r in kept:
            w.writerow({k: r.get(k, "") for k in FIELDS})
    print("labels.csv updated (backup: labels.csv.bak)")
