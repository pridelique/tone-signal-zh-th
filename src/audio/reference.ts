// Two kinds of reference audio, both made on the device (nothing is downloaded or uploaded):
//
// 1. speakHanzi: the browser's built-in Mandarin text-to-speech voice. We prefer voices with
//    localService = true (run on the device). It's synthetic speech, not a native recording,
//    and single syllables from TTS are not always perfect; treat it as a guide.
// 2. humShape: hums the target tone shape in the user's own range, so they hear the pitch
//    movement on its own, at a height that suits their voice.

import type { SpeakerRange } from '../pitch/normalize'

export function chineseVoice(): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null
  const zh = speechSynthesis.getVoices().filter((v) => /^zh[-_](CN|Hans)/i.test(v.lang) || v.lang === 'zh')
  return zh.find((v) => v.localService) ?? zh[0] ?? null
}

/** Voices load asynchronously in some browsers; resolve once they are known. */
export function voicesReady(): Promise<void> {
  if (!('speechSynthesis' in window) || speechSynthesis.getVoices().length) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => resolve()
    speechSynthesis.addEventListener('voiceschanged', done, { once: true })
    setTimeout(done, 1500)
  })
}

export function speakHanzi(text: string): Promise<void> {
  const voice = chineseVoice()
  if (!voice) return Promise.reject(new Error('NO_VOICE'))
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.voice = voice
  u.lang = voice.lang
  u.rate = 0.7
  return new Promise((resolve) => {
    u.onend = () => resolve()
    u.onerror = () => resolve()
    speechSynthesis.speak(u)
  })
}

let humContext: AudioContext | null = null

/** Hum a contour given as 1–5 levels (e.g. [5, 1]) mapped onto the speaker's range. */
export async function humShape(levels: number[], range: SpeakerRange, seconds = 0.6): Promise<void> {
  humContext ??= new AudioContext()
  const ctx = humContext
  await ctx.resume()
  const toHz = (level: number) => range.lowHz * (range.highHz / range.lowHz) ** ((level - 1) / 4)
  const curve = new Float32Array(64).map((_, i) => {
    const pos = (i / 63) * (levels.length - 1)
    const k = Math.min(Math.floor(pos), levels.length - 2)
    const w = pos - k
    return toHz(levels[k] * (1 - w) + levels[k + 1] * w)
  })

  const osc = ctx.createOscillator()
  osc.type = 'triangle' // soft, voice-ish buzz
  const gain = ctx.createGain()
  osc.connect(gain).connect(ctx.destination)
  const t0 = ctx.currentTime + 0.05
  osc.frequency.setValueCurveAtTime(curve, t0, seconds)
  gain.gain.setValueAtTime(0, t0)
  gain.gain.linearRampToValueAtTime(0.25, t0 + 0.04)
  gain.gain.setValueAtTime(0.25, t0 + seconds - 0.06)
  gain.gain.linearRampToValueAtTime(0, t0 + seconds)
  osc.start(t0)
  osc.stop(t0 + seconds + 0.02)
  await new Promise<void>((resolve) => (osc.onended = () => resolve()))
}
