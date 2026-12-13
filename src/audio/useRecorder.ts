// React hook shared by every screen that records: mic → live pitch line → offline analysis on stop.

import { useEffect, useMemo, useRef, useState } from 'react'
import { LivePitchTracker, analyse, smooth, type PitchPoint } from '../pitch/track'
import { describeMicError, startRecording, type RecorderHandle, type Recording } from './recorder'
import { play, toWavBlob } from './wav'

export type RecorderStatus = 'idle' | 'starting' | 'recording' | 'recorded' | 'playing'

type Options = {
  maxSeconds?: number
  /** Called once per recording with the final (10 ms, smoothed) contour. */
  onFinished?: (rec: Recording, contour: PitchPoint[]) => void
}

export function useRecorder({ maxSeconds = 10, onFinished }: Options = {}) {
  const [status, setStatus] = useState<RecorderStatus>('idle')
  const [recording, setRecording] = useState<Recording | null>(null)
  const [points, setPoints] = useState<PitchPoint[]>([])
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const handleRef = useRef<RecorderHandle | null>(null)
  const trackerRef = useRef<LivePitchTracker | null>(null)
  const startedAtRef = useRef(0)
  const onFinishedRef = useRef(onFinished)
  useEffect(() => {
    onFinishedRef.current = onFinished
  }, [onFinished])

  async function start() {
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

  async function stop() {
    const handle = handleRef.current
    if (!handle) return
    handleRef.current = null
    const rec = await handle.stop()
    const contour = analyse(rec.samples, rec.sampleRate)
    setRecording(rec)
    setPoints(contour)
    setStatus('recorded')
    onFinishedRef.current?.(rec, contour)
  }

  async function playback() {
    if (!recording) return
    setStatus('playing')
    await play(recording)
    setStatus('recorded')
  }

  function download(fileName: string) {
    if (!recording) return
    const url = URL.createObjectURL(toWavBlob(recording))
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
    URL.revokeObjectURL(url)
  }

  function reset() {
    setPoints([])
    setRecording(null)
    setError(null)
    setStatus('idle')
  }

  // Timer + auto-stop
  useEffect(() => {
    if (status !== 'recording') return
    const id = setInterval(() => {
      const sec = (performance.now() - startedAtRef.current) / 1000
      setElapsed(sec)
      if (sec >= maxSeconds) void stop()
    }, 100)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, maxSeconds])

  // While recording, show a lightly smoothed version of the raw live points.
  const shownPoints = useMemo(() => (status === 'recording' ? smooth(points) : points), [points, status])

  return { status, recording, points, shownPoints, elapsed, error, setError, start, stop, playback, download, reset }
}

export type RecorderApi = ReturnType<typeof useRecorder>
