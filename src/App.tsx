import { useState } from 'react'
import { clearRange, loadRange, saveRange } from './pitch/calibration'
import { type SpeakerRange } from './pitch/normalize'
import { hzToSemitones } from './pitch/track'
import { CalibrationView } from './views/CalibrationView'
import { LabView } from './views/LabView'
import { PracticeView } from './views/PracticeView'
import './App.css'

type Tab = 'practice' | 'lab'

export default function App() {
  const [range, setRange] = useState<SpeakerRange | null>(() => loadRange())
  const [tab, setTab] = useState<Tab>('practice')

  function onCalibrated(r: SpeakerRange) {
    saveRange(r)
    setRange(r)
  }

  function onRecalibrate() {
    clearRange()
    setRange(null)
  }

  return (
    <main className="page">
      <header>
        <span className="seal" lang="zh-CN" title="声调 shēngdiào: tone">声调</span>
        <div>
          <h1>Tone Signal</h1>
          <p className="sub">Mandarin tone coach for Thai speakers</p>
        </div>
      </header>

      {range === null ? (
        <CalibrationView onCalibrated={onCalibrated} />
      ) : (
        <>
          <section className="range-bar">
            <span>
              Your range: <strong>{Math.round(range.lowHz)}–{Math.round(range.highHz)} Hz</strong> (
              {(hzToSemitones(range.highHz) - hzToSemitones(range.lowHz)).toFixed(1)} semitones)
            </span>
            <button className="link" onClick={onRecalibrate}>Recalibrate</button>
          </section>

          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'practice'} onClick={() => setTab('practice')}>Practice</button>
            <button role="tab" aria-selected={tab === 'lab'} onClick={() => setTab('lab')}>Pitch lab</button>
          </div>

          {tab === 'practice' ? <PracticeView range={range} /> : <LabView range={range} />}
        </>
      )}

      <p className="note">Audio stays in this browser tab. Nothing is uploaded.</p>
    </main>
  )
}
