# Scan test sheet for real phones (MOA-263)

Purpose: find out how the bag scan behaves on real devices and in bad conditions. Nobody has run this yet; every result cell is empty on purpose.

## Devices

| Tier | Device | OS | RAM | Camera notes |
|---|---|---|---|---|
| Low Android | | | | |
| Mid Android | | | | |
| High Android | | | | |
| iPhone | | | | |

Use the build from the current release, note its version, and clear the app data between devices.

## Cases

For each case: take the photo, note what the model said (material, fill level, confidence), what the app did, and the time from tap to result.

| # | Case | Expected |
|---|---|---|
| 1 | Good light, one clean bag | Result shown, confidence high, user can confirm |
| 2 | Bad light (evening, indoor) | Either a usable result or a clear "retake" message; never a confident wrong answer without the manual option |
| 3 | Blurry photo | Asks to retake or falls back to manual selection |
| 4 | Dark bag | Same as 2 |
| 5 | Wet bag (shiny surface) | Same as 2 |
| 6 | Two bags in one photo | Asks for one bag, or the result is clearly marked uncertain |
| 7 | Offline when scanning | Scan is queued, shown as waiting, sent once the network returns, not duplicated |
| 8 | Camera permission denied | Explains why, offers the gallery or manual entry, no crash |
| 9 | Training consent not given | Scan works; the image is never added to the training export |
| 10 | Confidence below the threshold | The user's own fill level is used; if none is given the app asks for it (`422 fill_level_required`) |

## Results

Copy this table once per device.

| Case | Model said | Time (s) | Pass/Fail | Notes |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |
| 6 | | | | |
| 7 | | | | |
| 8 | | | | |
| 9 | | | | |
| 10 | | | | |

Send failures and the photos that caused them (with consent) to `bugs.md` and, for model errors, to the AI training set.
