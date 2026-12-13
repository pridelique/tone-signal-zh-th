// Two tone classifiers that both read a normalised syllable (20 points on the speaker's 1–5 scale):
//
//   A. Template matching: compare the curve with the textbook shape of each tone, pick the closest.
//      No training data needed. Easy to explain, easy to turn into feedback.
//   B. Logistic regression on a few hand-made features (start, end, lowest point, slope...).
//      Learns from labelled recordings, so it can adapt to how people really speak.

export type Tone = 1 | 2 | 3 | 4
export const TONES: Tone[] = [1, 2, 3, 4]

// ---------- A. templates ----------

// Chao tone letters, as anchor points spread evenly over the syllable.
// T3 has two shapes: the full "214" (citation form) and the "21" low tone that is
// common in real speech. We accept whichever fits better.
export const TEMPLATES: Record<Tone, number[][]> = {
  1: [[5, 5]],
  2: [[3, 5]],
  3: [[2, 1, 4], [2, 1, 1]],
  4: [[5, 1]],
}

/** Expand anchor points (e.g. [2, 1, 4]) into an n-point curve by linear interpolation. */
export function templateCurve(anchors: number[], n: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    const pos = (i / (n - 1)) * (anchors.length - 1)
    const k = Math.min(Math.floor(pos), anchors.length - 2)
    const w = pos - k
    return anchors[k] * (1 - w) + anchors[k + 1] * w
  })
}

export type TemplateResult = {
  tone: Tone
  distances: Record<Tone, number> // in 1–5 levels; lower = closer
}

/**
 * How to measure the distance between a curve and a template.
 *
 * 'shape' (default): compare the curves after removing their average height, then add a
 *   smaller penalty for the difference in average height. Shape decides; height breaks ties.
 *   Why: the top of the 1–5 scale comes from the speaker's highest Thai tones (ก๊า, ก๋า),
 *   and a learner's Tone 1 can sit below that. With 'absolute', a perfectly flat tone below
 *   about level 4.4 was closer to the Tone 2 template (3→5) than to Tone 1 (5→5).
 *   With LEVEL_WEIGHT = 0.3 a flat curve is read as Tone 1 down to about level 2.7, and as
 *   the low Tone 3 ("21") below that. 0.3 was chosen from this reasoning, not tuned on data.
 * 'absolute': plain mean absolute difference, the original method. Kept for the eval ablation.
 */
export type TemplateMode = 'shape' | 'absolute'
export const LEVEL_WEIGHT = 0.3

export function classifyByTemplate(chao: number[], mode: TemplateMode = 'shape'): TemplateResult {
  const distances = {} as Record<Tone, number>
  for (const tone of TONES) {
    distances[tone] = Math.min(
      ...TEMPLATES[tone].map((anchors) => curveDistance(chao, templateCurve(anchors, chao.length), mode)),
    )
  }
  const tone = TONES.reduce((best, t) => (distances[t] < distances[best] ? t : best), TONES[0])
  return { tone, distances }
}

export function curveDistance(a: number[], b: number[], mode: TemplateMode = 'shape'): number {
  if (mode === 'absolute') return meanAbsDiff(a, b)
  const ma = mean(a)
  const mb = mean(b)
  const shape = a.reduce((s, x, i) => s + Math.abs(x - ma - (b[i] - mb)), 0) / a.length
  return shape + LEVEL_WEIGHT * Math.abs(ma - mb)
}

function mean(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length
}

function meanAbsDiff(a: number[], b: number[]): number {
  return a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length
}

// ---------- B. features + logistic regression ----------

export const FEATURE_NAMES = ['start', 'end', 'min', 'minPos', 'slope', 'endMinusMin', 'startMinusMin', 'durationSec'] as const

/** A handful of numbers that describe the shape of one syllable. All but duration are on the 1–5 scale. */
export function features(chao: number[], durationSec: number): number[] {
  const n = chao.length
  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
  const start = avg(chao.slice(0, 3))
  const end = avg(chao.slice(-3))
  let min = Infinity
  let minIdx = 0
  chao.forEach((v, i) => {
    if (v < min) {
      min = v
      minIdx = i
    }
  })
  // least-squares slope over normalised time 0..1 (levels per syllable)
  const ts = chao.map((_, i) => i / (n - 1))
  const tMean = avg(ts)
  const yMean = avg(chao)
  let num = 0
  let den = 0
  ts.forEach((t, i) => {
    num += (t - tMean) * (chao[i] - yMean)
    den += (t - tMean) ** 2
  })
  return [start, end, min, minIdx / (n - 1), num / den, end - min, start - min, durationSec]
}

export type LogRegModel = {
  mean: number[] // feature standardisation
  std: number[]
  weights: number[][] // [tone index][feature], last column = bias
}

/**
 * Multinomial (softmax) logistic regression, trained with plain gradient descent.
 * Features are standardised first (mean 0, std 1) so one learning rate suits all of them.
 * l2 keeps weights small, which matters a lot with tiny datasets.
 */
export function trainLogReg(X: number[][], y: Tone[], { epochs = 2000, lr = 0.1, l2 = 0.01 } = {}): LogRegModel {
  const d = X[0].length
  const mean = Array.from({ length: d }, (_, j) => X.reduce((s, x) => s + x[j], 0) / X.length)
  const std = Array.from({ length: d }, (_, j) => {
    const v = X.reduce((s, x) => s + (x[j] - mean[j]) ** 2, 0) / X.length
    return Math.sqrt(v) || 1
  })
  const Z = X.map((x) => standardise(x, mean, std))
  const W = TONES.map(() => new Array(d + 1).fill(0))

  for (let epoch = 0; epoch < epochs; epoch++) {
    const grad = TONES.map(() => new Array(d + 1).fill(0))
    Z.forEach((z, i) => {
      const p = softmax(W.map((w) => dot(w, z)))
      TONES.forEach((tone, k) => {
        const err = p[k] - (y[i] === tone ? 1 : 0)
        for (let j = 0; j <= d; j++) grad[k][j] += err * (j < d ? z[j] : 1)
      })
    })
    W.forEach((w, k) =>
      w.forEach((_, j) => {
        const reg = j < d ? l2 * w[j] : 0 // don't shrink the bias
        w[j] -= lr * (grad[k][j] / Z.length + reg)
      }),
    )
  }
  return { mean, std, weights: W }
}

export function predictLogReg(model: LogRegModel, x: number[]): { tone: Tone; probs: Record<Tone, number> } {
  const z = standardise(x, model.mean, model.std)
  const p = softmax(model.weights.map((w) => dot(w, z)))
  const probs = Object.fromEntries(TONES.map((t, k) => [t, p[k]])) as Record<Tone, number>
  const k = p.indexOf(Math.max(...p))
  return { tone: TONES[k], probs }
}

function standardise(x: number[], mean: number[], std: number[]): number[] {
  return x.map((v, j) => (v - mean[j]) / std[j])
}

/** w has one extra entry at the end: the bias. */
function dot(w: number[], z: number[]): number {
  let s = w[z.length]
  for (let j = 0; j < z.length; j++) s += w[j] * z[j]
  return s
}

function softmax(scores: number[]): number[] {
  const m = Math.max(...scores)
  const e = scores.map((s) => Math.exp(s - m))
  const total = e.reduce((a, b) => a + b, 0)
  return e.map((v) => v / total)
}
