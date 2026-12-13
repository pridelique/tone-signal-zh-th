// Draws each detected syllable after time + speaker normalisation:
// x = 0 (start of syllable) → 1 (end), y = the speaker's 1–5 level.
// Every syllable gets the same width, so short and long ones can be compared by shape.

import { useEffect, useRef } from 'react'
import type { NormalisedSyllable } from '../pitch/normalize'
import { SYLLABLE_COLORS } from './colors'

const HEIGHT = 220
const PAD = { left: 32, right: 12, top: 12, bottom: 24 }


type Props = {
  syllables: NormalisedSyllable[]
  target?: number[] // optional target shape (1–5 levels), drawn as a wide grey dashed line
}

export function SyllableChart({ syllables, target }: Props) {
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

    const all = [...syllables.flatMap((s) => s.chao), ...(target ?? [])]
    const yMin = Math.min(0.5, Math.floor(Math.min(...all, 1)))
    const yMax = Math.max(5.5, Math.ceil(Math.max(...all, 5)))
    const plotW = width - PAD.left - PAD.right
    const plotH = HEIGHT - PAD.top - PAD.bottom
    const x = (u: number) => PAD.left + u * plotW
    const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * plotH

    ctx.font = '11px system-ui, sans-serif'
    ctx.fillStyle = '#9a8f82'
    ctx.strokeStyle = '#e8dcc6'
    ctx.lineWidth = 1
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    for (let v = 1; v <= 5; v++) {
      ctx.beginPath()
      ctx.moveTo(PAD.left, y(v))
      ctx.lineTo(width - PAD.right, y(v))
      ctx.stroke()
      ctx.fillText(String(v), PAD.left - 8, y(v))
    }
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText('start', x(0) + 12, HEIGHT - PAD.bottom + 6)
    ctx.fillText('end', x(1) - 10, HEIGHT - PAD.bottom + 6)

    if (target?.length) {
      ctx.save()
      ctx.strokeStyle = '#cbbda4'
      ctx.lineWidth = 10
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.setLineDash([2, 14])
      ctx.beginPath()
      target.forEach((v, k) => {
        const px = x(k / (target.length - 1))
        if (k === 0) ctx.moveTo(px, y(v))
        else ctx.lineTo(px, y(v))
      })
      ctx.stroke()
      ctx.restore()
    }

    ctx.lineWidth = 2.5
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    syllables.forEach((s, i) => {
      const color = SYLLABLE_COLORS[i % SYLLABLE_COLORS.length]
      ctx.strokeStyle = color
      ctx.beginPath()
      s.chao.forEach((v, k) => {
        const px = x(k / (s.chao.length - 1))
        if (k === 0) ctx.moveTo(px, y(v))
        else ctx.lineTo(px, y(v))
      })
      ctx.stroke()
    })
  }, [syllables, target])

  return <canvas ref={canvasRef} className="pitch-chart syllable-chart" aria-label="Normalised syllable contours" />
}
