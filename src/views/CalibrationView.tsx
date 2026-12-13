// Step 1: the user says five Thai words; we keep the 5th–95th percentile of their pitch as their range.
// The result is shown first (so the recording can be saved as calibration.wav for the test set),
// and only used once the user confirms.

import { useState } from 'react'
import { useRecorder } from '../audio/useRecorder'
import { PitchChart } from '../components/PitchChart'
import { RecordControls } from '../components/RecordControls'
import { rangeFromPoints, type SpeakerRange } from '../pitch/normalize'
import { hzToSemitones } from '../pitch/track'

// Thai speakers already produce five tones on one syllable, so saying them
// covers their natural low-to-high range without needing any Mandarin yet.
const CALIBRATION_WORDS = ['มา', 'ม่า', 'ม้า', 'ม๊า', 'ม๋า']

export function CalibrationView({ onCalibrated }: { onCalibrated: (r: SpeakerRange) => void }) {
  const [found, setFound] = useState<SpeakerRange | null>(null)
  const rec = useRecorder({
    onFinished: (_, contour) => {
      const r = rangeFromPoints(contour)
      setFound(r)
      if (!r) rec.setError('Not enough pitch movement to calibrate. Say the five words a bit slower and clearer, then try again.')
    },
  })
  const showResult = found && rec.status !== 'recording' && rec.status !== 'starting'

  return (
    <>
      <section className="callout">
        <h2>Step 1 · Find your voice range</h2>
        <p>Press Record and say these five Thai words slowly, one at a time:</p>
        <p className="calib-words" lang="th">{CALIBRATION_WORDS.join('  ·  ')}</p>
        <p className="muted">They cover your lowest to highest speaking pitch. Only two numbers are saved on this device.</p>
      </section>
      <RecordControls rec={rec} recordLabel={found ? 'Record again' : 'Record calibration'} saveAs={() => 'calibration.wav'} />
      {showResult && (
        <section className="callout found">
          <p>
            Your range: <strong>{Math.round(found.lowHz)}–{Math.round(found.highHz)} Hz</strong> (
            {(hzToSemitones(found.highHz) - hzToSemitones(found.lowHz)).toFixed(1)} semitones)
          </p>
          <button className="primary" onClick={() => onCalibrated(found)}>Use this range →</button>
        </section>
      )}
      <section className="chart-card">
        <PitchChart points={rec.shownPoints} unit="hz" />
      </section>
    </>
  )
}
