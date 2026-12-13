// Minimal WAV reader/writer for Node scripts (PCM 16/24/32-bit and 32-bit float).
// Multi-channel files are mixed down to mono.

import { readFileSync, writeFileSync } from 'node:fs'

export type Audio = { samples: Float32Array; sampleRate: number }

export function readWav(path: string): Audio {
  const buf = readFileSync(path)
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const tag = (o: number) => buf.toString('ascii', o, o + 4)
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error(`${path}: not a WAV file`)

  let format = 0
  let channels = 0
  let sampleRate = 0
  let bits = 0
  let offset = 12
  while (offset + 8 <= buf.length) {
    const id = tag(offset)
    const size = view.getUint32(offset + 4, true)
    const body = offset + 8
    if (id === 'fmt ') {
      format = view.getUint16(body, true)
      channels = view.getUint16(body + 2, true)
      sampleRate = view.getUint32(body + 4, true)
      bits = view.getUint16(body + 14, true)
      if (format === 0xfffe) format = view.getUint16(body + 24, true) // WAVE_FORMAT_EXTENSIBLE: real format in sub-GUID
    } else if (id === 'data') {
      if (!sampleRate) throw new Error(`${path}: data before fmt chunk`)
      const bytes = bits / 8
      const frames = Math.floor(Math.min(size, buf.length - body) / (bytes * channels))
      const out = new Float32Array(frames)
      for (let i = 0; i < frames; i++) {
        let sum = 0
        for (let c = 0; c < channels; c++) sum += readSample(view, body + (i * channels + c) * bytes, format, bits)
        out[i] = sum / channels
      }
      return { samples: out, sampleRate }
    }
    offset = body + size + (size % 2) // chunks are word-aligned
  }
  throw new Error(`${path}: no data chunk`)
}

function readSample(v: DataView, o: number, format: number, bits: number): number {
  if (format === 3 && bits === 32) return v.getFloat32(o, true)
  if (format === 1 && bits === 16) return v.getInt16(o, true) / 0x8000
  if (format === 1 && bits === 24) {
    const x = v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getInt8(o + 2) << 16)
    return x / 0x800000
  }
  if (format === 1 && bits === 32) return v.getInt32(o, true) / 0x80000000
  throw new Error(`unsupported WAV format ${format} / ${bits}-bit`)
}

export function writeWav(path: string, { samples, sampleRate }: Audio): void {
  const n = samples.length
  const buf = Buffer.alloc(44 + n * 2)
  buf.write('RIFF', 0, 'ascii')
  buf.writeUInt32LE(36 + n * 2, 4)
  buf.write('WAVE', 8, 'ascii')
  buf.write('fmt ', 12, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 'ascii')
  buf.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    buf.writeInt16LE(Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), 44 + i * 2)
  }
  writeFileSync(path, buf)
}
