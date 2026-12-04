# EcoPlus bag model (MOA-256, 258, 259)

Trains a small image model (MobileNetV3-Small) that says what is in a bag (plastic, paper, cardboard, glass, metal, mixed, other) and estimates fill level and contamination. Run it on Google Colab (free GPU) or any computer with Python 3.10+.

Only the labelled photos are used. Contract with the app: `docs/ai/model-contract.md`. How to collect and label: `docs/ai/dataset-guide.md`.

## The loop

1. **Collect.** In the app, sign in as a citizen, turn on "use my photos for training" and scan real bags (different materials, light, fill levels). Staff can do the same.
2. **Label.** Admin app > AI > Label photos. Aim for about 150 per class. `GET /admin/ai/dataset` shows what is missing.
2b. **Optional: public starter data.** Download a public set (TrashNet, Garbage Dataset, RealWaste; check its licence), unzip it so each class is a folder, then `python import_public.py --src <folder> --source trashnet --license MIT`. Folders named plastic, paper, cardboard, glass, metal map directly, `trash` becomes `other`, others are skipped (`--map name=class` to change). Public photos go to train and val only: the test split must stay real bag photos. Sources are recorded in `data/SOURCES.md`. Then run `python dedup_public.py` once: public sets overlap, and a copy in both train and val would inflate the validation accuracy. Re-running step 3 keeps the imported public rows.
2d. **Honest validation and better accuracy.** `python dedup_public.py` now also drops mirrored and rotated copies (use `--no-variants` for the old behaviour), so run it again before training: the val number drops a little and becomes closer to the truth. `train.py` uses label smoothing and stronger augmentation. For a more accurate (about 3x slower on the phone) model: `python train.py --epochs 20 --arch large --out models-large`, then `python evaluate.py --model models-large/best.pt`. Keep the large model only if it is clearly better on val and the phone is still fast enough.
3. **Download.**
   ```
   pip install -r requirements.txt
   ECO_API=https://ecoplus-api.vercel.app ECO_EMAIL=<admin email> ECO_PASSWORD=<password> python fetch_data.py
   ```
4. **Train.** `python train.py --epochs 15` (minutes on a GPU, longer on CPU). It keeps the best epoch by validation score.
5. **Check accuracy.** `python evaluate.py` prints accuracy, precision and recall per class, a confusion table (which materials get mixed up) and how often the model is sure. This uses the validation split, run it as often as you like.
6. **Try your own photos.** Take new photos that are not in the app and run `python predict.py photo1.jpg photo2.jpg`.
7. **Improve.** Look at the confusion table. Add more photos of the classes that get confused, label them, fetch, train again. Repeat until the numbers are good enough (placeholder target: 85% accuracy and at least 70% recall for every class; agree the real target with the supervisor).
8. **Final number.** `python evaluate.py --final` reads the locked test split. Run it once, for the report (MOA-258), never to tune the model.
9. **Ship.** `python export_tflite.py --model models-large/best.pt --out ecoplus.tflite` (Linux or Colab), bundle it in the app, then set `AI_MODEL_VERSION=v1` on `ecoplus-api` (MOA-259, MOA-260). The app side and a way to try it are in `docs/ai-on-device.md`.

## Notes

- Photos from the same bag or the same day should not be spread over train and test. The split is fixed per scan by the backend; when collecting, scan many different bags rather than many photos of one.
- `python smoke_test.py` checks that the scripts run on fake photos. It says nothing about accuracy.
- The scripts were run only on fake data so far. The first real run on Colab may need small fixes.
- `export_tflite.py` needs `pip install litert-torch` (Linux or Colab; it does not run on the Mac). It checks the converted model against the original and prints the largest difference. It was tested on a model with random weights, not yet on a trained one.
- The fill-level and contamination heads have no labels in the public data, so their numbers mean nothing yet. The app only uses the material.
