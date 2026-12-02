"""Accuracy report for one split: accuracy, per-class precision and recall, confusion matrix,
fill-level and contamination error, and accuracy when the app would trust the model (confidence >= 0.8).

python evaluate.py                 # validation split, as often as you like
python evaluate.py --final         # test split: the number for the report. Use it once.
"""
import argparse
import json
from pathlib import Path

import torch
from torch.utils.data import DataLoader

from common import CLASSES, BagDataset, device, load_model

ap = argparse.ArgumentParser()
ap.add_argument("--data", default="data")
ap.add_argument("--model", default="models/best.pt")
ap.add_argument("--final", action="store_true", help="evaluate on the locked test split")
ap.add_argument("--threshold", type=float, default=0.8)
args = ap.parse_args()

split = "test" if args.final else "val"
dev = device()
ds = BagDataset(args.data, split, False)
if len(ds) == 0:
    raise SystemExit(f"No labelled photos in the {split} split.")
model = load_model(args.model, dev)

probs, trues, regs, preg = [], [], [], []
with torch.no_grad():
    for x, y, r in DataLoader(ds, 32):
        logits, pr = model(x.to(dev))
        probs.append(logits.softmax(1).cpu())
        preg.append(pr.cpu())
        trues.append(y)
        regs.append(r)
P, T, R, PR = torch.cat(probs), torch.cat(trues), torch.cat(regs), torch.cat(preg)
conf, pred = P.max(1)
acc = (pred == T).float().mean().item()
sure = conf >= args.threshold
report = {"split": split, "photos": len(ds), "accuracy": acc,
          "confident_share": sure.float().mean().item(),
          "accuracy_when_confident": (pred[sure] == T[sure]).float().mean().item() if sure.any() else None}

print(f"{split}: {len(ds)} photos, accuracy {acc:.1%}")
print(f"model is confident (>= {args.threshold}) on {report['confident_share']:.0%} of photos, "
      f"accuracy there {report['accuracy_when_confident']:.1%}" if sure.any() else "model is never confident")
print(f"{'class':10s} {'photos':>6s} {'precision':>9s} {'recall':>7s}")
per = {}
for c, name in enumerate(CLASSES):
    n = (T == c).sum().item()
    tp = ((pred == c) & (T == c)).sum().item()
    predicted = (pred == c).sum().item()
    prec = tp / predicted if predicted else 0.0
    rec = tp / n if n else 0.0
    per[name] = {"photos": n, "precision": prec, "recall": rec}
    print(f"{name:10s} {n:6d} {prec:9.0%} {rec:7.0%}")
report["per_class"] = per

print("\nconfusion (rows = true class, columns = predicted):")
print(" " * 10 + "".join(f"{n[:6]:>7s}" for n in CLASSES))
matrix = torch.zeros(len(CLASSES), len(CLASSES), dtype=torch.int)
for t, p in zip(T, pred):
    matrix[t, p] += 1
for i, name in enumerate(CLASSES):
    print(f"{name:10s}" + "".join(f"{v:7d}" for v in matrix[i].tolist()))
report["confusion"] = matrix.tolist()

for k, label in enumerate(["fill level", "contamination"]):
    m = R[:, k] >= 0
    if m.any():
        mae = (PR[m, k] - R[m, k]).abs().mean().item()
        report[f"{label.replace(' ', '_')}_mae"] = mae
        print(f"{label}: average error {mae:.2f} (0 to 1 scale, {m.sum().item()} photos)")

Path("reports").mkdir(exist_ok=True)
Path(f"reports/{split}.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
print(f"\nSaved reports/{split}.json")
