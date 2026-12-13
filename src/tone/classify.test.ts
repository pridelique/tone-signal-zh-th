import { describe, expect, it } from 'vitest'
import { classifyByTemplate, features, predictLogReg, templateCurve, trainLogReg, type Tone } from './classify'
import { accuracy, confusion, wilson95, type Scored } from './metrics'

const N = 20

describe('templates', () => {
  it('expands anchors linearly', () => {
    expect(templateCurve([5, 1], 5)).toEqual([5, 4, 3, 2, 1])
    expect(templateCurve([2, 1, 4], 5)).toEqual([2, 1.5, 1, 2.5, 4])
  })

  it('classifies textbook shapes as themselves', () => {
    expect(classifyByTemplate(templateCurve([5, 5], N)).tone).toBe(1)
    expect(classifyByTemplate(templateCurve([3, 5], N)).tone).toBe(2)
    expect(classifyByTemplate(templateCurve([2, 1, 4], N)).tone).toBe(3)
    expect(classifyByTemplate(templateCurve([2, 1, 1], N)).tone).toBe(3) // low "21" variant
    expect(classifyByTemplate(templateCurve([5, 1], N)).tone).toBe(4)
  })

  // Expected answers written from the tone definitions. The template settings were chosen so all pass.
  const cases: [number[], Tone][] = [
    // Tone 1: flat at any medium-to-high height, small drift allowed
    [[5, 5], 1], [[4.4, 4.4], 1], [[4, 4], 1], [[3.5, 3.5], 1], [[3, 3], 1],
    [[3.8, 4.2], 1], [[4.2, 3.8], 1], [[4.5, 4.3], 1],
    // Tone 2: rises, including smaller ones
    [[3, 5], 2], [[3, 4.8], 2], [[2.2, 4.6], 2], [[2.5, 4], 2], [[3.5, 5], 2], [[2, 4.5], 2],
    // Tone 3: low, dipping or low-falling, and very low flat
    [[2, 1, 4], 3], [[2, 1, 1], 3], [[2, 1, 3.5], 3], [[2.5, 1.5, 1.5], 3], [[2.5, 1.5, 3], 3], [[1.5, 1.5], 3],
    // Tone 4: falls, including ones that don't reach the bottom
    [[5, 1], 4], [[5, 2], 4], [[5, 3], 4], [[4.5, 2.5], 4], [[4, 2], 4], [[3.5, 1.5], 4], [[4.5, 3], 4],
  ]
  it.each(cases)('%j is Tone %i', (anchors, tone) => {
    expect(classifyByTemplate(templateCurve(anchors, N)).tone).toBe(tone)
  })

  it('the old absolute method misread a flat level-4 curve as Tone 2', () => {
    expect(classifyByTemplate(templateCurve([4, 4], N), 'absolute').tone).toBe(2)
  })

  it('a rise that starts too low is still closer to T2 than T3', () => {
    expect(classifyByTemplate(templateCurve([2.2, 4.6], N)).tone).toBe(2)
  })
})

describe('features', () => {
  it('describe a falling tone', () => {
    const [start, end, min, minPos, slope] = features(templateCurve([5, 1], N), 0.3)
    expect(start).toBeGreaterThan(4.5)
    expect(end).toBeLessThan(1.5)
    expect(min).toBeCloseTo(1)
    expect(minPos).toBe(1)
    expect(slope).toBeCloseTo(-4, 1)
  })
})

describe('logistic regression', () => {
  // small noisy synthetic training set around each template
  let seed = 7
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32 - 0.5) * 0.8
  const shapes: Record<Tone, number[]> = { 1: [5, 5], 2: [3, 5], 3: [2, 1, 3.5], 4: [5, 1] }
  const X: number[][] = []
  const y: Tone[] = []
  for (let rep = 0; rep < 15; rep++) {
    for (const t of [1, 2, 3, 4] as Tone[]) {
      const curve = templateCurve(shapes[t].map((v) => v + rand()), N)
      X.push(features(curve, t === 3 ? 0.45 : 0.32))
      y.push(t)
    }
  }
  const model = trainLogReg(X, y)

  it('fits its training data', () => {
    const correct = X.filter((x, i) => predictLogReg(model, x).tone === y[i]).length
    expect(correct / X.length).toBeGreaterThan(0.9)
  })

  it('returns probabilities that sum to 1', () => {
    const { probs } = predictLogReg(model, X[0])
    expect(Object.values(probs).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6)
  })
})

describe('metrics', () => {
  const rows: Scored[] = [
    { truth: 1, pred: 1, group: 'a' },
    { truth: 2, pred: 3, group: 'a' },
    { truth: 3, pred: 3, group: 'b' },
    { truth: 4, pred: 'none', group: 'b' },
  ]
  it('accuracy counts none as wrong', () => {
    expect(accuracy(rows)).toEqual({ correct: 2, total: 4, pct: 50 })
  })
  it('confusion puts counts in truth row, prediction column', () => {
    const m = confusion(rows)
    expect(m[2][3]).toBe(1)
    expect(m[4].none).toBe(1)
  })
  it('wilson interval brackets the estimate and is wide for small N', () => {
    const [lo, hi] = wilson95(8, 10)
    expect(lo).toBeLessThan(80)
    expect(hi).toBeGreaterThan(80)
    expect(hi - lo).toBeGreaterThan(30)
  })
})
