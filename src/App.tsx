import { useEffect, useMemo, useRef, useState } from 'react'
import { describeMicError, startRecording, type RecorderHandle, type Recording } from './audio/recorder'
import { play, stats, toWavBlob } from './audio/wav'
import { PitchChart, type PitchUnit } from './components/PitchChart'
import { LivePitchTracker, analyse, hzToSemitones, smooth, type PitchPoint } from './pitch/track'
import './App.css'

type Status = 'idle' | 'starting' | 'recording' | 'recorded' | 'playing'

const MAX_SECONDS = 10

export default function App() {
  const [status, setStatus] = useState<Status>('idle')
  const [recording, setRecording] = useState<Recording | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [points, setPoints] = useState<PitchPoint[]>([])
  const [unit, setUnit] = useState<PitchUnit>('hz')
  const handleRef = useRef<RecorderHandle | null>(null)
  const trackerRef = useRef<LivePitchTracker | null>(null)
  const startedAtRef = useRef(0)

  async function onRecord() {
    setError(null)
    setStatus('starting')
    setPoints([])
    trackerRef.current = null
    try {
      handleRef.current = await startRecording((chunk, sampleRate) => {
        trackerRef.current ??= new LivePitchTracker(sampleRate)
        const fresh = trackerRef.current.push(chunk)
        if (fresh.length) setPoints((prev) => [...prev, ...fresh])
      })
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
    const rec = await handle.stop()
    setRecording(rec)
    // Replace the live (20 ms, raw) line with a finer offline analysis (10 ms, smoothed).
    setPoints(analyse(rec.samples, rec.sampleRate))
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

  const shown = useMemo(() => (status === 'recording' ? smooth(points) : points), [points, status])
  const pitchSummary = useMemo(() => summarise(points), [points])
  const s = recording ? stats(recording) : null

  return (
    <main className="page">
      <header>
        <h1>Tone Signal <span className="hanzi" lang="zh-CN">声调</span></h1>
        <p className="sub">Mandarin tone coach for Thai speakers · Milestone 2: live pitch</p>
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

      <section className="chart-card">
        <div className="chart-head">
          <h2>Pitch</h2>
          <div className="segmented" role="group" aria-label="Pitch unit">
            <button aria-pressed={unit === 'hz'} onClick={() => setUnit('hz')}>Hz</button>
            <button aria-pressed={unit === 'st'} onClick={() => setUnit('st')}>Semitones</button>
          </div>
        </div>
        <PitchChart points={shown} unit={unit} />
        {pitchSummary ? (
          <p className="chart-foot">
            Voiced {pitchSummary.voicedPct}% of frames · median {pitchSummary.medianHz} Hz · range{' '}
            {pitchSummary.lowHz}–{pitchSummary.highHz} Hz ({pitchSummary.rangeSt} semitones)
          </p>
        ) : (
          <p className="chart-foot">Press Record and say “mā, má, mǎ, mà”. Your pitch line appears as you speak.</p>
        )}
      </section>

      {recording && s && (
        <dl className="stats">
          <dt>Sample rate</dt>
          <dd>{recording.sampleRate} Hz</dd>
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

function summarise(points: PitchPoint[]) {
  const hz = points.flatMap((p) => (p.hz === null ? [] : [p.hz])).sort((a, b) => a - b)
  if (hz.length < 3) return null
  // 5th–95th percentile, so one stray frame doesn't define the range
  const q = (f: number) => hz[Math.min(hz.length - 1, Math.floor(f * hz.length))]
  const low = q(0.05)
  const high = q(0.95)
  return {
    voicedPct: Math.round((100 * hz.length) / points.length),
    medianHz: Math.round(q(0.5)),
    lowHz: Math.round(low),
    highHz: Math.round(high),
    rangeSt: (hzToSemitones(high) - hzToSemitones(low)).toFixed(1),
  }
}
