import { useEffect, useMemo, useRef, useState } from 'react'
import { describeMicError, startRecording, type RecorderHandle, type Recording } from './audio/recorder'
import { play, stats, toWavBlob } from './audio/wav'
import { PitchChart, type PitchUnit } from './components/PitchChart'
import { SYLLABLE_COLORS } from './components/colors'
import { SyllableChart } from './components/SyllableChart'
import { clearRange, loadRange, saveRange } from './pitch/calibration'
import { normaliseSyllables, rangeFromPoints, type SpeakerRange } from './pitch/normalize'
import { LivePitchTracker, analyse, hzToSemitones, smooth, type PitchPoint } from './pitch/track'
import { classifyByTemplate, TONES, type Tone } from './tone/classify'
import './App.css'

type Status = 'idle' | 'starting' | 'recording' | 'recorded' | 'playing'
type Mode = 'calibrate' | 'practice'

const MAX_SECONDS = 10
// Thai speakers already produce five tones on one syllable, so saying them
// covers their natural low-to-high range without needing any Mandarin yet.
const CALIBRATION_WORDS = ['มา', 'ม่า', 'ม้า', 'ม๊า', 'ม๋า']
const DATASET_SYLLABLES = ['ma', 'yi', 'ba', 'wu']

export default function App() {
  const [range, setRange] = useState<SpeakerRange | null>(() => loadRange())
  const [mode, setMode] = useState<Mode>(() => (loadRange() ? 'practice' : 'calibrate'))
  const [status, setStatus] = useState<Status>('idle')
  const [recording, setRecording] = useState<Recording | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [points, setPoints] = useState<PitchPoint[]>([])
  const [unit, setUnit] = useState<PitchUnit>(() => (loadRange() ? 'chao' : 'hz'))
  const [lastKind, setLastKind] = useState<Mode>('practice')
  const [label, setLabel] = useState<{ syllable: string; tone: Tone }>({ syllable: 'ma', tone: 1 })
  const handleRef = useRef<RecorderHandle | null>(null)
  const trackerRef = useRef<LivePitchTracker | null>(null)
  const startedAtRef = useRef(0)

  async function onRecord() {
    setError(null)
    setStatus('starting')
    setPoints([])
    setRecording(null)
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
      setStatus('idle')
    }
  }

  async function onStop() {
    const handle = handleRef.current
    if (!handle) return
    handleRef.current = null
    const rec = await handle.stop()
    // Replace the live (20 ms, raw) line with a finer offline analysis (10 ms, smoothed).
    const contour = analyse(rec.samples, rec.sampleRate)
    setRecording(rec)
    setPoints(contour)
    setLastKind(mode)
    setStatus('recorded')

    if (mode === 'calibrate') {
      const r = rangeFromPoints(contour)
      if (!r) {
        setError('Not enough pitch movement to calibrate. Say the five words a bit slower and clearer, then try again.')
        return
      }
      saveRange(r)
      setRange(r)
      setUnit('chao')
      setMode('practice')
    }
  }

  function onRecalibrate() {
    clearRange()
    setRange(null)
    setUnit('hz')
    setMode('calibrate')
    setPoints([])
    setRecording(null)
    setError(null)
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
    // File names carry the label, so they can go straight into data/<speaker>/ (see docs/dataset.md)
    a.download = lastKind === 'calibrate' ? 'calibration.wav' : `${label.syllable}${label.tone}_${timestamp()}.wav`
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
  const syllables = useMemo(
    () => (range && mode === 'practice' && status !== 'recording' ? normaliseSyllables(points, range) : []),
    [points, range, mode, status],
  )
  const s = recording ? stats(recording) : null

  return (
    <main className="page">
      <header>
        <h1>Tone Signal <span className="hanzi" lang="zh-CN">声调</span></h1>
        <p className="sub">Mandarin tone coach for Thai speakers · Milestone 4: tone classifier</p>
      </header>

      {mode === 'calibrate' ? (
        <section className="callout">
          <h2>Step 1 · Find your voice range</h2>
          <p>Press Record and say these five Thai words slowly, one at a time:</p>
          <p className="calib-words" lang="th">{CALIBRATION_WORDS.join('  ·  ')}</p>
          <p className="muted">They cover your lowest to highest speaking pitch. Only two numbers are saved on this device.</p>
        </section>
      ) : (
        range && (
          <section className="range-bar">
            <span>
              Your range: <strong>{Math.round(range.lowHz)}–{Math.round(range.highHz)} Hz</strong> (
              {(hzToSemitones(range.highHz) - hzToSemitones(range.lowHz)).toFixed(1)} semitones)
            </span>
            <button className="link" onClick={onRecalibrate} disabled={status === 'recording'}>
              Recalibrate
            </button>
          </section>
        )
      )}

      {mode === 'practice' && (
        <details className="dataset">
          <summary>Dataset labels (for building the test set)</summary>
          <div className="dataset-row">
            <label>
              Syllable{' '}
              <select value={label.syllable} onChange={(e) => setLabel({ ...label, syllable: e.target.value })}>
                {DATASET_SYLLABLES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <div className="segmented" role="group" aria-label="Intended tone">
              {TONES.map((t) => (
                <button key={t} aria-pressed={label.tone === t} onClick={() => setLabel({ ...label, tone: t })}>
                  T{t}
                </button>
              ))}
            </div>
          </div>
          <p className="muted">
            Save WAV will name the file <code>{label.syllable}{label.tone}_…wav</code>. Put files in{' '}
            <code>data/&lt;speaker&gt;/</code> and run <code>npm run eval</code>.
          </p>
        </details>
      )}

      <section className="controls">
        {status === 'recording' ? (
          <button className="primary rec" onClick={onStop}>
            Stop · {elapsed.toFixed(1)} s
          </button>
        ) : (
          <button className="primary" onClick={onRecord} disabled={status === 'starting' || status === 'playing'}>
            {status === 'starting' ? 'Starting…' : mode === 'calibrate' ? 'Record calibration' : 'Record'}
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
            <button aria-pressed={unit === 'chao'} onClick={() => setUnit('chao')} disabled={!range}>1–5</button>
          </div>
        </div>
        <PitchChart points={shown} unit={unit} range={range} />
        {pitchSummary ? (
          <p className="chart-foot">
            Voiced {pitchSummary.voicedPct}% of frames · median {pitchSummary.medianHz} Hz · range{' '}
            {pitchSummary.lowHz}–{pitchSummary.highHz} Hz ({pitchSummary.rangeSt} semitones)
          </p>
        ) : (
          <p className="chart-foot">
            {mode === 'calibrate'
              ? 'Your pitch line appears here as you speak.'
              : 'Press Record and say “mā, má, mǎ, mà”. Your pitch line appears as you speak.'}
          </p>
        )}
      </section>

      {syllables.length > 0 && (
        <section className="chart-card">
          <div className="chart-head">
            <h2>Syllables, normalised</h2>
          </div>
          <SyllableChart syllables={syllables} />
          <ul className="legend">
            {syllables.map((syl, i) => (
              <li key={syl.start}>
                <span className="swatch" style={{ background: SYLLABLE_COLORS[i % SYLLABLE_COLORS.length] }} />
                #{i + 1} · {Math.round(syl.duration * 1000)} ms · {syl.chao[0].toFixed(1)} → {syl.chao.at(-1)!.toFixed(1)} ·{' '}
                <strong>looks like T{classifyByTemplate(syl.chao).tone}</strong>
              </li>
            ))}
          </ul>
          <p className="chart-foot">
            Each syllable is stretched to the same width and placed on your own 1–5 scale, so a low and a high voice
            saying the same tone should draw the same shape.
          </p>
        </section>
      )}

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

function timestamp(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}
