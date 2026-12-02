"""Checks that the scripts run end to end on fake photos (no real data, no downloads): python smoke_test.py"""
import csv
import random
import subprocess
import sys
from pathlib import Path

from PIL import Image

from common import CLASSES

root = Path("smoke_data")
(root / "photos").mkdir(parents=True, exist_ok=True)
rows = []
for ci, cls in enumerate(CLASSES):
    for i in range(10):
        name = f"{cls}{i}.jpg"
        shade = 30 + ci * 30
        Image.new("RGB", (300, 300), (shade, 255 - shade, random.randint(0, 255))).save(root / "photos" / name)
        rows.append({"photo_url": f"/uploads/{name}", "label_content_type": cls, "label_fill_level": "0.5",
                     "label_contamination": "0.1", "dataset_split": (["train"] * 6 + ["val"] * 2 + ["test"] * 2)[i]})
with open(root / "labels.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0]))
    w.writeheader()
    w.writerows(rows)
run = lambda *a: subprocess.run([sys.executable, *a], check=True)
run("train.py", "--data", str(root), "--epochs", "2", "--no-pretrained", "--out", "smoke_models")
run("evaluate.py", "--data", str(root), "--model", "smoke_models/best.pt")
print("smoke test passed")
