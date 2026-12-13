// Saves the speaker's calibrated range in localStorage.
// Only two numbers are stored (low and high Hz), never audio.

import type { SpeakerRange } from './normalize'

const KEY = 'tone-signal.range.v1'

export function loadRange(): SpeakerRange | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const r = JSON.parse(raw) as Partial<SpeakerRange>
    const ok = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x > 40 && x < 1000
    return ok(r.lowHz) && ok(r.highHz) && r.lowHz! < r.highHz! ? { lowHz: r.lowHz!, highHz: r.highHz! } : null
  } catch {
    return null
  }
}

export function saveRange(range: SpeakerRange): void {
  localStorage.setItem(KEY, JSON.stringify(range))
}

export function clearRange(): void {
  localStorage.removeItem(KEY)
}
