import csv
import json
from pathlib import Path

import torch
from PIL import Image
from torch import nn
from torchvision import models, transforms

CLASSES = ["plastic", "paper", "cardboard", "glass", "metal", "mixed", "other"]
SIZE = 224
MEAN, STD = [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]

train_tf = transforms.Compose([
    transforms.RandomResizedCrop(SIZE, scale=(0.6, 1.0)),
    transforms.RandomHorizontalFlip(),
    transforms.RandomRotation(20),
    transforms.ColorJitter(0.4, 0.4, 0.4, 0.05),
    transforms.ToTensor(),
    transforms.Normalize(MEAN, STD),
    transforms.RandomErasing(p=0.25, scale=(0.02, 0.15)),
])
eval_tf = transforms.Compose([
    transforms.Resize((SIZE, SIZE)),
    transforms.ToTensor(),
    transforms.Normalize(MEAN, STD),
])


class BagDataset(torch.utils.data.Dataset):
    """Rows of data/labels.csv for one split. Fill level and contamination are -1 when missing."""

    def __init__(self, data_dir: Path, split: str, train: bool):
        self.dir = Path(data_dir)
        self.tf = train_tf if train else eval_tf
        with open(self.dir / "labels.csv", newline="", encoding="utf-8") as f:
            rows = [r for r in csv.DictReader(f) if r["dataset_split"] == split and r["label_content_type"] in CLASSES]
        self.rows = rows

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, i):
        r = self.rows[i]
        img = Image.open(self.dir / "photos" / Path(r["photo_url"]).name).convert("RGB")
        fill = float(r["label_fill_level"]) if r["label_fill_level"] else -1.0
        dirt = float(r["label_contamination"]) if r["label_contamination"] else -1.0
        return self.tf(img), CLASSES.index(r["label_content_type"]), torch.tensor([fill, dirt])


class BagNet(nn.Module):
    """MobileNetV3 backbone (small or large) with three heads: class, fill level, contamination."""

    def __init__(self, pretrained: bool, arch: str = "small"):
        super().__init__()
        self.arch = arch
        if arch == "large":
            weights = models.MobileNet_V3_Large_Weights.DEFAULT if pretrained else None
            self.backbone, width = models.mobilenet_v3_large(weights=weights).features, 960
        else:
            weights = models.MobileNet_V3_Small_Weights.DEFAULT if pretrained else None
            self.backbone, width = models.mobilenet_v3_small(weights=weights).features, 576
        self.pool = nn.AdaptiveAvgPool2d(1)
        self.cls = nn.Linear(width, len(CLASSES))
        self.reg = nn.Linear(width, 2)

    def forward(self, x):
        z = self.pool(self.backbone(x)).flatten(1)
        return self.cls(z), torch.sigmoid(self.reg(z))


def load_model(path: str, device: str = "cpu") -> BagNet:
    ckpt = torch.load(path, map_location=device)
    m = BagNet(pretrained=False, arch=ckpt.get("arch", "small"))
    m.load_state_dict(ckpt["model"])
    return m.to(device).eval()


def device() -> str:
    if torch.cuda.is_available():
        return "cuda"
    return "mps" if torch.backends.mps.is_available() else "cpu"


def save_classes(out: Path):
    out.write_text(json.dumps(CLASSES), encoding="utf-8")
