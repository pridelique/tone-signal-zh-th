// Evaluation metrics: accuracy (with a confidence interval, because our test sets are small),
// a confusion matrix, and accuracy split by any group (e.g. speaker). Output as Markdown tables.

import { TONES, type Tone } from './classify'

export type Prediction = Tone | 'none' // 'none' = no voiced syllable found in the recording

export type Scored = { truth: Tone; pred: Prediction; group: string }

export function accuracy(rows: Scored[]): { correct: number; total: number; pct: number } {
  const correct = rows.filter((r) => r.pred === r.truth).length
  return { correct, total: rows.length, pct: rows.length ? (100 * correct) / rows.length : 0 }
}

/**
 * 95% Wilson score interval for a proportion. With N = 40, "85%" could really be anywhere
 * from about 71% to 93%; this makes that visible instead of hiding it.
 */
export function wilson95(correct: number, total: number): [number, number] {
  if (total === 0) return [0, 0]
  const z = 1.96
  const p = correct / total
  const denom = 1 + z ** 2 / total
  const centre = (p + z ** 2 / (2 * total)) / denom
  const half = (z * Math.sqrt((p * (1 - p)) / total + z ** 2 / (4 * total ** 2))) / denom
  return [100 * Math.max(0, centre - half), 100 * Math.min(1, centre + half)]
}

export const PRED_LABELS: Prediction[] = [...TONES, 'none']

/** counts[truth][pred] */
export function confusion(rows: Scored[]): Record<Tone, Record<Prediction, number>> {
  const m = Object.fromEntries(TONES.map((t) => [t, Object.fromEntries(PRED_LABELS.map((p) => [p, 0]))])) as Record<
    Tone,
    Record<Prediction, number>
  >
  for (const r of rows) m[r.truth][r.pred]++
  return m
}

export function byGroup(rows: Scored[]): Map<string, ReturnType<typeof accuracy>> {
  const groups = new Map<string, Scored[]>()
  for (const r of rows) groups.set(r.group, [...(groups.get(r.group) ?? []), r])
  return new Map([...groups].sort(([a], [b]) => a.localeCompare(b)).map(([g, rs]) => [g, accuracy(rs)]))
}

// ---------- Markdown ----------

export function fmtAccuracy(rows: Scored[]): string {
  const a = accuracy(rows)
  const [lo, hi] = wilson95(a.correct, a.total)
  return `${a.correct}/${a.total} = ${a.pct.toFixed(1)}% (95% CI ${lo.toFixed(0)}–${hi.toFixed(0)}%)`
}

export function confusionTable(rows: Scored[]): string {
  const m = confusion(rows)
  const showNone = rows.some((r) => r.pred === 'none')
  const cols = showNone ? PRED_LABELS : TONES
  const head = `| true ↓ / predicted → | ${cols.map((c) => (c === 'none' ? 'none' : `T${c}`)).join(' | ')} | recall |`
  const sep = `|---|${cols.map(() => '---:').join('|')}|---:|`
  const body = TONES.filter((t) => rows.some((r) => r.truth === t)).map((t) => {
    const total = PRED_LABELS.reduce((s, p) => s + m[t][p], 0)
    const recall = total ? (100 * m[t][t]) / total : 0
    return `| **T${t}** | ${cols.map((c) => (c === t ? `**${m[t][c]}**` : String(m[t][c]))).join(' | ')} | ${recall.toFixed(0)}% |`
  })
  return [head, sep, ...body].join('\n')
}

export function groupTable(rows: Scored[], label = 'speaker'): string {
  const lines = [`| ${label} | correct | accuracy |`, '|---|---:|---:|']
  for (const [g, a] of byGroup(rows)) lines.push(`| ${g} | ${a.correct}/${a.total} | ${a.pct.toFixed(1)}% |`)
  return lines.join('\n')
}
