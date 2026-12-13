# AI coach (Milestone 6)

The practice view has an **Ask the AI coach** button. It is optional: the built-in
rule-based tips (`src/tone/feedback.ts`) always show, and the app falls back to them
whenever the AI coach is off, over its limit, slow, or gives a reply that fails the checks.

## What is sent

`POST /api/feedback` with 13 numbers about one syllable (see `src/tone/aiContract.ts`):
target and detected tone, score, duration, start/end/lowest pitch on the speaker's 1–5
scale and in semitones, where the lowest point is, slope, and the size of the speaker's range.
No audio, no free text. The server rejects any request with other keys or out-of-range values,
so nothing else can be passed to the model.

## Server (`api/feedback.ts`, `api/_lib/feedback.ts`)

1. Same-origin check (browser `Origin` header), 2 KB body limit, strict payload check.
2. Rate limit: 20 requests per IP per day and 200 per day in total (env vars change them).
   IPs are hashed before they are stored. If the counter store is down, the endpoint refuses
   (fails closed) rather than calling the model uncounted.
3. Claude (`claude-opus-5-5`, effort `low`, `max_tokens` 2000, 15 s timeout, 1 retry) with
   JSON structured output `{"tips": [...]}`. Server-side refusal fallback is on
   (`fallbacks: "default"`).
4. Reply check, on the server and again in the browser: 1–2 tips, 4–140 characters each,
   at least 60% Thai script, no `< > \``, no links.
5. Tips are rendered as React text nodes (same as `textContent`), never as HTML.

## Setup on Vercel

1. Anthropic Console → create an API key, and set a **monthly spend limit** on the
   workspace (the hard backstop if everything else fails).
2. Vercel → Storage (or Marketplace) → add **Upstash Redis** (free tier) and connect it to
   the project. It adds `KV_REST_API_URL` / `KV_REST_API_TOKEN`, which the code reads.
   Without a shared store the AI coach stays off on Vercel, because a per-instance memory
   counter could not enforce a real daily cap.
3. Vercel → Settings → Environment Variables: `ANTHROPIC_API_KEY` (Production), optionally
   `RATE_LIMIT_SALT`, `AI_PER_IP_PER_DAY`, `AI_GLOBAL_PER_DAY`. Redeploy.

## Local

Copy `.env.example` to `.env.local`, fill in `ANTHROPIC_API_KEY`, run `npm run dev`.
The dev server serves the same handler at `/api/feedback` with an in-memory counter.
`npm run preview` does not serve the API (the button then shows "not available").

## Known limits

- Rate limit by IP: people behind the same NAT (a campus network) share one quota.
- The Thai wording is generated; it has not been checked by a teacher. The UI labels it
  "AI-generated, can be wrong".
- Not measured: whether AI tips help learners more than the template tips. That would need
  a user study and is not claimed anywhere.
