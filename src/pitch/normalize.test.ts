// Milestone 3 "done" check: the same tone said by a low voice and a high voice
// should give similar curves after normalisation (and clearly different ones before).
// These are synthetic voices; the real check is Belle speaking low and high herself.

import { describe, expect, it } from 'vitest'
import { concat, contour, silence } from '../test/signals'
import { normaliseSyllables, rangeFromPoints, resample, segmentSyllables, toChao, type SpeakerRange } from './normalize'
import { analyse, hzToSemitones, type PitchPoint } from './track'

const SR = 48000

// Standard citation contours on the 1–5 scale, as functions of normalised time u ∈ [0, 1].
const TONES: Record<string, { chao: (u: number) => number; seconds: number }> = {
  T1: { chao: () => 5, seconds: 0.35 }, // 55
  T2: { chao: (u) => 3 + 2 * u, seconds: 0.35 }, // 35
  T3: { chao: (u) => (u < 0.5 ? 2 - 2 * u : 1 + 6 * (u - 0.5)), seconds: 0.45 }, // 214
  T4: { chao: (u) => 5 - 4 * u, seconds: 0.3 }, // 51
}

/** Inverse of toChao: where a given 1–5 level sits in Hz for this speaker. */
function chaoToHz(level: number, r: SpeakerRange): number {
  const span = hzToSemitones(r.highHz) - hzToSemitones(r.lowHz)
  return r.lowHz * 2 ** ((((level - 1) / 4) * span) / 12)
}

/** One synthetic speaker saying T1–T4 with short pauses in between. */
function speak(range: SpeakerRange): Float32Array {
  const parts: Float32Array[] = [silence(SR, 0.1)]
  for (const { chao, seconds } of Object.values(TONES)) {
    parts.push(contour((u) => chaoToHz(chao(u), range), SR, seconds), silence(SR, 0.15))
  }
  return concat(...parts)
}

const meanAbsDiff = (a: number[], b: number[]) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length

const LOW_VOICE: SpeakerRange = { lowHz: 85, highHz: 145 } // narrower range, ~9 st
const HIGH_VOICE: SpeakerRange = { lowHz: 175, highHz: 350 } // wider range, 12 st

describe('toChao', () => {
  const r = { lowHz: 100, highHz: 200 }
  it('maps the range ends to 1 and 5', () => {
    expect(toChao(100, r)).toBeCloseTo(1)
    expect(toChao(200, r)).toBeCloseTo(5)
  })
  it('is linear in semitones, so the geometric middle is 3', () => {
    expect(toChao(Math.sqrt(100 * 200), r)).toBeCloseTo(3)
  })
})

describe('rangeFromPoints', () => {
  it('uses percentiles so one wild frame does not stretch the range', () => {
    const pts: PitchPoint[] = Array.from({ length: 100 }, (_, i) => ({ t: i, hz: 100 + i }))
    pts[50] = { t: 50, hz: 900 } // glitch
    const r = rangeFromPoints(pts)!
    expect(r.highHz).toBeLessThan(200)
    expect(r.lowHz).toBeGreaterThanOrEqual(100)
  })
  it('refuses a flat, monotone calibration', () => {
    const pts = Array.from({ length: 100 }, (_, i) => ({ t: i, hz: 150 + (i % 3) }))
    expect(rangeFromPoints(pts)).toBeNull()
  })
})

describe('segmentation and resampling', () => {
  const run = (t0: number, t1: number, hz = 150) => {
    const out: PitchPoint[] = []
    for (let t = t0; t <= t1 + 1e-9; t += 0.01) out.push({ t, hz })
    return out
  }
  it('splits on real pauses, bridges short dropouts, drops tiny blips', () => {
    const pts = [
      ...run(0, 0.3),
      { t: 0.31, hz: null }, { t: 0.32, hz: null }, // 30 ms dropout: same syllable
      ...run(0.33, 0.5),
      ...run(0.7, 1.0), // after a 200 ms pause: new syllable
      ...run(1.3, 1.33), // 30 ms blip: dropped
    ]
    const s = segmentSyllables(pts)
    expect(s.length).toBe(2)
    expect(s[0].start).toBeCloseTo(0)
    expect(s[0].end).toBeCloseTo(0.5)
  })
  it('resample keeps a straight line straight and returns n points', () => {
    const pts = Array.from({ length: 37 }, (_, i) => ({ t: i * 0.01, hz: 100 + i }))
    const out = resample(pts, 10)
    expect(out.length).toBe(10)
    out.forEach((v, i) => expect(v).toBeCloseTo(100 + (36 * i) / 9, 6))
  })
})

describe('low voice vs high voice (Milestone 3 done-check)', () => {
  const low = normaliseSyllables(analyse(speak(LOW_VOICE), SR), LOW_VOICE)
  const high = normaliseSyllables(analyse(speak(HIGH_VOICE), SR), HIGH_VOICE)
  const rows: Record<string, string>[] = []

  it('finds the four syllables for both speakers', () => {
    expect(low.length).toBe(4)
    expect(high.length).toBe(4)
  })

  Object.entries(TONES).forEach(([name, tone], i) => {
    it(`${name}: curves match after normalisation, differ before`, () => {
      const truth = Array.from({ length: 20 }, (_, k) => tone.chao(k / 19))
      const st = (hz: number[]) => hz.map((h) => hzToSemitones(h))
      const before = meanAbsDiff(st(low[i].hz), st(high[i].hz)) // semitones re 100 Hz
      const after = meanAbsDiff(low[i].chao, high[i].chao) // 1–5 scale
      rows.push({
        tone: name,
        'raw diff (st)': before.toFixed(2),
        'normalised diff (1–5)': after.toFixed(3),
        'low vs truth (1–5)': meanAbsDiff(low[i].chao, truth).toFixed(3),
        'high vs truth (1–5)': meanAbsDiff(high[i].chao, truth).toFixed(3),
      })
      expect(before).toBeGreaterThan(5) // an octave apart → very different without normalisation
      expect(after).toBeLessThan(0.3) // under a third of one Chao level
      expect(meanAbsDiff(low[i].chao, truth)).toBeLessThan(0.4)
      expect(meanAbsDiff(high[i].chao, truth)).toBeLessThan(0.4)
    })
  })

  it('prints the comparison table', () => {
    console.table(rows)
  })
})
