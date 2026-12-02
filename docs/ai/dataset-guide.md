# AI dataset guide (MOA-254, MOA-239, MOA-255, MOA-258)

Status: backend ready 2026-12-03. Numbers below are placeholders until the pilot shows how many photos we can collect.

## What the model has to say

Per bag photo, three outputs:

| Output | Values | Notes |
|---|---|---|
| Content type | `plastic`, `paper`, `cardboard`, `glass`, `metal`, `mixed`, `other` | The person always makes the final choice in the app. The model only suggests. |
| Fill level | 0 to 1 (0.25 = a quarter full) | Used for the pickup decision. The scale decides the reward, never the photo. |
| Contamination | 0 to 1 | Share of the bag that is not the stated material (food, wrong material, dirt). |

`mixed` means two or more materials in similar amounts. `other` means something not on the list. Both are real classes, not leftovers.

## Photo rules (for the people who take the photos)

1. Open the bag, show the contents from above, whole bag in the frame.
2. Daylight or a bright room, no flash glare, no blur.
3. One bag per photo. No faces, no ID papers, no house numbers in the frame.
4. If the bag holds two materials, say so in the note and still take one photo.

## Where photos come from

- Only scans with a photo from users who agreed to training use (`trainingConsent`, off until they say yes). Turning it off removes their photos from the queue and the export.
- Every scan in the app already stores the model guess, the user correction and, once collected, the weighed kg.

## Labelling

- Admin screen (or `GET /admin/ai/labeling-queue`): photos arrive **blind**, without the model guess or the user's choice, so the label is not biased.
- Label = class + fill level + contamination (`PUT /admin/ai/scans/:id/label`). Relabelling is allowed and audit logged.
- Fill level helper: 0.25 steps are enough (0, 0.25, 0.5, 0.75, 1). Contamination: 0, 0.1, 0.25, 0.5 or more.
- When unsure between two classes, pick `mixed` if both are clearly present, otherwise skip the photo.

## Split (the test set is locked)

- On the first label a photo gets a split from its scan id: about 80% `train`, 10% `val`, 10% `test`.
- The split never changes after that, so relabelling cannot move a photo into or out of the test set.
- The test set is used once, for the final results report (MOA-258). Never train on it.

## Targets (placeholders)

- At least 150 labelled photos per class, at least 20 of them in `test` (about 1,000 in total for the 7 classes).
- `GET /admin/ai/dataset` shows the count per class and split, what is still missing, and how often the current AI guess matched the human label.
- Label quality: have a second person label a sample of about 10% and compare. Agreement under 90% means the class definitions need work before training.

## Export

`GET /admin/reports/training-data.csv` (admin, audit logged). Columns: scan id, time, photo URL, model version, source, AI guess, confidence, user correction, weighed material and kg, and the human label, fill level, contamination and split. Download the photos with the admin session; they are private.

## Next, once there are enough labelled photos

1. Train a baseline classifier (MOA-256), evaluate on the locked test set (MOA-258).
2. Export to TFLite, quantize, test on real phones (MOA-259).
3. Integrate into the app with a low-confidence fallback to manual choice (MOA-260).
