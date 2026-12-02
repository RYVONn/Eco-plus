"""Exports the trained model for the phone. Needs a final test report first (python evaluate.py --final).

python export_model.py --version v1
Writes models/ecoplus-<version>.onnx. Convert it to TFLite on Colab (see README) and bundle it in the app.
"""
import argparse

import torch

from common import SIZE, load_model

ap = argparse.ArgumentParser()
ap.add_argument("--version", required=True)
args = ap.parse_args()
model = load_model("models/best.pt")
torch.onnx.export(model, torch.zeros(1, 3, SIZE, SIZE), f"models/ecoplus-{args.version}.onnx",
                  input_names=["image"], output_names=["class_logits", "fill_contamination"], opset_version=17)
print(f"models/ecoplus-{args.version}.onnx written")
