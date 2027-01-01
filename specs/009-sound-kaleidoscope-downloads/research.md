# Research

Measured on 2026-12-31 on the user's Windows 11 computer. The trial code is not in the repository; [contracts/sound-detection.md](./contracts/sound-detection.md) has the rule.

## R1. FFTW is not missing

**Decision**: Leave `audio/`, `native/` and `app/pack.ps1` as they are.

**Rationale**: The DLLs of the installed app 1.0.0, run with generated sound:

| Check | Result |
|---|---|
| FFTW loads | 3.3.10 |
| Against the C# FFT, 172 spectra | largest difference 0.0000038 at a peak of 40 |
| The app's listening session, 5 s | 86.2 spectra a second, none missing, 13 ms old (median) |

**Not proven**: the microphone itself. Every automatic check replaces it with a tone, `specs/008-csharp-maui/research.md` R18 says it "was not opened", and T078 is open. Its settings look right: 48 kHz, 2 channels, float, raw mode supported, not muted, level at 100% (+36 dB, the most there is, which also raises the noise).

## R2. Why the picture stops

**Finding**: `web-client/src/studio/audio/features.js` takes the quietest level of the last 2 s as background and wants 9 dB more. Anything without a gap becomes its own background after 2 s. It also wants half of the energy between 80 Hz and 4 kHz, so rumble hides everything else.

The user's own recording from the website (3 December, levels only) shows the second fault: steady rumble under 250 Hz at −28 dBFS, 72% of the frames refused by the half-of-the-energy rule, 18 switches on and off in 40 s at an unchanged level.

## R3. The new rule

**Decision**: Background per range of sound; a sound counts when it stands 9 dB over the background in at least one range. The background follows the mean while nothing sounds, waits while something does, and takes over what has been steady for 10 s.

**Rationale**: Share of frames that count, per 5 seconds, now and in the trial:

| Sound | Now | Trial |
|---|---|---|
| Steady noise alone, 4 kinds, −50 and −30 dBFS, 40 s | 0, once 8% | 0 |
| Speech, quiet room | 77 to 85% | 78 to 85% |
| Held note, 8 s | 43%, then 0 | 100% |
| Singing without pauses, 30 s | 43%, then 0 | 100% |
| Claps, one a second | 0 | 26 to 27% |
| Six pieces of Windows' own alarm music, 30 s, quiet room | 41 to 77% | 41 to 98% |
| The same over rumble of −28 dBFS | 34 to 74% | 36 to 100% |
| Speech over that rumble | 74 to 88% | 94 to 100% |
| A fan switched on | 43%, then 0 | 100% for 10 s, then 29%, then 0 |
| The apps' test signal (2 s) | heard | heard |
| A steady 1 kHz tone from the start | 0 | 0 |

The table is from the trial. The finished rule differs in one point, below; its numbers are in [measurements.md](./measurements.md). The lower numbers for music come from the pauses inside those pieces. On the user's recording the trial rests for the first 17 s and then answers single events; that recording was rebuilt from 32 ranges, so it is only a hint.

**What is steady** (found while building): the trial called a range steady when it swung less than 4 dB as a whole. That took a regular hi-hat and changing chords for noise after 10 s. The single bins tell them apart. Mean swing of a range's bins in 10 s, each smoothed over 0.1 s, in dB:

| | Range of 1 bin | 2 to 8 bins | 11 to 85 bins |
|---|---|---|---|
| Four noises, the most | 8.7 | 7.4 | 6.9 |
| A generated song, the least | 8.1 | 8.5 | 10.5 |
| The sound of `kaleidoscope_sample.mp4`, the least | 8.1 | 13.7 | 16.7 |

So the limit is 8 dB, and a range is judged together with the bin on either side of it, because chance has its say in a single bin: without that, 3 of 60 noises took 17 to 21 s to be ignored.

**Alternatives considered**:

- *A longer window for the quietest level*: dense music has no quiet moment in 10 s either.
- *No background at all, only a fixed limit*: this microphone's rumble is louder than soft speech.
- *Windows' own noise suppression instead of raw mode*: it is made for speech and removes music. It would also help only one of the systems.

## R4. Levels above the background

**Decision**: Each frame gets `above`, the same levels with four times the background taken off each range. (Once, bin by bin, left the rumble only 2 dB lower, because noise swings around its mean.) The pictures use it. The measured levels stay for Download data.

**Rationale**: Rumble at −28 dBFS alone would hold the bass at about half strength for as long as any other sound counts.

## R5. The old id of the Kaleidoscope

**Decision**: Keep `kaleidoscope-custom` as the id, and let `findEntry("kaleidoscope")` return that entry.

**Rationale**: The page, saved visualizations and imports all look ids up with `findEntry`, and `validateConfig` writes the module's own id, so one line covers them. The server answers unknown page addresses with `index.html`. The other way round, every saved Kaleidoscope custom and its links would need the alias.

## R6. Downloads

**Finding**: On 2026-12-31 the live server sent `VisualizationPlayground-1.0.0-windows-x64.msi` (96,294,786 bytes) and `.zip` (121,642,486 bytes), but `/downloads/downloads.json` answered 404. The page treats that as "no downloads yet", as designed. No APK was found under the expected names.

**Decision**: No change to the page. Publish 1.0.1 with `app/release.mjs --with-fftw`, which writes the list.

**Rationale**: 1.0.0 has the fault of R2. The public repository already holds the same commit as `main`, and `LICENSE` is reachable there; only the tag is missing.
