// Draws a pitch contour on a <canvas>: time on x, pitch on y (Hz, semitones, or the speaker's 1–5 level).
// Gaps (null points = silence/unvoiced) break the line instead of joining across them.

import { useEffect, useRef } from 'react'
import { toChao, type SpeakerRange } from '../pitch/normalize'
import { hzToSemitones, SEMITONE_REF_HZ, type PitchPoint } from '../pitch/track'

export type PitchUnit = 'hz' | 'st' | 'chao'

type Props = {
  points: PitchPoint[]
  unit: PitchUnit
  range?: SpeakerRange | null // needed for unit 'chao'
  minSeconds?: number // x-axis is at least this long, so a live line grows left to right
}

const HEIGHT = 240
const PAD = { left: 44, right: 12, top: 12, bottom: 24 }

export function PitchChart({ points, unit, range, minSeconds = 3 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    const width = canvas.clientWidth
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(HEIGHT * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, width, HEIGHT)

    const toY = (hz: number) =>
      unit === 'hz' ? hz : unit === 'chao' && range ? toChao(hz, range) : hzToSemitones(hz)
    const values = points.flatMap((p) => (p.hz === null ? [] : [toY(p.hz)]))
    const [yMin, yMax] = yRange(values, unit)
    const tMax = Math.max(minSeconds, points.at(-1)?.t ?? 0)

    const plotW = width - PAD.left - PAD.right
    const plotH = HEIGHT - PAD.top - PAD.bottom
    const x = (t: number) => PAD.left + (t / tMax) * plotW
    const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * plotH

    // grid + labels
    ctx.font = '11px system-ui, sans-serif'
    ctx.fillStyle = '#8a8a8a'
    ctx.strokeStyle = '#ebe9e4'
    ctx.lineWidth = 1
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    for (const v of ticks(yMin, yMax, unit === 'hz' ? 50 : unit === 'chao' ? 1 : 2)) {
      ctx.beginPath()
      ctx.moveTo(PAD.left, y(v))
      ctx.lineTo(width - PAD.right, y(v))
      ctx.stroke()
      ctx.fillText(unit === 'st' ? `${v > 0 ? '+' : ''}${v}` : `${v}`, PAD.left - 6, y(v))
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    for (let t = 0; t <= tMax + 1e-9; t += tMax > 6 ? 2 : 1) {
      ctx.fillText(`${t}s`, x(t), HEIGHT - PAD.bottom + 6)
    }
    ctx.save()
    ctx.translate(10, PAD.top + plotH / 2)
    ctx.rotate(-Math.PI / 2)
    ctx.fillText(unit === 'hz' ? 'Hz' : unit === 'chao' ? 'your level (1 low – 5 high)' : `semitones re ${SEMITONE_REF_HZ} Hz`, 0, -4)
    ctx.restore()

    // contour
    ctx.strokeStyle = '#c0392b'
    ctx.lineWidth = 2.5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    let drawing = false
    for (const p of points) {
      if (p.hz === null) {
        drawing = false
        continue
      }
      const px = x(p.t)
      const py = y(toY(p.hz))
      if (drawing) ctx.lineTo(px, py)
      else ctx.moveTo(px, py)
      drawing = true
    }
    ctx.stroke()
  }, [points, unit, range, minSeconds])

  return <canvas ref={canvasRef} className="pitch-chart" height={HEIGHT} aria-label="Pitch contour" />
}

// Hz: fixed 50–400 covers most speaking voices, so curves don't jump around.
// Semitones: fit the data, at least one octave tall.
function yRange(values: number[], unit: PitchUnit): [number, number] {
  if (unit === 'chao') return [Math.min(0, Math.floor(Math.min(...values, 1))), Math.max(6, Math.ceil(Math.max(...values, 5)))]
  if (unit === 'hz') {
    const hi = Math.max(400, ...values)
    return [50, Math.ceil(hi / 50) * 50]
  }
  if (values.length === 0) return [-4, 20]
  let lo = Math.min(...values)
  let hi = Math.max(...values)
  const pad = Math.max(0, 12 - (hi - lo)) / 2 + 1
  lo = Math.floor(lo - pad)
  hi = Math.ceil(hi + pad)
  return [lo, hi]
}

function ticks(lo: number, hi: number, step: number): number[] {
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v)
  return out
}
