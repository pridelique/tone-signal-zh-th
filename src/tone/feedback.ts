// Score + Thai feedback for one attempt, from the normalised curve only.
//
// Score: how far the curve is from the target shape, in 1–5 levels.
//   0 levels away → 100, 2 levels away → 0, linear in between.
//   If the classifier thinks it's a DIFFERENT tone, the score is capped at 59:
//   a wrong tone changes the word, so it can't count as a pass.
//
// Feedback: a few hand-written rules per tone, using the same features as the classifier.
// Thai tone comparisons used here (see README, "Thai ↔ Mandarin"):
//   T4 ≈ เสียงโท (falling)   reasonably close
//   T3 ≈ เสียงเอก (low)      reasonably close for the low "21" form
//   T1, T2                    weak matches, so the rules describe the shape instead

import { classifyByTemplate, features, type Tone } from './classify'

export const PASS_SCORE = 60

export type Attempt = {
  target: Tone
  detected: Tone
  distance: number // to the target template, in levels
  score: number // 0–100
  feedback: string[] // Thai, 1–2 sentences
}

export function assess(chao: number[], durationSec: number, target: Tone): Attempt {
  const { tone: detected, distances } = classifyByTemplate(chao)
  const distance = distances[target]
  let score = Math.round(Math.max(0, Math.min(100, 100 - 50 * distance)))
  if (detected !== target) score = Math.min(score, PASS_SCORE - 1)
  return { target, detected, distance, score, feedback: feedbackTh(chao, durationSec, target, detected) }
}

const TONE_TH: Record<Tone, string> = { 1: 'เสียง 1', 2: 'เสียง 2', 3: 'เสียง 3', 4: 'เสียง 4' }

export function feedbackTh(chao: number[], durationSec: number, target: Tone, detected: Tone): string[] {
  const [start, end, min, minPos, slope] = features(chao, durationSec)
  const tips: string[] = []
  const heard = detected !== target ? `ตอนนี้ฟังเป็น${TONE_TH[detected]} ` : ''

  switch (target) {
    case 1: {
      const level = chao.reduce((s, v) => s + v, 0) / chao.length
      // Only ask for more height when the tone is low enough to sound like the low Tone 3.
      // Flat at a medium-high level is fine: the top of the scale comes from Thai tones.
      if (level < 3) tips.push(`${heard}เสียง 1 ต้องสูงกว่านี้ ลองเริ่มที่ระดับสูงสุดของเสียงคุณแล้วค้างไว้`)
      if (slope < -1) tips.push('เสียงตกลงตอนท้าย ลองลากให้ราบเท่ากันจนจบ เหมือนร้องโน้ตสูงค้างไว้')
      else if (slope > 1) tips.push('เสียงไต่ขึ้นตอนท้าย ลองเริ่มสูงตั้งแต่ต้นแล้วค้างระดับเดิม')
      break
    }
    case 2: {
      if (start - min > 0.7 && minPos > 0.3)
        tips.push(`${heard}เสียงลงก่อนแล้วค่อยขึ้น (คล้ายเสียงจัตวาของไทย) ลองขึ้นตรงๆ ตั้งแต่ต้นพยางค์`)
      if (end - start < 1.2) tips.push(`${tips.length ? '' : heard}เสียงขึ้นน้อยไป ลองไต่จากกลางขึ้นไปให้สูงชัดๆ เหมือนตอนถามว่า "หา?"`)
      else if (end < 4) tips.push('ขึ้นถูกทางแล้ว แต่ปลายยังไม่สูงพอ ลองดันปลายเสียงให้สูงกว่านี้')
      break
    }
    case 3: {
      if (start > 3.8) tips.push(`${heard}เสียง 3 เริ่มสูงไป ลองเริ่มต่ำกว่าระดับพูดปกติเล็กน้อย`)
      if (min > 2.2) tips.push(`${tips.length ? '' : heard}ยังลงไม่ต่ำพอ ลองกดเสียงลงให้ต่ำเหมือนเสียงเอกของไทย (เช่น "ก่า")`)
      break
    }
    case 4: {
      if (start < 4) tips.push(`${heard}เสียง 4 ต้องเริ่มสูงกว่านี้ ลองเริ่มที่ระดับสูงสุดก่อนค่อยตก`)
      if (start - end < 2.5)
        tips.push(`${tips.length ? '' : heard}เริ่มได้แล้ว แต่ลงไม่สุด ลองตกลงให้ต่ำเหมือนเสียงโทของไทย (เช่น "ก้า" หรือ "ค่า") แต่ตกเร็วกว่า`)
      break
    }
  }

  if (tips.length === 0) {
    return detected === target
      ? ['ดีมาก รูปเสียงตรงกับเป้าหมายแล้ว ลองพูดซ้ำอีกครั้งให้ได้แบบนี้']
      : [`ตอนนี้ฟังเป็น${TONE_TH[detected]} ลองดูเส้นสีเทาแล้วทำรูปเสียงให้ตามนั้น`]
  }
  return tips.slice(0, 2)
}
