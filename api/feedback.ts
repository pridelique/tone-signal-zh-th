// POST /api/feedback — Vercel serverless function (Node runtime).
// Env (set in Vercel → Settings → Environment Variables, never in the client):
//   ANTHROPIC_API_KEY                       required, or the AI coach is off
//   UPSTASH_REDIS_REST_URL / _TOKEN         required on Vercel (or KV_REST_API_URL / _TOKEN)
//   AI_PER_IP_PER_DAY, AI_GLOBAL_PER_DAY    optional, defaults 20 and 200
//   RATE_LIMIT_SALT                         optional, salt for hashing IPs

import { claudeCaller, counterFrom, handleFeedback, MemoryCounter } from './_lib/feedback.js'

const memory = new MemoryCounter()

export async function POST(req: Request): Promise<Response> {
  const env = process.env
  return handleFeedback(req, {
    env,
    counter: counterFrom(env, memory),
    callModel: env.ANTHROPIC_API_KEY ? claudeCaller(env.ANTHROPIC_API_KEY) : null,
  })
}
