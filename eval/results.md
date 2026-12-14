# Tone classifier evaluation

- Run: `npm run eval -- data` on 2026-12-14
- Data: **48 recordings from 1 speaker(s)** in `data`
- Ground truth: 0 from a listener’s label (labels.csv), 48 from the intended tone in the file name
- Tone counts: T1 12, T2 12, T3 12, T4 12
- “none” = no voiced syllable found; counted as wrong

## Summary

| method | accuracy |
|---|---|
| template · own range | 36/48 = 75.0% (95% CI 61–85%) |
| template · absolute height (old) | 19/48 = 39.6% (95% CI 27–54%) |
| template · fixed range | 29/48 = 60.4% (95% CI 46–73%) |
| logistic regression · own range | 45/48 = 93.8% (95% CI 83–98%) |

## template · own range

Template matching on the speaker’s own 1–5 scale, shape first, height as a smaller penalty (default)

| true ↓ / predicted → | T1 | T2 | T3 | T4 | recall |
|---|---:|---:|---:|---:|---:|
| **T1** | **12** | 0 | 0 | 0 | 100% |
| **T2** | 0 | **4** | 8 | 0 | 33% |
| **T3** | 0 | 1 | **11** | 0 | 92% |
| **T4** | 3 | 0 | 0 | **9** | 75% |

| speaker | correct | accuracy |
|---|---:|---:|
| s01 | 36/48 | 75.0% |

## template · absolute height (old)

Template matching on the own range, comparing absolute height instead of shape first: the method before the Tone 1 fix

| true ↓ / predicted → | T1 | T2 | T3 | T4 | recall |
|---|---:|---:|---:|---:|---:|
| **T1** | **0** | 12 | 0 | 0 | 0% |
| **T2** | 0 | **7** | 5 | 0 | 58% |
| **T3** | 0 | 1 | **8** | 3 | 67% |
| **T4** | 8 | 0 | 0 | **4** | 33% |

| speaker | correct | accuracy |
|---|---:|---:|
| s01 | 19/48 | 39.6% |

## template · fixed range

Same, but one fixed range (100–250 Hz) for everyone: tests whether speaker normalisation helps

| true ↓ / predicted → | T1 | T2 | T3 | T4 | recall |
|---|---:|---:|---:|---:|---:|
| **T1** | **12** | 0 | 0 | 0 | 100% |
| **T2** | 0 | **12** | 0 | 0 | 100% |
| **T3** | 11 | 1 | **0** | 0 | 0% |
| **T4** | 7 | 0 | 0 | **5** | 42% |

| speaker | correct | accuracy |
|---|---:|---:|
| s01 | 29/48 | 60.4% |

## logistic regression · own range

Features + logistic regression, 5-fold over files (only 1 speaker!)

| true ↓ / predicted → | T1 | T2 | T3 | T4 | recall |
|---|---:|---:|---:|---:|---:|
| **T1** | **11** | 1 | 0 | 0 | 92% |
| **T2** | 0 | **12** | 0 | 0 | 100% |
| **T3** | 0 | 1 | **10** | 1 | 83% |
| **T4** | 0 | 0 | 0 | **12** | 100% |

| speaker | correct | accuracy |
|---|---:|---:|
| s01 | 45/48 | 93.8% |

## Speaker ranges

| speaker | range | source |
|---|---|---|
| s01 | 182–292 Hz | calibration.wav |
