// Speaker and time normalisation, so contours from different voices and
// different syllable lengths can be compared directly.
//
// 1. Pitch:  Hz → semitones → position inside the speaker's own range,
//            on the 1–5 scale tone linguists use (Chao tone letters):
//              1 = the speaker's low pitch, 5 = their high pitch.
//            So T1 "55" sits near 5 for everyone, a man or a woman.
// 2. Time:   cut the contour into syllables (voiced stretches) and resample
//            each one to a fixed number of points, from u = 0 (start) to 1 (end).

import { hzToSemitones, type PitchPoint } from './track'

export type SpeakerRange = {
  lowHz: number // ~ the speaker's "1"
  highHz: number // ~ the speaker's "5"
}

/** Chao scale: low → 1, high → 5, linear in semitones (so it works the same for every voice). */
export function toChao(hz: number, range: SpeakerRange): number {
  const lo = hzToSemitones(range.lowHz)
  const hi = hzToSemitones(range.highHz)
  return 1 + (4 * (hzToSemitones(hz) - lo)) / (hi - lo)
}

/**
 * Estimate a speaker's range from calibration speech.
 * We use the 5th and 95th percentiles of voiced frames rather than min/max,
 * so a single glitchy frame can't stretch the range.
 */
export function rangeFromPoints(points: PitchPoint[], lowPct = 0.05, highPct = 0.95): SpeakerRange | null {
  const hz = points.flatMap((p) => (p.hz === null ? [] : [p.hz])).sort((a, b) => a - b)
  if (hz.length < 20) return null // too little voiced speech to trust
  const q = (f: number) => hz[Math.min(hz.length - 1, Math.max(0, Math.round(f * (hz.length - 1))))]
  const range = { lowHz: q(lowPct), highHz: q(highPct) }
  // A range narrower than ~3 semitones means the person didn't vary their pitch; don't trust it.
  if (hzToSemitones(range.highHz) - hzToSemitones(range.lowHz) < 3) return null
  return range
}

export type Syllable = {
  start: number // seconds
  end: number // seconds
  points: PitchPoint[] // voiced points only
}

/**
 * Split a contour into syllables: runs of voiced frames.
 * - gaps shorter than maxGapSec are bridged (a brief dropout inside one syllable)
 * - runs shorter than minDurSec are dropped (clicks, breath noise)
 */
export function segmentSyllables(points: PitchPoint[], maxGapSec = 0.06, minDurSec = 0.08): Syllable[] {
  const runs: PitchPoint[][] = []
  let current: PitchPoint[] = []
  let lastVoicedT = -Infinity
  for (const p of points) {
    if (p.hz === null) continue
    if (current.length && p.t - lastVoicedT > maxGapSec) {
      runs.push(current)
      current = []
    }
    current.push(p)
    lastVoicedT = p.t
  }
  if (current.length) runs.push(current)

  return runs
    .filter((r) => r.at(-1)!.t - r[0].t >= minDurSec)
    .map((r) => ({ start: r[0].t, end: r.at(-1)!.t, points: r }))
}

/**
 * Resample a syllable to n evenly spaced points in time (linear interpolation).
 * Gaps that were bridged in segmentSyllables get interpolated across here.
 */
export function resample(points: PitchPoint[], n = 20): number[] {
  const voiced = points.filter((p): p is { t: number; hz: number } => p.hz !== null)
  if (voiced.length === 0) return []
  if (voiced.length === 1) return Array(n).fill(voiced[0].hz)
  const t0 = voiced[0].t
  const t1 = voiced.at(-1)!.t
  const out: number[] = []
  let j = 0
  for (let i = 0; i < n; i++) {
    const t = t0 + ((t1 - t0) * i) / (n - 1)
    while (j < voiced.length - 2 && voiced[j + 1].t < t) j++
    const a = voiced[j]
    const b = voiced[j + 1]
    const w = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t)
    out.push(a.hz + w * (b.hz - a.hz))
  }
  return out
}

export type NormalisedSyllable = {
  start: number
  duration: number // seconds; kept because tone 3 tends to be longer
  hz: number[] // resampled, n points
  chao: number[] // the same points on the speaker's 1–5 scale
}

export function normaliseSyllables(points: PitchPoint[], range: SpeakerRange, n = 20): NormalisedSyllable[] {
  return segmentSyllables(points).map((s) => {
    const hz = resample(s.points, n)
    return { start: s.start, duration: s.end - s.start, hz, chao: hz.map((h) => toChao(h, range)) }
  })
}

// Alternative normalisation, kept for the M4 comparison:
// z-score of semitones (how many standard deviations from the speaker's mean).
export function zScoreSemitones(hz: number[], meanSt: number, sdSt: number): number[] {
  return hz.map((h) => (hzToSemitones(h) - meanSt) / sdSt)
}
