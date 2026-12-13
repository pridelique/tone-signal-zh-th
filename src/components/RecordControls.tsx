// Record / Stop, Play and (optionally) Save WAV buttons, plus the mic error message.

import type { RecorderApi } from '../audio/useRecorder'

type Props = {
  rec: RecorderApi
  recordLabel?: string
  saveAs?: () => string // makes the file name for Save WAV (called on click); omit to hide the button
}

export function RecordControls({ rec, recordLabel = 'Record', saveAs }: Props) {
  const { status, recording, elapsed, error } = rec
  return (
    <>
      <section className="controls">
        {status === 'recording' ? (
          <button className="primary rec" onClick={() => void rec.stop()}>
            Stop · {elapsed.toFixed(1)} s
          </button>
        ) : (
          <button className="primary" onClick={() => void rec.start()} disabled={status === 'starting' || status === 'playing'}>
            {status === 'starting' ? 'Starting…' : recordLabel}
          </button>
        )}
        <button onClick={() => void rec.playback()} disabled={!recording || status !== 'recorded'}>
          {status === 'playing' ? 'Playing…' : 'Play mine'}
        </button>
        {saveAs && (
          <button onClick={() => rec.download(saveAs())} disabled={!recording || status === 'recording'}>
            Save WAV
          </button>
        )}
      </section>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  )
}
