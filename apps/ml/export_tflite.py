"""Turns a trained checkpoint into the .tflite file the app bundles.

python export_tflite.py --model models-large/best.pt --out models-large/ecoplus-v1.tflite [photo.jpg ...]

Input: one 224x224 RGB photo as float32 in 0..1, channels last (1, 224, 224, 3). The ImageNet
normalisation is inside the model, so the app only resizes and divides by 255.
Output 0: class probabilities in the order of CLASSES. Output 1: [fill level, contamination], both 0..1.

Needs `pip install litert-torch` and runs on Linux or Colab, not on the Mac.
Photos given on the command line are run through both models, as a check that the conversion kept the answers.
"""
import argparse

import litert_torch
import torch
from PIL import Image
from torch import nn

from common import CLASSES, MEAN, SIZE, STD, eval_tf, load_model


class Packaged(nn.Module):
    def __init__(self, model: nn.Module):
        super().__init__()
        self.model = model
        self.register_buffer("mean", torch.tensor(MEAN).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor(STD).view(1, 3, 1, 1))

    def forward(self, x):
        logits, reg = self.model((x - self.mean) / self.std)
        return logits.softmax(1), reg


ap = argparse.ArgumentParser()
ap.add_argument("--model", default="models/best.pt")
ap.add_argument("--out", required=True)
ap.add_argument("photos", nargs="*")
args = ap.parse_args()

packaged = Packaged(load_model(args.model)).eval()
channels_last = litert_torch.to_channel_last_io(packaged, args=[0]).eval()
sample = torch.rand(1, SIZE, SIZE, 3)
edge = litert_torch.convert(channels_last, (sample,))
edge.export(args.out)
print(f"{args.out} written")

inputs = [sample]
for path in args.photos:
    x = eval_tf(Image.open(path).convert("RGB"))
    inputs.append((x * torch.tensor(STD).view(3, 1, 1) + torch.tensor(MEAN).view(3, 1, 1)).permute(1, 2, 0).unsqueeze(0))
worst = 0.0
for x in inputs:
    with torch.no_grad():
        want_p, want_r = packaged(x.permute(0, 3, 1, 2))
    got_p, got_r = edge(x)
    got_p, got_r = torch.as_tensor(got_p), torch.as_tensor(got_r)
    worst = max(worst, (got_p - want_p).abs().max().item(), (got_r - want_r).abs().max().item())
    if (got_p.argmax() != want_p.argmax()).item():
        print("WARNING: the converted model picks a different class than the original")
for path, x in zip(args.photos, inputs[1:]):
    p = torch.as_tensor(edge(x)[0])[0]
    print(f"{path}: {CLASSES[p.argmax()]} {p.max():.0%}")
print(f"largest difference between the original and the converted model: {worst:.5f} (should be under 0.001)")
