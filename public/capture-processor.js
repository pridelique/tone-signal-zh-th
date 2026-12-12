// AudioWorklet processor: runs on the audio thread and forwards raw mic samples
// (Float32, range -1..1) to the main thread in batches.
// It is plain JS in /public so the browser can load it with audioWorklet.addModule().

const BATCH_SIZE = 2048 // ~43 ms at 48 kHz; process() itself gets 128 samples per call

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Float32Array(BATCH_SIZE)
    this.filled = 0
    this.port.onmessage = (event) => {
      if (event.data === 'flush') {
        if (this.filled > 0) this.port.postMessage(this.buffer.slice(0, this.filled))
        this.filled = 0
        this.port.postMessage('flushed')
      }
    }
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0] // first input, first (mono) channel
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.buffer[this.filled++] = channel[i]
        if (this.filled === BATCH_SIZE) {
          this.port.postMessage(this.buffer.slice(0))
          this.filled = 0
        }
      }
    }
    return true // keep the processor alive
  }
}

registerProcessor('capture-processor', CaptureProcessor)
