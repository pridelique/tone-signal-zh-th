// Records raw PCM samples from the microphone via an AudioWorklet.
// We keep raw samples (not a compressed file) because pitch detection needs them.

export type Recording = {
  samples: Float32Array // mono, -1..1
  sampleRate: number // Hz, chosen by the device (usually 44100 or 48000)
}

export type RecorderHandle = {
  stop: () => Promise<Recording>
}

// Browser "voice processing" changes the signal: noise suppression and echo
// cancellation can distort pitch, and auto gain changes loudness mid-word.
// For pitch analysis we want the raw voice, so all three are off.
const MIC_CONSTRAINTS: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
}

export async function startRecording(onSamples?: (chunk: Float32Array, sampleRate: number) => void): Promise<RecorderHandle> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('INSECURE_CONTEXT')
  }

  // Create the AudioContext before any await, so it is still inside the
  // click handler's user gesture (iOS Safari requires this).
  const context = new AudioContext()

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: MIC_CONSTRAINTS })
  } catch (err) {
    await context.close()
    throw err
  }

  let source: MediaStreamAudioSourceNode
  let capture: AudioWorkletNode
  try {
    await context.audioWorklet.addModule('/capture-processor.js')
    await context.resume()
    source = context.createMediaStreamSource(stream)
    capture = new AudioWorkletNode(context, 'capture-processor')
  } catch (err) {
    // We already hold the mic: release it so the browser's mic indicator turns off.
    stream.getTracks().forEach((track) => track.stop())
    await context.close()
    throw err
  }
  const chunks: Float32Array[] = []
  let onFlushed: (() => void) | null = null

  capture.port.onmessage = (event: MessageEvent<Float32Array | string>) => {
    if (event.data === 'flushed') onFlushed?.()
    else if (event.data instanceof Float32Array) {
      chunks.push(event.data)
      onSamples?.(event.data, context.sampleRate)
    }
  }

  // The worklet outputs silence; connecting it to the destination just makes
  // sure the browser keeps calling process().
  source.connect(capture)
  capture.connect(context.destination)

  return {
    async stop() {
      // Ask the worklet to send its last partial batch before we tear down.
      await new Promise<void>((resolve) => {
        onFlushed = resolve
        capture.port.postMessage('flush')
      })
      stream.getTracks().forEach((track) => track.stop())
      source.disconnect()
      capture.disconnect()
      const sampleRate = context.sampleRate
      await context.close()
      return { samples: concat(chunks), sampleRate }
    },
  }
}

function concat(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Float32Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

export function describeMicError(err: unknown): string {
  if (err instanceof Error && err.message === 'INSECURE_CONTEXT') {
    return 'Microphone needs HTTPS (or localhost). Open the deployed https:// link instead.'
  }
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') return 'Microphone permission was denied. Allow it in the browser settings and try again.'
    if (err.name === 'NotFoundError') return 'No microphone was found on this device.'
    if (err.name === 'NotReadableError') return 'The microphone is busy in another app.'
  }
  return `Could not start recording: ${String(err)}`
}
