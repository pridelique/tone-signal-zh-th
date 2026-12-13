// Evaluate the tone classifiers on a folder of labelled recordings.
//
//   npm run eval                       # reads ./data, writes eval/results.md
//   npm run eval -- data-synthetic --out eval/synthetic.md
//
// Layout (see docs/dataset.md):
//   data/<speaker>/calibration.wav     optional: the five Thai words, sets the speaker's range
//   data/<speaker>/<syllable><tone>_<anything>.wav   e.g. ma3_take2.wav  (tone = the INTENDED tone)
//   data/labels.csv                    optional: "file,heard" with the tone a native listener heard
//
// It uses exactly the same pitch/normalisation code as the browser app.

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { normaliseSyllables, rangeFromPoints, type SpeakerRange } from '../src/pitch/normalize'
import { analyse, type PitchPoint } from '../src/pitch/track'
import { classifyByTemplate, features, predictLogReg, trainLogReg, type Tone } from '../src/tone/classify'
import { accuracy, confusionTable, fmtAccuracy, groupTable, type Prediction, type Scored } from '../src/tone/metrics'
import { readWav } from './wav'

// ---------- args ----------
const args = process.argv.slice(2)
const outIdx = args.indexOf('--out')
const outPath = outIdx >= 0 ? args[outIdx + 1] : 'eval/results.md'
const dataDir = args.find((a, i) => !a.startsWith('--') && i !== outIdx + 1) ?? 'data'
if (!existsSync(dataDir)) {
  console.error(`No dataset folder "${dataDir}". See docs/dataset.md.`)
  process.exit(1)
}

// Ablation: one range for everybody instead of each speaker's own calibration.
const FIXED_RANGE: SpeakerRange = { lowHz: 100, highHz: 250 }
const FILE_RE = /^([a-zü]+)([1-4])(?:[_-].*)?\.wav$/i

// ---------- load ----------
type Item = {
  file: string // relative to dataDir
  speaker: string
  syllable: string
  intended: Tone
  truth: Tone // heard tone if labelled, otherwise intended
  points: PitchPoint[]
}

const heardLabels = loadHeard(join(dataDir, 'labels.csv'))
const speakers = readdirSync(dataDir).filter((d) => statSync(join(dataDir, d)).isDirectory()).sort()
const items: Item[] = []
const ranges = new Map<string, { range: SpeakerRange | null; source: string }>()
const skipped: string[] = []

for (const speaker of speakers) {
  const dir = join(dataDir, speaker)
  const speakerItems: Item[] = []
  for (const name of readdirSync(dir).sort()) {
    if (!name.toLowerCase().endsWith('.wav') || name.toLowerCase() === 'calibration.wav') continue
    const m = FILE_RE.exec(name)
    const file = relative(dataDir, join(dir, name)).replaceAll('\\', '/')
    if (!m) {
      skipped.push(`${file} (name doesn't match <syllable><tone>_...wav)`)
      continue
    }
    const audio = readWav(join(dir, name))
    const intended = Number(m[2]) as Tone
    speakerItems.push({
      file,
      speaker,
      syllable: m[1].toLowerCase(),
      intended,
      truth: heardLabels.get(file) ?? intended,
      points: analyse(audio.samples, audio.sampleRate),
    })
  }
  items.push(...speakerItems)

  const calPath = join(dir, 'calibration.wav')
  if (existsSync(calPath)) {
    const cal = readWav(calPath)
    ranges.set(speaker, { range: rangeFromPoints(analyse(cal.samples, cal.sampleRate)), source: 'calibration.wav' })
  } else {
    // Fallback: the speaker's own test recordings, pooled. Uses no labels, but it is
    // still information from the test set, so we report it.
    ranges.set(speaker, { range: rangeFromPoints(speakerItems.flatMap((i) => i.points)), source: 'pooled recordings' })
  }
}

if (items.length === 0) {
  console.error(`No labelled recordings found in ${dataDir}.`)
  process.exit(1)
}

// ---------- normalise: take the longest syllable in each file ----------
type Prepared = Item & { chaoOwn: number[] | null; chaoFixed: number[] | null; duration: number }
const prepared: Prepared[] = items.map((it) => {
  const own = ranges.get(it.speaker)!.range
  const pick = (r: SpeakerRange | null) => {
    if (!r) return null
    const syl = normaliseSyllables(it.points, r)
    return syl.length ? syl.reduce((a, b) => (b.duration > a.duration ? b : a)) : null
  }
  const a = pick(own)
  const b = pick(FIXED_RANGE)
  return { ...it, chaoOwn: a?.chao ?? null, chaoFixed: b?.chao ?? null, duration: a?.duration ?? b?.duration ?? 0 }
})

// ---------- methods ----------
const score = (p: Prepared, pred: Prediction): Scored => ({ truth: p.truth, pred, group: p.speaker })

const templateOwn = prepared.map((p) => score(p, p.chaoOwn ? classifyByTemplate(p.chaoOwn).tone : 'none'))
const templateFixed = prepared.map((p) => score(p, p.chaoFixed ? classifyByTemplate(p.chaoFixed).tone : 'none'))
const templateAbsolute = prepared.map((p) => score(p, p.chaoOwn ? classifyByTemplate(p.chaoOwn, 'absolute').tone : 'none'))

// Logistic regression must never see its test speaker during training:
// leave-one-speaker-out when we have ≥2 speakers, otherwise 5-fold over files.
const usable = prepared.map((p, i) => ({ p, i })).filter(({ p }) => p.chaoOwn)
const folds: number[][] =
  speakers.length >= 2
    ? speakers.map((s) => usable.filter(({ p }) => p.speaker === s).map(({ i }) => i))
    : kFold(usable.map(({ i }) => i), 5)
const cvScheme = speakers.length >= 2 ? 'leave-one-speaker-out' : '5-fold over files (only 1 speaker!)'
const logreg: Scored[] = prepared.map((p) => score(p, 'none'))
for (const testIdx of folds) {
  const test = new Set(testIdx)
  const train = usable.filter(({ i }) => !test.has(i))
  if (new Set(train.map(({ p }) => p.truth)).size < 2) continue // can't train on one class; stays 'none'
  const model = trainLogReg(
    train.map(({ p }) => features(p.chaoOwn!, p.duration)),
    train.map(({ p }) => p.truth),
  )
  for (const i of testIdx) {
    const p = prepared[i]
    logreg[i] = score(p, predictLogReg(model, features(p.chaoOwn!, p.duration)).tone)
  }
}

const methods: [string, string, Scored[]][] = [
  ['template · own range', 'Template matching on the speaker’s own 1–5 scale, shape first, height as a smaller penalty (default)', templateOwn],
  ['template · absolute height (old)', 'Template matching on the own range, comparing absolute height instead of shape first: the method before the Tone 1 fix', templateAbsolute],
  ['template · fixed range', `Same, but one fixed range (${FIXED_RANGE.lowHz}–${FIXED_RANGE.highHz} Hz) for everyone: tests whether speaker normalisation helps`, templateFixed],
  ['logistic regression · own range', `Features + logistic regression, ${cvScheme}`, logreg],
]

// ---------- report ----------
const heardCount = items.filter((i) => heardLabels.has(i.file)).length
const lines: string[] = []
lines.push(`# Tone classifier evaluation`, '')
lines.push(`- Run: \`npm run eval -- ${dataDir}\` on ${new Date().toISOString().slice(0, 10)}`)
lines.push(`- Data: **${items.length} recordings from ${speakers.length} speaker(s)** in \`${dataDir}\``)
lines.push(`- Ground truth: ${heardCount} from a listener’s label (labels.csv), ${items.length - heardCount} from the intended tone in the file name`)
lines.push(`- Tone counts: ${[1, 2, 3, 4].map((t) => `T${t} ${items.filter((i) => i.truth === t).length}`).join(', ')}`)
lines.push(`- “none” = no voiced syllable found; counted as wrong`, '')
lines.push('## Summary', '', '| method | accuracy |', '|---|---|')
for (const [name, , rows] of methods) lines.push(`| ${name} | ${fmtAccuracy(rows)} |`)
lines.push('')
for (const [name, desc, rows] of methods) {
  lines.push(`## ${name}`, '', desc, '', confusionTable(rows), '', groupTable(rows), '')
}
lines.push('## Speaker ranges', '', '| speaker | range | source |', '|---|---|---|')
for (const [s, { range, source }] of ranges) {
  lines.push(`| ${s} | ${range ? `${Math.round(range.lowHz)}–${Math.round(range.highHz)} Hz` : 'could not estimate'} | ${source} |`)
}
const misses = prepared.filter((p) => !p.chaoOwn).map((p) => p.file)
if (misses.length || skipped.length) {
  lines.push('', '## Problems', '')
  for (const f of misses) lines.push(`- ${f}: no voiced syllable found`)
  for (const f of skipped) lines.push(`- skipped ${f}`)
}
const report = lines.join('\n') + '\n'

mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, report)
console.log(report)
console.log(`Written to ${outPath}`)
const best = methods.reduce((a, b) => (accuracy(b[2]).pct > accuracy(a[2]).pct ? b : a))
console.log(`Best on this data: ${best[0]}`)

// ---------- helpers ----------
function loadHeard(path: string): Map<string, Tone> {
  const map = new Map<string, Tone>()
  if (!existsSync(path)) return map
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/).slice(1)) {
    const [file, heard] = line.split(',').map((s) => s.trim())
    if (file && /^[1-4]$/.test(heard)) map.set(file.replaceAll('\\', '/'), Number(heard) as Tone)
  }
  return map
}

function kFold(indices: number[], k: number): number[][] {
  // deterministic shuffle so results are reproducible
  let seed = 42
  const shuffled = [...indices].sort(() => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) - 0.5)
  return Array.from({ length: k }, (_, f) => shuffled.filter((_, i) => i % k === f)).filter((f) => f.length)
}

