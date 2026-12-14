import { describe, expect, it } from 'vitest'
import { templateCurve } from './classify'
import { assess, PASS_SCORE } from './feedback'

const curve = (anchors: number[]) => templateCurve(anchors, 20)

describe('assess', () => {
  it('a textbook shape scores 100 with praise', () => {
    const a = assess(curve([5, 1]), 0.3, 4)
    expect(a.score).toBe(100)
    expect(a.detected).toBe(4)
    expect(a.feedback[0]).toContain('ดีมาก')
  })

  it('a flat tone 1 in the middle of the range passes without being told to go higher', () => {
    for (const level of [4, 3.5, 3]) {
      const a = assess(curve([level, level]), 0.35, 1)
      expect(a.detected).toBe(1)
      expect(a.score).toBeGreaterThanOrEqual(PASS_SCORE)
      expect(a.feedback.join(' ')).not.toContain('สูงกว่านี้')
    }
  })

  it('tone 1 heard as the low tone 3 is told to go higher', () => {
    const a = assess(curve([1.5, 1.5]), 0.35, 1)
    expect(a.detected).toBe(3)
    expect(a.feedback.join(' ')).toContain('สูงกว่านี้')
  })

  it('tone 4 that does not fall far enough is told to fall lower (like เสียงโท)', () => {
    const a = assess(curve([5, 3.2]), 0.3, 4)
    expect(a.feedback.join(' ')).toContain('ลงไม่สุด')
  })

  it('tone 4 that starts low is told to start higher', () => {
    const a = assess(curve([3, 1]), 0.3, 4)
    expect(a.feedback.join(' ')).toContain('เริ่มสูงกว่านี้')
  })

  it('tone 2 that dips first is warned about the dip', () => {
    const a = assess(curve([3, 1.5, 5]), 0.4, 2)
    expect(a.feedback.join(' ')).toContain('ลงก่อนแล้วค่อยขึ้น')
  })

  it('tone 3 that stays too high is told to go lower', () => {
    const a = assess(curve([3, 2.6, 3.5]), 0.45, 3)
    expect(a.feedback.join(' ')).toContain('ต่ำ')
  })

  it('a wrong tone never passes, however close the numbers', () => {
    const a = assess(curve([5, 5]), 0.3, 2) // said T1, target T2
    expect(a.detected).toBe(1)
    expect(a.score).toBeLessThan(PASS_SCORE)
    expect(a.feedback.join(' ')).toContain('เสียง 1')
  })

  it('gives at most two tips', () => {
    expect(assess(curve([2, 2.5]), 0.3, 4).feedback.length).toBeLessThanOrEqual(2)
  })
})
