# Tone Signal 声调

A web app that helps Thai speakers practise Mandarin tones. You say a word, the app shows what your voice did, and it tells you in Thai what to fix.

**Live:** [tone-signal.vercel.app](https://tone-signal.vercel.app)

<p>
  <img src="docs/screenshots/practice.png" alt="Practice: the learner's pitch line for mà drawn over the falling Tone 4 shape, with a score and a tip in Thai" width="32%">
  <img src="docs/screenshots/pitch-lab.png" alt="Pitch lab: four syllables split out and labelled with the tone each looks like" width="32%">
  <img src="docs/screenshots/calibration.png" alt="Calibration: pitch of the five Thai tones on กา and the speaker's range" width="32%">
</p>

The screenshots use my own recordings from the pilot test. Left: Practice. Middle: Pitch lab with mā má mǎ mà in a row (my má is read as Tone 3, the same problem the evaluation found). Right: Calibration.

## The problem

Tones are the hardest part of Mandarin for beginners. If you get a tone wrong, you say a different word: mā 妈 means "mother", but mà 骂 means "to scold". Most apps just play a recording and say "repeat after me". They don't show what your voice did, or why it was wrong.

Thai speakers have an advantage here. Thai also uses tones, so Thai speakers already know how to control their pitch. Tone Signal draws your pitch as a line next to the correct tone shape, and explains the difference in Thai. Where a Thai tone sounds similar, the tips use it as an example.

## What it does

- **Calibration.** You say กา ก่า ก้า ก๊า ก๋า (all five Thai tones). The app learns how low and how high your voice goes. This way, a low voice and a high voice are judged in the same way.
- **Practice.** Choose one of 16 words (ma, ba, yi, wu, each in four tones). Each word shows the Chinese character, the pinyin and the Thai meaning. Record yourself. The app draws your pitch over the target shape, tells you which tone it heard, gives a score, and gives one or two tips in Thai.
- **Example audio.** You can hear the word from the browser's Mandarin voice (if your device has one). "Hum the shape" plays only the pitch movement, at a height that fits your voice.
- **Pitch lab.** Record anything you like. You can see your pitch in Hz, in semitones or on a 1–5 scale. The app splits the recording into syllables and guesses the tone of each one.

## How it works

```
microphone -> short frames (2048 samples, every 10 ms) -> skip silent frames
  -> find the pitch of each frame (YIN)
  -> fix octave errors -> smooth the line (median filter)
  -> Hz -> semitones -> position between your low and high pitch (1–5 scale)
  -> split into syllables, stretch each one to 20 points
  -> compare with the 4 tone shapes -> tone, score, Thai tips
```

**Finding the pitch.** The app uses its own small version of YIN, a well-known pitch detection method ([`src/pitch/yin.ts`](src/pitch/yin.ts)). It is tested with sounds whose pitch is known, and checked against another library, `pitchy`. Silent frames are skipped. Sometimes YIN gives a pitch that is exactly double or half the real one (an "octave error"), so these points are moved back. A median filter then smooths the line.

**Making voices comparable.** Pitch in Hz is changed to semitones, a musical unit that works the same for low and high voices. Then each point is placed on a 1–5 scale, where 1 is your low pitch and 5 is your high pitch. Your low and high pitch come from the calibration recording. The app uses the 5% and 95% points instead of the lowest and highest values, so one bad frame can't spoil the range. If the range is smaller than about 3 semitones, the app asks you to try again.

**Choosing the tone.** Each syllable is compared with the four textbook tone shapes: Tone 1 = 55 (high and flat), Tone 2 = 35 (rising), Tone 3 = 214 or 21 (low), Tone 4 = 51 (falling). The comparison looks at the shape first:

1. Remove the average height of both lines, so only the shape is left.
2. Let the tone shape grow or shrink in height (×0.6 to ×1.5), and keep the best match. So a fall of 2 levels still counts as a fall.
3. Add a small extra cost if the heights are very different. A difference of up to half a level is ignored.

The first version compared the exact height instead. Testing with my own voice showed the problem. The top of the scale comes from the Thai high and rising tones, so my flat Tone 1 was lower than the top, and the app read it as Tone 2 every time. My first fix (shape only) broke Tone 4: short falls were read as Tone 1 or 3. Letting the shapes grow and shrink fixed both. I chose the settings so that 27 textbook-style test cases all pass ([`classify.test.ts`](src/tone/classify.test.ts)). They were not tuned on recordings.

**Tips.** Each tone has hand-written rules that look at the start, end, lowest point and slope of the line. Tone 1 is judged only by its shape. The app only says "go higher" when it actually heard the low Tone 3.

### Thai <-> Mandarin comparisons

These comparisons are rough guides, not facts. A Chinese teacher has not checked them yet.

| Mandarin | Closest Thai tone | How close |
|---|---|---|
| Tone 4, falling (51) | เสียงโท (ก้า, ค่า) | quite close; Mandarin Tone 4 may fall more sharply and quickly (needs checking) |
| Tone 3, low (21) | เสียงเอก (ก่า) | quite close for the low form |
| Tone 1, high and flat (55) | none | not close, so the tips describe the shape instead |
| Tone 2, rising (35) | none | not close: Thai จัตวา (ก๋า) goes down before it goes up, so the tips describe the shape |

## Evaluation

`npm run eval` tests every method on a folder of labelled recordings. It prints the accuracy with a 95% confidence interval (Wilson), a confusion matrix (which tones get mixed up), and results for each speaker. How to record and name the files: [`docs/dataset.md`](docs/dataset.md). Full results: [`eval/results.md`](eval/results.md).

**Pilot test: 48 recordings from 1 speaker (me, a beginner), 3 recordings of each of the 16 words.** The correct answer is the tone I meant to say.

| method | accuracy |
|---|---|
| **template, own range** (used in the app) | **36/48 = 75.0%** (95% CI 61–85%) |
| template, exact height (before the fix) | 19/48 = 39.6% (95% CI 27–54%) |
| template, one fixed range for everyone | 29/48 = 60.4% (95% CI 46–73%) |
| logistic regression, own range | 45/48 = 93.8% (95% CI 83–98%) |

What the pilot shows:

- **Comparing shape first helped a lot.** Tone 1 went from 0/12 to 12/12. Tone 4 went from 4/12 to 9/12.
- **Using each speaker's own range helped.** With one fixed range for everyone, Tone 3 was right 0 out of 12 times. With my own range, it was right 11 times.
- **Tone 2 is the weakest.** 8 of 12 were read as Tone 3. I don't know yet if this is the app's mistake or mine (maybe my voice goes down before it goes up).
- **Logistic regression looks good, but the number can't be trusted yet.** With only one speaker, it was trained and tested on my own recordings, so it learned my voice, including my mistakes. It needs recordings from other people first. The app does not use it.

## Limitations

- Only one speaker, and a learner. These numbers are a first test, not proof that the app works well for everyone.
- The correct answer is the tone I meant to say. No native speaker has checked the recordings, so some "errors" may be my real pronunciation mistakes.
- I fixed Tone 1 and Tone 4 after seeing problems with my own voice, so these numbers are probably a bit too good.
- Single syllables only. No neutral tone, and no tone changes in full sentences (for example, 3 + 3 -> 2 + 3).
- The example voice is text-to-speech, not a real native speaker.
- A teacher still needs to check the Thai meanings and the Thai <-> Mandarin comparisons.

## Security and privacy

- **Your audio never leaves the browser.** The pitch is measured on your device. Calibration saves only two numbers (your low and high pitch) in `localStorage`. A recording is only saved if you press "Save WAV".
- **Strict browser rules** ([`vercel.json`](vercel.json)). A Content Security Policy only allows the site's own scripts, styles and connections. Only this site can use the microphone. `nosniff` stops the browser from guessing file types, and the referrer policy sends less information to other sites.
- **AI coach (not in the app).** The repo also has a server function that can turn the pitch numbers into Thai tips with Claude ([`docs/ai-feedback.md`](docs/ai-feedback.md)). It is not connected to the app, to keep the site free to run. It was designed so that:
  - it sends Claude only 13 numbers about your pitch, never audio;
  - the API key stays on the server;
  - each IP address has a daily limit, and there is a total daily limit;
  - the reply is checked (length, mostly Thai, no code or links), and the normal tips are used if the check fails.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests (vitest)
npm run eval     # needs recordings in data/, see docs/dataset.md
```

Built with React, TypeScript and Vite, and hosted on Vercel. The app uses no audio library. Recording uses `getUserMedia` and an AudioWorklet, and pitch detection is the YIN code in `src/pitch/yin.ts` (`pitchy` is used only in tests).
