import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Reuse the production security headers from vercel.json in `npm run preview`,
// so a CSP problem shows up locally before it shows up on Vercel.
// (Not applied to `npm run dev`, because Vite's dev server injects inline scripts.)
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as {
  headers: { headers: { key: string; value: string }[] }[]
}
const securityHeaders = Object.fromEntries(vercel.headers[0].headers.map((h) => [h.key, h.value]))

export default defineConfig({
  plugins: [react()],
  preview: { headers: securityHeaders },
})
