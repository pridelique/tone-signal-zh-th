// Synthetic test signals with a known pitch, shared by the test files.

/** Sum of harmonics: amps[0] is the fundamental, amps[1] the 2nd harmonic, ... */
export function harmonic(f0: number, sampleRate: number, length: number, amps: number[] = [1]): Float32Array {
  const out = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    let s = 0
    amps.forEach((a, k) => (s += a * Math.sin((2 * Math.PI * f0 * (k + 1) * i) / sampleRate)))
    out[i] = 0.3 * s
  }
  return out
}

/**
 * A voice-like tone whose pitch follows f0At(u), u going 0 → 1 over the duration.
 * Phase-continuous, with a few harmonics.
 */
export function contour(f0At: (u: number) => number, sampleRate: number, seconds: number): Float32Array {
  const n = Math.round(sampleRate * seconds)
  const out = new Float32Array(n)
  let phase = 0
  for (let i = 0; i < n; i++) {
    phase += (2 * Math.PI * f0At(i / n)) / sampleRate
    out[i] = 0.3 * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase))
  }
  return out
}

/** Linear glide from f0Start to f0End. */
export function glide(f0Start: number, f0End: number, sampleRate: number, seconds: number): Float32Array {
  return contour((u) => f0Start + (f0End - f0Start) * u, sampleRate, seconds)
}

/** Deterministic white noise (so tests never flake). */
export function noise(length: number, seed = 1): Float32Array {
  const out = new Float32Array(length)
  let x = seed
  for (let i = 0; i < length; i++) {
    x = (x * 1664525 + 1013904223) >>> 0
    out[i] = (x / 2 ** 32 - 0.5) * 0.5
  }
  return out
}

export function silence(sampleRate: number, seconds: number): Float32Array {
  return new Float32Array(Math.round(sampleRate * seconds))
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}
