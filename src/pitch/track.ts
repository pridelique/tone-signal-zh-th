// Turns a whole recording (or a live stream) into a pitch contour:
// cut into overlapping frames → skip silent frames → YIN → fix octave jumps → median smoothing.

import { yin, type YinOptions } from './yin'

export type PitchPoint = {
  t: number // seconds, centre of the frame
  hz: number | null // null = silent or unvoiced
}

export const FRAME_LENGTH = 2048 // ~43 ms at 48 kHz; enough for 60 Hz at 44.1/48 kHz
export const SILENCE_DB = -50 // frames quieter than this (dBFS) are treated as silence

export function rmsDb(frame: Float32Array): number {
  let sumSq = 0
  for (const s of frame) sumSq += s * s
  const rms = Math.sqrt(sumSq / frame.length)
  return rms > 0 ? 20 * Math.log10(rms) : -Infinity
}

/** Pitch of a single frame, or null for silence / unvoiced. */
export function framePitch(frame: Float32Array, sampleRate: number, options: YinOptions = {}): number | null {
  if (rmsDb(frame) < SILENCE_DB) return null
  return yin(frame, sampleRate, options)?.freq ?? null
}

/** Offline analysis of a full recording. hopSec = time between frames (10 ms is standard for speech). */
export function analyse(samples: Float32Array, sampleRate: number, hopSec = 0.01): PitchPoint[] {
  const hop = Math.max(1, Math.round(sampleRate * hopSec))
  const points: PitchPoint[] = []
  for (let start = 0; start + FRAME_LENGTH <= samples.length; start += hop) {
    const frame = samples.subarray(start, start + FRAME_LENGTH)
    points.push({ t: (start + FRAME_LENGTH / 2) / sampleRate, hz: framePitch(frame, sampleRate) })
  }
  return smooth(points)
}

/** Octave-jump fix followed by a median filter. Both only look at voiced neighbours. */
export function smooth(points: PitchPoint[], radius = 2): PitchPoint[] {
  return medianFilter(fixOctaveJumps(points, radius), radius)
}

// If a point is about 2× or ½× its neighbours, it's almost certainly an octave error:
// YIN locked onto half or double the period. Move it back by one octave.
export function fixOctaveJumps(points: PitchPoint[], radius = 2): PitchPoint[] {
  return points.map((p, i) => {
    if (p.hz === null) return p
    const ref = median(neighbours(points, i, radius))
    if (ref === null) return p
    const ratio = p.hz / ref
    if (ratio > 1.8 && ratio < 2.2) return { ...p, hz: p.hz / 2 }
    if (ratio > 0.45 && ratio < 0.55) return { ...p, hz: p.hz * 2 }
    return p
  })
}

// Replace each voiced point with the median of the voiced points around it.
// A median (unlike a mean) ignores one or two wild values completely.
export function medianFilter(points: PitchPoint[], radius = 2): PitchPoint[] {
  return points.map((p, i) => {
    if (p.hz === null) return p
    const window = [p.hz, ...neighbours(points, i, radius)]
    return { ...p, hz: median(window) }
  })
}

function neighbours(points: PitchPoint[], i: number, radius: number): number[] {
  const out: number[] = []
  for (let j = i - radius; j <= i + radius; j++) {
    if (j === i || j < 0 || j >= points.length) continue
    const hz = points[j].hz
    if (hz !== null) out.push(hz)
  }
  return out
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

// Semitones: the musical (log) scale. +12 st = double the frequency, for any voice.
// This is why it suits tones: a fall from 200→150 Hz (woman) and 100→75 Hz (man)
// are both −5 st. M2 uses a fixed 100 Hz reference; M3 will use the speaker's own range.
export const SEMITONE_REF_HZ = 100
export function hzToSemitones(hz: number, refHz = SEMITONE_REF_HZ): number {
  return 12 * Math.log2(hz / refHz)
}

/**
 * Live tracker: feed it microphone chunks of any size; it emits one raw pitch point
 * every `hop` samples using the latest FRAME_LENGTH samples.
 */
export class LivePitchTracker {
  // A buffer 4 frames long: we append at the end, and only when it is full do we
  // move the newest FRAME_LENGTH samples back to the start (one copy per 3 frames).
  private buf = new Float32Array(FRAME_LENGTH * 4)
  private len = 0 // samples currently in buf
  private total = 0 // samples seen since the start
  private nextAt = FRAME_LENGTH // emit a point when total reaches this
  private readonly hop: number
  private readonly sampleRate: number

  constructor(sampleRate: number, hopSec = 0.02) {
    this.sampleRate = sampleRate
    this.hop = Math.max(1, Math.round(sampleRate * hopSec))
  }

  push(chunk: Float32Array): PitchPoint[] {
    const out: PitchPoint[] = []
    for (let i = 0; i < chunk.length; i++) {
      if (this.len === this.buf.length) {
        this.buf.copyWithin(0, this.len - FRAME_LENGTH, this.len)
        this.len = FRAME_LENGTH
      }
      this.buf[this.len++] = chunk[i]
      this.total++
      if (this.total >= this.nextAt) {
        this.nextAt += this.hop
        const frame = this.buf.subarray(this.len - FRAME_LENGTH, this.len)
        out.push({
          t: (this.total - FRAME_LENGTH / 2) / this.sampleRate,
          hz: framePitch(frame, this.sampleRate),
        })
      }
    }
    return out
  }
}
