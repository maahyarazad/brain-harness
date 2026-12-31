# Contract: which sounds count

`web-client/src/studio/audio/features.js`, shared by the website and the apps. Pure: no clock, no randomness. `createFeatureExtractor({ sampleRate, fftSize, hopSize, soundGate })`.

## Constants

| Name | Value | Meaning |
|---|---|---|
| `SOUND_GROUPS` | 14 | ranges, evenly spaced on a log scale from 40 Hz to 11,025 Hz (or half the sample rate), each at least one bin; bin 0 is left out |
| `OVER_BACKGROUND_DB` | 9 | how far a range must stand out |
| `SOUND_GATE_DB` | −45 | the softest sound that counts, in dBFS above the background; `soundGate()` can lower it at any frame |
| `SOUND_OPEN_FRAMES` | 3 | frames in a row until it counts (35 ms) |
| `SOUND_HOLD_FRAMES` | 15 | frames it goes on after the last one (174 ms) |
| `LEARN_FRAMES` | 22 | frames that set the first background (0.26 s); nothing counts before |
| `DIGITAL_SILENCE_DB` | −100 | quieter frames never count and leave the background as it is |
| `TAKE_OFF` | 4 | how many times the background is taken off the levels |
| `STEADY_S`, `STEADY_DB` | 10, 8 | a range is steady when its bins and the one on either side, each smoothed over 0.1 s, have swung less than 8 dB in 10 s, taken as the mean of the bins; the first swing beyond that ends it at once |

Times are turned into frames with `sampleRate / hopSize`, so 44,100/1,024/512 and 22,050/512/256 behave alike.

## Rules, for every frame

1. `P[g]`: power of range `g`. The first 22 frames: background `B[g]` = their mean.
2. Range `g` stands out when `P[g] > B[g] × 10^0.9`. The sound's level is the sum of `P[g] − B[g]` over those ranges.
3. The frame is loud when a range stands out and that level reaches the gate. Three loud frames in a row open; 15 that are not close.
4. Then the background moves (time constants):

| Case | `B[g]` goes towards |
|---|---|
| `P[g] < B[g]`, a sound counts or the frame is loud | `P[g]`, 0.5 s |
| `P[g] < B[g]` otherwise | `P[g]`, 3 s |
| the range is steady | its smoothed level, 1 s |
| nothing counts and the frame is not loud | `P[g]`, 3 s |
| a sound counts | nowhere |

5. `above`: every bin of range `g` keeps the share `1 − 4 × B[g] / P[g]` of its power, never below 0. The levels, the 32 ranges and the centroid are computed from the rest as they are from the measured powers. *(Changed while building: taking the background off once, bin by bin, left rumble only 2 dB lower, because noise swings around its mean. This way it is about 9 dB lower, and a sound 9 dB over the background loses 3 dB.)*
6. `soundOnset`: today's rule for `voiceOnset` (a rise of more than 3 dB and more than the mean + 1.5 standard deviations of the last 0.5 s, at most every 0.12 s, remembered until the sound counts), applied to the level of rule 2, never below −60 dBFS.
7. `reset()` forgets everything, the background too.

*(Changed while building: the first rule, a swing of the whole range under 4 dB, took a regular beat and changing chords for steady. After 10 s of a song its treble fell from 0.46 to 0.10. The measured swings are in [research.md](../research.md) R3.)*

## `levels.js`

Uses `held.above ?? held`, `soundActive` and `soundOnset`. The colour stays while there is no centroid (0). The gates, sensitivity, attack, release and hold stay. The result's `voiced` becomes `sounding`.

## Must hold

The numbers of [spec.md](../spec.md) SC-001 to SC-003, for both sizes.
