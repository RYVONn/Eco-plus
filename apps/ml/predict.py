"""Try the model on photos you just took: python predict.py photo1.jpg photo2.jpg"""
import sys

import torch
from PIL import Image

from common import CLASSES, device, eval_tf, load_model

model = load_model("models/best.pt", device())
for path in sys.argv[1:]:
    x = eval_tf(Image.open(path).convert("RGB")).unsqueeze(0).to(device())
    with torch.no_grad():
        logits, reg = model(x)
    p = logits.softmax(1)[0]
    top = p.argsort(descending=True)[:3]
    guess = ", ".join(f"{CLASSES[i]} {p[i]:.0%}" for i in top)
    print(f"{path}: {guess} | fill {reg[0, 0]:.2f} contamination {reg[0, 1]:.2f}")
