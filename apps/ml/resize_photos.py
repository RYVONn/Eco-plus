"""Shrinks every photo in data/photos so its short side is at most --size pixels (default 320).
Training only uses 224 px crops, so this keeps quality and makes loading much faster.
Files keep their names, so labels.csv stays valid. Safe to run again.

python resize_photos.py
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image


def shrink(args):
    path, size = args
    try:
        with Image.open(path) as img:
            w, h = img.size
            if min(w, h) <= size:
                return 0
            scale = size / min(w, h)
            fmt = img.format or "JPEG"
            out = img.convert("RGB").resize((round(w * scale), round(h * scale)), Image.LANCZOS)
        out.save(path, format=fmt, quality=90) if fmt == "JPEG" else out.save(path, format=fmt)
        return 1
    except Exception:
        return -1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data")
    ap.add_argument("--size", type=int, default=320)
    args = ap.parse_args()
    files = [p for p in (Path(args.data) / "photos").iterdir() if p.is_file()]
    with ProcessPoolExecutor() as pool:
        results = list(pool.map(shrink, [(p, args.size) for p in files], chunksize=64))
    print(f"photos: {len(files)}  shrunk: {results.count(1)}  already small: {results.count(0)}  failed: {results.count(-1)}")


if __name__ == "__main__":
    main()
