# Building the test set

The evaluation script (`npm run eval`) reads labelled recordings from `data/`.
`data/` is in `.gitignore`: **voice recordings never go into git.** Only the summary
`eval/results.md` is committed.

## Consent first

Before recording anyone else:

- Tell them what it's for (testing a tone classifier for a student portfolio project).
- Recordings stay on your laptop, are not uploaded or published, and only the numbers in
  `eval/results.md` (no names, no audio) appear in the repo.
- They can ask you to delete their files at any time.
- Use a speaker ID such as `s01`, not their name.

## Folder layout

```
data/
  labels.csv                 optional, see below
  s01/
    calibration.wav          the five Thai words มา ม่า ม้า ม๊า ม๋า
    ma1_20261213-101500.wav  <syllable><tone>_<anything>.wav
    ma2_20261213-101512.wav
    ...
  s02/
    ...
```

- The tone in the file name is the tone the speaker **intended**.
- One syllable per file. If there is more than one, the script uses the longest.
- `calibration.wav` is optional but recommended. Without it the script estimates the
  range from that speaker's own test recordings and says so in the report.

## Recording with the app

1. Press **Recalibrate** and say the five Thai words. Press **Save WAV**: the file is named
   `calibration.wav`.
2. In **Practice**, pick a word, record it once, press **Save WAV**. The file is named after
   the word you picked, e.g. `ma3_20261213-101500.wav` (the intended tone).
3. Move the downloaded files into `data/<speaker>/`.

A first small set: syllables `ma`, `yi`, `ba`, `wu` × 4 tones × 3 takes = 48 files per speaker.

## Native speakers vs learners

- **Native speakers**: intended tone = heard tone, so the file name is enough.
- **Thai learners**: what they meant and what came out can differ. Ask a teacher or a native
  speaker to listen and write down the tone they **heard**, in `data/labels.csv`:

```
file,heard
s03/ma2_20261213-101512.wav,3
s03/ma3_20261213-101530.wav,3
```

When a file is listed there, the script scores against the heard tone. The report says how
many labels came from a listener and how many from file names.

## Running

```
npm run eval
```

Prints the summary and writes `eval/results.md`. Only numbers from this command on real
recordings go in the README.

`npm run make-synthetic` + `npm run eval -- data-synthetic --out eval/synthetic.md` runs the
same pipeline on generated tones. That only checks the code works; its accuracy means
nothing about real speech.
