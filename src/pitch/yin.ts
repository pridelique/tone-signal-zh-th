// YIN pitch detector (de Cheveigné & Kawahara, 2002), simple version.
//
// Idea: a voiced sound repeats its waveform every T samples (the period).
// Find T, then pitch = sampleRate / T.
//
//   Step 1  difference function   d(τ)  = Σ (x[j] − x[j+τ])²
//   Step 2  normalise              d'(τ) = d(τ) / ((1/τ) Σ_{k=1..τ} d(k)),  d'(0) = 1
//   Step 3  absolute threshold     first τ with d'(τ) < threshold, then walk down to the dip's bottom
//   Step 4  parabolic interpolation for a sub-sample τ
//
// Returns null when no τ goes below the threshold: silence or an unvoiced sound (s, f, h...).

export type YinOptions = {
  minFreq?: number // lowest pitch we search for (Hz)
  maxFreq?: number // highest pitch we search for (Hz)
  threshold?: number // step 3 threshold; lower = stricter about what counts as voiced
}

export type PitchEstimate = {
  freq: number // Hz
  aperiodicity: number // d'(τ) at the chosen τ: 0 = perfectly periodic, ~1 = noise
}

export const DEFAULT_YIN: Required<YinOptions> = { minFreq: 60, maxFreq: 600, threshold: 0.15 }

/** Smallest frame that can find minFreq: the window W must be at least one longest period. */
export function minFrameLength(sampleRate: number, minFreq = DEFAULT_YIN.minFreq): number {
  return 2 * Math.ceil(sampleRate / minFreq)
}

export function yin(frame: Float32Array, sampleRate: number, options: YinOptions = {}): PitchEstimate | null {
  const { minFreq, maxFreq, threshold } = { ...DEFAULT_YIN, ...options }
  const tauMin = Math.max(2, Math.floor(sampleRate / maxFreq))
  const tauMax = Math.ceil(sampleRate / minFreq)
  const W = frame.length - tauMax // how many sample pairs we compare for each τ
  if (W < tauMax) {
    throw new Error(`YIN frame too short: got ${frame.length}, need ${minFrameLength(sampleRate, minFreq)}`)
  }

  // Steps 1 + 2: difference function, normalised by the running mean.
  // τ starts at 1 (not tauMin) because the running mean needs every d(k) from k = 1.
  const dPrime = new Float64Array(tauMax + 1)
  dPrime[0] = 1
  let runningSum = 0
  for (let tau = 1; tau <= tauMax; tau++) {
    let d = 0
    for (let j = 0; j < W; j++) {
      const diff = frame[j] - frame[j + tau]
      d += diff * diff
    }
    runningSum += d
    dPrime[tau] = runningSum > 0 ? (d * tau) / runningSum : 1
  }

  // Step 3: the FIRST dip under the threshold, not the deepest one.
  // Multiples of the period (2T, 3T...) also dip; picking them would give an octave-too-low pitch.
  let tau = -1
  for (let t = tauMin; t <= tauMax; t++) {
    if (dPrime[t] < threshold) {
      while (t + 1 <= tauMax && dPrime[t + 1] < dPrime[t]) t++
      tau = t
      break
    }
  }
  if (tau === -1) return null

  // Step 4: fit a parabola through the dip and its two neighbours to get a fractional τ.
  const refined = parabolicMin(dPrime, tau)
  return { freq: sampleRate / refined, aperiodicity: dPrime[tau] }
}

function parabolicMin(y: Float64Array, i: number): number {
  if (i < 1 || i + 1 >= y.length) return i
  const left = y[i - 1]
  const mid = y[i]
  const right = y[i + 1]
  const curvature = left - 2 * mid + right
  if (curvature <= 0) return i
  return i + (left - right) / (2 * curvature)
}
