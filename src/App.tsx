import { useEffect, useRef, useState } from 'react'
import { describeMicError, startRecording, type RecorderHandle, type Recording } from './audio/recorder'
import { play, stats, toWavBlob } from './audio/wav'
import './App.css'

type Status = 'idle' | 'starting' | 'recording' | 'recorded' | 'playing'

const MAX_SECONDS = 10

export default function App() {
  const [status, setStatus] = useState<Status>('idle')
  const [recording, setRecording] = useState<Recording | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const handleRef = useRef<RecorderHandle | null>(null)
  const startedAtRef = useRef(0)

  async function onRecord() {
    setError(null)
    setStatus('starting')
    try {
      handleRef.current = await startRecording()
      startedAtRef.current = performance.now()
      setElapsed(0)
      setStatus('recording')
    } catch (err) {
      setError(describeMicError(err))
      setStatus(recording ? 'recorded' : 'idle')
    }
  }

  async function onStop() {
    const handle = handleRef.current
    if (!handle) return
    handleRef.current = null
    setRecording(await handle.stop())
    setStatus('recorded')
  }

  async function onPlay() {
    if (!recording) return
    setStatus('playing')
    await play(recording)
    setStatus('recorded')
  }

  function onDownload() {
    if (!recording) return
    const url = URL.createObjectURL(toWavBlob(recording))
    const a = document.createElement('a')
    a.href = url
    a.download = `recording-${Date.now()}.wav`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Recording timer + auto-stop
  useEffect(() => {
    if (status !== 'recording') return
    const id = setInterval(() => {
      const sec = (performance.now() - startedAtRef.current) / 1000
      setElapsed(sec)
      if (sec >= MAX_SECONDS) void onStop()
    }, 100)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  const s = recording ? stats(recording) : null

  return (
    <main className="page">
      <header>
        <h1>Tone Signal <span className="hanzi" lang="zh-CN">声调</span></h1>
        <p className="sub">Mandarin tone coach for Thai speakers · Milestone 1: record and play back</p>
      </header>

      <section className="controls">
        {status === 'recording' ? (
          <button className="primary rec" onClick={onStop}>
            Stop · {elapsed.toFixed(1)} s
          </button>
        ) : (
          <button className="primary" onClick={onRecord} disabled={status === 'starting' || status === 'playing'}>
            {status === 'starting' ? 'Starting…' : 'Record'}
          </button>
        )}
        <button onClick={onPlay} disabled={!recording || status !== 'recorded'}>
          {status === 'playing' ? 'Playing…' : 'Play'}
        </button>
        <button onClick={onDownload} disabled={!recording || status === 'recording'}>
          Save WAV
        </button>
      </section>

      {error && <p className="error" role="alert">{error}</p>}

      {recording && s && (
        <dl className="stats">
          <dt>Sample rate</dt>
          <dd>{recording.sampleRate} Hz</dd>
          <dt>Samples</dt>
          <dd>{recording.samples.length.toLocaleString()}</dd>
          <dt>Duration</dt>
          <dd>{s.durationSec.toFixed(2)} s</dd>
          <dt>Peak</dt>
          <dd className={s.peak >= 0.99 ? 'warn' : undefined}>
            {s.peak.toFixed(3)}
            {s.peak >= 0.99 && ' (clipping: move away from the mic)'}
          </dd>
          <dt>Loudness</dt>
          <dd>{Number.isFinite(s.rmsDb) ? `${s.rmsDb.toFixed(1)} dBFS` : 'silent'}</dd>
        </dl>
      )}

      <p className="note">Audio stays in this browser tab. Nothing is uploaded.</p>
    </main>
  )
}
