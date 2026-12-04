"""Trains the bag model on the `train` split and keeps the epoch with the best macro-F1 on `val`.
The `test` split is never read here.

python train.py --epochs 15
python train.py --epochs 20 --arch large --out models-large   # more accurate, bigger model
"""
import argparse
import time
from pathlib import Path

import torch
from torch import nn
from torch.utils.data import DataLoader

from common import CLASSES, BagDataset, BagNet, device, save_classes

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data")
    ap.add_argument("--epochs", type=int, default=15)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--arch", choices=["small", "large"], default="small", help="large is more accurate and about 3x slower on the phone")
    ap.add_argument("--label-smoothing", type=float, default=0.1)
    ap.add_argument("--no-pretrained", action="store_true", help="skip ImageNet weights (only for the smoke test)")
    ap.add_argument("--out", default="models")
    args = ap.parse_args()

    dev = device()
    train_ds, val_ds = BagDataset(args.data, "train", True), BagDataset(args.data, "val", False)
    if len(train_ds) == 0 or len(val_ds) == 0:
        raise SystemExit("Need photos in both the train and val splits.")
    train_dl = DataLoader(train_ds, args.batch, shuffle=True, num_workers=args.workers)
    val_dl = DataLoader(val_ds, args.batch, num_workers=args.workers)

    counts = torch.zeros(len(CLASSES))
    for r in train_ds.rows:
        counts[CLASSES.index(r["label_content_type"])] += 1
    present = (counts > 0).sum()
    weights = torch.where(counts > 0, counts.sum() / (counts.clamp(min=1) * present), torch.zeros(len(CLASSES))).to(dev)

    model = BagNet(pretrained=not args.no_pretrained, arch=args.arch).to(dev)
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs)
    ce = nn.CrossEntropyLoss(weight=weights, label_smoothing=args.label_smoothing)


    def macro_f1(pred, true):
        f1s = []
        for c in range(len(CLASSES)):
            tp = ((pred == c) & (true == c)).sum().item()
            fp = ((pred == c) & (true != c)).sum().item()
            fn = ((pred != c) & (true == c)).sum().item()
            if tp + fn == 0:
                continue
            f1s.append(2 * tp / (2 * tp + fp + fn))
        return sum(f1s) / max(len(f1s), 1)


    out = Path(args.out)
    out.mkdir(exist_ok=True)
    best = -1.0
    for epoch in range(args.epochs):
        t0 = time.time()
        model.train()
        total = 0.0
        for x, y, reg in train_dl:
            x, y, reg = x.to(dev), y.to(dev), reg.to(dev)
            logits, pred_reg = model(x)
            loss = ce(logits, y)
            mask = reg >= 0
            if mask.any():
                loss = loss + 0.5 * nn.functional.mse_loss(pred_reg[mask], reg[mask])
            opt.zero_grad()
            loss.backward()
            opt.step()
            total += loss.item() * len(x)
        sched.step()

        model.eval()
        preds, trues = [], []
        with torch.no_grad():
            for x, y, _ in val_dl:
                preds.append(model(x.to(dev))[0].argmax(1).cpu())
                trues.append(y)
        p, t = torch.cat(preds), torch.cat(trues)
        f1, acc = macro_f1(p, t), (p == t).float().mean().item()
        print(f"epoch {epoch + 1:2d}  loss {total / len(train_ds):.3f}  val accuracy {acc:.1%}  val macro-F1 {f1:.3f}  {time.time() - t0:.0f}s ({len(train_ds) / (time.time() - t0):.1f} img/s)")
        if f1 > best:
            best = f1
            torch.save({"model": model.state_dict(), "arch": args.arch}, out / "best.pt")

    save_classes(out / "classes.json")
    print(f"best val macro-F1 {best:.3f}, saved to {out / 'best.pt'}")


if __name__ == "__main__":
    main()
