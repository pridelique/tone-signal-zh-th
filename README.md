# Tone Signal 声调

A Mandarin tone coach for Thai speakers. Say a syllable, see what your voice actually did, and get feedback in Thai.

**Live:** [tone-signal.vercel.app](https://tone-signal.vercel.app)

<!-- Screenshots: add 3–4 images here (practice view, pitch lab, calibration). -->

## The problem

Tones are the hardest part of Mandarin for beginners, and getting one wrong changes the word: mā 妈 is "mother", mà 骂 is "to scold". Most apps play a recording and say "repeat after me". They don't show what your voice did or why it was wrong.

Thai speakers start with an advantage: Thai is tonal too, so they already control pitch. Tone Signal draws the learner's pitch over the target tone shape and explains the difference in Thai, using Thai tones where the comparison holds.

## What it does

- **Calibration.** You say กา ก่า ก้า ก๊า ก๋า, the five Thai tones on one mid-class syllable. The app finds your own low and high pitch, so a low voice and a high voice are judged on the same scale.
- **Practice.** Pick one of 16 words (ma, ba, yi, wu in all four tones), with hanzi, pinyin and Thai meaning. Record it. The app draws your pitch curve over the target shape, says which tone it heard, gives a score and one or two tips in Thai.
- **Reference audio.** The browser's Mandarin text-to-speech voice, where the device has one, and "Hum the shape", which plays the target pitch movement at a height that suits your voice.
- **Pitch lab.** Record anything. See the raw pitch in Hz, semitones or the 1–5 scale; each syllable is cut out and labelled with the tone it looks like.

## How it works

```
mic → frames (2048 samples, 10 ms hop) → skip silence → YIN pitch per frame
    → fix octave jumps → median filter
    → Hz → semitones → position in the speaker's range (1–5, Chao tone letters)
    → cut into syllables, resample each to 20 points
    → template matching → detected tone, score, Thai feedback
```

**Pitch detection.** A small YIN implementation ([`src/pitch/yin.ts`](src/pitch/yin.ts)), tested against signals of known pitch and against the `pitchy` library as an independent reference. Silent frames are skipped; octave jumps (YIN locking onto half or double the period) are moved back, then a median filter smooths the curve.

**Normalisation.** Pitch is converted to semitones and placed on a 1–5 scale between the speaker's low and high pitch, taken as the 5th and 95th percentiles of the calibration recording so one glitchy frame can't stretch the range. A range under about 3 semitones is rejected.

**Classification.** Each syllable is compared with the textbook shapes T1 = 55, T2 = 35, T3 = 214 or 21, T4 = 51. The distance looks at shape first:

1. remove the average height of both curves;
2. let the template stretch or shrink in height (×0.6 to ×1.5) and keep the best fit, so a fall of two levels is still a fall;
3. add a small penalty for the difference in height, ignoring the first half level.

The first version compared absolute height. Testing on my own voice showed why that fails: the top of the scale comes from the Thai high and rising tones, so my flat Tone 1 sat below it and was read as Tone 2 every time. A first fix (shape only) then read short falls as Tone 1. The stretchable templates fixed both. The settings were chosen so a fixed list of 27 textbook-style cases passes ([`classify.test.ts`](src/tone/classify.test.ts)), not tuned on recordings.

**Feedback.** Hand-written rules per tone, using the start, end, lowest point and slope of the curve. Tone 1 is judged by shape only; "go higher" appears only when it was heard as the low Tone 3.

### Thai ↔ Mandarin comparisons

These are approximations, not facts, and have not been checked by a Chinese teacher yet.

| Mandarin | Nearest Thai | How close |
|---|---|---|
| T4 falling (51) | เสียงโท (ก้า, ค่า) | reasonably close; Mandarin T4 seems sharper and faster (to check) |
| T3 low (21) | เสียงเอก (ก่า) | reasonably close for the low form |
| T1 high level (55) | none | weak, so the tips describe the shape instead |
| T2 rising (35) | none | weak: Thai จัตวา (ก๋า) dips before it rises, so the tips describe the shape |

## Evaluation

`npm run eval` runs every method on a folder of labelled recordings and prints accuracy with a 95% Wilson interval, a confusion matrix and results per speaker. Layout and recording guide: [`docs/dataset.md`](docs/dataset.md). Full output: [`eval/results.md`](eval/results.md).

**Pilot: 48 recordings from 1 speaker (me, a beginner), 3 takes of each of the 16 words.** Ground truth is the tone I intended to say.

| method | accuracy |
|---|---|
| **template · own range** (used in the app) | **36/48 = 75.0%** (95% CI 61–85%) |
| template · absolute height (before the fix) | 19/48 = 39.6% (95% CI 27–54%) |
| template · fixed range (no speaker normalisation) | 29/48 = 60.4% (95% CI 46–73%) |
| logistic regression · own range | 45/48 = 93.8% (95% CI 83–98%) |

What the pilot shows:

- **The shape-first fix mattered.** Tone 1 went from 0/12 to 12/12, Tone 4 from 4/12 to 9/12.
- **Speaker normalisation mattered.** With one fixed range for everyone, Tone 3 was right 0/12 times; with my own range, 11/12.
- **Tone 2 is the weak point.** 8 of 12 were read as Tone 3. I haven't yet checked whether that is the classifier or my pronunciation (starting the rise with a dip).
- **Logistic regression looks strong but isn't comparable.** With one speaker it was trained and tested on folds of my own recordings, so it learned my voice, mistakes included. It needs other speakers before it can be judged, and the app does not use it.

## Limitations

- One speaker, a learner, so the numbers are a pilot, not a measure of how well the app works for others.
- Ground truth is the intended tone. No native listener has labelled the recordings, so some "errors" may be real pronunciation mistakes.
- The Tone 1 / Tone 4 fix was made after seeing problems with my own voice, so these numbers are likely optimistic.
- Isolated syllables only: no neutral tone, no tone changes in connected speech (such as 3 + 3 → 2 + 3).
- The reference voice is text-to-speech, not a native recording.
- The Thai meanings and the Thai ↔ Mandarin comparisons still need a teacher's check.

## Security and privacy

- **Audio never leaves the browser.** Pitch is computed on the device. Calibration stores two numbers (low and high Hz) in `localStorage`. Saving a WAV is a manual download.
- **Strict headers** ([`vercel.json`](vercel.json)): a Content Security Policy that only allows the site's own scripts, styles and connections; microphone allowed for this origin only; `nosniff`; a strict referrer policy.
- **Optional AI coach** ([`docs/ai-feedback.md`](docs/ai-feedback.md)), built but switched off on the live site. When on, it sends Claude only 13 pitch numbers, never audio; the API key stays in a server function; requests are rate-limited per IP and capped per day; the reply is checked (length, Thai script, no markup or links) and replaced by the template tips if it fails; it is rendered as plain text.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (vitest)
npm run eval     # needs recordings in data/, see docs/dataset.md
```

Built with React, TypeScript and Vite, deployed on Vercel. No audio library in the app: recording uses `getUserMedia` and an AudioWorklet, and pitch detection is the YIN in `src/pitch/yin.ts` (`pitchy` is used only in tests).
