import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

// Reuse the production security headers from vercel.json in `npm run preview`,
// so a CSP problem shows up locally before it shows up on Vercel.
// (Not applied to `npm run dev`, because Vite's dev server injects inline scripts.)
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as {
  headers: { headers: { key: string; value: string }[] }[]
}
const securityHeaders = Object.fromEntries(vercel.headers[0].headers.map((h) => [h.key, h.value]))

// `npm run dev` only: serve api/feedback.ts at /api/feedback, like Vercel does.
// Put ANTHROPIC_API_KEY in .env.local (gitignored) to try the AI coach locally.
function apiDev(): Plugin {
  return {
    name: 'api-dev',
    apply: 'serve',
    configureServer(server) {
      const env = { ...process.env, ...loadEnv(server.config.mode, process.cwd(), '') }
      server.middlewares.use('/api/feedback', async (req, res) => {
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const lib = (await server.ssrLoadModule('/api/_lib/feedback.ts')) as typeof import('./api/_lib/feedback.js')
        globalMemory ??= new lib.MemoryCounter()
        const request = new Request(`http://${req.headers.host}${req.originalUrl ?? ''}`, {
          method: req.method,
          headers: req.headers as Record<string, string>,
          body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        })
        const response = await lib.handleFeedback(request, {
          env,
          counter: lib.counterFrom(env, globalMemory),
          callModel: env.ANTHROPIC_API_KEY ? lib.claudeCaller(env.ANTHROPIC_API_KEY) : null,
        })
        res.statusCode = response.status
        response.headers.forEach((v, k) => res.setHeader(k, v))
        res.end(await response.text())
      })
    },
  }
}
let globalMemory: import('./api/_lib/feedback.js').MemoryCounter | undefined

export default defineConfig({
  plugins: [react(), apiDev()],
  preview: { headers: securityHeaders },
})
