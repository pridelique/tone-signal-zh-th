// Small helpers around a Recording: playback, basic stats and WAV export.
// WAV export will be handy later for building the labelled test set.

import type { Recording } from './recorder'

let playbackContext: AudioContext | null = null

export async function play(rec: Recording): Promise<void> {
  playbackContext ??= new AudioContext()
  await playbackContext.resume()
  const buffer = playbackContext.createBuffer(1, rec.samples.length, rec.sampleRate)
  buffer.copyToChannel(rec.samples as Float32Array<ArrayBuffer>, 0)
  const node = playbackContext.createBufferSource()
  node.buffer = buffer
  node.connect(playbackContext.destination)
  await new Promise<void>((resolve) => {
    node.onended = () => resolve()
    node.start()
  })
}

export type RecordingStats = {
  durationSec: number
  peak: number // max |sample|, 1.0 = clipping
  rmsDb: number // average loudness in dBFS (0 = max, quiet speech ~ -30)
}

export function stats(rec: Recording): RecordingStats {
  let peak = 0
  let sumSq = 0
  for (const s of rec.samples) {
    const a = Math.abs(s)
    if (a > peak) peak = a
    sumSq += s * s
  }
  const rms = Math.sqrt(sumSq / Math.max(1, rec.samples.length))
  return {
    durationSec: rec.samples.length / rec.sampleRate,
    peak,
    rmsDb: rms > 0 ? 20 * Math.log10(rms) : -Infinity,
  }
}

// 16-bit PCM mono WAV
export function toWavBlob(rec: Recording): Blob {
  const n = rec.samples.length
  const view = new DataView(new ArrayBuffer(44 + n * 2))
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + n * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, rec.sampleRate, true)
  view.setUint32(28, rec.sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeStr(36, 'data')
  view.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, rec.samples[i]))
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return new Blob([view], { type: 'audio/wav' })
}
