// Lab: free recording with the raw pitch line (Hz / semitones / 1–5), every syllable normalised,
// the classifier's guess for each, and recording stats. Useful for debugging and demos.

import { useMemo, useState } from 'react'
import { useRecorder } from '../audio/useRecorder'
import { stats } from '../audio/wav'
import { SYLLABLE_COLORS } from '../components/colors'
import { PitchChart, type PitchUnit } from '../components/PitchChart'
import { RecordControls } from '../components/RecordControls'
import { SyllableChart } from '../components/SyllableChart'
import { normaliseSyllables, type SpeakerRange } from '../pitch/normalize'
import { hzToSemitones, type PitchPoint } from '../pitch/track'
import { classifyByTemplate } from '../tone/classify'

export function LabView({ range }: { range: SpeakerRange }) {
  const rec = useRecorder()
  const [unit, setUnit] = useState<PitchUnit>('chao')
  const summary = useMemo(() => summarise(rec.points), [rec.points])
  const syllables = useMemo(
    () => (rec.status === 'recording' ? [] : normaliseSyllables(rec.points, range)),
    [rec.points, rec.status, range],
  )
  const s = rec.recording ? stats(rec.recording) : null

  return (
    <>
      <RecordControls rec={rec} saveAs={() => `recording-${Date.now()}.wav`} />

      <section className="chart-card">
        <div className="chart-head">
          <h2>Pitch</h2>
          <div className="segmented" role="group" aria-label="Pitch unit">
            <button aria-pressed={unit === 'hz'} onClick={() => setUnit('hz')}>Hz</button>
            <button aria-pressed={unit === 'st'} onClick={() => setUnit('st')}>Semitones</button>
            <button aria-pressed={unit === 'chao'} onClick={() => setUnit('chao')}>1–5</button>
          </div>
        </div>
        <PitchChart points={rec.shownPoints} unit={unit} range={range} />
        <p className="chart-foot">
          {summary
            ? `Voiced ${summary.voicedPct}% of frames · median ${summary.medianHz} Hz · range ${summary.lowHz}–${summary.highHz} Hz (${summary.rangeSt} semitones)`
            : 'Record anything: several syllables in a row work too.'}
        </p>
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
        </section>
      )}

      {rec.recording && s && (
        <dl className="stats">
          <dt>Sample rate</dt>
          <dd>{rec.recording.sampleRate} Hz</dd>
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
    </>
  )
}

function summarise(points: PitchPoint[]) {
  const hz = points.flatMap((p) => (p.hz === null ? [] : [p.hz])).sort((a, b) => a - b)
  if (hz.length < 3) return null
  // 5th–95th percentile, so one stray frame doesn't define the range
  const q = (f: number) => hz[Math.min(hz.length - 1, Math.floor(f * hz.length))]
  return {
    voicedPct: Math.round((100 * hz.length) / points.length),
    medianHz: Math.round(q(0.5)),
    lowHz: Math.round(q(0.05)),
    highHz: Math.round(q(0.95)),
    rangeSt: (hzToSemitones(q(0.95)) - hzToSemitones(q(0.05))).toFixed(1),
  }
}
