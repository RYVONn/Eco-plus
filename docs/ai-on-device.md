# Trying the bag model in the app

The model runs on the phone, in the scan screen. After a photo is taken or picked, the app reads it and, if the model is at least `AI_CONFIDENCE_THRESHOLD` sure (default 0.8), selects the material. Below that it says it is not sure and the person picks. With no model in the app it behaves as before.

The web build has no model (`tflite_flutter` needs a phone), so this is tested on an Android phone (API 26 or newer). iOS is not set up yet.

## Steps

1. Convert the trained checkpoint on Linux or Colab (not the Mac):
   ```
   pip install litert-torch torchvision pillow
   cd apps/ml
   python export_tflite.py --model models-large/best.pt --out ecoplus.tflite some_photo.jpg
   ```
   It prints the largest difference between the original and the converted model. It should be under 0.001.
2. Copy `ecoplus.tflite` to `apps/frontend/assets/models/ecoplus.tflite`.
3. Run on the phone:
   ```
   cd apps/frontend
   flutter pub get
   flutter run --dart-define=API_URL=https://ecoplus-api.vercel.app --dart-define=AI_MODEL_VERSION=dev
   ```
   `AI_MODEL_VERSION` is only for trying: the server decides when `AI_MODEL_VERSION` is set on `ecoplus-api`, and then the server's version wins.
4. Open the scan screen, take a photo of a bag, and look at the line under the photo.

## What gets sent

The scan carries `source: "ai"`, the model version, the confidence, the model's material as `contentType`, and `correctedContentType` when the person chose something else. The fill level is still the slider: the model's fill head has no training labels yet, so it is not used.

## Before it ships

- The model file is not in git yet. Decide whether to commit it (about 12 MB) before building a release.
- Real bag photos and `python evaluate.py --final` come first; the public-data accuracy is not the bag accuracy.
- The `mixed` class has no public photos, so the model will rarely say it.
