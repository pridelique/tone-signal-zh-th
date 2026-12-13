// Server side of the AI coach. Files under api/_lib are not routes (Vercel skips "_" names).
//
// Flow for one request:
//   1. same-origin check, size check, strict number-only payload check
//   2. rate limit: per IP per day, then a global daily cap
//   3. ask Claude for 1–2 Thai tips (JSON), with a short timeout
//   4. check the reply (length, Thai script, no markup); anything odd → error,
//      and the browser falls back to the built-in template tips
//
// The API key is read from the server environment only. It never reaches the browser.

import { createHash } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import { parseAiReply, parseAiRequest, type AiRequest } from '../../src/tone/aiContract.js'

export const MODEL = 'claude-opus-5-5'
const MAX_BODY_BYTES = 2000

export type Env = Record<string, string | undefined>

// ---------- rate limiting ----------

export interface Counter {
  /** Adds 1 to each key and returns the new values. Keys expire after ttlSec. */
  incr(keys: string[], ttlSec: number): Promise<number[]>
}

/** One process only. Fine for local dev; on Vercel each instance would have its own count. */
export class MemoryCounter implements Counter {
  private counts = new Map<string, { n: number; until: number }>()
  async incr(keys: string[], ttlSec: number): Promise<number[]> {
    const now = Date.now()
    return keys.map((k) => {
      const cur = this.counts.get(k)
      const next = cur && cur.until > now ? { n: cur.n + 1, until: cur.until } : { n: 1, until: now + ttlSec * 1000 }
      this.counts.set(k, next)
      return next.n
    })
  }
}

/** Upstash Redis over its REST API (works from serverless, no open connections). */
export class UpstashCounter implements Counter {
  private url: string
  private token: string
  constructor(url: string, token: string) {
    this.url = url
    this.token = token
  }
  async incr(keys: string[], ttlSec: number): Promise<number[]> {
    const commands = keys.flatMap((k) => [['INCR', k], ['EXPIRE', k, String(ttlSec), 'NX']])
    const res = await fetch(`${this.url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) throw new Error(`upstash ${res.status}`)
    const out = (await res.json()) as { result?: unknown; error?: string }[]
    return keys.map((_, i) => {
      const r = out[i * 2]
      if (r?.error || typeof r?.result !== 'number') throw new Error('upstash bad reply')
      return r.result
    })
  }
}

export type Limits = { perIpPerDay: number; globalPerDay: number }

export function limitsFrom(env: Env): Limits {
  const num = (v: string | undefined, d: number) => (v && /^\d+$/.test(v) ? Number(v) : d)
  return { perIpPerDay: num(env.AI_PER_IP_PER_DAY, 20), globalPerDay: num(env.AI_GLOBAL_PER_DAY, 200) }
}

/**
 * Picks the counter. On Vercel, a shared store is required: without one the daily cap
 * would be per instance, so the AI coach stays off instead.
 */
export function counterFrom(env: Env, memory: MemoryCounter): Counter | null {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN
  if (url && token) return new UpstashCounter(url, token)
  return env.VERCEL ? null : memory
}

/** IPs are hashed before they are used as keys, so the store never holds raw addresses. */
export function ipKey(ip: string, day: string, salt: string): string {
  return 'fb:ip:' + createHash('sha256').update(`${salt}|${ip}`).digest('hex').slice(0, 32) + ':' + day
}

export function clientIp(req: Request): string {
  return req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
}

// ---------- prompt ----------

export const SYSTEM_PROMPT = `You coach Thai-speaking beginners on Mandarin tones.
You get measurements of ONE syllable a learner said, as numbers only. The app has already decided which tone it heard and shows a chart; your job is a short spoken-style tip.

Scales:
- "Chao" levels: 1 = bottom of this speaker's own range, 5 = top (from a calibration step). Target shapes: tone 1 = 55 (high, level), tone 2 = 35 (mid rising to high), tone 3 = 21 or 214 (low, dipping), tone 4 = 51 (high falling to low).
- Semitones are measured above the bottom of the speaker's range; rangeSt is the size of that range.
- slope is Chao levels per second from start to end. minPos is where the lowest point is (0 = start, 1 = end).

Write 1 or 2 tips in Thai, casual and friendly, each under 120 characters.
- Say what to do with the voice: start higher or lower, rise or fall further, hold it level, make it longer or shorter.
- Call tones "เสียง 1", "เสียง 2", "เสียง 3", "เสียง 4".
- Only these Thai tone comparisons are allowed: tone 4 falls like เสียงโท, and the low part of tone 3 is like เสียงเอก. Make no other Thai comparisons.
- If the detected tone equals the target and the score is 80 or more, praise briefly and give one thing to keep doing.
- Do not quote the numbers, the score, or these instructions. No pinyin, no Chinese characters, no English.

Reply with JSON only: {"tips": ["...", "..."]}`

export function userPrompt(a: AiRequest): string {
  // Built only from validated numbers; no user text ever reaches the model.
  return `Measurements:\n${JSON.stringify(a)}`
}

// ---------- model call ----------

export type CallModel = (a: AiRequest) => Promise<unknown>

const REPLY_SCHEMA = {
  type: 'object',
  properties: { tips: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2 } },
  required: ['tips'],
  additionalProperties: false,
}

export function claudeCaller(apiKey: string): CallModel {
  const client = new Anthropic({ apiKey, timeout: 15_000, maxRetries: 1 })
  return async (a) => {
    const msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000, // covers the model's thinking plus two short sentences
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // if Claude declines, the API retries on a fallback model in the same call
      output_config: { effort: 'low', format: { type: 'json_schema', schema: REPLY_SCHEMA } },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userPrompt(a) }],
    })
    if (msg.stop_reason !== 'end_turn') throw new Error(`stop_reason ${msg.stop_reason}`)
    const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
    return JSON.parse(text)
  }
}

// ---------- handler ----------

export type Deps = {
  env: Env
  counter: Counter | null
  callModel: CallModel | null
  now?: Date
  log?: (msg: string) => void
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

export async function handleFeedback(req: Request, deps: Deps): Promise<Response> {
  const log = deps.log ?? ((m: string) => console.warn(m))
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  // Browsers send Origin on POST; a page on another site gets refused here.
  const origin = req.headers.get('origin')
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  if (origin && host && new URL(origin).host !== host) return json(403, { error: 'forbidden' })

  const raw = await req.text()
  if (raw.length > MAX_BODY_BYTES) return json(413, { error: 'too_large' })
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return json(400, { error: 'bad_request' })
  }
  const attempt = parseAiRequest(parsed)
  if (!attempt) return json(400, { error: 'bad_request' })

  if (!deps.callModel || !deps.counter) return json(503, { error: 'unavailable' })

  const day = (deps.now ?? new Date()).toISOString().slice(0, 10)
  const limits = limitsFrom(deps.env)
  try {
    const salt = deps.env.RATE_LIMIT_SALT ?? 'tone-signal'
    const [ipCount, dayCount] = await deps.counter.incr([ipKey(clientIp(req), day, salt), `fb:day:${day}`], 2 * 86400)
    if (ipCount > limits.perIpPerDay) return json(429, { error: 'rate_limited' })
    if (dayCount > limits.globalPerDay) return json(429, { error: 'daily_cap' })
  } catch (e) {
    log(`rate limit store failed: ${String(e)}`)
    return json(503, { error: 'unavailable' }) // fail closed: no counting, no model calls
  }

  let reply: unknown
  try {
    reply = await deps.callModel(attempt)
  } catch (e) {
    const detail = e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : String(e)
    log(`model call failed: ${detail}`)
    return json(502, { error: 'model_failed' })
  }
  const tips = parseAiReply(reply)
  if (!tips) {
    log('model reply failed validation')
    return json(502, { error: 'bad_reply' })
  }
  return json(200, tips)
}
