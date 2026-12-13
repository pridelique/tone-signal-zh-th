// Browser side of the AI coach: turn one attempt into numbers, POST them, check the reply.
// Any failure returns a reason instead of tips; the view then keeps the built-in template tips.

import type { NormalisedSyllable, SpeakerRange } from '../pitch/normalize'
import { parseAiReply, type AiRequest } from './aiContract'
import { features } from './classify'
import type { Attempt } from './feedback'

const st = (hz: number, ref: number) => 12 * Math.log2(hz / ref)

export function buildAiRequest(syl: NormalisedSyllable, result: Attempt, range: SpeakerRange): AiRequest {
  const [startChao, endChao, minChao, minPos, slope] = features(syl.chao, syl.duration)
  const r2 = (x: number) => Math.round(x * 100) / 100
  return {
    target: result.target,
    detected: result.detected,
    score: result.score,
    durationSec: r2(syl.duration),
    startChao: r2(startChao),
    endChao: r2(endChao),
    minChao: r2(minChao),
    minPos: r2(minPos),
    slope: r2(slope),
    startSt: r2(st(syl.hz[0], range.lowHz)),
    endSt: r2(st(syl.hz[syl.hz.length - 1], range.lowHz)),
    minSt: r2(st(Math.min(...syl.hz), range.lowHz)),
    rangeSt: r2(st(range.highHz, range.lowHz)),
  }
}

export type AiResult = { ok: true; tips: string[] } | { ok: false; reason: 'limit' | 'unavailable' | 'failed' }

export async function fetchAiTips(body: AiRequest, signal?: AbortSignal): Promise<AiResult> {
  try {
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
    })
    if (res.status === 429) return { ok: false, reason: 'limit' }
    if (res.status === 503 || res.status === 404) return { ok: false, reason: 'unavailable' }
    if (!res.ok) return { ok: false, reason: 'failed' }
    const reply = parseAiReply(await res.json()) // checked again here, the server is not trusted blindly
    return reply ? { ok: true, tips: reply.tips } : { ok: false, reason: 'failed' }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}
