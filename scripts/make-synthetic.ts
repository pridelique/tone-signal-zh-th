// Generates a SYNTHETIC dataset in the same layout as real data, only to check that
// the evaluation pipeline runs end to end. Its accuracy numbers mean nothing about real
// speech and must never go in the README.
//
//   npm run make-synthetic     → data-synthetic/
//   npm run eval -- data-synthetic --out eval/synthetic.md

import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { concat, contour, noise, silence } from '../src/test/signals'
import { writeWav } from './wav'

const OUT = 'data-synthetic'
const SR = 48000
let seed = 3
const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32 // 0..1
const jitter = (amount: number) => (rand() - 0.5) * 2 * amount

const speakers = [
  { id: 'synth-low', lowHz: 85, highHz: 150 },
  { id: 'synth-mid', lowHz: 130, highHz: 240 },
  { id: 'synth-high', lowHz: 180, highHz: 360 },
]

// shapes on the 1–5 scale; a sloppy "learner" adds random error to each anchor
const shapes: Record<number, () => number[]> = {
  1: () => [5, 5],
  2: () => [3, 5],
  3: () => (rand() < 0.5 ? [2, 1, 4] : [2, 1, 1]),
  4: () => [5, 1],
}

rmSync(OUT, { recursive: true, force: true })
for (const s of speakers) {
  const dir = join(OUT, s.id)
  mkdirSync(dir, { recursive: true })
  const toHz = (level: number) => s.lowHz * (s.highHz / s.lowHz) ** ((level - 1) / 4)

  // calibration: five Thai-like tones spanning the range
  const thai = [[3, 2.5], [2, 1], [4.5, 5, 2], [4, 5], [2, 1, 5]]
  writeWav(join(dir, 'calibration.wav'), {
    sampleRate: SR,
    samples: concat(...thai.flatMap((a) => [contour((u) => toHz(interp(a, u)), SR, 0.4), silence(SR, 0.2)])),
  })

  for (const tone of [1, 2, 3, 4]) {
    for (let take = 1; take <= 5; take++) {
      const anchors = shapes[tone]().map((v) => v + jitter(0.9))
      const seconds = (tone === 3 ? 0.45 : 0.32) * (0.8 + rand() * 0.4)
      const voice = contour((u) => toHz(interp(anchors, u)), SR, seconds)
      const hiss = noise(voice.length, take * 7 + tone).map((x) => x * 0.05)
      writeWav(join(dir, `ma${tone}_take${take}.wav`), {
        sampleRate: SR,
        samples: concat(silence(SR, 0.15), voice.map((v, i) => v + hiss[i]), silence(SR, 0.15)),
      })
    }
  }
}
console.log(`Wrote synthetic dataset to ${OUT}/ (pipeline check only, not real speech).`)

function interp(anchors: number[], u: number): number {
  const pos = u * (anchors.length - 1)
  const k = Math.min(Math.floor(pos), anchors.length - 2)
  const w = pos - k
  return anchors[k] * (1 - w) + anchors[k + 1] * w
}
