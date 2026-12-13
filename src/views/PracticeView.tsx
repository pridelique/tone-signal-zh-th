// Practice: pick a word, hear it, say it, see your curve over the target shape, get a score and Thai tips.

import { useEffect, useMemo, useState } from 'react'
import { chineseVoice, humShape, speakHanzi, voicesReady } from '../audio/reference'
import { useRecorder } from '../audio/useRecorder'
import { PitchChart } from '../components/PitchChart'
import { RecordControls } from '../components/RecordControls'
import { SyllableChart } from '../components/SyllableChart'
import { normaliseSyllables, type SpeakerRange } from '../pitch/normalize'
import { SYLLABLES, TONE_NAMES, WORDS, type Word } from '../practice/words'
import { TEMPLATES, templateCurve } from '../tone/classify'
import { buildAiRequest, fetchAiTips, type AiResult } from '../tone/aiFeedback'
import { assess, PASS_SCORE } from '../tone/feedback'

const AI_REASON: Record<Exclude<AiResult, { ok: true }>['reason'], string> = {
  limit: 'The AI coach has reached its daily limit. The tips above are from the built-in rules.',
  unavailable: 'The AI coach is not available right now. The tips above are from the built-in rules.',
  failed: 'The AI coach did not give a usable answer. The tips above are from the built-in rules.',
}

export function PracticeView({ range }: { range: SpeakerRange }) {
  const [word, setWord] = useState<Word>(WORDS[0])
  const [hasVoice, setHasVoice] = useState(false)
  const rec = useRecorder({ maxSeconds: 4 })
  // AI tips belong to one attempt object; a new recording makes them stale automatically.
  const [ai, setAi] = useState<{ for: object; result: AiResult | 'loading' } | null>(null)

  useEffect(() => {
    void voicesReady().then(() => setHasVoice(chineseVoice() !== null))
  }, [])

  // The attempt = the longest syllable in the recording.
  const attempt = useMemo(() => {
    if (rec.status === 'recording' || rec.status === 'starting' || !rec.recording) return null
    const syl = normaliseSyllables(rec.points, range)
    if (!syl.length) return 'none' as const
    const best = syl.reduce((a, b) => (b.duration > a.duration ? b : a))
    return { syllable: best, result: assess(best.chao, best.duration, word.tone) }
  }, [rec.points, rec.recording, rec.status, range, word.tone])

  // Target shape to draw: for tone 3, whichever variant (214 or 21) is closer to the attempt.
  const target = useMemo(() => {
    const variants = TEMPLATES[word.tone].map((a) => templateCurve(a, 20))
    if (!attempt || attempt === 'none' || variants.length === 1) return variants[0]
    const dist = (v: number[]) => v.reduce((s, x, i) => s + Math.abs(x - attempt.syllable.chao[i]), 0)
    return variants.reduce((a, b) => (dist(b) < dist(a) ? b : a))
  }, [word.tone, attempt])

  const aiNow = ai && attempt && ai.for === attempt ? ai.result : null

  async function askAi() {
    if (!attempt || attempt === 'none') return
    const forAttempt = attempt
    setAi({ for: forAttempt, result: 'loading' })
    const result = await fetchAiTips(buildAiRequest(forAttempt.syllable, forAttempt.result, range))
    setAi((cur) => (cur?.for === forAttempt ? { for: forAttempt, result } : cur))
  }

  function pick(w: Word) {
    setWord(w)
    rec.reset()
  }

  return (
    <>
      <nav className="word-grid" aria-label="Words">
        {SYLLABLES.map((s) => (
          <div key={s} className="word-row">
            {WORDS.filter((w) => w.syllable === s).map((w) => (
              <button key={w.id} aria-pressed={w.id === word.id} onClick={() => pick(w)}>
                <span lang="zh-CN">{w.hanzi}</span> {w.pinyin}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <section className="word-card">
        <div className="word-main">
          <span className="word-hanzi" lang="zh-CN">{word.hanzi}</span>
          <div>
            <div className="word-pinyin">{word.pinyin}</div>
            <div className="word-thai" lang="th">{word.thai}</div>
            <div className="muted">{TONE_NAMES[word.tone]}</div>
          </div>
        </div>
        <div className="controls">
          <button onClick={() => void speakHanzi(word.hanzi)} disabled={!hasVoice} title={hasVoice ? undefined : 'No Mandarin voice on this device'}>
            ▶ Hear it
          </button>
          <button onClick={() => void humShape(TEMPLATES[word.tone][0], range, word.tone === 3 ? 0.75 : 0.55)}>
            ▶ Hum the shape
          </button>
        </div>
        {!hasVoice && (
          <p className="muted">
            This device has no Mandarin text-to-speech voice. “Hum the shape” still plays the pitch movement in your range.
          </p>
        )}
      </section>

      <RecordControls rec={rec} recordLabel={`Record “${word.pinyin}”`} saveAs={() => `${word.id}_${timestamp()}.wav`} />

      {rec.status === 'recording' && (
        <section className="chart-card">
          <PitchChart points={rec.shownPoints} unit="chao" range={range} minSeconds={4} />
        </section>
      )}

      {attempt === 'none' && (
        <p className="error" role="alert">No clear voiced syllable found. Say the word a bit louder and longer.</p>
      )}

      <section className="chart-card">
        <div className="chart-head">
          <h2>{attempt && attempt !== 'none' ? 'Your tone vs the target' : 'Target shape'}</h2>
          {attempt && attempt !== 'none' && (
            <span className={`score ${attempt.result.score >= PASS_SCORE ? 'pass' : 'fail'}`}>
              {attempt.result.score}
              <small>/100</small>
            </span>
          )}
        </div>
        <SyllableChart syllables={attempt && attempt !== 'none' ? [attempt.syllable] : []} target={target} />
        {attempt && attempt !== 'none' && (
          <div className="feedback">
            <p>
              Heard as <strong>Tone {attempt.result.detected}</strong>
              {attempt.result.detected === word.tone ? ' ✓' : ` (target: Tone ${word.tone})`}
            </p>
            {attempt.result.feedback.map((tip) => (
              <p key={tip} lang="th" className="tip">{tip}</p>
            ))}
            <div className="ai-coach">
              {aiNow === null && (
                <button onClick={() => void askAi()}>Ask the AI coach</button>
              )}
              {aiNow === 'loading' && <p className="muted">Asking the AI coach…</p>}
              {aiNow !== null && aiNow !== 'loading' && aiNow.ok && (
                <>
                  <p className="ai-label">AI coach <span className="muted">(AI-generated, can be wrong)</span></p>
                  {aiNow.tips.map((tip) => (
                    <p key={tip} lang="th" className="tip ai-tip">{tip}</p>
                  ))}
                </>
              )}
              {aiNow !== null && aiNow !== 'loading' && !aiNow.ok && <p className="muted">{AI_REASON[aiNow.reason]}</p>}
              <p className="chart-foot">The AI coach gets only pitch numbers for this syllable (start, end, lowest point, slope, length). Your audio never leaves the browser.</p>
            </div>
          </div>
        )}
        <p className="chart-foot">Grey dots: the target shape on your own 1–5 scale. Red: what your voice did.</p>
      </section>
    </>
  )
}

function timestamp(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}
