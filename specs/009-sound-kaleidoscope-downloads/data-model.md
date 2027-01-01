# Data model

## 1. Feature frame (`features.js` → visualizations, `featureStore.js`)

One per spectrum, 86 a second.

| Field | Meaning | Change |
|---|---|---|
| `timestamp`, `spectrum`, `bass`, `mid`, `treble`, `power`, `centroid`, `onset` | as measured, background included | none |
| `sound` | level above the background, all ranges together, on the 0 to 1 scale | replaces `voice` |
| `soundActive` | a sound counts now | replaces `voiceActive` |
| `soundOnset` | a sound, note or syllable starts | replaces `voiceOnset` |
| `above` | `{ spectrum, bass, mid, treble, power, centroid }` with the background taken off; all 0 until the background is known | new, not stored |

Demonstration frames (`demo.js`) have no `sound…` fields and no `above`: they count as sound, with their plain levels.

## 2. Download data

`format` becomes `sync-audio-visual/features@2`: `voice` → `sound`, `voiceActive` → `soundActive`. Nothing reads these files back.

## 3. Catalog entry "Kaleidoscope"

| Field | Value |
|---|---|
| id | `kaleidoscope-custom` (unchanged) |
| also found as | `kaleidoscope` |
| knob keys, preset ids, defaults | unchanged, so old links and saved versions keep their settings |
| names on the page | group "Voice" → "Sound"; preset "Loud voice" → "Loud" |

## 4. Published files

`downloads.json` as in [008 data-model § 9](../008-csharp-maui/data-model.md), with two entries: Windows installer and ZIP, version `1.0.1`.
