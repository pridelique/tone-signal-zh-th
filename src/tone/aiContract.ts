// What the browser sends to /api/feedback and what comes back.
// Shared by the client (src/) and the server function (api/), so both check the same rules.
//
// Privacy: the request holds only numbers about one syllable's pitch curve.
// No audio, no text typed by the user, nothing that identifies the speaker.

export type AiRequest = {
  target: 1 | 2 | 3 | 4
  detected: 1 | 2 | 3 | 4
  score: number // 0–100
  durationSec: number
  // Pitch on the speaker's own 1–5 scale (Chao levels, from calibration)
  startChao: number
  endChao: number
  minChao: number
  minPos: number // where the lowest point is, 0 = start, 1 = end
  slope: number // Chao levels per second, end vs start
  // Pitch in semitones above the bottom of the speaker's range
  startSt: number
  endSt: number
  minSt: number
  rangeSt: number // size of the speaker's range in semitones
}

export type AiReply = { tips: string[] }

// [min, max] for every number field. Anything outside is rejected, not clamped.
const LIMITS: Record<Exclude<keyof AiRequest, 'target' | 'detected'>, [number, number]> = {
  score: [0, 100],
  durationSec: [0.05, 5],
  startChao: [-2, 8],
  endChao: [-2, 8],
  minChao: [-2, 8],
  minPos: [0, 1],
  slope: [-200, 200],
  startSt: [-24, 48],
  endSt: [-24, 48],
  minSt: [-24, 48],
  rangeSt: [1, 48],
}

const KEYS = ['target', 'detected', ...Object.keys(LIMITS)] as (keyof AiRequest)[]

/** Returns a clean copy (rounded to 2 decimals) or null. Extra or missing keys → null. */
export function parseAiRequest(input: unknown): AiRequest | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null
  const obj = input as Record<string, unknown>
  if (Object.keys(obj).length !== KEYS.length || !KEYS.every((k) => k in obj)) return null

  const out: Record<string, number> = {}
  for (const k of KEYS) {
    const v = obj[k]
    if (typeof v !== 'number' || !Number.isFinite(v)) return null
    if (k === 'target' || k === 'detected') {
      if (![1, 2, 3, 4].includes(v)) return null
      out[k] = v
    } else {
      const [lo, hi] = LIMITS[k as keyof typeof LIMITS]
      if (v < lo || v > hi) return null
      out[k] = Math.round(v * 100) / 100
    }
  }
  return out as AiRequest
}

export const MAX_TIPS = 2
export const MAX_TIP_CHARS = 140

const THAI = /[฀-๿]/g
const LATIN = /[A-Za-zÀ-ɏ]/g
const CJK = /[㐀-鿿]/g

/** Share of letters that are Thai script (tone marks and vowels count). */
export function thaiRatio(s: string): number {
  const th = s.match(THAI)?.length ?? 0
  const other = (s.match(LATIN)?.length ?? 0) + (s.match(CJK)?.length ?? 0)
  return th + other === 0 ? 0 : th / (th + other)
}

/**
 * Checks a model reply. Returns the cleaned tips or null (then the app uses its own template tips).
 * Rules: 1–2 tips, each 4–140 characters, mostly Thai script, no markup or links.
 */
export function parseAiReply(input: unknown): AiReply | null {
  if (typeof input !== 'object' || input === null) return null
  const tips = (input as { tips?: unknown }).tips
  if (!Array.isArray(tips) || tips.length < 1 || tips.length > MAX_TIPS) return null
  const clean: string[] = []
  for (const t of tips) {
    if (typeof t !== 'string') return null
    const s = t.replace(/\s+/g, ' ').trim()
    if (s.length < 4 || s.length > MAX_TIP_CHARS) return null
    if (/[<>`]|https?:|www\./i.test(s)) return null
    if (thaiRatio(s) < 0.6) return null
    clean.push(s)
  }
  return { tips: clean }
}
