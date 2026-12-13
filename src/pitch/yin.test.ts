// Tests for our YIN against signals whose pitch we know exactly,
// and against the `pitchy` library (McLeod Pitch Method) as an independent reference.
// Run: npm test

import { PitchDetector } from 'pitchy'
import { describe, expect, it } from 'vitest'
import { FRAME_LENGTH, LivePitchTracker, analyse, fixOctaveJumps, framePitch, medianFilter } from './track'
import { yin } from './yin'

// ---------- synthetic signals ----------

/** Sum of harmonics: amps[0] is the fundamental, amps[1] the 2nd harmonic, ... */
function harmonic(f0: number, sampleRate: number, length: number, amps: number[] = [1]): Float32Array {
  const out = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    let s = 0
    amps.forEach((a, k) => (s += a * Math.sin((2 * Math.PI * f0 * (k + 1) * i) / sampleRate)))
    out[i] = 0.3 * s
  }
  return out
}

/** Linear glide from f0Start to f0End (phase-continuous), with a few harmonics like a voice. */
function glide(f0Start: number, f0End: number, sampleRate: number, seconds: number): Float32Array {
  const n = Math.round(sampleRate * seconds)
  const out = new Float32Array(n)
  let phase = 0
  for (let i = 0; i < n; i++) {
    const f = f0Start + ((f0End - f0Start) * i) / n
    phase += (2 * Math.PI * f) / sampleRate
    out[i] = 0.3 * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase))
  }
  return out
}

/** Deterministic white noise (so tests never flake). */
function noise(length: number, seed = 1): Float32Array {
  const out = new Float32Array(length)
  let x = seed
  for (let i = 0; i < length; i++) {
    x = (x * 1664525 + 1013904223) >>> 0
    out[i] = (x / 2 ** 32 - 0.5) * 0.5
  }
  return out
}

const pctError = (got: number, want: number) => (100 * Math.abs(got - want)) / want

// ---------- tests ----------

describe('yin on known pitches', () => {
  for (const sampleRate of [44100, 48000]) {
    for (const f0 of [80, 110, 220, 440]) {
      it(`pure sine ${f0} Hz @ ${sampleRate}`, () => {
        const est = yin(harmonic(f0, sampleRate, FRAME_LENGTH), sampleRate)
        expect(est).not.toBeNull()
        expect(pctError(est!.freq, f0)).toBeLessThan(0.5)
      })
    }
  }

  it('voice-like harmonics (1/k amplitudes) at 150 Hz', () => {
    const est = yin(harmonic(150, 48000, FRAME_LENGTH, [1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6]), 48000)
    expect(pctError(est!.freq, 150)).toBeLessThan(0.5)
  })

  it('weak fundamental, strong 2nd harmonic: no octave-up error', () => {
    // The ear still hears 150 Hz here; a naive "strongest frequency" method would say 300.
    const est = yin(harmonic(150, 48000, FRAME_LENGTH, [0.2, 1, 0.8, 0.5]), 48000)
    expect(pctError(est!.freq, 150)).toBeLessThan(0.5)
  })

  it('white noise is unvoiced', () => {
    expect(yin(noise(FRAME_LENGTH), 48000)).toBeNull()
  })

  it('silence is unvoiced', () => {
    expect(framePitch(new Float32Array(FRAME_LENGTH), 48000)).toBeNull()
  })

  it('rejects frames too short for the lowest pitch', () => {
    expect(() => yin(new Float32Array(512), 48000)).toThrow(/too short/)
  })
})

describe('contour', () => {
  it('rising glide 150 → 250 Hz is tracked, rising, and ends near 250', () => {
    const sr = 48000
    const points = analyse(glide(150, 250, sr, 0.5), sr)
    const hz = points.map((p) => p.hz)
    expect(hz.every((h) => h !== null)).toBe(true)
    const voiced = hz as number[]
    // allow tiny wobble but the overall shape must rise
    for (let i = 1; i < voiced.length; i++) expect(voiced[i]).toBeGreaterThan(voiced[i - 1] - 0.5)
    // each frame's centre time tells us the true pitch at that moment
    for (const p of points) {
      const truth = 150 + (100 * p.t) / 0.5
      expect(pctError(p.hz!, truth)).toBeLessThan(2)
    }
  })

  it('octave fix pulls a lone 2x point back down', () => {
    const pts = [200, 201, 404, 202, 203].map((hz, i) => ({ t: i, hz }))
    expect(fixOctaveJumps(pts)[2].hz).toBeCloseTo(202, 0)
  })

  it('median filter removes a single spike but keeps gaps', () => {
    const pts = [200, 200, 260, 200, null, 200].map((hz, i) => ({ t: i, hz }))
    const out = medianFilter(pts).map((p) => p.hz)
    expect(out[2]).toBe(200)
    expect(out[4]).toBeNull()
  })

  it('live tracker gives the same pitch as offline framing', () => {
    const sr = 48000
    const signal = glide(120, 300, sr, 0.4)
    const live = new LivePitchTracker(sr, 0.02)
    const points = []
    // feed it in uneven chunks, like a microphone would
    for (let i = 0, k = 0; i < signal.length; k++) {
      const size = [128, 2048, 300, 999][k % 4]
      points.push(...live.push(signal.subarray(i, i + size)))
      i += size
    }
    expect(points.length).toBeGreaterThan(10)
    for (const p of points) {
      const end = Math.round(p.t * sr + FRAME_LENGTH / 2)
      const offline = framePitch(signal.subarray(end - FRAME_LENGTH, end), sr)
      expect(p.hz).toBeCloseTo(offline!, 6)
    }
  })
})

describe('agreement with pitchy (McLeod Pitch Method)', () => {
  const sr = 48000
  const detector = PitchDetector.forFloat32Array(FRAME_LENGTH)
  const cases: [string, Float32Array, number][] = [
    ['sine 100', harmonic(100, sr, FRAME_LENGTH), 100],
    ['sine 233', harmonic(233, sr, FRAME_LENGTH), 233],
    ['voice-like 130', harmonic(130, sr, FRAME_LENGTH, [1, 0.6, 0.4, 0.3, 0.2]), 130],
    ['voice-like 210', harmonic(210, sr, FRAME_LENGTH, [1, 0.6, 0.4, 0.3, 0.2]), 210],
    ['weak fundamental 180', harmonic(180, sr, FRAME_LENGTH, [0.3, 1, 0.7]), 180],
  ]
  const rows: Record<string, string>[] = []

  for (const [name, frame, truth] of cases) {
    it(name, () => {
      const ours = yin(frame, sr)!.freq
      const [theirs, clarity] = detector.findPitch(frame, sr)
      rows.push({
        signal: name,
        truth: truth.toFixed(2),
        yin: ours.toFixed(2),
        pitchy: theirs.toFixed(2),
        'yin err %': pctError(ours, truth).toFixed(3),
        'pitchy err %': pctError(theirs, truth).toFixed(3),
        clarity: clarity.toFixed(3),
      })
      expect(pctError(ours, theirs)).toBeLessThan(1)
    })
  }

  it('prints the comparison table', () => {
    console.table(rows)
  })
})
