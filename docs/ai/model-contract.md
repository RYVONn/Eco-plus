# On-device model contract (MOA-256, MOA-259, MOA-260)

What the trained model has to look like so the app can use it without backend changes. Placeholders marked as such.

## Input and output

- Input: one bag photo, resized to 224 x 224 RGB (placeholder, may change with the chosen network).
- Output, three heads:
  - class probabilities over the classes returned by `GET /ai/config` (`plastic`, `paper`, `cardboard`, `glass`, `metal`, `mixed`, `other`),
  - fill level 0 to 1,
  - contamination 0 to 1.
- `confidence` sent with the scan = the top class probability.

## How the app uses it

1. On start the app calls `GET /ai/config`. If `enabled` is false there is no model and the app asks the person for the material and fill level, as it does now.
2. With a model, the app runs it on the photo (in an isolate, never on the UI thread) and shows the suggestion. The person can always change the material.
3. The scan is sent with `source: "ai"`, `modelVersion`, `aiFillLevel`, `contamination`, `confidence`, and `correctedContentType` when the person changed the material.
4. The pickup decision only trusts the AI fill level when `confidence` is at or above `confidenceThreshold` (default 0.8, env `AI_CONFIDENCE_THRESHOLD`). Below it the person's own fill level is used.
5. The scale decides the reward. A wrong photo guess never changes points.

## Shipping a model

1. Train on labelled photos (see `dataset-guide.md`), evaluate once on the locked `test` split.
2. Export to TFLite, quantize, test on real phones.
3. Ship it inside the app build, then set `AI_MODEL_VERSION` on `ecoplus-api` to the same version string and redeploy. The app only runs the model when its own bundled version matches.
4. Watch `GET /admin/reports/ai-accuracy` (AI fill level against weighed kg) and the AI agreement on `GET /admin/ai/dataset`.

## Rollback

Clear `AI_MODEL_VERSION` and redeploy. Every app goes back to manual choice with no release.
